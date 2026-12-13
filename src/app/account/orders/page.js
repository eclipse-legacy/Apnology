"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { apiRequest } from "@/lib/api-client";

function formatPrice(amount) {
  return `৳${Number(amount || 0).toLocaleString("en-BD")}`;
}

function formatDate(value) {
  if (!value) return "Date unavailable";
  return new Intl.DateTimeFormat("en-BD", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

export default function CustomerOrdersPage() {
  const { user, loading: authLoading, configured } = useAuth();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [error, setError] = useState("");
  const [busyOrder, setBusyOrder] = useState("");

  useEffect(() => {
    if (authLoading || !user) return undefined;
    const controller = new AbortController();
    apiRequest("/api/orders", { user, signal: controller.signal })
      .then((response) => {
        setOrders(response.orders);
        setLoadedUserId(user.uid);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") {
          setError(requestError.message);
          setLoadedUserId(user.uid);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [authLoading, user]);

  async function cancelOrder(orderId) {
    setBusyOrder(orderId);
    setError("");
    try {
      await apiRequest(`/api/orders/${encodeURIComponent(orderId)}/cancel`, {
        user,
        method: "POST",
      });
      const result = await apiRequest("/api/orders", { user });
      setOrders(result.orders);
      setLoadedUserId(user.uid);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyOrder("");
    }
  }

  return (
    <main className="account-page account-page-wide">
      <header className="account-header">
        <Link className="wordmark" href="/">apnology<span>.</span></Link>
        <nav className="account-navigation" aria-label="Account navigation">
          <Link href="/account/orders" aria-current="page">Orders</Link>
          <Link href="/account/profile">Profile</Link>
          <Link href="/">Shop</Link>
        </nav>
      </header>
      <section className="orders-content">
        <p className="eyebrow">YOUR APNOLOGY ACCOUNT</p>
        <h1>Your orders.</h1>
        {!configured ? (
          <div className="configuration-alert">Set up Firebase to sign in and view orders. Follow the setup steps in README.</div>
        ) : authLoading ? (
          <p className="loading-message">Checking your account…</p>
        ) : !user ? (
          <div className="empty-orders">
            <p>Sign in to see your orders and track their progress.</p>
            <Link className="primary-button" href="/login">Sign in <span>→</span></Link>
          </div>
        ) : error ? (
          <div className="form-error" role="alert">{error}</div>
        ) : loading || loadedUserId !== user.uid ? (
          <p className="loading-message">Loading your orders…</p>
        ) : orders.length === 0 ? (
          <div className="empty-orders">
            <p>No orders yet. Your next good thing is out there.</p>
            <Link className="primary-button" href="/#shop">Explore the shop <span>→</span></Link>
          </div>
        ) : (
          <div className="order-list">
            {orders.map((order) => (
              <article className="order-card" key={order.id}>
                <div className="order-card-heading">
                  <div><span className="order-ref">{order.id}</span><span className="order-date">{formatDate(order.createdAt)}</span></div>
                  <span className={`status-pill status-${order.status}`}>{order.status.replace("_", " ")}</span>
                </div>
                <div className="order-lines">
                  {order.items.map((item) => (
                    <div className="order-line" key={item.productId}>
                      <span>{item.name} × {item.quantity}</span><strong>{formatPrice(item.lineTotal)}</strong>
                    </div>
                  ))}
                </div>
                <div className="order-card-total"><span>Cash on delivery</span><strong>{formatPrice(order.total)}</strong></div>
                {(order.status === "pending" || order.status === "confirmed") && (
                  <button className="text-button cancel-order" disabled={busyOrder === order.id} onClick={() => cancelOrder(order.id)} type="button">
                    {busyOrder === order.id ? "Cancelling…" : "Cancel order"}
                  </button>
                )}
              </article>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
