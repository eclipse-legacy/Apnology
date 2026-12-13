import { getAdminAuth } from "@/lib/firebase/admin";
import { ApiError } from "@/lib/server/api-error";
import { requireVerifiedEmail } from "@/lib/server/email-verification";

const VALID_ROLES = new Set(["customer", "admin", "super_admin"]);

export async function requireUser(request, allowedRoles = ["customer"]) {
  const authorization = request.headers.get("authorization") || "";
  const match = authorization.match(/^Bearer ([^\s]+)$/);
  if (!match) {
    throw new ApiError(401, "authentication_required", "Sign in to continue.");
  }

  const auth = getAdminAuth();
  let claims;
  try {
    claims = await auth.verifyIdToken(match[1], true);
  } catch (error) {
    if (
      typeof error?.code === "string" &&
      error.code.startsWith("auth/") &&
      !["auth/internal-error", "auth/insufficient-permission"].includes(error.code)
    ) {
      throw new ApiError(401, "invalid_session", "Your session has expired. Sign in again.");
    }
    console.error("Firebase ID token verification failed", error);
    throw new ApiError(
      503,
      "authentication_unavailable",
      "Authentication is temporarily unavailable.",
    );
  }

  if (claims.suspended === true) {
    throw new ApiError(403, "account_suspended", "This account is suspended.");
  }
  requireVerifiedEmail(claims);

  const role = claims.role || "customer";
  if (!VALID_ROLES.has(role) || !allowedRoles.includes(role)) {
    throw new ApiError(403, "forbidden", "You do not have permission to do that.");
  }

  return { uid: claims.uid, role, claims };
}

export async function requireStaff(request) {
  return requireUser(request, ["admin", "super_admin"]);
}
