import { Timestamp } from "@/lib/firebase/admin";
import { buildSalesAnalytics, getAnalyticsWindow } from "@/lib/server/sales-analytics";

export async function fetchSalesAnalytics(db, granularity, now = new Date()) {
  const window = getAnalyticsWindow(granularity, now);
  const [ordersSnapshot, expensesSnapshot] = await Promise.all([
    db.collection("orders")
      .where("createdAt", ">=", Timestamp.fromDate(window.comparisonStart))
      .where("createdAt", "<", Timestamp.fromDate(now))
      .orderBy("createdAt")
      .select("createdAt", "status", "subtotal", "userId", "customer.phone", "items")
      .get(),
    db.collection("operating_expenses")
      .where("expenseDate", ">=", window.comparisonStartDate)
      .where("expenseDate", "<", window.throughDateExclusive)
      .orderBy("expenseDate")
      .get(),
  ]);
  return buildSalesAnalytics({
    granularity,
    now,
    orders: ordersSnapshot.docs.map((snapshot) => ({
      ...snapshot.data(),
      createdAt: snapshot.get("createdAt")?.toDate?.() || null,
    })),
    expenses: expensesSnapshot.docs.map((snapshot) => ({
      id: snapshot.id,
      ...snapshot.data(),
    })),
  });
}
