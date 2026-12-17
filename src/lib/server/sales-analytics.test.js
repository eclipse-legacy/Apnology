import assert from "node:assert/strict";
import test from "node:test";
import ExcelJS from "exceljs";
import { buildSalesAnalytics, getAnalyticsWindow } from "./sales-analytics.js";
import { salesAnalyticsCsv, salesAnalyticsXlsx } from "./sales-analytics-export.js";
import { serializeCustomerOrderItems } from "./order-serialization.js";
import { validateExpenseInput } from "./operating-expenses.js";

const now = new Date("2026-03-20T06:00:00.000Z");

function order({ id, createdAt, subtotal, status = "delivered", userId = "", phone = "", items = [] }) {
  return {
    id,
    createdAt: new Date(createdAt),
    subtotal,
    status,
    userId,
    customer: { phone },
    items,
  };
}

test("analytics windows use Dhaka dates and include the current reporting bucket", () => {
  const daily = getAnalyticsWindow("day", now);
  const weekly = getAnalyticsWindow("week", now);
  const monthly = getAnalyticsWindow("month", now);
  const yearly = getAnalyticsWindow("year", now);
  assert.equal(daily.startDate, "2026-02-19");
  assert.equal(daily.bucketStarts.length, 30);
  assert.equal(now.getTime() - daily.currentStart.getTime(), daily.currentStart.getTime() - daily.comparisonStart.getTime());
  assert.equal(weekly.bucketStarts.length, 12);
  assert.equal(monthly.bucketStarts.length, 12);
  assert.equal(yearly.bucketStarts.length, 5);
  assert.equal(yearly.startDate, "2022-01-01");
  assert.throws(() => getAnalyticsWindow("quarter", now), /Unsupported/);
});

test("analytics excludes cancelled sales and compares equal-length periods", () => {
  const report = buildSalesAnalytics({
    granularity: "day",
    now,
    orders: [
      order({ id: "today", createdAt: "2026-03-20T05:00:00Z", subtotal: 1200 }),
      order({ id: "yesterday", createdAt: "2026-03-19T10:00:00Z", subtotal: 800 }),
      order({ id: "cancelled", createdAt: "2026-03-19T11:00:00Z", subtotal: 900, status: "cancelled" }),
      order({ id: "previous", createdAt: "2026-02-10T08:00:00Z", subtotal: 500 }),
    ],
    expenses: [],
  });
  assert.equal(report.metrics.revenue, 2000);
  assert.equal(report.metrics.orderCount, 2);
  assert.equal(report.comparison.revenue, 500);
  assert.equal(report.comparison.revenueChangePercent, 300);
  assert.equal(report.buckets.find((bucket) => bucket.key === "2026-03-20").revenue, 1200);
});

test("analytics reports incomplete profit honestly and computes profit when costs exist", () => {
  const complete = order({
    id: "complete",
    createdAt: "2026-03-20T05:00:00Z",
    subtotal: 1000,
    userId: "customer-1",
    items: [
      { productId: "lamp", name: "Lamp", category: "Home", quantity: 2, lineTotal: 1000, costPrice: 300 },
    ],
  });
  const incomplete = order({
    id: "incomplete",
    createdAt: "2026-03-19T05:00:00Z",
    subtotal: 500,
    userId: "customer-1",
    items: [
      { productId: "tray", name: "Tray", category: "Home", quantity: 1, lineTotal: 500, costPrice: null },
    ],
  });
  const report = buildSalesAnalytics({
    granularity: "month",
    now,
    orders: [complete, incomplete],
    expenses: [{ id: "rent", expenseDate: "2026-03-18", category: "Rent", amount: 100 }],
  });
  assert.equal(report.metrics.revenue, 1500);
  assert.equal(report.metrics.grossProfit, 400);
  assert.equal(report.metrics.netProfit, 300);
  assert.equal(report.metrics.profitComplete, false);
  assert.equal(report.metrics.costCoveragePercent, 67);
  assert.equal(report.metrics.recordedExpenses, 100);
  assert.equal(report.metrics.uniqueCustomers, 1);
  assert.equal(report.metrics.repeatCustomers, 1);
  assert.equal(report.performance.categories[0].grossProfit, 400);
  assert.equal(report.performance.categories[0].costCoveragePercent, 67);

  const costedReport = buildSalesAnalytics({
    granularity: "month",
    now,
    orders: [complete],
    expenses: [{ id: "rent", expenseDate: "2026-03-18", category: "Rent", amount: 100 }],
  });
  assert.equal(costedReport.metrics.grossProfit, 400);
  assert.equal(costedReport.metrics.netProfit, 300);
  assert.equal(costedReport.metrics.profitComplete, true);
  assert.equal(costedReport.performance.products[0].grossProfit, 400);
});

test("forecast uses 90 days of non-cancelled product revenue", () => {
  const report = buildSalesAnalytics({
    granularity: "week",
    now,
    orders: [
      order({ id: "recent", createdAt: "2026-03-19T09:00:00Z", subtotal: 900 }),
      order({ id: "cancelled", createdAt: "2026-03-18T09:00:00Z", subtotal: 900, status: "cancelled" }),
      order({ id: "old", createdAt: "2025-12-01T09:00:00Z", subtotal: 900 }),
    ],
    expenses: [],
  });
  assert.equal(report.forecast.basisRevenue, 900);
  assert.equal(report.forecast.averageDailyRevenue, 10);
  assert.equal(report.forecast.projectedRevenue30Days, 300);
});

test("expense validation normalizes input and rejects invalid or future dates", () => {
  const expense = validateExpenseInput({
    amount: 1200,
    category: "  Utilities ",
    description: " Electricity ",
    expenseDate: "2026-03-20",
  }, now);
  assert.deepEqual(expense, {
    amount: 1200,
    category: "Utilities",
    description: "Electricity",
    expenseDate: "2026-03-20",
  });
  assert.throws(
    () => validateExpenseInput({
      amount: 1200,
      category: "Utilities",
      description: "",
      expenseDate: "2026-02-30",
    }, now),
    { code: "invalid_expense" },
  );
  assert.throws(
    () => validateExpenseInput({
      amount: 1200,
      category: "Utilities",
      description: "",
      expenseDate: "2026-03-21",
    }, now),
    { code: "invalid_expense" },
  );
});

test("analytics exports contain summary, sales, performance, and expenses", async () => {
  const report = buildSalesAnalytics({
    granularity: "month",
    now,
    orders: [order({
      id: "export-order",
      createdAt: "2026-03-19T10:00:00Z",
      subtotal: 1000,
      items: [{
        productId: "mug",
        name: "Mug, handmade",
        category: "Home",
        quantity: 2,
        lineTotal: 1000,
        costPrice: 300,
      }],
    })],
    expenses: [{
      id: "expense",
      expenseDate: "2026-03-18",
      category: "Utilities",
      description: "Electricity",
      amount: 100,
    }],
  });
  const csv = salesAnalyticsCsv(report);
  assert.match(csv, /"record_type","period","revenue_bdt"/);
  assert.match(csv, /"product".*"Mug, handmade"/);
  assert.match(csv, /"expense","2026-03-18"/);

  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(await salesAnalyticsXlsx(report));
  assert.deepEqual(workbook.worksheets.map((sheet) => sheet.name), [
    "Summary",
    "Sales Trend",
    "Products",
    "Categories",
    "Expenses",
  ]);
  assert.equal(workbook.getWorksheet("Products").getCell("A2").value, "Mug, handmade");
  assert.equal(workbook.getWorksheet("Expenses").getCell("B2").value, "Utilities");

  report.performance.products[0].name = "=HYPERLINK(\"https://example.com\")";
  assert.match(salesAnalyticsCsv(report), /"'=HYPERLINK/);
});

test("customer order serialization never reveals saved unit costs", () => {
  const items = serializeCustomerOrderItems([{
    productId: "lamp",
    name: "Lamp",
    quantity: 1,
    price: 1000,
    costPrice: 300,
  }]);
  assert.deepEqual(items, [{
    productId: "lamp",
    name: "Lamp",
    quantity: 1,
    price: 1000,
  }]);
});
