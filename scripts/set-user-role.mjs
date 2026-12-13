import { FieldValue } from "firebase-admin/firestore";
import { getScriptAuth, getScriptDb } from "./firebase-admin.mjs";

const [uid, role] = process.argv.slice(2);
const allowedRoles = new Set(["customer", "admin", "super_admin"]);

if (!uid || !/^[A-Za-z0-9_-]{1,128}$/.test(uid) || !allowedRoles.has(role)) {
  console.error("Usage: npm run admin:set-role -- <firebase-uid> <customer|admin|super_admin>");
  process.exitCode = 1;
} else {
  try {
    const auth = getScriptAuth();
    const user = await auth.getUser(uid);
    await auth.setCustomUserClaims(uid, {
      ...user.customClaims,
      role,
      suspended: false,
    });
    try {
      await getScriptDb().collection("audit_logs").add({
        actorUid: process.env.ADMIN_ACTOR_UID || null,
        actorType: process.env.ADMIN_ACTOR_UID ? "super_admin" : "bootstrap_script",
        action: "user.role_assigned",
        entity: "user",
        entityId: uid,
        role,
        timestamp: FieldValue.serverTimestamp(),
      });
    } catch (error) {
      console.error("Role was changed but its audit record could not be written:", error.message);
      process.exitCode = 1;
    }
    console.log(`Role "${role}" assigned to Firebase user ${uid}.`);
    console.log("The user must sign in again to receive updated role claims.");
  } catch (error) {
    console.error("Could not update the user role:", error.message);
    process.exitCode = 1;
  }
}
