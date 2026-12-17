import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { validateProductInput } from "@/lib/server/validation";
import { validateProductTaxonomy } from "@/lib/server/catalog-categories";
import { syncProductCodes } from "@/lib/server/product-codes";

export const runtime = "nodejs";
const PAGE_SIZE = 50;

function serializeProduct(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    name: data.name,
    category: data.category,
    subcategory: data.subcategory || "",
    description: data.description || "",
    price: data.price,
    costPrice: Number.isSafeInteger(data.costPrice) ? data.costPrice : null,
    discountPercent: Number.isSafeInteger(data.discountPercent) ? data.discountPercent : 0,
    stock: data.stock,
    sku: data.sku || "",
    barcode: data.barcode || "",
    variants: Array.isArray(data.variants) ? data.variants : [],
    imageUrls: data.imageUrls || [],
    isActive: data.isActive === true,
    isFeatured: data.isFeatured === true,
    updatedAt: data.updatedAt?.toDate?.().toISOString() || null,
  };
}

export async function GET(request) {
  try {
    await requireStaff(request);
    const url = new URL(request.url);
    const cursor = url.searchParams.get("cursor");
    if (cursor && !/^[A-Za-z0-9_-]{1,128}$/.test(cursor)) {
      throw new ApiError(400, "invalid_product_cursor", "Product pagination cursor is invalid.");
    }

    const db = getAdminDb();
    let query = db.collection("products").orderBy("name");
    if (cursor) {
      const cursorSnapshot = await db.collection("products").doc(cursor).get();
      if (!cursorSnapshot.exists) {
        throw new ApiError(400, "invalid_product_cursor", "Product pagination cursor is no longer available.");
      }
      query = query.startAfter(cursorSnapshot);
    }
    const snapshot = await query.limit(PAGE_SIZE + 1).get();
    const hasMore = snapshot.docs.length > PAGE_SIZE;
    const page = snapshot.docs.slice(0, PAGE_SIZE);
    return Response.json({
      products: page.map(serializeProduct),
      nextCursor: hasMore ? page.at(-1).id : null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requireStaff(request);
    const product = validateProductInput(await readJson(request));
    const db = getAdminDb();
    const productRef = db.collection("products").doc();
    const now = FieldValue.serverTimestamp();
    await db.runTransaction(async (transaction) => {
      await validateProductTaxonomy(transaction, db, product);
      await syncProductCodes(transaction, db, productRef.id, null, product);
      transaction.create(productRef, {
        ...product,
        createdAt: now,
        updatedAt: now,
      });
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: "product.created",
        entity: "product",
        entityId: productRef.id,
        timestamp: now,
      });
    });
    return Response.json({
      product: { id: productRef.id, ...product },
    }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
