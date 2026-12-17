import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { cancelOrderInTransaction, serializeOrder } from "@/lib/server/orders";

export const runtime = "nodejs";

const NEXT_STATUSES = {
  pending: ["confirmed"],
  confirmed: ["processing"],
  processing: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};

export async function PATCH(request, { params }) {
  try {
    const user = await requireStaff(request);
    const { orderId } = await params;
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(orderId)) {
      throw new ApiError(400, "invalid_order_id", "Order reference is invalid.");
    }
    const { status } = await readJson(request);
    const db = getAdminDb();
    const orderRef = db.collection("orders").doc(orderId);

    if (status === "cancelled") {
      await db.runTransaction((transaction) =>
        cancelOrderInTransaction({
          db,
          transaction,
          orderRef,
          actorUid: user.uid,
        }),
      );
      return Response.json({ order: serializeOrder(await orderRef.get()) });
    }

    if (!["confirmed", "processing", "shipped", "delivered"].includes(status)) {
      throw new ApiError(400, "invalid_order_status", "Order status is invalid.");
    }

    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(orderRef);
      if (!snapshot.exists) {
        throw new ApiError(404, "order_not_found", "Order not found.");
      }
      const previousStatus = snapshot.get("status");
      if (!NEXT_STATUSES[previousStatus]?.includes(status)) {
        throw new ApiError(409, "invalid_status_transition", "This order cannot move to that status.");
      }
      const now = FieldValue.serverTimestamp();
      transaction.update(orderRef, {
        status,
        updatedAt: now,
        statusHistory: FieldValue.arrayUnion({
          status,
          actorUid: user.uid,
          at: new Date(),
        }),
      });
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: `order.${status}`,
        entity: "order",
        entityId: orderId,
        timestamp: now,
      });
    });

    return Response.json({ order: serializeOrder(await orderRef.get()) });
  } catch (error) {
    return errorResponse(error);
  }
}
