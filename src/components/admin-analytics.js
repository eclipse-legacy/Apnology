"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";

const currency = new Intl.NumberFormat("en-BD", {
  style: "currency",
  currency: "BDT",
  maximumFractionDigits: 0,
});
const compactNumber = new Intl.NumberFormat("en-BD", {
  notation: "compact",
  maximumFractionDigits: 1,
});
const periodLabels = {
  day: "Daily · last 30 days",
  week: "Weekly · last 12 weeks",
  month: "Monthly · last 12 months",
  year: "Yearly · last 5 years",
};

function dhakaToday() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

function formatPrice(value) {
  return currency.format(Number(value || 0));
}

function formatCompactPrice(value) {
  return `৳${compactNumber.format(Number(value || 0))}`;
}

function formatPeriod(value, granularity) {
  if (granularity === "year") return value;
  const date = new Date(`${value}T00:00:00Z`);
  return new Intl.DateTimeFormat("en-BD", granularity === "day"
    ? { day: "numeric", month: "short", timeZone: "UTC" }
    : { month: "short", day: "numeric", timeZone: "UTC" }).format(date);
}

function displayProfit(value) {
  return value === null ? "Incomplete" : formatPrice(value);
}

export default function AdminAnalytics({ user }) {
  const [granularity, setGranularity] = useState("month");
  const [report, setReport] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [savingExpense, setSavingExpense] = useState(false);
  const [exporting, setExporting] = useState("");
  const [editingExpenseId, setEditingExpenseId] = useState("");
  const [expenseForm, setExpenseForm] = useState({
    amount: "",
    category: "",
    description: "",
    expenseDate: dhakaToday(),
  });
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiRequest(`/api/admin/analytics?granularity=${granularity}`, {
      user,
      signal: controller.signal,
    })
      .then((result) => {
        setReport(result);
        setError("");
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [granularity, refreshKey, user]);

  function loadReport() {
    setError("");
    setLoading(true);
    setRefreshKey((current) => current + 1);
  }

  function resetExpenseForm() {
    setExpenseForm({
      amount: "",
      category: "",
      description: "",
      expenseDate: dhakaToday(),
    });
    setEditingExpenseId("");
  }

  async function saveExpense(event) {
    event.preventDefault();
    setSavingExpense(true);
    setError("");
    try {
      await apiRequest(
        editingExpenseId
          ? `/api/admin/expenses/${encodeURIComponent(editingExpenseId)}`
          : "/api/admin/expenses",
        {
          user,
          method: editingExpenseId ? "PATCH" : "POST",
          body: {
            ...expenseForm,
            amount: Number(expenseForm.amount),
          },
        },
      );
      resetExpenseForm();
      await loadReport();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSavingExpense(false);
    }
  }

  function editExpense(expense) {
    setEditingExpenseId(expense.id);
    setExpenseForm({
      amount: String(expense.amount),
      category: expense.category,
      description: expense.description || "",
      expenseDate: expense.expenseDate,
    });
  }

  async function deleteExpense(expense) {
    if (!window.confirm(`Delete the ${formatPrice(expense.amount)} ${expense.category} expense?`)) return;
    setError("");
    try {
      await apiRequest(`/api/admin/expenses/${encodeURIComponent(expense.id)}`, {
        user,
        method: "DELETE",
      });
      if (editingExpenseId === expense.id) resetExpenseForm();
      await loadReport();
    } catch (requestError) {
      setError(requestError.message);
    }
  }

  async function exportReport(format) {
    setExporting(format);
    setError("");
    try {
      const token = await user.getIdToken();
      const response = await fetch(
        `/api/admin/analytics/export?format=${format}&granularity=${granularity}`,
        { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" },
      );
      if (!response.ok) {
        const payload = await response.json().catch(() => null);
        throw new Error(payload?.error?.message || "The report could not be exported.");
      }
      const blob = await response.blob();
      const downloadUrl = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = downloadUrl;
      link.download = response.headers.get("content-disposition")
        ?.match(/filename="([^"]+)"/)?.[1] || `apnology-sales.${format}`;
      document.body.append(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 1000);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setExporting("");
    }
  }

  function printReport() {
    const cleanup = () => document.body.classList.remove("printing-analytics");
    document.body.classList.add("printing-analytics");
    window.addEventListener("afterprint", cleanup, { once: true });
    window.print();
  }

  if (loading && !report) return <p className="loading-message is-loading" role="status">Loading sales analytics…</p>;
  if (error && !report) return <div className="form-error admin-alert" role="alert">{error}</div>;
  if (!report) return null;

  const maxRevenue = Math.max(...report.buckets.map((bucket) => bucket.revenue), 1);
  const metrics = report.metrics;
  const cards = [
    { label: "Revenue", value: formatPrice(metrics.revenue), note: "Product sales; excludes delivery and cancelled orders" },
    { label: "Orders", value: metrics.orderCount.toLocaleString("en-BD"), note: "Non-cancelled orders in this range" },
    { label: "Average order value", value: formatPrice(metrics.averageOrderValue), note: "Based on product sales" },
    { label: "Gross profit", value: displayProfit(metrics.grossProfit), note: `Costed sales only · ${metrics.costCoveragePercent}% cost coverage`, partial: !metrics.profitComplete },
    { label: "Net profit", value: displayProfit(metrics.netProfit), note: `After recorded expenses · ${metrics.costCoveragePercent}% cost coverage`, partial: !metrics.profitComplete },
    { label: "Recorded expenses", value: formatPrice(metrics.recordedExpenses), note: "Manually entered expenses in this range" },
    { label: "Customers", value: metrics.uniqueCustomers.toLocaleString("en-BD"), note: `${metrics.repeatCustomers} returning · ${metrics.repeatCustomerRate}% repeat rate` },
    { label: "30-day forecast", value: formatPrice(report.forecast.projectedRevenue30Days), note: "90-day daily average projection" },
  ];

  return (
    <div className="admin-analytics" id="analytics-report">
      <div className="analytics-heading">
        <div>
          <p className="eyebrow">BUSINESS INTELLIGENCE</p>
          <h2>Sales &amp; analytics</h2>
          <p>{report.range.start} to {report.range.end} · {report.timeZone} · compares with {report.range.comparisonStart} to {report.range.comparisonEnd}</p>
        </div>
        <div className="analytics-actions">
          <button className="secondary-button" disabled={Boolean(exporting)} onClick={printReport} type="button">Print / Save PDF</button>
          <button className="secondary-button" disabled={Boolean(exporting)} onClick={() => exportReport("xlsx")} type="button">{exporting === "xlsx" ? "Preparing…" : "Export Excel"}</button>
          <button className="secondary-button" disabled={Boolean(exporting)} onClick={() => exportReport("csv")} type="button">{exporting === "csv" ? "Preparing…" : "Export CSV"}</button>
        </div>
      </div>

      <div className="analytics-toolbar">
        <label>Reporting period
          <select onChange={(event) => {
            setLoading(true);
            setGranularity(event.target.value);
          }} value={granularity}>
            {Object.entries(periodLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select>
        </label>
        <button className="secondary-button" disabled={loading} onClick={loadReport} type="button">{loading ? "Refreshing…" : "Refresh report"}</button>
      </div>
      {error && <div className="form-error admin-alert" role="alert">{error}</div>}

      <section aria-label="Sales analytics report" className="analytics-report-content">
        <div className="analytics-metrics">
          {cards.map((card) => (
            <article className={`analytics-metric${card.partial || card.value === "Incomplete" ? " incomplete" : ""}`} key={card.label}>
              <span>{card.label}</span><strong>{card.value}</strong><small>{card.note}</small>
            </article>
          ))}
        </div>
        {!metrics.profitComplete && (
          <p className="analytics-profit-warning" role="note">
            Profit values include only sales with a saved product or variant cost. Add cost prices in Products; older orders without cost snapshots stay excluded.
          </p>
        )}

        <section className="analytics-panel">
          <div className="analytics-section-heading">
            <div><p className="eyebrow">SALES TREND</p><h3>{periodLabels[granularity]}</h3></div>
            <span>Revenue: {report.comparison.revenueChangePercent === null
              ? "No previous-period baseline"
              : `${report.comparison.revenueChangePercent > 0 ? "+" : ""}${report.comparison.revenueChangePercent}% vs previous period`}
              {" · "}{report.comparison.orderChangePercent === null
                ? "No order baseline"
                : `${report.comparison.orderChangePercent > 0 ? "+" : ""}${report.comparison.orderChangePercent}% orders`}
            </span>
          </div>
          <div className="analytics-chart-wrap">
            <div className={`analytics-chart ${granularity}`}>
              {report.buckets.map((bucket) => (
                <div className="analytics-chart-column" key={bucket.key} title={`${bucket.key}: ${formatPrice(bucket.revenue)} · ${bucket.orderCount} orders`}>
                  <strong className="analytics-chart-value">{formatCompactPrice(bucket.revenue)}</strong>
                  <div className="analytics-chart-track"><span style={{ height: `${Math.max(3, (bucket.revenue / maxRevenue) * 100)}%` }} /></div>
                  <span>{formatPeriod(bucket.start, granularity)}</span>
                </div>
              ))}
            </div>
          </div>
        </section>

        <div className="analytics-performance-grid">
          <section className="analytics-panel">
            <div className="analytics-section-heading"><div><p className="eyebrow">PRODUCT PERFORMANCE</p><h3>Top products</h3></div></div>
            {report.performance.products.length ? (
              <div className="analytics-table-wrap"><table className="analytics-table">
                <thead><tr><th>Product</th><th>Units</th><th>Revenue</th><th>Gross profit*</th><th>Costed</th></tr></thead>
                <tbody>{report.performance.products.map((product) => (
                  <tr key={product.id}><td>{product.name}</td><td>{product.quantitySold}</td><td>{formatPrice(product.revenue)}</td><td>{formatPrice(product.grossProfit)}</td><td>{product.costCoveragePercent}%</td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="loading-message">Product sales appear after orders are placed.</p>}
          </section>

          <section className="analytics-panel">
            <div className="analytics-section-heading"><div><p className="eyebrow">CATEGORY PERFORMANCE</p><h3>Sales by category</h3></div></div>
            {report.performance.categories.length ? (
              <div className="analytics-table-wrap"><table className="analytics-table">
                <thead><tr><th>Category</th><th>Units</th><th>Revenue</th><th>Gross profit*</th><th>Costed</th></tr></thead>
                <tbody>{report.performance.categories.map((category) => (
                  <tr key={category.name}><td>{category.name}</td><td>{category.quantitySold}</td><td>{formatPrice(category.revenue)}</td><td>{formatPrice(category.grossProfit)}</td><td>{category.costCoveragePercent}%</td></tr>
                ))}</tbody>
              </table></div>
            ) : <p className="loading-message">Category performance appears after orders are placed.</p>}
            <p className="analytics-note">*Gross profit includes only order lines with saved costs; check each row’s cost coverage.</p>
          </section>
        </div>

        <section className="analytics-panel analytics-customer-panel">
          <div className="analytics-section-heading"><div><p className="eyebrow">CUSTOMER ANALYTICS</p><h3>Customer activity</h3></div></div>
          <div className="customer-analytics">
            <div><span>Unique customers</span><strong>{metrics.uniqueCustomers}</strong></div>
            <div><span>Returning customers</span><strong>{metrics.repeatCustomers}</strong></div>
            <div><span>Repeat customer rate</span><strong>{metrics.repeatCustomerRate}%</strong></div>
            <div><span>Average sales per customer</span><strong>{formatPrice(metrics.averageCustomerSpend)}</strong></div>
          </div>
          <p className="analytics-note">Customer data is shown as aggregate counts only. Returning status is based on orders within the selected period.</p>
        </section>

        <section className="analytics-panel analytics-forecast-panel">
          <div className="analytics-section-heading"><div><p className="eyebrow">SALES FORECAST</p><h3>Next 30 days</h3></div></div>
          <strong>{formatPrice(report.forecast.projectedRevenue30Days)}</strong>
          <p>Simple projection using the average daily revenue from the previous 90 days ({formatPrice(report.forecast.basisRevenue)} total, excluding cancelled orders). This is an estimate, not a guarantee.</p>
        </section>

        <section className="analytics-panel analytics-expenses-panel">
          <div className="analytics-section-heading">
            <div><p className="eyebrow">PROFIT TRACKING</p><h3>Operating expenses</h3></div>
            <span>Net profit = costed product gross profit − recorded expenses</span>
          </div>
          <form className="expense-entry-form" onSubmit={saveExpense}>
            <label>Amount (BDT)<input min="1" onChange={(event) => setExpenseForm({ ...expenseForm, amount: event.target.value })} required type="number" value={expenseForm.amount} /></label>
            <label>Category<input maxLength="60" onChange={(event) => setExpenseForm({ ...expenseForm, category: event.target.value })} placeholder="e.g. Marketing" required value={expenseForm.category} /></label>
            <label>Date<input max={dhakaToday()} onChange={(event) => setExpenseForm({ ...expenseForm, expenseDate: event.target.value })} required type="date" value={expenseForm.expenseDate} /></label>
            <label>Description<input maxLength="200" onChange={(event) => setExpenseForm({ ...expenseForm, description: event.target.value })} value={expenseForm.description} /></label>
            <div className="expense-form-actions">
              {editingExpenseId && <button className="text-button" onClick={resetExpenseForm} type="button">Cancel edit</button>}
              <button className="secondary-button" disabled={savingExpense} type="submit">{savingExpense ? "Saving…" : editingExpenseId ? "Update expense" : "Add expense"}</button>
            </div>
          </form>
          {report.expenses.length ? (
            <div className="analytics-table-wrap"><table className="analytics-table expense-table">
              <thead><tr><th>Date</th><th>Category</th><th>Description</th><th>Amount</th><th>Actions</th></tr></thead>
              <tbody>{report.expenses.map((expense) => (
                <tr key={expense.id}>
                  <td>{expense.expenseDate}</td><td>{expense.category}</td><td>{expense.description || "—"}</td><td>{formatPrice(expense.amount)}</td>
                  <td><button className="text-button" onClick={() => editExpense(expense)} type="button">Edit</button><button className="text-button" onClick={() => deleteExpense(expense)} type="button">Delete</button></td>
                </tr>
              ))}</tbody>
            </table></div>
          ) : <p className="loading-message">No operating expenses recorded in this period.</p>}
          <p className="analytics-note">Profit excludes unrecorded taxes, payment fees, fulfilment costs, and other expenses. Older order lines without saved product costs are not included in complete profit totals.</p>
        </section>
      </section>
    </div>
  );
}
