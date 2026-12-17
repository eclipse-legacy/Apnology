import { FieldValue, getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { validateRefundPayout } from "@/lib/server/returns";

export const runtime = "nodejs";

export async function PATCH(request, { params }) {
  try {
    const user = await requireStaff(request);
    const { refundId } = await params;
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(refundId)) {
      throw new ApiError(400, "invalid_refund_id", "Refund reference is invalid.");
    }
    const payout = validateRefundPayout(await readJson(request));
    const db = getAdminDb();
    const refundRef = db.collection("refunds").doc(refundId);
    const orderRef = db.collection("orders").doc(refundId);

    await db.runTransaction(async (transaction) => {
      const [refundSnapshot, orderSnapshot] = await transaction.getAll(refundRef, orderRef);
      if (!refundSnapshot.exists) {
        throw new ApiError(404, "refund_not_found", "Refund not found.");
      }
      if (refundSnapshot.get("status") !== "pending") {
        throw new ApiError(409, "refund_not_pending", "This refund is not awaiting payout.");
      }
      if (!orderSnapshot.exists) {
        throw new ApiError(409, "refund_order_not_found", "The order for this refund is unavailable.");
      }
      const now = FieldValue.serverTimestamp();
      transaction.update(refundRef, {
        status: "paid",
        method: payout.method,
        reference: payout.reference,
        paidBy: user.uid,
        paidAt: now,
        updatedAt: now,
      });
      transaction.update(orderRef, {
        refundStatus: "paid",
        updatedAt: now,
      });
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: "refund.paid",
        entity: "refund",
        entityId: refundId,
        timestamp: now,
      });
    });

    return Response.json({ refund: { id: refundId, status: "paid", ...payout } });
  } catch (error) {
    return errorResponse(error);
  }
}
