"use client";

import { useCallback, useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";

const REASONS = {
  damaged: "Damaged item",
  wrong_item: "Wrong item",
  not_as_described: "Not as described",
  other: "Other",
};

function formatPrice(value) {
  return `৳${Number(value || 0).toLocaleString("en-BD")}`;
}

function formatDate(value) {
  if (!value) return "—";
  return new Intl.DateTimeFormat("en-BD", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Dhaka",
  }).format(new Date(value));
}

export default function AdminReturns({ user }) {
  const [returnRequests, setReturnRequests] = useState([]);
  const [refunds, setRefunds] = useState([]);
  const [filter, setFilter] = useState("pending");
  const [rejectionReasons, setRejectionReasons] = useState({});
  const [payouts, setPayouts] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const fetchData = useCallback(async (signal) => {
    const [returnData, refundData] = await Promise.all([
      apiRequest("/api/admin/returns", { user, signal }),
      apiRequest("/api/admin/refunds", { user, signal }),
    ]);
    return { returnData, refundData };
  }, [user]);

  useEffect(() => {
    const controller = new AbortController();
    fetchData(controller.signal)
      .then(({ returnData, refundData }) => {
        setReturnRequests(returnData.returnRequests);
        setRefunds(refundData.refunds);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [fetchData]);

  async function refresh() {
    const { returnData, refundData } = await fetchData();
    setReturnRequests(returnData.returnRequests);
    setRefunds(refundData.refunds);
  }

  async function reviewRequest(returnRequest, status) {
    setBusyId(returnRequest.id);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/api/admin/returns/${encodeURIComponent(returnRequest.id)}`, {
        user,
        method: "PATCH",
        body: {
          status,
          ...(status === "rejected" ? { rejectionReason: rejectionReasons[returnRequest.id] || "" } : {}),
        },
      });
      await refresh();
      setMessage(status === "approved"
        ? "Return approved. A manual refund is now awaiting payout."
        : "Return request rejected.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId("");
    }
  }

  async function recordPayout(refund) {
    const payout = payouts[refund.id] || { method: "bkash", reference: "" };
    setBusyId(refund.id);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/api/admin/refunds/${encodeURIComponent(refund.id)}`, {
        user,
        method: "PATCH",
        body: payout,
      });
      await refresh();
      setMessage("Refund payout recorded.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyId("");
    }
  }

  const visibleRequests = filter === "all"
    ? returnRequests
    : returnRequests.filter((returnRequest) => returnRequest.status === filter);
  const pendingRefunds = refunds.filter((refund) => refund.status === "pending");
  const completedRefunds = refunds.filter((refund) => refund.status !== "pending");

  return (
    <div className="admin-returns">
      {error && <p className="form-error" role="alert">{error}</p>}
      {message && <p className="form-success" role="status">{message}</p>}

      <section aria-labelledby="return-requests-heading" className="admin-panel">
        <div className="admin-panel-heading">
          <div><p className="eyebrow">CUSTOMER RETURNS</p><h2 id="return-requests-heading">Return requests</h2></div>
          <label className="review-filter">
            Show
            <select onChange={(event) => setFilter(event.target.value)} value={filter}>
              <option value="pending">Awaiting review</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="all">All requests</option>
            </select>
          </label>
        </div>
        {loading ? (
          <p className="loading-message is-loading" role="status">Loading return requests…</p>
        ) : visibleRequests.length ? (
          <div className="return-request-list">
            {visibleRequests.map((returnRequest) => (
              <article className="return-request-card" key={returnRequest.id}>
                <div className="return-request-heading">
                  <div><strong>{returnRequest.customerName}</strong><span>{returnRequest.phone || "No phone recorded"} · {formatDate(returnRequest.requestedAt)}</span></div>
                  <span className={`status-pill status-${returnRequest.status}`}>{returnRequest.status}</span>
                </div>
                <p className="return-order-ref">Order {returnRequest.orderId} · {returnRequest.orderStatus}</p>
                <p className="return-items">{returnRequest.items.map((item) => `${item.name}${item.variantName ? ` · ${item.variantName}` : ""} ×${item.quantity}`).join(", ") || "Order items unavailable"}</p>
                <p className="return-reason"><strong>{REASONS[returnRequest.reason] || "Return request"}</strong><span>{returnRequest.details}</span></p>
                <p className="return-refund-estimate">Refund estimate (items only; delivery fee excluded): <strong>{formatPrice(returnRequest.refundAmount)}</strong></p>
                {returnRequest.status === "rejected" && returnRequest.rejectionReason && (
                  <p className="return-rejection-reason">Rejection reason: {returnRequest.rejectionReason}</p>
                )}
                {returnRequest.status === "pending" && (
                  <div className="return-review-actions">
                    <label>
                      Rejection reason (required to reject)
                      <input
                        maxLength="500"
                        minLength="5"
                        onChange={(event) => setRejectionReasons((current) => ({
                          ...current,
                          [returnRequest.id]: event.target.value,
                        }))}
                        value={rejectionReasons[returnRequest.id] || ""}
                      />
                    </label>
                    <button className="secondary-button" disabled={busyId === returnRequest.id} onClick={() => reviewRequest(returnRequest, "rejected")} type="button">Reject</button>
                    <button className="checkout-button" disabled={busyId === returnRequest.id} onClick={() => reviewRequest(returnRequest, "approved")} type="button">
                      {busyId === returnRequest.id ? "Saving…" : "Approve return"}
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        ) : <p className="loading-message">{filter === "pending" ? "No return requests need review." : "No return requests in this view."}</p>}
      </section>

      <section aria-labelledby="refund-management-heading" className="admin-panel">
        <div className="admin-panel-heading">
          <div><p className="eyebrow">MANUAL PAYOUTS</p><h2 id="refund-management-heading">Refund management</h2></div>
          <span>{pendingRefunds.length} pending payout{pendingRefunds.length === 1 ? "" : "s"}</span>
        </div>
        {loading ? (
          <p className="loading-message is-loading" role="status">Loading refunds…</p>
        ) : refunds.length ? (
          <div className="refund-list">
            {pendingRefunds.map((refund) => {
              const payout = payouts[refund.id] || { method: "bkash", reference: "" };
              return (
                <article className="refund-card" key={refund.id}>
                  <div className="refund-card-heading">
                    <div><strong>{refund.customerName}</strong><span>Order {refund.orderId}</span></div>
                    <strong>{formatPrice(refund.amount)}</strong>
                  </div>
                  <p className="refund-delivery-note">Manual payout; no payment is sent by the app.</p>
                  <div className="refund-payout-form">
                    <label>
                      Payout method
                      <select
                        onChange={(event) => setPayouts((current) => ({
                          ...current,
                          [refund.id]: { ...payout, method: event.target.value },
                        }))}
                        value={payout.method}
                      >
                        <option value="bkash">bKash</option>
                        <option value="nagad">Nagad</option>
                        <option value="bank_transfer">Bank transfer</option>
                        <option value="cash">Cash</option>
                        <option value="other">Other</option>
                      </select>
                    </label>
                    <label>
                      Transaction/reference
                      <input
                        maxLength="120"
                        onChange={(event) => setPayouts((current) => ({
                          ...current,
                          [refund.id]: { ...payout, reference: event.target.value },
                        }))}
                        placeholder={payout.method === "cash" ? "Optional for cash" : "Required for payout"}
                        required={payout.method !== "cash"}
                        value={payout.reference}
                      />
                    </label>
                    <button className="checkout-button" disabled={busyId === refund.id} onClick={() => recordPayout(refund)} type="button">
                      {busyId === refund.id ? "Saving…" : "Mark payout complete"}
                    </button>
                  </div>
                </article>
              );
            })}
            {completedRefunds.map((refund) => (
              <article className="refund-card refund-completed" key={refund.id}>
                <div className="refund-card-heading">
                  <div><strong>{refund.customerName}</strong><span>Order {refund.orderId} · {refund.method || "No payout required"}</span></div>
                  <span className={`status-pill status-${refund.status}`}>{refund.status.replace("_", " ")}</span>
                  <strong>{formatPrice(refund.amount)}</strong>
                </div>
                {refund.reference && <p className="refund-delivery-note">Reference: {refund.reference}</p>}
                {refund.paidAt && <p className="refund-delivery-note">Paid {formatDate(refund.paidAt)}</p>}
              </article>
            ))}
          </div>
        ) : <p className="loading-message">Approved returns that need a payout will appear here.</p>}
      </section>
    </div>
  );
}
