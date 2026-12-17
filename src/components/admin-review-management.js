"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";

const dateFormat = new Intl.DateTimeFormat("en-BD", { dateStyle: "medium" });

export default function AdminReviewManagement({ user }) {
  const [reviews, setReviews] = useState([]);
  const [filter, setFilter] = useState("pending");
  const [loading, setLoading] = useState(true);
  const [busyReview, setBusyReview] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/admin/reviews", { user, signal: controller.signal })
      .then((result) => setReviews(result.reviews))
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [user]);

  async function moderateReview(review, status) {
    setBusyReview(review.id);
    setError("");
    try {
      await apiRequest(`/api/admin/reviews/${encodeURIComponent(review.id)}`, {
        user,
        method: "PATCH",
        body: { status },
      });
      setReviews((current) => current.map((entry) =>
        entry.id === review.id ? { ...entry, status } : entry,
      ));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyReview("");
    }
  }

  const visibleReviews = filter === "all"
    ? reviews
    : reviews.filter((review) => review.status === filter);

  return (
    <section className="admin-panel admin-reviews-panel">
      <div className="admin-panel-heading">
        <div><p className="eyebrow">CUSTOMER FEEDBACK</p><h2>Product reviews</h2></div>
        <label className="review-filter">
          Show
          <select onChange={(event) => setFilter(event.target.value)} value={filter}>
            <option value="pending">Pending</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
            <option value="all">All reviews</option>
          </select>
        </label>
      </div>
      {error && <div className="form-error" role="alert">{error}</div>}
      {loading ? (
        <p className="loading-message is-loading" role="status">Loading customer reviews…</p>
      ) : visibleReviews.length ? (
        <div className="admin-review-list">
          {visibleReviews.map((review) => (
            <article className="admin-review-row" key={review.id}>
              <div className="admin-review-heading">
                <div><strong>{review.productName || review.productId}</strong><span>{review.customerName} · {dateFormat.format(new Date(review.createdAt))}</span></div>
                <span className={`status-pill status-${review.status}`}>{review.status}</span>
              </div>
              <p className="admin-review-stars" aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</p>
              {review.title && <h3>{review.title}</h3>}
              <p className="admin-review-body">{review.body}</p>
              {review.status === "pending" && (
                <div className="admin-review-actions">
                  <button className="secondary-button" disabled={busyReview === review.id} onClick={() => moderateReview(review, "rejected")} type="button">Reject</button>
                  <button className="secondary-button" disabled={busyReview === review.id} onClick={() => moderateReview(review, "approved")} type="button">{busyReview === review.id ? "Saving…" : "Approve review"}</button>
                </div>
              )}
            </article>
          ))}
        </div>
      ) : (
        <p className="loading-message">{filter === "pending" ? "No reviews need moderation." : "No reviews in this view."}</p>
      )}
    </section>
  );
}
