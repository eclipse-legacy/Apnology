import { getAdminDb } from "@/lib/firebase/admin";
import { errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    await requireStaff(request);
    const db = getAdminDb();
    const snapshot = await db.collection("reviews")
      .orderBy("createdAt", "desc")
      .limit(200)
      .get();
    const productIds = [...new Set(snapshot.docs.map((document) => document.get("productId")).filter(Boolean))];
    const productSnapshots = productIds.length
      ? await db.getAll(...productIds.map((id) => db.collection("products").doc(id)))
      : [];
    const productNames = new Map(productSnapshots.map((product) => [product.id, product.get("name")]));
    return Response.json({
      reviews: snapshot.docs.map((document) => {
        const review = document.data();
        return {
          id: document.id,
          ...review,
          productName: productNames.get(review.productId) || "Archived product",
          createdAt: review.createdAt?.toDate?.().toISOString() || null,
          updatedAt: review.updatedAt?.toDate?.().toISOString() || null,
        };
      }),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
