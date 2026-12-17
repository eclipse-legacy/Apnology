import { FieldValue, getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { validateReturnDecision } from "@/lib/server/returns";

export const runtime = "nodejs";

export async function PATCH(request, { params }) {
  try {
    const user = await requireStaff(request);
    const { returnId } = await params;
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(returnId)) {
      throw new ApiError(400, "invalid_return_id", "Return request reference is invalid.");
    }
    const decision = validateReturnDecision(await readJson(request));
    const db = getAdminDb();
    const returnRef = db.collection("return_requests").doc(returnId);
    const orderRef = db.collection("orders").doc(returnId);
    const refundRef = db.collection("refunds").doc(returnId);

    const result = await db.runTransaction(async (transaction) => {
      const [requestSnapshot, orderSnapshot, refundSnapshot] = await transaction.getAll(
        returnRef,
        orderRef,
        refundRef,
      );
      if (!requestSnapshot.exists) {
        throw new ApiError(404, "return_request_not_found", "Return request not found.");
      }
      if (requestSnapshot.get("status") !== "pending") {
        throw new ApiError(409, "return_already_reviewed", "This return request has already been reviewed.");
      }
      if (!orderSnapshot.exists) {
        throw new ApiError(409, "return_order_not_found", "The order for this return request is unavailable.");
      }
      const now = FieldValue.serverTimestamp();
      const requestUpdate = {
        status: decision.status,
        reviewedBy: user.uid,
        reviewedAt: now,
        updatedAt: now,
        ...(decision.rejectionReason ? { rejectionReason: decision.rejectionReason } : {}),
      };
      let refundId = null;
      if (decision.status === "approved") {
        if (refundSnapshot.exists) {
          throw new ApiError(409, "refund_already_exists", "A refund record already exists for this return.");
        }
        const order = orderSnapshot.data();
        const refundAmount = Number.isSafeInteger(order.subtotal) ? order.subtotal : null;
        if (refundAmount === null || refundAmount < 0) {
          throw new ApiError(409, "invalid_order_total", "The order item total is not valid for a refund.");
        }
        refundId = returnId;
        transaction.create(refundRef, {
          orderId: returnId,
          returnRequestId: returnId,
          userId: requestSnapshot.get("userId"),
          amount: refundAmount,
          currency: order.currency || "BDT",
          status: refundAmount === 0 ? "not_required" : "pending",
          method: null,
          reference: "",
          createdAt: now,
          updatedAt: now,
        });
        requestUpdate.refundId = refundId;
        requestUpdate.refundAmount = refundAmount;
      }
      transaction.update(returnRef, requestUpdate);
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: `return.${decision.status}`,
        entity: "return_request",
        entityId: returnId,
        timestamp: now,
      });
      return { status: decision.status, refundId };
    });

    return Response.json({ returnRequest: { id: returnId, ...result } });
  } catch (error) {
    return errorResponse(error);
  }
}
