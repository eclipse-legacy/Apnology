import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireUser } from "@/lib/server/auth";
import { resolveShippingSettings } from "@/lib/server/store-settings";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    await requireUser(request, ["super_admin"]);
    const snapshot = await getAdminDb().collection("settings").doc("store").get();
    const settings = snapshot.exists ? snapshot.data() : {};
    return Response.json(resolveShippingSettings(settings));
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request) {
  try {
    const user = await requireUser(request, ["super_admin"]);
    const input = await readJson(request);
    const allowedKeys = ["insideDhakaFee", "outsideDhakaFee"];
    if (
      !input ||
      typeof input !== "object" ||
      Array.isArray(input) ||
      Object.keys(input).length === 0 ||
      Object.keys(input).some((key) => !allowedKeys.includes(key))
    ) {
      throw new ApiError(400, "invalid_input", "Store settings are invalid.");
    }

    const changes = {};
    for (const key of allowedKeys) {
      if (key in input) {
        const value = input[key];
        if (!Number.isSafeInteger(value) || value < 0 || value > 1_000_000) {
          throw new ApiError(400, "invalid_input", "Store settings are invalid.");
        }
        changes[key] = value;
      }
    }

    const db = getAdminDb();
    const now = FieldValue.serverTimestamp();
    await db.runTransaction(async (transaction) => {
      transaction.set(
        db.collection("settings").doc("store"),
        { ...changes, updatedAt: now },
        { merge: true },
      );
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: "settings.shipping_updated",
        entity: "settings",
        entityId: "store",
        timestamp: now,
      });
    });
    const savedSnapshot = await db.collection("settings").doc("store").get();
    return Response.json(resolveShippingSettings(savedSnapshot.data()));
  } catch (error) {
    return errorResponse(error);
  }
}
