import { getAdminDb } from "@/lib/firebase/admin";
import { errorResponse } from "@/lib/server/api-error";
import { resolveShippingSettings } from "@/lib/server/store-settings";

export const runtime = "nodejs";

export async function GET() {
  try {
    const snapshot = await getAdminDb().collection("settings").doc("store").get();
    const settings = snapshot.exists ? snapshot.data() : {};
    return Response.json(resolveShippingSettings(settings), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
