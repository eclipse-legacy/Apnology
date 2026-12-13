import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { validateProductInput } from "@/lib/server/validation";

export const runtime = "nodejs";

function serializeProduct(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    name: data.name,
    category: data.category,
    description: data.description || "",
    price: data.price,
    discountPercent: Number.isSafeInteger(data.discountPercent) ? data.discountPercent : 0,
    stock: data.stock,
    imageUrls: data.imageUrls || [],
    isActive: data.isActive === true,
    updatedAt: data.updatedAt?.toDate?.().toISOString() || null,
  };
}

export async function GET(request) {
  try {
    await requireStaff(request);
    const snapshot = await getAdminDb().collection("products").orderBy("name").limit(200).get();
    return Response.json({ products: snapshot.docs.map(serializeProduct) });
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
    return Response.json({ product: { id: productRef.id, ...product } }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
