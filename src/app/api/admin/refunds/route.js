import { getAdminDb } from "@/lib/firebase/admin";
import { errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    await requireStaff(request);
    const db = getAdminDb();
    const snapshot = await db.collection("refunds")
      .orderBy("createdAt", "desc")
      .limit(200)
      .get();
    const orderRefs = snapshot.docs.map((document) => db.collection("orders").doc(document.get("orderId")));
    const orders = orderRefs.length ? await db.getAll(...orderRefs) : [];
    const ordersById = new Map(orders.map((order) => [order.id, order]));

    return Response.json({
      refunds: snapshot.docs.map((document) => {
        const refund = document.data();
        const order = ordersById.get(refund.orderId);
        return {
          id: document.id,
          orderId: refund.orderId,
          amount: refund.amount,
          currency: refund.currency || "BDT",
          status: refund.status,
          method: refund.method || "",
          reference: refund.reference || "",
          customerName: order?.exists ? order.get("customer.name") || "Customer" : "Deleted customer",
          phone: order?.exists ? order.get("customer.phone") || "" : "",
          createdAt: refund.createdAt?.toDate?.().toISOString() || null,
          paidAt: refund.paidAt?.toDate?.().toISOString() || null,
        };
      }),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
