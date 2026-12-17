import { FieldValue, getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireUser } from "@/lib/server/auth";
import {
  getReturnEligibility,
  validateReturnRequest,
} from "@/lib/server/returns";

export const runtime = "nodejs";

export async function POST(request, { params }) {
  try {
    const user = await requireUser(request);
    const { orderId } = await params;
    if (!/^[A-Za-z0-9_-]{1,160}$/.test(orderId)) {
      throw new ApiError(400, "invalid_order_id", "Order reference is invalid.");
    }
    const input = validateReturnRequest(await readJson(request));
    const db = getAdminDb();
    const orderRef = db.collection("orders").doc(orderId);
    const returnRef = db.collection("return_requests").doc(orderId);

    const result = await db.runTransaction(async (transaction) => {
      const [orderSnapshot, existingRequest] = await transaction.getAll(orderRef, returnRef);
      if (!orderSnapshot.exists || orderSnapshot.get("userId") !== user.uid) {
        throw new ApiError(404, "order_not_found", "Order not found.");
      }
      if (existingRequest.exists) {
        throw new ApiError(409, "return_already_requested", "A return request already exists for this order.");
      }
      const order = orderSnapshot.data();
      const eligibility = getReturnEligibility(order);
      if (order.status !== "delivered") {
        throw new ApiError(409, "return_order_not_delivered", "Only delivered orders can be returned.");
      }
      if (!eligibility.eligible) {
        throw new ApiError(409, "return_window_expired", "The 7-day return window has expired.");
      }
      if (!Number.isSafeInteger(order.subtotal) || order.subtotal < 0) {
        throw new ApiError(409, "invalid_order_total", "This order cannot be refunded because its item total is invalid.");
      }

      const now = FieldValue.serverTimestamp();
      transaction.create(returnRef, {
        orderId,
        userId: user.uid,
        reason: input.reason,
        details: input.details,
        status: "pending",
        refundAmount: order.subtotal,
        currency: order.currency || "BDT",
        requestedAt: now,
        updatedAt: now,
      });
      return { refundAmount: order.subtotal };
    });

    return Response.json({
      returnRequest: {
        id: orderId,
        status: "pending",
        refundAmount: result.refundAmount,
      },
    }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
