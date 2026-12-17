import { getAdminDb } from "@/lib/firebase/admin";
import { errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    await requireStaff(request);
    const db = getAdminDb();
    const snapshot = await db.collection("return_requests")
      .orderBy("requestedAt", "desc")
      .limit(200)
      .get();
    const orderRefs = snapshot.docs.map((document) => db.collection("orders").doc(document.get("orderId")));
    const orders = orderRefs.length ? await db.getAll(...orderRefs) : [];
    const ordersById = new Map(orders.map((order) => [order.id, order]));

    return Response.json({
      returnRequests: snapshot.docs.map((document) => {
        const requestData = document.data();
        const order = ordersById.get(requestData.orderId);
        const orderData = order?.exists ? order.data() : {};
        return {
          id: document.id,
          orderId: requestData.orderId,
          userId: requestData.userId,
          customerName: orderData.customer?.name || "Customer",
          phone: orderData.customer?.phone || "",
          orderStatus: orderData.status || "order unavailable",
          items: (Array.isArray(orderData.items) ? orderData.items : []).map((item) => ({
            name: item.name || "Product",
            variantName: item.variantName || "",
            quantity: item.quantity,
          })),
          reason: requestData.reason,
          details: requestData.details,
          status: requestData.status,
          refundAmount: requestData.refundAmount,
          rejectionReason: requestData.rejectionReason || "",
          refundId: requestData.refundId || null,
          requestedAt: requestData.requestedAt?.toDate?.().toISOString() || null,
          reviewedAt: requestData.reviewedAt?.toDate?.().toISOString() || null,
        };
      }),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
