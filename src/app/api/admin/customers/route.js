import { getAdminAuth, getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";

export const runtime = "nodejs";
const PAGE_SIZE = 50;

export async function GET(request) {
  try {
    await requireStaff(request);
    const url = new URL(request.url);
    const cursor = url.searchParams.get("cursor");
    if (cursor && cursor.length > 4096) {
      throw new ApiError(400, "invalid_customer_cursor", "Customer pagination cursor is invalid.");
    }

    const authPage = await getAdminAuth().listUsers(PAGE_SIZE, cursor || undefined);
    const customerUsers = authPage.users.filter((authUser) =>
      !["admin", "super_admin"].includes(authUser.customClaims?.role),
    );
    const db = getAdminDb();
    const profiles = customerUsers.length
      ? await db.getAll(...customerUsers.map((authUser) => db.collection("users").doc(authUser.uid)))
      : [];
    const profilesByUid = new Map(profiles.map((profile) => [
      profile.id,
      profile.exists ? profile.data() : {},
    ]));

    return Response.json({
      customers: customerUsers.map((authUser) => {
        const profile = profilesByUid.get(authUser.uid) || {};
        return {
          id: authUser.uid,
          name: authUser.displayName || profile.name || "Unnamed customer",
          email: authUser.email || "",
          phone: authUser.phoneNumber || profile.phone || "",
          emailVerified: authUser.emailVerified,
          disabled: authUser.disabled,
          createdAt: authUser.metadata.creationTime || null,
          lastSignInAt: authUser.metadata.lastSignInTime || null,
        };
      }),
      nextCursor: authPage.nextPageToken || null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
