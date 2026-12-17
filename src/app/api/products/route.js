import { getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse } from "@/lib/server/api-error";
import { matchesPriceRange } from "@/lib/pricing";
import { MAX_PRICE } from "@/lib/server/validation";

export const runtime = "nodejs";

function serializeProduct(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    name: data.name,
    slug: data.slug || snapshot.id,
    category: data.category,
    subcategory: data.subcategory || "",
    description: data.description || "",
    price: data.price,
    discountPercent: Number.isSafeInteger(data.discountPercent) ? data.discountPercent : 0,
    wholesalePrice: Number.isSafeInteger(data.wholesalePrice) && data.wholesalePrice >= 1
      ? data.wholesalePrice
      : null,
    wholesaleMinQuantity: Number.isSafeInteger(data.wholesaleMinQuantity) &&
      data.wholesaleMinQuantity >= 1
      ? data.wholesaleMinQuantity
      : 2,
    stock: data.stock,
    variants: Array.isArray(data.variants)
      ? data.variants.map(({ id, name, price, stock, wholesalePrice }) => ({
        id,
        name,
        price,
        stock,
        wholesalePrice: Number.isSafeInteger(wholesalePrice) && wholesalePrice >= 1
          ? wholesalePrice
          : null,
      }))
      : [],
    imageUrls: Array.isArray(data.imageUrls) ? data.imageUrls : [],
    isActive: data.isActive === true,
    isFeatured: data.isFeatured === true,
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
    const subcategory = params.get("subcategory") || "";
    const search = (params.get("q") || "").trim().toLowerCase().slice(0, 80);
    const limit = Math.min(Math.max(Number(params.get("limit")) || 24, 1), 30);
    const cursor = params.get("cursor");
    const minPriceParam = params.get("minPrice");
    const maxPriceParam = params.get("maxPrice");
    const minPrice = minPriceParam === null || minPriceParam === "" ? null : Number(minPriceParam);
    const maxPrice = maxPriceParam === null || maxPriceParam === "" ? null : Number(maxPriceParam);
    if (
      (minPrice !== null && (!Number.isSafeInteger(minPrice) || minPrice < 0 || minPrice > MAX_PRICE)) ||
      (maxPrice !== null && (!Number.isSafeInteger(maxPrice) || maxPrice < 0 || maxPrice > MAX_PRICE)) ||
      (minPrice !== null && maxPrice !== null && minPrice > maxPrice)
    ) {
      throw new ApiError(400, "invalid_price_filter", "The selected price range is invalid.");
    }
    if (subcategory && !category) {
      throw new ApiError(400, "invalid_subcategory_filter", "Choose a category before filtering by subcategory.");
    }

    let query = db.collection("products").where("isActive", "==", true);
    if (category) query = query.where("category", "==", category);
    if (subcategory) query = query.where("subcategory", "==", subcategory);

    if (search) {
      query = query
        .where("searchKey", ">=", search)
        .where("searchKey", "<=", `${search}\uf8ff`)
        .orderBy("searchKey")
        .orderBy("__name__");
    } else {
      query = query.orderBy("name").orderBy("__name__");
    }

    let cursorSnapshot = null;
    if (cursor) {
      cursorSnapshot = await db.collection("products").doc(cursor).get();
      if (!cursorSnapshot.exists || cursorSnapshot.get("isActive") !== true) {
        throw new ApiError(400, "invalid_cursor", "Product page cursor is invalid.");
      }
    }

    let page;
    let hasMore;
    if (minPrice !== null || maxPrice !== null) {
      const matches = [];
      let scanCursor = cursorSnapshot;
      hasMore = false;
      while (matches.length <= limit) {
        let scanQuery = query;
        if (scanCursor) scanQuery = scanQuery.startAfter(scanCursor);
        const batch = await scanQuery.limit(100).get();
        if (!batch.docs.length) break;
        for (const document of batch.docs) {
          scanCursor = document;
          const product = document.data();
          const discountPercent =
            Number.isSafeInteger(product.discountPercent) ? product.discountPercent : 0;
          const inPriceRange = matchesPriceRange(
            product.price,
            discountPercent,
            minPrice,
            maxPrice,
          );
          if (!inPriceRange) continue;
          matches.push(document);
          if (matches.length > limit) {
            hasMore = true;
            break;
          }
        }
        if (hasMore || batch.docs.length < 100) break;
      }
      page = matches.slice(0, limit);
    } else {
      const paginatedQuery = cursorSnapshot ? query.startAfter(cursorSnapshot) : query;
      const snapshot = await paginatedQuery.limit(limit + 1).get();
      hasMore = snapshot.docs.length > limit;
      page = snapshot.docs.slice(0, limit);
    }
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
