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
const dateTime = new Intl.DateTimeFormat("en-BD", {
  dateStyle: "medium",
  timeStyle: "short",
});
const monthName = new Intl.DateTimeFormat("en-BD", {
  month: "short",
  timeZone: "UTC",
});

function formatPrice(amount) {
  return currency.format(Number(amount || 0));
}

function formatCompactPrice(amount) {
  return `৳${compactNumber.format(Number(amount || 0))}`;
}

function formatDate(value) {
  return value ? dateTime.format(new Date(value)) : "Date unavailable";
}

function formatMonth(value) {
  return monthName.format(new Date(`${value}-01T00:00:00Z`));
}

function formatStatus(status) {
  return status.replaceAll("_", " ");
}

export default function AdminOverview({ user, onNavigate }) {
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState("");
  const [refreshKey, setRefreshKey] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/admin/overview", { user, signal: controller.signal })
      .then(setOverview)
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      });
    return () => controller.abort();
  }, [refreshKey, user]);

  if (error) return <div className="form-error admin-alert" role="alert">{error}</div>;
  if (!overview) return <p className="loading-message is-loading" role="status">Loading business overview…</p>;

  const maxRevenue = Math.max(...overview.trends.map((month) => month.revenue), 1);
  const { metrics, alerts } = overview;
  const cards = [
    { label: "Total revenue", value: formatPrice(metrics.revenue), note: "Product sales, excluding delivery and cancelled orders", style: "revenue" },
    { label: "Gross profit · 12 months", value: formatPrice(metrics.grossProfit), note: `${metrics.profitCostCoverage}% cost coverage · costed sales only`, partial: !metrics.profitComplete },
    { label: "Net profit · 12 months", value: formatPrice(metrics.netProfit), note: `After recorded expenses · ${metrics.profitCostCoverage}% cost coverage`, partial: !metrics.profitComplete },
    { label: "Total orders", value: metrics.totalOrders.toLocaleString("en-BD"), note: "Including cancelled orders" },
    { label: "Pending orders", value: metrics.pendingOrders.toLocaleString("en-BD"), note: "Awaiting confirmation", style: "pending" },
    { label: "Average order value", value: formatPrice(metrics.averageOrderValue), note: "Excluding cancelled orders" },
    { label: "Conversion rate", value: "Not tracked", note: "Storefront visitor analytics are not enabled", unavailable: true },
  ];

  return (
    <div className="admin-overview">
      <div className="admin-overview-heading">
        <div>
          <p className="eyebrow">BUSINESS OVERVIEW</p>
          <h2>Store at a glance</h2>
          <p>Sales figures update from your orders. Revenue excludes delivery fees and cancelled orders.</p>
        </div>
        <button className="secondary-button" onClick={() => {
          setError("");
          setRefreshKey((key) => key + 1);
        }} type="button">Refresh overview</button>
      </div>

      <div className="overview-metrics">
        {cards.map((card) => (
          <article className={`overview-metric${card.style ? ` ${card.style}` : ""}${card.unavailable ? " unavailable" : ""}${card.partial ? " partial" : ""}`} key={card.label}>
            <span>{card.label}</span>
            <strong>{card.value}</strong>
            <small>{card.note}</small>
          </article>
        ))}
      </div>
      {!metrics.profitComplete && (
        <p className="overview-profit-warning" role="note">
          Profit is calculated only for order lines with saved product costs. Add costs in Products; older orders without cost snapshots are excluded.
        </p>
      )}

      <div className="overview-grid">
        <section className="overview-card sales-trends">
          <div className="overview-section-heading">
            <div><p className="eyebrow">PERFORMANCE</p><h3>Sales trends</h3></div>
            <span>Last 6 months</span>
          </div>
          <div className="sales-chart" aria-label="Monthly revenue for the last six months">
            {overview.trends.map((month) => (
              <div className="sales-chart-column" key={month.month}>
                <strong title={`${formatPrice(month.revenue)} revenue`}>{formatCompactPrice(month.revenue)}</strong>
                <div aria-label={`${month.month}: ${formatPrice(month.revenue)} revenue`} className="sales-chart-track">
                  <span style={{ height: `${Math.max(3, (month.revenue / maxRevenue) * 100)}%` }} />
                </div>
                <span className="sales-chart-label">{formatMonth(month.month)}</span>
              </div>
            ))}
          </div>
        </section>

        <section className="overview-card overview-alerts">
          <div className="overview-section-heading">
            <div><p className="eyebrow">NEEDS ATTENTION</p><h3>Notifications &amp; alerts</h3></div>
          </div>
          {alerts.pendingOrders > 0 && (
            <button className="overview-alert-item" onClick={() => onNavigate("orders")} type="button">
              <span className="overview-alert-icon pending-icon">!</span>
              <span><strong>{alerts.pendingOrders} pending {alerts.pendingOrders === 1 ? "order" : "orders"}</strong><small>Review orders waiting for confirmation</small></span>
              <span aria-hidden="true">→</span>
            </button>
          )}
          {alerts.lowStockCount > 0 && (
            <button className="overview-alert-item" onClick={() => onNavigate("products")} type="button">
              <span className="overview-alert-icon stock-icon">↓</span>
              <span>
                <strong>{alerts.lowStockCount} low-stock {alerts.lowStockCount === 1 ? "product" : "products"}</strong>
                <small>{alerts.lowStockProducts.map((product) => `${product.name} (${product.stock})`).join(" · ")}</small>
              </span>
              <span aria-hidden="true">→</span>
            </button>
          )}
          {alerts.pendingOrders === 0 && alerts.lowStockCount === 0 && (
            <p className="overview-clear-state">You’re all caught up. No pending orders or low-stock products.</p>
          )}
        </section>

        <section className="overview-card overview-transactions">
          <div className="overview-section-heading">
            <div><p className="eyebrow">LATEST ACTIVITY</p><h3>Recent transactions</h3></div>
            <button className="overview-text-button" onClick={() => onNavigate("orders")} type="button">All orders →</button>
          </div>
          {overview.transactions.length ? (
            <div className="overview-table-wrap">
              <table className="overview-table">
                <thead><tr><th>Order</th><th>Customer</th><th>Date</th><th>Status</th><th className="align-right">Total</th></tr></thead>
                <tbody>
                  {overview.transactions.map((transaction) => (
                    <tr key={transaction.id}>
                      <td><strong>{transaction.id}</strong></td>
                      <td>{transaction.customerName}</td>
                      <td>{formatDate(transaction.createdAt)}</td>
                      <td><span className={`status-pill status-${transaction.status}`}>{formatStatus(transaction.status)}</span></td>
                      <td className="align-right"><strong>{formatPrice(transaction.total)}</strong></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : <p className="overview-clear-state">Transactions will appear here when customers place orders.</p>}
        </section>

        <section className="overview-card overview-activity">
          <div className="overview-section-heading">
            <div><p className="eyebrow">STORE TIMELINE</p><h3>Recent activities</h3></div>
          </div>
          {overview.activities.length ? (
            <ul className="overview-activity-list">
              {overview.activities.map((activity) => (
                <li key={activity.id}>
                  <span className="overview-activity-dot" />
                  <div><strong>{activity.label}</strong><small>{activity.detail}</small><time dateTime={activity.timestamp}>{formatDate(activity.timestamp)}</time></div>
                </li>
              ))}
            </ul>
          ) : <p className="overview-clear-state">Order and store-management activity will appear here.</p>}
        </section>
      </div>
    </div>
  );
}
