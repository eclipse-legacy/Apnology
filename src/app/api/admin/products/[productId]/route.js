import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { validateProductInput } from "@/lib/server/validation";

export const runtime = "nodejs";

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
