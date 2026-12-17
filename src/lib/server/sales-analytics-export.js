import ExcelJS from "exceljs";

function csvCell(value) {
  let text = value === null || value === undefined ? "" : String(value);
  if (typeof value === "string" && /^[\s]*[=+\-@]/.test(text)) text = `'${text}`;
  return `"${text.replaceAll("\"", "\"\"")}"`;
}

export function salesAnalyticsCsv(report) {
  const headers = [
    "record_type",
    "period",
    "revenue_bdt",
    "orders",
    "average_order_value_bdt",
    "gross_profit_bdt",
    "net_profit_bdt",
    "recorded_expenses_bdt",
    "quantity_sold",
    "category",
    "product",
    "cost_coverage_percent",
    "customer_count",
    "returning_customers",
    "repeat_rate_percent",
    "profit_complete",
    "projected_30_day_revenue_bdt",
  ];
  const rows = [{
    record_type: "summary",
    period: report.granularity,
    revenue_bdt: report.metrics.revenue,
    orders: report.metrics.orderCount,
    average_order_value_bdt: report.metrics.averageOrderValue,
    gross_profit_bdt: report.metrics.grossProfit,
    net_profit_bdt: report.metrics.netProfit,
    recorded_expenses_bdt: report.metrics.recordedExpenses,
    customer_count: report.metrics.uniqueCustomers,
    returning_customers: report.metrics.repeatCustomers,
    repeat_rate_percent: report.metrics.repeatCustomerRate,
    profit_complete: report.metrics.profitComplete,
    cost_coverage_percent: report.metrics.costCoveragePercent,
    projected_30_day_revenue_bdt: report.forecast.projectedRevenue30Days,
  }];
  for (const bucket of report.buckets) {
    rows.push({
      record_type: "sales_period",
      period: bucket.key,
      revenue_bdt: bucket.revenue,
      orders: bucket.orderCount,
    });
  }
  for (const product of report.performance.products) {
    rows.push({
      record_type: "product",
      revenue_bdt: product.revenue,
      gross_profit_bdt: product.grossProfit,
      quantity_sold: product.quantitySold,
      category: product.category,
      product: product.name,
      cost_coverage_percent: product.costCoveragePercent,
    });
  }
  for (const category of report.performance.categories) {
    rows.push({
      record_type: "category",
      revenue_bdt: category.revenue,
      gross_profit_bdt: category.grossProfit,
      quantity_sold: category.quantitySold,
      category: category.name,
      cost_coverage_percent: category.costCoveragePercent,
    });
  }
  for (const expense of report.expenses) {
    rows.push({
      record_type: "expense",
      period: expense.expenseDate,
      recorded_expenses_bdt: expense.amount,
      category: expense.category,
      product: expense.description,
    });
  }
  return [
    headers.map(csvCell).join(","),
    ...rows.map((row) => headers.map((header) => csvCell(row[header])).join(",")),
  ].join("\r\n");
}

function addTable(workbook, name, columns, rows) {
  const sheet = workbook.addWorksheet(name);
  sheet.columns = columns;
  sheet.addRows(rows);
  sheet.getRow(1).font = { bold: true, color: { argb: "FFFFFFFF" } };
  sheet.getRow(1).fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF526E45" } };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  sheet.autoFilter = { from: "A1", to: `${String.fromCharCode(64 + columns.length)}1` };
  return sheet;
}

export async function salesAnalyticsXlsx(report) {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Apnology";
  workbook.created = new Date();

  addTable(workbook, "Summary", [
    { header: "Metric", key: "metric", width: 52 },
    { header: "Value", key: "value", width: 24 },
  ], [
    { metric: "Granularity", value: report.granularity },
    { metric: "Time zone", value: report.timeZone },
    { metric: "Report range", value: `${report.range.start} to ${report.range.end}` },
    { metric: "Revenue (BDT; excludes delivery and cancelled orders)", value: report.metrics.revenue },
    { metric: "Orders", value: report.metrics.orderCount },
    { metric: "Average order value (BDT)", value: report.metrics.averageOrderValue },
    { metric: "Unique customers", value: report.metrics.uniqueCustomers },
    { metric: "Returning customers", value: report.metrics.repeatCustomers },
    { metric: "Returning customer rate (%)", value: report.metrics.repeatCustomerRate },
    { metric: "Gross profit (BDT; costed order lines only)", value: report.metrics.grossProfit },
    { metric: "Net profit (BDT; after recorded expenses, costed lines only)", value: report.metrics.netProfit },
    { metric: "Cost coverage (%)", value: report.metrics.costCoveragePercent },
    { metric: "Profit complete", value: report.metrics.profitComplete ? "Yes" : "No; older/un-costed lines excluded" },
    { metric: "Recorded expenses (BDT)", value: report.metrics.recordedExpenses },
    { metric: "Revenue change vs prior period (%)", value: report.comparison.revenueChangePercent },
    { metric: "Previous-period revenue (BDT)", value: report.comparison.revenue },
    { metric: "Order change vs prior period (%)", value: report.comparison.orderChangePercent },
    { metric: "Forecast method", value: report.forecast.method },
    { metric: "Projected revenue (next 30 days, BDT)", value: report.forecast.projectedRevenue30Days },
  ]);
  addTable(workbook, "Sales Trend", [
    { header: "Period", key: "key", width: 18 },
    { header: "Revenue (BDT)", key: "revenue", width: 18 },
    { header: "Orders", key: "orderCount", width: 14 },
  ], report.buckets);
  addTable(workbook, "Products", [
    { header: "Product", key: "name", width: 32 },
    { header: "Category", key: "category", width: 24 },
    { header: "Quantity sold", key: "quantitySold", width: 16 },
    { header: "Revenue (BDT)", key: "revenue", width: 18 },
    { header: "Gross profit (BDT)", key: "grossProfit", width: 20 },
    { header: "Cost coverage (%)", key: "costCoveragePercent", width: 18 },
  ], report.performance.products);
  addTable(workbook, "Categories", [
    { header: "Category", key: "name", width: 28 },
    { header: "Quantity sold", key: "quantitySold", width: 16 },
    { header: "Revenue (BDT)", key: "revenue", width: 18 },
    { header: "Gross profit (BDT)", key: "grossProfit", width: 20 },
    { header: "Cost coverage (%)", key: "costCoveragePercent", width: 18 },
  ], report.performance.categories);
  addTable(workbook, "Expenses", [
    { header: "Date", key: "expenseDate", width: 16 },
    { header: "Category", key: "category", width: 24 },
    { header: "Description", key: "description", width: 40 },
    { header: "Amount (BDT)", key: "amount", width: 18 },
  ], report.expenses);
  return workbook.xlsx.writeBuffer();
}
