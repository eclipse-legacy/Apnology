import { getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { serializeOrder } from "@/lib/server/orders";

export const runtime = "nodejs";
const PAGE_SIZE = 50;

export async function GET(request) {
  try {
    await requireStaff(request);
    const url = new URL(request.url);
    const cursor = url.searchParams.get("cursor");
    if (cursor && !/^[A-Za-z0-9_-]{1,160}$/.test(cursor)) {
      throw new ApiError(400, "invalid_order_cursor", "Order pagination cursor is invalid.");
    }

    const db = getAdminDb();
    let query = db.collection("orders").orderBy("createdAt", "desc");
    if (cursor) {
      const cursorSnapshot = await db.collection("orders").doc(cursor).get();
      if (!cursorSnapshot.exists) {
        throw new ApiError(400, "invalid_order_cursor", "Order pagination cursor is no longer available.");
      }
      query = query.startAfter(cursorSnapshot);
    }

    const snapshot = await query.limit(PAGE_SIZE + 1).get();
    const hasMore = snapshot.docs.length > PAGE_SIZE;
    const page = snapshot.docs.slice(0, PAGE_SIZE);
    return Response.json({
      orders: page.map(serializeOrder),
      nextCursor: hasMore ? page.at(-1).id : null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
