"use client";

import { useState } from "react";
import { apiRequest } from "@/lib/api-client";

const nextStatuses = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};
const statuses = ["pending", "confirmed", "processing", "shipped", "delivered", "cancelled"];
const currency = new Intl.NumberFormat("en-BD", {
  style: "currency",
  currency: "BDT",
  maximumFractionDigits: 0,
});
const dateTime = new Intl.DateTimeFormat("en-BD", {
  dateStyle: "medium",
  timeStyle: "short",
});

function formatPrice(amount) {
  return currency.format(Number(amount || 0));
}

function formatDate(value) {
  return value ? dateTime.format(new Date(value)) : "Date unavailable";
}

function formatStatus(status) {
  return status.replaceAll("_", " ");
}

export default function AdminOrderManagement({
  hasMoreOrders,
  loadingMoreOrders,
  onLoadMore,
  onOrderUpdated,
  orders,
  setError,
  setMessage,
  user,
}) {
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState(() => new Set());
  const [bulkStatus, setBulkStatus] = useState("");
  const [bulkBusy, setBulkBusy] = useState(false);
  const [busyOrderId, setBusyOrderId] = useState("");
  const [expandedOrderId, setExpandedOrderId] = useState("");
  const [invoiceOrder, setInvoiceOrder] = useState(null);
  const filteredOrders = statusFilter === "all"
    ? orders
    : orders.filter((order) => order.status === statusFilter);
  const selectedOrders = orders.filter((order) => selectedIds.has(order.id));
  const bulkStatuses = [...new Set(Object.values(nextStatuses).flat())]
    .filter((status) => selectedOrders.length > 0 &&
      selectedOrders.every((order) => nextStatuses[order.status]?.includes(status)));
  const allVisibleSelected = filteredOrders.length > 0 &&
    filteredOrders.every((order) => selectedIds.has(order.id));

  function toggleOrder(orderId) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(orderId)) next.delete(orderId);
      else next.add(orderId);
      return next;
    });
    setBulkStatus("");
  }

  function toggleVisibleOrders() {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) filteredOrders.forEach((order) => next.delete(order.id));
      else filteredOrders.forEach((order) => next.add(order.id));
      return next;
    });
    setBulkStatus("");
  }

  async function updateOrderStatus(orderId, status) {
    setBusyOrderId(orderId);
    setError("");
    setMessage("");
    try {
      const result = await apiRequest(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
        user,
        method: "PATCH",
        body: { status },
      });
      onOrderUpdated(result.order);
      setMessage(`Order ${orderId} updated.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyOrderId("");
    }
  }

  async function updateSelectedOrders() {
    if (!bulkStatus || bulkBusy || selectedOrders.length === 0) return;
    if (
      bulkStatus === "cancelled" &&
      !window.confirm(`Cancel ${selectedOrders.length} selected orders? Inventory will be restored for each order.`)
    ) {
      return;
    }
    setBulkBusy(true);
    setError("");
    setMessage("");
    try {
      const results = await Promise.all(selectedOrders.map(async (order) => {
        try {
          const result = await apiRequest(`/api/admin/orders/${encodeURIComponent(order.id)}`, {
            user,
            method: "PATCH",
            body: { status: bulkStatus },
          });
          onOrderUpdated(result.order);
          return { id: order.id, error: null };
        } catch (requestError) {
          return { id: order.id, error: requestError.message };
        }
      }));
      const succeeded = results.filter((result) => !result.error);
      const failed = results.filter((result) => result.error);
      setSelectedIds(new Set(failed.map((result) => result.id)));
      setBulkStatus("");
      if (succeeded.length) {
        setMessage(`Updated ${succeeded.length} order${succeeded.length === 1 ? "" : "s"} to ${formatStatus(bulkStatus)}.`);
      }
      if (failed.length) {
        setError(`Could not update ${failed.length} order${failed.length === 1 ? "" : "s"}: ${failed.map((result) => `${result.id} — ${result.error}`).join("; ")}`);
      }
    } finally {
      setBulkBusy(false);
    }
  }

  function printInvoice() {
    document.body.classList.add("printing-invoice");
    window.addEventListener("afterprint", () => {
      document.body.classList.remove("printing-invoice");
    }, { once: true });
    window.print();
  }

  return (
    <div className="admin-panel admin-order-management">
      <div className="admin-panel-heading">
        <div><p className="eyebrow">FULFILLMENT</p><h2>Order management</h2></div>
        <span>{orders.length} loaded</span>
      </div>

      <div aria-label="Filter orders by status" className="order-status-filters" role="group">
        {[["all", "All orders"], ...statuses.map((status) => [status, formatStatus(status)])].map(([value, label]) => {
          const count = value === "all"
            ? orders.length
            : orders.filter((order) => order.status === value).length;
          return (
            <button
              aria-pressed={statusFilter === value}
              className={statusFilter === value ? "order-filter active" : "order-filter"}
              key={value}
              onClick={() => {
                setStatusFilter(value);
                setSelectedIds(new Set());
                setBulkStatus("");
              }}
              type="button"
            >
              {label}<span>{count}</span>
            </button>
          );
        })}
      </div>

      {orders.length > 0 && (
        <div className="order-bulk-toolbar">
          <label className="checkbox-label">
            <input checked={allVisibleSelected} onChange={toggleVisibleOrders} type="checkbox" />
            Select visible
          </label>
          <span>{selectedOrders.length} selected</span>
          <div className="order-bulk-actions">
            <label>
              Bulk update
              <select
                disabled={!selectedOrders.length || bulkBusy}
                onChange={(event) => setBulkStatus(event.target.value)}
                value={bulkStatus}
              >
                <option value="">Choose next status</option>
                {bulkStatuses.map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}
              </select>
            </label>
            <button
              className="secondary-button"
              disabled={!bulkStatus || bulkBusy}
              onClick={updateSelectedOrders}
              type="button"
            >
              {bulkBusy ? "Updating…" : "Apply to selected"}
            </button>
          </div>
        </div>
      )}

      {orders.length === 0 ? (
        <p className="loading-message">No orders have been placed yet.</p>
      ) : filteredOrders.length === 0 ? (
        <p className="loading-message">No {formatStatus(statusFilter)} orders in the orders loaded so far.</p>
      ) : (
        <div className="admin-order-list">
          {filteredOrders.map((order) => (
            <article className="admin-order-card" key={order.id}>
              <div className="admin-order-top">
                <div className="admin-order-identity">
                  <label className="order-select" aria-label={`Select order ${order.id}`}>
                    <input
                      checked={selectedIds.has(order.id)}
                      disabled={bulkBusy}
                      onChange={() => toggleOrder(order.id)}
                      type="checkbox"
                    />
                  </label>
                  <div><strong>{order.id}</strong><span>{order.customer?.name} · {order.customer?.phone}{order.guestCheckout ? " · Guest checkout" : ""}</span></div>
                </div>
                <span className={`status-pill status-${order.status}`}>{formatStatus(order.status)}</span>
              </div>
              <p className="admin-order-address">
                {order.customer?.address} · {order.customer?.deliveryArea === "inside_dhaka" ? "Inside Dhaka" : order.customer?.deliveryArea === "outside_dhaka" ? "Outside Dhaka" : "Area not recorded"} · Delivery {formatPrice(order.deliveryFee)}
              </p>
              <div className="admin-order-lines">
                {(order.items || []).map((item) => <span key={`${item.productId}:${item.variantId || ""}`}>{item.name}{item.variantName ? ` · ${item.variantName}` : ""} × {item.quantity}</span>)}
              </div>
              <div className="admin-order-bottom">
                <strong>{formatPrice(order.total)} <small>COD</small></strong>
                <div className="order-card-actions">
                  <button
                    className="secondary-button"
                    onClick={() => setExpandedOrderId(expandedOrderId === order.id ? "" : order.id)}
                    type="button"
                  >
                    {expandedOrderId === order.id ? "Hide details" : "Order details & tracking"}
                  </button>
                  <button className="secondary-button" onClick={() => setInvoiceOrder(order)} type="button">Generate invoice</button>
                  <label>
                    Update status
                    <select
                      disabled={busyOrderId === order.id || bulkBusy}
                      onChange={(event) => updateOrderStatus(order.id, event.target.value)}
                      value=""
                    >
                      <option value="" disabled>Choose next step</option>
                      {(nextStatuses[order.status] || []).map((status) => <option key={status} value={status}>{formatStatus(status)}</option>)}
                    </select>
                  </label>
                </div>
              </div>
              {expandedOrderId === order.id && (
                <section aria-label={`Order details and tracking for ${order.id}`} className="order-detail-panel">
                  <div className="order-detail-grid">
                    <div><span>Customer</span><strong>{order.customer?.name || "Guest customer"}</strong><small>{order.customer?.phone || "Phone unavailable"}</small></div>
                    <div><span>Delivery address</span><strong>{order.customer?.address || "Address unavailable"}</strong><small>{order.customer?.deliveryArea === "inside_dhaka" ? "Inside Dhaka" : order.customer?.deliveryArea === "outside_dhaka" ? "Outside Dhaka" : "Area not recorded"}</small></div>
                    <div><span>Payment</span><strong>{formatStatus(order.paymentMethod || "cash_on_delivery")}</strong><small>{formatStatus(order.paymentStatus || "pending")}</small></div>
                    <div><span>Order placed</span><strong>{formatDate(order.createdAt)}</strong><small>Last updated {formatDate(order.updatedAt)}</small></div>
                  </div>
                  <div className="order-detail-items">
                    <h3>Items</h3>
                    {(order.items || []).map((item) => (
                      <div className="order-detail-item" key={`${item.productId}:${item.variantId || ""}`}>
                        <span>{item.name}{item.variantName ? ` · ${item.variantName}` : ""} × {item.quantity}</span>
                        <strong>{formatPrice(item.lineTotal ?? item.price * item.quantity)}</strong>
                      </div>
                    ))}
                    <div className="order-detail-item"><span>Delivery</span><strong>{formatPrice(order.deliveryFee)}</strong></div>
                    <div className="order-detail-item order-detail-total"><span>Total</span><strong>{formatPrice(order.total)}</strong></div>
                  </div>
                  <div className="order-tracking">
                    <h3>Order tracking &amp; history</h3>
                    {(order.statusHistory || []).length ? (
                      <ol>
                        {order.statusHistory.map((entry, index) => (
                          <li key={`${entry.status}-${entry.at || index}`}>
                            <span className={`order-history-dot${index === order.statusHistory.length - 1 ? " current" : ""}`} />
                            <div><strong>{formatStatus(entry.status)}</strong><time>{formatDate(entry.at)}</time></div>
                          </li>
                        ))}
                      </ol>
                    ) : <p>Tracking history is not available for this order.</p>}
                  </div>
                </section>
              )}
            </article>
          ))}
        </div>
      )}

      {hasMoreOrders && (
        <button className="load-more-button order-load-more" disabled={loadingMoreOrders} onClick={onLoadMore} type="button">
          {loadingMoreOrders ? "Loading orders…" : "Load more orders"}
        </button>
      )}

      {invoiceOrder && (
        <div className="invoice-overlay" onClick={(event) => {
          if (event.target === event.currentTarget) setInvoiceOrder(null);
        }}>
          <section aria-labelledby="invoice-title" aria-modal="true" className="invoice-modal" role="dialog">
            <div className="invoice-actions">
              <button className="secondary-button" onClick={() => setInvoiceOrder(null)} type="button">Close</button>
              <button className="checkout-button admin-save" onClick={printInvoice} type="button">Print / Save PDF</button>
            </div>
            <header className="invoice-header">
              <div><p className="eyebrow">APNOLOGY</p><h2 id="invoice-title">Order invoice</h2></div>
              <div><strong>Invoice</strong><span>{invoiceOrder.id}</span><small>{formatDate(invoiceOrder.createdAt)}</small></div>
            </header>
            <div className="invoice-customer">
              <div><span>Bill to</span><strong>{invoiceOrder.customer?.name || "Guest customer"}</strong><small>{invoiceOrder.customer?.phone}</small><small>{invoiceOrder.customer?.address}</small></div>
              <div><span>Payment</span><strong>Cash on delivery</strong><small>{formatStatus(invoiceOrder.status)}</small></div>
            </div>
            <table className="invoice-table">
              <thead><tr><th>Item</th><th>Qty</th><th className="align-right">Amount</th></tr></thead>
              <tbody>
                {(invoiceOrder.items || []).map((item) => (
                  <tr key={`${item.productId}:${item.variantId || ""}`}><td>{item.name}{item.variantName ? ` · ${item.variantName}` : ""}</td><td>{item.quantity}</td><td className="align-right">{formatPrice(item.lineTotal ?? item.price * item.quantity)}</td></tr>
                ))}
              </tbody>
            </table>
            <div className="invoice-totals">
              <p><span>Subtotal</span><strong>{formatPrice(invoiceOrder.subtotal)}</strong></p>
              <p><span>Delivery</span><strong>{formatPrice(invoiceOrder.deliveryFee)}</strong></p>
              <p className="invoice-total"><span>Total due</span><strong>{formatPrice(invoiceOrder.total)}</strong></p>
            </div>
            <p className="invoice-footer">Thank you for shopping with Apnology.</p>
          </section>
        </div>
      )}
    </div>
  );
}
