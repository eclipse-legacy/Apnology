import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { deleteCustomerAccount } from "@/lib/server/customer-deletion";

export const runtime = "nodejs";

export async function GET(request, { params }) {
  try {
    await requireStaff(request);
    const { customerId } = await params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(customerId)) {
      throw new ApiError(400, "invalid_customer_id", "Customer reference is invalid.");
    }

    let account;
    try {
      account = await getAdminAuth().getUser(customerId);
    } catch (error) {
      if (error?.code === "auth/user-not-found") {
        throw new ApiError(404, "customer_not_found", "Customer not found.");
      }
      throw error;
    }
    if (["admin", "super_admin"].includes(account.customClaims?.role)) {
      throw new ApiError(404, "customer_not_found", "Customer not found.");
    }

    const db = getAdminDb();
    const [profileSnapshot, orderSnapshot] = await Promise.all([
      db.collection("users").doc(customerId).get(),
      db.collection("orders")
        .where("userId", "==", customerId)
        .orderBy("createdAt", "desc")
        .limit(25)
        .get(),
    ]);
    const profile = profileSnapshot.exists ? profileSnapshot.data() : {};

    return Response.json({
      customer: {
        id: account.uid,
        name: account.displayName || profile.name || "Unnamed customer",
        email: account.email || "",
        phone: account.phoneNumber || profile.phone || "",
        emailVerified: account.emailVerified,
        disabled: account.disabled,
        createdAt: account.metadata.creationTime || null,
        lastSignInAt: account.metadata.lastSignInTime || null,
        addresses: Array.isArray(profile.addresses)
          ? profile.addresses.map(({ label, address, isDefault }) => ({ label, address, isDefault }))
          : [],
      },
      orders: orderSnapshot.docs.map((snapshot) => {
        const order = snapshot.data();
        return {
          id: snapshot.id,
          status: order.status || "pending",
          createdAt: order.createdAt?.toDate?.().toISOString() || null,
          total: Number.isSafeInteger(order.total) ? order.total : 0,
          itemNames: (Array.isArray(order.items) ? order.items : []).map((item) => ({
            name: item.name || "Product",
            variantName: item.variantName || "",
            quantity: item.quantity,
          })),
        };
      }),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request, { params }) {
  try {
    await requireStaff(request);
    const { customerId } = await params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(customerId)) {
      throw new ApiError(400, "invalid_customer_id", "Customer reference is invalid.");
    }

    let account = null;
    try {
      account = await getAdminAuth().getUser(customerId);
    } catch (error) {
      if (error?.code !== "auth/user-not-found") throw error;
    }
    if (account && ["admin", "super_admin"].includes(account.customClaims?.role)) {
      throw new ApiError(404, "customer_not_found", "Customer not found.");
    }

    await deleteCustomerAccount(customerId);
    return Response.json({ deleted: true });
  } catch (error) {
    return errorResponse(error);
  }
}
