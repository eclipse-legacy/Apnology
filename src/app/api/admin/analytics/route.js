import { getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { fetchSalesAnalytics } from "@/lib/server/sales-analytics-data";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    await requireStaff(request);
    const url = new URL(request.url);
    const granularity = url.searchParams.get("granularity") || "month";
    if (!["day", "week", "month", "year"].includes(granularity)) {
      throw new ApiError(400, "invalid_granularity", "Choose daily, weekly, monthly, or yearly analytics.");
    }

    const db = getAdminDb();
    return Response.json(await fetchSalesAnalytics(db, granularity), {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
