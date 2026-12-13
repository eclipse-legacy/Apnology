import { getAdminDb } from "@/lib/firebase/admin";
import { errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { serializeOrder } from "@/lib/server/orders";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    await requireStaff(request);
    const snapshot = await getAdminDb()
      .collection("orders")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();
    return Response.json({ orders: snapshot.docs.map(serializeOrder) });
  } catch (error) {
    return errorResponse(error);
  }
}
