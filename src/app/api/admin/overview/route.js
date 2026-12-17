import { AggregateField } from "firebase-admin/firestore";
import { getAdminDb, Timestamp } from "@/lib/firebase/admin";
import { errorResponse } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { fetchSalesAnalytics } from "@/lib/server/sales-analytics-data";

export const runtime = "nodejs";

const MONTH_COUNT = 6;
const LOW_STOCK_THRESHOLD = 5;

function monthStart(date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

function serializeTimestamp(value) {
  return value?.toDate?.().toISOString() || null;
}

function activityLabel(action, entity) {
  const actionLabels = {
    created: "created",
    updated: "updated",
    confirmed: "confirmed",
    processing: "moved to processing",
    shipped: "shipped",
    delivered: "delivered",
    cancelled: "cancelled",
  };
  const [type, event] = (action || "").split(".");
  const subject = type === "settings" ? "Delivery settings"
    : entity === "operating_expense" ? "Operating expense"
      : (entity || type || "Store item");
  return `${subject.charAt(0).toUpperCase()}${subject.slice(1)} ${actionLabels[event] || event || "updated"}`;
}

export async function GET(request) {
  try {
    await requireStaff(request);
    const db = getAdminDb();
    const orders = db.collection("orders");
    const cancelledOrders = orders.where("status", "==", "cancelled");
    const lowStockProducts = db
      .collection("products")
      .where("stock", "<=", LOW_STOCK_THRESHOLD);
    const currentMonth = monthStart(new Date());
    const trendStart = new Date(Date.UTC(
      currentMonth.getUTCFullYear(),
      currentMonth.getUTCMonth() - MONTH_COUNT + 1,
      1,
    ));

    const [
      orderTotalsSnapshot,
      cancelledOrdersSnapshot,
      pendingOrdersSnapshot,
      lowStockCountSnapshot,
      lowStockSnapshot,
      trendSnapshot,
      transactionsSnapshot,
      activitySnapshot,
      profitabilitySnapshot,
    ] = await Promise.all([
      Promise.all([
        orders.count().get(),
        orders.aggregate({ subtotal: AggregateField.sum("subtotal") }).get(),
        orders.aggregate({ total: AggregateField.sum("total") }).get(),
      ]),
      cancelledOrders.select("subtotal", "total").get(),
      orders.where("status", "==", "pending").count().get(),
      lowStockProducts.count().get(),
      lowStockProducts.orderBy("stock").limit(5).get(),
      orders
        .where("createdAt", ">=", Timestamp.fromDate(trendStart))
        .select("createdAt", "subtotal", "status")
        .get(),
      orders
        .orderBy("createdAt", "desc")
        .select("createdAt", "total", "status", "customer.name")
        .limit(8)
        .get(),
      db.collection("audit_logs")
        .orderBy("timestamp", "desc")
        .limit(8)
        .get(),
      fetchSalesAnalytics(db, "month"),
    ]);

    const [orderCountSnapshot, subtotalSnapshot, totalSnapshot] = orderTotalsSnapshot;
    const cancelledSubtotal = cancelledOrdersSnapshot.docs.reduce(
      (sum, snapshot) => sum + (Number.isSafeInteger(snapshot.get("subtotal")) ? snapshot.get("subtotal") : 0),
      0,
    );
    const cancelledTotal = cancelledOrdersSnapshot.docs.reduce(
      (sum, snapshot) => sum + (Number.isSafeInteger(snapshot.get("total")) ? snapshot.get("total") : 0),
      0,
    );
    const completedOrderCount = Math.max(0, orderCountSnapshot.data().count - cancelledOrdersSnapshot.size);
    const revenue = Math.max(0, subtotalSnapshot.data().subtotal - cancelledSubtotal);
    const orderValue = Math.max(0, totalSnapshot.data().total - cancelledTotal);
    const trends = Array.from({ length: MONTH_COUNT }, (_, index) => {
      const start = new Date(Date.UTC(
        trendStart.getUTCFullYear(),
        trendStart.getUTCMonth() + index,
        1,
      ));
      return {
        month: start.toISOString().slice(0, 7),
        revenue: 0,
        orders: 0,
      };
    });
    const trendByMonth = new Map(trends.map((trend) => [trend.month, trend]));

    for (const snapshot of trendSnapshot.docs) {
      const data = snapshot.data();
      if (data.status === "cancelled" || !data.createdAt?.toDate) continue;
      const month = data.createdAt.toDate().toISOString().slice(0, 7);
      const trend = trendByMonth.get(month);
      if (!trend) continue;
      trend.revenue += Number.isSafeInteger(data.subtotal) ? data.subtotal : 0;
      trend.orders += 1;
    }

    const transactions = transactionsSnapshot.docs.map((snapshot) => ({
      id: snapshot.id,
      customerName: snapshot.get("customer.name") || "Guest customer",
      total: snapshot.get("total") || 0,
      status: snapshot.get("status") || "pending",
      createdAt: serializeTimestamp(snapshot.get("createdAt")),
    }));
    const activities = [
      ...transactionsSnapshot.docs.map((snapshot) => ({
        id: `order-${snapshot.id}`,
        label: "New order placed",
        detail: `${snapshot.id} · ${snapshot.get("customer.name") || "Guest customer"}`,
        timestamp: serializeTimestamp(snapshot.get("createdAt")),
      })),
      ...activitySnapshot.docs.map((snapshot) => {
        const data = snapshot.data();
        return {
          id: snapshot.id,
          label: activityLabel(data.action, data.entity),
          detail: data.entityId || "",
          timestamp: serializeTimestamp(data.timestamp),
        };
      }),
    ]
      .filter((activity) => activity.timestamp)
      .sort((left, right) => new Date(right.timestamp) - new Date(left.timestamp))
      .slice(0, 8);

    return Response.json({
      metrics: {
        revenue,
        grossProfit: profitabilitySnapshot.metrics.grossProfit,
        netProfit: profitabilitySnapshot.metrics.netProfit,
        profitCostCoverage: profitabilitySnapshot.metrics.costCoveragePercent,
        profitComplete: profitabilitySnapshot.metrics.profitComplete,
        totalOrders: orderCountSnapshot.data().count,
        pendingOrders: pendingOrdersSnapshot.data().count,
        averageOrderValue: completedOrderCount
          ? Math.round(orderValue / completedOrderCount)
          : 0,
        conversionRate: null,
      },
      trends,
      transactions,
      activities,
      alerts: {
        pendingOrders: pendingOrdersSnapshot.data().count,
        lowStockCount: lowStockCountSnapshot.data().count,
        lowStockProducts: lowStockSnapshot.docs.map((snapshot) => ({
          id: snapshot.id,
          name: snapshot.get("name") || "Unnamed product",
          stock: snapshot.get("stock"),
        })),
      },
    });
  } catch (error) {
    return errorResponse(error);
  }
}
