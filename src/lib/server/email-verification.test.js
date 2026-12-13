import assert from "node:assert/strict";
import test from "node:test";
import { requireVerifiedEmail } from "./email-verification.js";

test("email-authenticated accounts must verify their email", () => {
  assert.doesNotThrow(() => requireVerifiedEmail({ email: "verified@example.com", email_verified: true }));
  assert.throws(
    () => requireVerifiedEmail({ email: "pending@example.com", email_verified: false }),
    { code: "email_not_verified", status: 403 },
  );
  assert.doesNotThrow(() => requireVerifiedEmail({ uid: "phone-auth-user" }));
});
