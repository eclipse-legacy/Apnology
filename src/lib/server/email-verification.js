import { ApiError } from "./api-error.js";

export function requireVerifiedEmail(claims) {
  if (typeof claims.email === "string" && claims.email && claims.email_verified !== true) {
    throw new ApiError(
      403,
      "email_not_verified",
      "Verify your email address before using account features.",
    );
  }
}
