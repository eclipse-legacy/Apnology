import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { validateProductInput } from "@/lib/server/validation";
import { validateProductTaxonomy } from "@/lib/server/catalog-categories";
import { syncProductCodes } from "@/lib/server/product-codes";

export const runtime = "nodejs";

async function protectOpenOrderVariants(transaction, db, productId, previous, next) {
  const previousVariants = Array.isArray(previous.variants) ? previous.variants : [];
  const nextVariants = Array.isArray(next.variants) ? next.variants : [];
  const variantModeChanged = Boolean(previousVariants.length) !== Boolean(nextVariants.length);
  const nextIds = new Set(nextVariants.map((variant) => variant.id));
  const removedIds = new Set(previousVariants
    .filter((variant) => !nextIds.has(variant.id))
    .map((variant) => variant.id));
  if (!variantModeChanged && !removedIds.size) return;

  const pendingQuery = db.collection("orders")
    .where("status", "==", "pending")
    .select("items");
  const confirmedQuery = db.collection("orders")
    .where("status", "==", "confirmed")
    .select("items");
  const [pendingOrders, confirmedOrders] = await Promise.all([
    transaction.get(pendingQuery),
    transaction.get(confirmedQuery),
  ]);
  const hasOpenReference = [...pendingOrders.docs, ...confirmedOrders.docs].some((order) =>
    (order.get("items") || []).some((item) =>
      item.productId === productId &&
      (variantModeChanged || !item.variantId || removedIds.has(item.variantId)),
    ),
  );
  if (hasOpenReference) {
    throw new ApiError(
      409,
      "product_variant_in_use",
      "This product has an order that can still be cancelled. Keep its current variant setup until open orders are complete.",
    );
  }
}

export async function PATCH(request, { params }) {
  try {
    const user = await requireStaff(request);
    const { productId } = await params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(productId)) {
      throw new ApiError(400, "invalid_product_id", "Product reference is invalid.");
    }
    const changes = validateProductInput(await readJson(request), true);
    if (!Object.keys(changes).length) {
      throw new ApiError(400, "invalid_input", "No product changes were provided.");
    }

    const db = getAdminDb();
    const productRef = db.collection("products").doc(productId);
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(productRef);
      if (!snapshot.exists) {
        throw new ApiError(404, "product_not_found", "Product not found.");
      }
      const previousProduct = snapshot.data();
      const nextProduct = { ...previousProduct, ...changes };
      await validateProductTaxonomy(transaction, db, nextProduct);
      await protectOpenOrderVariants(transaction, db, productId, previousProduct, nextProduct);
      await syncProductCodes(transaction, db, productId, previousProduct, nextProduct);
      const now = FieldValue.serverTimestamp();
      transaction.update(productRef, { ...changes, updatedAt: now });
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: "product.updated",
        entity: "product",
        entityId: productId,
        timestamp: now,
      });
    });
    return Response.json({ product: { id: productId, ...changes } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request, { params }) {
  try {
    const user = await requireStaff(request);
    const { productId } = await params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(productId)) {
      throw new ApiError(400, "invalid_product_id", "Product reference is invalid.");
    }

    const db = getAdminDb();
    const productRef = db.collection("products").doc(productId);
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(productRef);
      if (!snapshot.exists) {
        throw new ApiError(404, "product_not_found", "Product not found.");
      }
      const now = FieldValue.serverTimestamp();
      transaction.update(productRef, {
        isActive: false,
        isFeatured: false,
        archivedAt: now,
        updatedAt: now,
      });
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: "product.archived",
        entity: "product",
        entityId: productId,
        timestamp: now,
      });
    });
    return Response.json({ product: { id: productId, isActive: false } });
  } catch (error) {
    return errorResponse(error);
  }
}
