import { getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse } from "@/lib/server/api-error";
import { requireUser } from "@/lib/server/auth";
import { cancelOrderInTransaction } from "@/lib/server/orders";

export const runtime = "nodejs";

export async function POST(request, { params }) {
  try {
    const user = await requireUser(request);
    const { orderId } = await params;
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(orderId)) {
      throw new ApiError(400, "invalid_order_id", "Order reference is invalid.");
    }
    const db = getAdminDb();
    const orderRef = db.collection("orders").doc(orderId);
    const order = await db.runTransaction((transaction) =>
      cancelOrderInTransaction({
        db,
        transaction,
        orderRef,
        actorUid: user.uid,
        customerUid: user.uid,
      }),
    );
    return Response.json({ order: { id: orderId, status: order.status } });
  } catch (error) {
    return errorResponse(error);
  }
}
