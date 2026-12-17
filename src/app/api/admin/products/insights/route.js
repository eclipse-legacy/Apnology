import { getAdminDb } from "@/lib/firebase/admin";
import { errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    await requireStaff(request);
    const db = getAdminDb();
    const [ordersSnapshot, productsSnapshot] = await Promise.all([
      db.collection("orders")
        .where("status", "!=", "cancelled")
        .select("items")
        .get(),
      db.collection("products")
        .select("name", "category", "imageUrls", "isActive")
        .get(),
    ]);
    const productsById = new Map(productsSnapshot.docs.map((product) => [
      product.id,
      {
        id: product.id,
        name: product.get("name") || "Unnamed product",
        category: product.get("category") || "",
        imageUrl: product.get("imageUrls")?.[0] || null,
        isActive: product.get("isActive") === true,
        quantitySold: 0,
      },
    ]));

    for (const order of ordersSnapshot.docs) {
      for (const item of order.get("items") || []) {
        const product = productsById.get(item.productId);
        if (product && Number.isSafeInteger(item.quantity) && item.quantity > 0) {
          product.quantitySold += item.quantity;
        }
      }
    }

    const bestSellers = [...productsById.values()]
      .filter((product) => product.quantitySold > 0)
      .sort((left, right) =>
        right.quantitySold - left.quantitySold || left.name.localeCompare(right.name),
      )
      .slice(0, 10);
    return Response.json({ bestSellers });
  } catch (error) {
    return errorResponse(error);
  }
}
