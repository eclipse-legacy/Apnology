"use client";

import { useEffect, useState } from "react";
import { apiRequest } from "@/lib/api-client";

export default function AdminProductInsights({ user }) {
  const [bestSellers, setBestSellers] = useState([]);
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/admin/products/insights", { user, signal: controller.signal })
      .then((result) => setBestSellers(result.bestSellers))
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      });
    return () => controller.abort();
  }, [user]);

  return (
    <section className="admin-panel admin-product-insights">
      <div className="admin-panel-heading">
        <div><p className="eyebrow">CUSTOMER FAVOURITES</p><h2>Best-selling products</h2></div>
        <span>Excludes cancelled orders</span>
      </div>
      {error ? (
        <div className="form-error" role="alert">{error}</div>
      ) : bestSellers.length ? (
        <div className="best-seller-list">
          {bestSellers.map((product, index) => (
            <article className="best-seller-row" key={product.id}>
              <span className="best-seller-rank">{index + 1}</span>
              <div><strong>{product.name}</strong><small>{product.category}{product.isActive ? "" : " · Archived"}</small></div>
              <span className="best-seller-quantity">{product.quantitySold} sold</span>
            </article>
          ))}
        </div>
      ) : (
        <p className="loading-message">Sales rankings will appear after the first order.</p>
      )}
    </section>
  );
}
