import { getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { fetchSalesAnalytics } from "@/lib/server/sales-analytics-data";
import { salesAnalyticsCsv, salesAnalyticsXlsx } from "@/lib/server/sales-analytics-export";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    await requireStaff(request);
    const url = new URL(request.url);
    const format = url.searchParams.get("format");
    const granularity = url.searchParams.get("granularity") || "month";
    if (!["csv", "xlsx"].includes(format)) {
      throw new ApiError(400, "invalid_export_format", "Choose CSV or Excel export.");
    }
    if (!["day", "week", "month", "year"].includes(granularity)) {
      throw new ApiError(400, "invalid_granularity", "Choose daily, weekly, monthly, or yearly analytics.");
    }
    const report = await fetchSalesAnalytics(getAdminDb(), granularity);
    const fileStem = `apnology-sales-${granularity}-${report.range.start}-to-${report.range.end}`;
    if (format === "csv") {
      return new Response(`\uFEFF${salesAnalyticsCsv(report)}`, {
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${fileStem}.csv"`,
          "Cache-Control": "no-store",
        },
      });
    }
    const file = await salesAnalyticsXlsx(report);
    return new Response(file, {
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="${fileStem}.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
