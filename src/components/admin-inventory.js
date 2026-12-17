"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/api-client";

const EMPTY_FORM = {
  productId: "",
  variantId: "",
  direction: "increase",
  quantity: "",
  reason: "",
};

const MOVEMENT_LABELS = {
  initial_stock: "Opening stock",
  product_edit: "Product edit",
  adjustment: "Manual adjustment",
  order: "Order placed",
  order_cancelled: "Order cancelled",
};

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-BD", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

export default function AdminInventory({ user }) {
  const [filter, setFilter] = useState("all");
  const [metrics, setMetrics] = useState(null);
  const [products, setProducts] = useState([]);
  const [productCursor, setProductCursor] = useState(null);
  const [history, setHistory] = useState([]);
  const [historyCursor, setHistoryCursor] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [loading, setLoading] = useState(true);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const [loadingMoreHistory, setLoadingMoreHistory] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const selectedProduct = useMemo(
    () => products.find((product) => product.id === form.productId) || null,
    [form.productId, products],
  );
  const selectedVariants = selectedProduct?.variants || [];

  const fetchInventory = useCallback(async ({ resource, cursor } = {}, signal) => {
    const params = new URLSearchParams({ filter });
    if (resource) params.set("resource", resource);
    if (cursor && resource === "products") params.set("productCursor", cursor);
    if (cursor && resource === "history") params.set("historyCursor", cursor);
    return apiRequest(`/api/admin/inventory?${params}`, { user, signal });
  }, [filter, user]);

  const refreshInventory = useCallback(async (signal) => {
    const result = await fetchInventory({}, signal);
    setMetrics(result.metrics);
    setProducts(result.products);
    setProductCursor(result.nextProductCursor);
    setHistory(result.history);
    setHistoryCursor(result.nextHistoryCursor);
  }, [fetchInventory]);

  useEffect(() => {
    const controller = new AbortController();
    fetchInventory({}, controller.signal)
      .then((result) => {
        setMetrics(result.metrics);
        setProducts(result.products);
        setProductCursor(result.nextProductCursor);
        setHistory(result.history);
        setHistoryCursor(result.nextHistoryCursor);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [fetchInventory]);

  async function loadMore(resource) {
    const isProducts = resource === "products";
    const cursor = isProducts ? productCursor : historyCursor;
    if (!cursor) return;
    setError("");
    if (isProducts) setLoadingMoreProducts(true);
    else setLoadingMoreHistory(true);
    try {
      const result = await fetchInventory({ resource, cursor });
      if (isProducts) {
        setProducts((current) => [...current, ...result.products]);
        setProductCursor(result.nextProductCursor);
        setMetrics(result.metrics);
      } else {
        setHistory((current) => [...current, ...result.history]);
        setHistoryCursor(result.nextHistoryCursor);
      }
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      if (isProducts) setLoadingMoreProducts(false);
      else setLoadingMoreHistory(false);
    }
  }

  function changeFilter(value) {
    setLoading(true);
    setError("");
    setFilter(value);
  }

  async function submitAdjustment(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setSaving(true);
    try {
      await apiRequest("/api/admin/inventory", {
        user,
        method: "POST",
        body: {
          ...form,
          quantity: Number(form.quantity),
          ...(selectedVariants.length ? {} : { variantId: undefined }),
        },
      });
      setForm(EMPTY_FORM);
      await refreshInventory();
      setMessage("Stock adjustment saved and added to inventory history.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="admin-inventory">
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="form-success" role="status">{message}</p>}

      <section aria-label="Stock overview" className="inventory-metrics">
        {[
          ["Products tracked", metrics?.totalProducts ?? "—"],
          ["Units in stock", metrics?.totalUnits?.toLocaleString("en-BD") ?? "—"],
          [`Low stock (1–${metrics?.lowStockThreshold ?? 5})`, metrics?.lowStock ?? "—"],
          ["Out of stock", metrics?.outOfStock ?? "—"],
        ].map(([label, value]) => (
          <article className="inventory-metric" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </article>
        ))}
      </section>

      <section aria-labelledby="stock-adjustment-heading" className="admin-panel inventory-adjustment">
        <div className="admin-panel-heading">
          <div>
            <p className="eyebrow">STOCK CONTROL</p>
            <h2 id="stock-adjustment-heading">Adjust stock</h2>
          </div>
        </div>
        <form className="inventory-adjustment-form" onSubmit={submitAdjustment}>
          <label>
            Product
            <select
              onChange={(event) => setForm((current) => ({
                ...current,
                productId: event.target.value,
                variantId: "",
              }))}
              required
              value={form.productId}
            >
              <option value="">Select a product</option>
              {products.map((product) => (
                <option key={product.id} value={product.id}>{product.name} · {product.stock} in stock</option>
              ))}
            </select>
          </label>
          {selectedVariants.length > 0 && (
            <label>
              Variant
              <select
                onChange={(event) => setForm((current) => ({ ...current, variantId: event.target.value }))}
                required
                value={form.variantId}
              >
                <option value="">Select a variant</option>
                {selectedVariants.map((variant) => (
                  <option key={variant.id} value={variant.id}>{variant.name} · {variant.stock} in stock</option>
                ))}
              </select>
            </label>
          )}
          <label>
            Adjustment
            <select
              onChange={(event) => setForm((current) => ({ ...current, direction: event.target.value }))}
              value={form.direction}
            >
              <option value="increase">Add stock</option>
              <option value="decrease">Remove stock</option>
            </select>
          </label>
          <label>
            Quantity
            <input
              min="1"
              onChange={(event) => setForm((current) => ({ ...current, quantity: event.target.value }))}
              required
              type="number"
              value={form.quantity}
            />
          </label>
          <label className="inventory-reason">
            Reason
            <input
              maxLength="250"
              minLength="3"
              onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))}
              placeholder="e.g. Received supplier shipment"
              required
              value={form.reason}
            />
          </label>
          <button className="checkout-button inventory-submit" disabled={saving || loading || products.length === 0} type="submit">
            {saving ? "Saving…" : "Save adjustment"} <span>→</span>
          </button>
        </form>
        {productCursor && <p className="inventory-hint">Need a product not listed? Load more products below.</p>}
      </section>

      <section aria-labelledby="stock-products-heading" className="admin-panel">
        <div className="admin-panel-heading">
          <div>
            <p className="eyebrow">INVENTORY STATUS</p>
            <h2 id="stock-products-heading">Stock overview</h2>
          </div>
          <button className="secondary-button" disabled={loading} onClick={() => refreshInventory().catch((requestError) => setError(requestError.message))} type="button">
            Refresh stock
          </button>
        </div>
        <div aria-label="Filter inventory" className="inventory-filters">
          {[
            ["all", "All stock"],
            ["low", "Low stock"],
            ["out", "Out of stock"],
          ].map(([value, label]) => (
            <button
              aria-pressed={filter === value}
              className={filter === value ? "inventory-filter active" : "inventory-filter"}
              key={value}
              onClick={() => changeFilter(value)}
              type="button"
            >
              {label}
              <span>{value === "all" ? metrics?.totalProducts ?? "—" : value === "low" ? metrics?.lowStock ?? "—" : metrics?.outOfStock ?? "—"}</span>
            </button>
          ))}
        </div>
        <div className="inventory-table-wrap">
          <table className="inventory-table">
            <thead>
              <tr><th>Product</th><th>Category</th><th>Stock</th><th>Status</th></tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id}>
                  <td>
                    <strong>{product.name}</strong>
                    {product.variants.length > 0 && (
                      <small>{product.variants.map((variant) => `${variant.name}: ${variant.stock}`).join(" · ")}</small>
                    )}
                  </td>
                  <td>{product.category || "—"}</td>
                  <td>{product.stock}</td>
                  <td>
                    <span className={`inventory-status ${product.stock === 0 ? "empty" : product.stock <= (metrics?.lowStockThreshold ?? 5) ? "low" : "available"}`}>
                      {product.stock === 0 ? "Out of stock" : product.stock <= (metrics?.lowStockThreshold ?? 5) ? "Low stock" : "In stock"}
                    </span>
                    {!product.isActive && <small className="inventory-inactive">Archived</small>}
                  </td>
                </tr>
              ))}
              {!loading && products.length === 0 && (
                <tr><td className="inventory-empty" colSpan="4">No products match this stock filter.</td></tr>
              )}
              {loading && <tr><td className="inventory-empty" colSpan="4">Loading stock…</td></tr>}
            </tbody>
          </table>
        </div>
        {productCursor && (
          <button className="load-more-button" disabled={loadingMoreProducts} onClick={() => loadMore("products")} type="button">
            {loadingMoreProducts ? "Loading…" : "Load more products"}
          </button>
        )}
      </section>

      <section aria-labelledby="stock-history-heading" className="admin-panel">
        <div className="admin-panel-heading">
          <div>
            <p className="eyebrow">MOVEMENT LOG</p>
            <h2 id="stock-history-heading">Stock history</h2>
          </div>
        </div>
        <div className="inventory-table-wrap">
          <table className="inventory-table inventory-history-table">
            <thead>
              <tr><th>Date</th><th>Product</th><th>Change</th><th>Type</th><th>Reason</th></tr>
            </thead>
            <tbody>
              {history.map((movement) => (
                <tr key={movement.id}>
                  <td>{formatDate(movement.createdAt)}</td>
                  <td><strong>{movement.productName}</strong>{movement.variantName && <small>{movement.variantName}</small>}</td>
                  <td className={movement.delta < 0 ? "inventory-change decrease" : "inventory-change increase"}>
                    {movement.delta > 0 ? "+" : ""}{movement.delta}
                  </td>
                  <td>{MOVEMENT_LABELS[movement.movementType] || "Stock movement"}</td>
                  <td>{movement.reason || "—"}</td>
                </tr>
              ))}
              {!loading && history.length === 0 && (
                <tr><td className="inventory-empty" colSpan="5">No stock movements have been recorded yet.</td></tr>
              )}
              {loading && <tr><td className="inventory-empty" colSpan="5">Loading history…</td></tr>}
            </tbody>
          </table>
        </div>
        {historyCursor && (
          <button className="load-more-button" disabled={loadingMoreHistory} onClick={() => loadMore("history")} type="button">
            {loadingMoreHistory ? "Loading…" : "Load more history"}
          </button>
        )}
      </section>
    </div>
  );
}
