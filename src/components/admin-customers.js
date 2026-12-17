"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiRequest } from "@/lib/api-client";

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-BD", {
    dateStyle: "medium",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

function formatPrice(value) {
  return `৳${Number(value || 0).toLocaleString("en-BD")}`;
}

export default function AdminCustomers({ user }) {
  const [customers, setCustomers] = useState([]);
  const [cursor, setCursor] = useState(null);
  const [search, setSearch] = useState("");
  const [selectedCustomerIds, setSelectedCustomerIds] = useState(new Set());
  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [customerOrders, setCustomerOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadingDetails, setLoadingDetails] = useState(false);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const loadCustomers = useCallback(async (pageCursor, signal) => {
    const params = new URLSearchParams();
    if (pageCursor) params.set("cursor", pageCursor);
    return apiRequest(`/api/admin/customers${params.size ? `?${params}` : ""}`, {
      user,
      signal,
    });
  }, [user]);

  useEffect(() => {
    const controller = new AbortController();
    loadCustomers(null, controller.signal)
      .then((result) => {
        setCustomers(result.customers);
        setCursor(result.nextCursor);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [loadCustomers]);

  const visibleCustomers = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    if (!normalizedSearch) return customers;
    return customers.filter((customer) =>
      [customer.name, customer.email, customer.phone]
        .some((value) => value.toLowerCase().includes(normalizedSearch)),
    );
  }, [customers, search]);
  const allVisibleSelected = visibleCustomers.length > 0 &&
    visibleCustomers.every((customer) => selectedCustomerIds.has(customer.id));

  function toggleVisibleCustomers() {
    setSelectedCustomerIds((current) => {
      const next = new Set(current);
      if (allVisibleSelected) visibleCustomers.forEach((customer) => next.delete(customer.id));
      else visibleCustomers.forEach((customer) => next.add(customer.id));
      return next;
    });
  }

  async function loadMore() {
    if (!cursor || loadingMore || bulkBusy) return;
    setLoadingMore(true);
    setError("");
    try {
      const result = await loadCustomers(cursor);
      setCustomers((current) => {
        const existingIds = new Set(current.map((customer) => customer.id));
        return [...current, ...result.customers.filter((customer) => !existingIds.has(customer.id))];
      });
      setCursor(result.nextCursor);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingMore(false);
    }
  }

  async function openCustomer(customer) {
    setSelectedCustomer(customer);
    setCustomerOrders([]);
    setLoadingDetails(true);
    setError("");
    try {
      const result = await apiRequest(`/api/admin/customers/${encodeURIComponent(customer.id)}`, { user });
      setSelectedCustomer(result.customer);
      setCustomerOrders(result.orders);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingDetails(false);
    }
  }

  async function removeSelectedCustomers() {
    const selected = customers.filter((customer) => selectedCustomerIds.has(customer.id));
    if (!selected.length || bulkBusy) return;
    if (!window.confirm(
      `Delete ${selected.length} customer account${selected.length === 1 ? "" : "s"}? Their sign-ins and profiles will be deleted; linked orders, returns, refunds, and inventory history will be anonymized. This cannot be undone.`,
    )) return;

    setBulkBusy(true);
    setError("");
    setMessage("");
    try {
      const results = [];
      for (let offset = 0; offset < selected.length; offset += 3) {
        const batchResults = await Promise.all(selected.slice(offset, offset + 3).map(async (customer) => {
          try {
            await apiRequest(`/api/admin/customers/${encodeURIComponent(customer.id)}`, {
              user,
              method: "DELETE",
            });
            return { customer, error: null };
          } catch (requestError) {
            return { customer, error: requestError.message };
          }
        }));
        results.push(...batchResults);
      }
      const succeeded = results.filter((result) => !result.error);
      const failed = results.filter((result) => result.error);
      const succeededIds = new Set(succeeded.map((result) => result.customer.id));
      const failedIds = new Set(failed.map((result) => result.customer.id));
      setSelectedCustomerIds(failedIds);

      if (succeeded.length) {
        setCustomers((current) => current.filter((customer) => !succeededIds.has(customer.id)));
        if (selectedCustomer && succeededIds.has(selectedCustomer.id)) {
          setSelectedCustomer(null);
          setCustomerOrders([]);
        }
        setMessage(`Removed ${succeeded.length} customer account${succeeded.length === 1 ? "" : "s"}.`);
        try {
          const refreshed = await loadCustomers(null);
          const merged = [...refreshed.customers];
          const refreshedIds = new Set(merged.map((customer) => customer.id));
          customers.filter((customer) => failedIds.has(customer.id) && !refreshedIds.has(customer.id))
            .forEach((customer) => merged.push(customer));
          setCustomers(merged);
          setCursor(refreshed.nextCursor);
        } catch (requestError) {
          setCursor(null);
          setError(`Accounts were removed, but the customer list could not be refreshed: ${requestError.message}`);
        }
      }

      if (failed.length) {
        setError(`Could not remove ${failed.length} customer account${failed.length === 1 ? "" : "s"}: ${failed.map(({ customer, error: failure }) => `${customer.name} — ${failure}`).join("; ")}`);
      }
    } finally {
      setBulkBusy(false);
    }
  }

  return (
    <div className="admin-customers">
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="form-success" role="status">{message}</p>}
      <div className="admin-panel-heading">
        <div>
          <p className="eyebrow">CUSTOMER SUPPORT</p>
          <h2>Customer profiles</h2>
        </div>
        <span>{customers.length}{cursor ? "+" : ""} loaded</span>
      </div>
      <label className="customer-search">
        Search loaded customers
        <input
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Name, email, or phone"
          type="search"
          value={search}
        />
      </label>
      <div className="admin-bulk-toolbar">
        <label className="bulk-select-all">
          <input
            checked={allVisibleSelected}
            disabled={!visibleCustomers.length || bulkBusy}
            onChange={toggleVisibleCustomers}
            type="checkbox"
          />
          Select all matching loaded customers
        </label>
        <span className="bulk-selection-count">{selectedCustomerIds.size} selected</span>
        <button
          className="danger-button"
          disabled={!selectedCustomerIds.size || bulkBusy}
          onClick={removeSelectedCustomers}
          type="button"
        >
          {bulkBusy ? "Removing…" : "Remove selected"}
        </button>
      </div>

      <div className="customer-directory">
        <section aria-label="All customers" className="customer-list">
          {loading ? (
            <p className="loading-message is-loading" role="status">Loading customer profiles…</p>
          ) : visibleCustomers.length ? visibleCustomers.map((customer) => (
            <div className="customer-list-row" key={customer.id}>
              <input
                aria-label={`Select ${customer.name}`}
                checked={selectedCustomerIds.has(customer.id)}
                className="bulk-row-checkbox"
                disabled={bulkBusy}
                onChange={() => setSelectedCustomerIds((current) => {
                  const next = new Set(current);
                  if (next.has(customer.id)) next.delete(customer.id);
                  else next.add(customer.id);
                  return next;
                })}
                type="checkbox"
              />
              <button
                aria-current={selectedCustomer?.id === customer.id ? "true" : undefined}
                className={selectedCustomer?.id === customer.id ? "customer-list-item selected" : "customer-list-item"}
                disabled={bulkBusy}
                onClick={() => openCustomer(customer)}
                type="button"
              >
                <span className="customer-avatar">{customer.name.slice(0, 1).toUpperCase()}</span>
                <span className="customer-list-copy">
                  <strong>{customer.name}</strong>
                  <small>{customer.email || customer.phone || "No contact information"}</small>
                </span>
                <span className={customer.disabled ? "customer-account-state disabled" : "customer-account-state"}>
                  {customer.disabled ? "Disabled" : customer.emailVerified ? "Verified" : "Unverified"}
                </span>
              </button>
            </div>
          )) : (
            <p className="loading-message">{search ? "No loaded customers match this search." : "No customer accounts found."}</p>
          )}
          {cursor && (
            <button className="load-more-button" disabled={loadingMore || bulkBusy} onClick={loadMore} type="button">
              {loadingMore ? "Loading…" : "Load more customers"}
            </button>
          )}
        </section>

        <section aria-label="Customer details" className="customer-details">
          {!selectedCustomer ? (
            <p className="loading-message">Select a customer to view their profile and order history.</p>
          ) : loadingDetails ? (
            <p className="loading-message is-loading" role="status">Loading customer details…</p>
          ) : (
            <>
              <div className="customer-detail-heading">
                <span className="customer-avatar large">{selectedCustomer.name.slice(0, 1).toUpperCase()}</span>
                <div><h3>{selectedCustomer.name}</h3><span>Customer profile</span></div>
              </div>
              <dl className="customer-contact-list">
                <div><dt>Email</dt><dd>{selectedCustomer.email ? <a href={`mailto:${selectedCustomer.email}`}>{selectedCustomer.email}</a> : "Not provided"}</dd></div>
                <div><dt>Phone</dt><dd>{selectedCustomer.phone ? <a href={`tel:${selectedCustomer.phone}`}>{selectedCustomer.phone}</a> : "Not provided"}</dd></div>
                <div><dt>Joined</dt><dd>{formatDate(selectedCustomer.createdAt)}</dd></div>
                <div><dt>Last sign-in</dt><dd>{formatDate(selectedCustomer.lastSignInAt)}</dd></div>
              </dl>
              {selectedCustomer.addresses?.length > 0 && (
                <div className="customer-address-list">
                  <h4>Saved addresses</h4>
                  {selectedCustomer.addresses.map((address, index) => (
                    <p key={`${address.label}-${index}`}><strong>{address.label}{address.isDefault ? " · Default" : ""}</strong><span>{address.address}</span></p>
                  ))}
                </div>
              )}
              <div className="customer-order-history">
                <h4>Recent orders ({customerOrders.length})</h4>
                {customerOrders.length ? customerOrders.map((order) => (
                  <article key={order.id}>
                    <div><strong>{order.id}</strong><span>{formatDate(order.createdAt)}</span></div>
                    <span className={`status-pill status-${order.status}`}>{order.status}</span>
                    <strong>{formatPrice(order.total)}</strong>
                    <small>{order.itemNames.map((item) => `${item.name}${item.variantName ? ` · ${item.variantName}` : ""} ×${item.quantity}`).join(", ")}</small>
                  </article>
                )) : <p className="loading-message">No account orders found.</p>}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
