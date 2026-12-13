import { getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse } from "@/lib/server/api-error";

export const runtime = "nodejs";

function serializeProduct(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    name: data.name,
    slug: data.slug || snapshot.id,
    category: data.category,
    description: data.description || "",
    price: data.price,
    stock: data.stock,
    imageUrls: Array.isArray(data.imageUrls) ? data.imageUrls : [],
    isActive: data.isActive === true,
  };
}

export async function GET(request) {
  try {
    const params = new URL(request.url).searchParams;
    const ids = (params.get("ids") || "").split(",").filter(Boolean);
    const db = getAdminDb();
    if (ids.length) {
      if (ids.length > 30 || ids.some((id) => !/^[A-Za-z0-9_-]{1,128}$/.test(id))) {
        throw new ApiError(400, "invalid_product_ids", "Product references are invalid.");
      }
      const snapshots = await db.getAll(
        ...ids.map((id) => db.collection("products").doc(id)),
      );
      return Response.json({
        products: snapshots
          .filter((snapshot) => snapshot.exists && snapshot.get("isActive") === true)
          .map(serializeProduct),
      });
    }

    const category = params.get("category") || "";
    const search = (params.get("q") || "").trim().toLowerCase().slice(0, 80);
    const limit = Math.min(Math.max(Number(params.get("limit")) || 24, 1), 30);
    const cursor = params.get("cursor");

    let query = db.collection("products").where("isActive", "==", true);
    if (category) query = query.where("category", "==", category);

    if (search) {
      query = query
        .where("searchKey", ">=", search)
        .where("searchKey", "<=", `${search}\uf8ff`)
        .orderBy("searchKey")
        .orderBy("__name__");
    } else {
      query = query.orderBy("name").orderBy("__name__");
    }

    if (cursor) {
      const cursorSnapshot = await db.collection("products").doc(cursor).get();
      if (!cursorSnapshot.exists || cursorSnapshot.get("isActive") !== true) {
        throw new ApiError(400, "invalid_cursor", "Product page cursor is invalid.");
      }
      query = query.startAfter(cursorSnapshot);
    }

    const snapshot = await query.limit(limit + 1).get();
    const hasMore = snapshot.docs.length > limit;
    const page = snapshot.docs.slice(0, limit);
    return Response.json(
      {
        products: page.map(serializeProduct),
        nextCursor: hasMore ? page.at(-1).id : null,
      },
      {
        headers: {
          "Cache-Control": "public, max-age=60, stale-while-revalidate=300",
        },
      },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
