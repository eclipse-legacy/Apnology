"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import AccountMenu from "@/components/account-menu";
import { useAuth } from "@/components/auth-provider";
import ProductDescription from "@/components/product-description";
import ThemeToggle from "@/components/theme-toggle";
import { apiRequest } from "@/lib/api-client";
import {
  getDiscountedPrice,
  getMaxOrderQuantity,
  getOrderUnitPrice,
} from "@/lib/pricing";
import { getCartSnapshot, getServerCartSnapshot, parseCart, subscribeToCart, updateCart } from "@/lib/cart-store";

function formatPrice(amount) {
  return `৳${Number(amount || 0).toLocaleString("en-BD")}`;
}

export default function ProductPage() {
  const { productId } = useParams();
  const { user } = useAuth();
  const cartSnapshot = useSyncExternalStore(subscribeToCart, getCartSnapshot, getServerCartSnapshot);
  const [product, setProduct] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(0);
  const [selectedVariantId, setSelectedVariantId] = useState("");
  const [selectedPurchaseType, setSelectedPurchaseType] = useState("retail");
  const [selectedQuantity, setSelectedQuantity] = useState("1");
  const [reviews, setReviews] = useState([]);
  const [averageRating, setAverageRating] = useState(null);
  const [reviewCount, setReviewCount] = useState(0);
  const [reviewForm, setReviewForm] = useState({ rating: "5", title: "", body: "" });
  const [reviewBusy, setReviewBusy] = useState(false);
  const [reviewError, setReviewError] = useState("");
  const [reviewNotice, setReviewNotice] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    apiRequest(`/api/products?ids=${encodeURIComponent(productId)}`, { signal: controller.signal })
      .then((result) => {
        const foundProduct = result.products[0];
        if (!foundProduct) {
          setError("This product is no longer available.");
          return;
        }
        setProduct(foundProduct);
        setSelectedImage(0);
        setSelectedVariantId(foundProduct.variants?.find((variant) => variant.stock > 0)?.id || foundProduct.variants?.[0]?.id || "");
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [productId]);

  useEffect(() => {
    if (!product?.id) return undefined;
    const controller = new AbortController();
    apiRequest(`/api/products/${encodeURIComponent(product.id)}/reviews`, {
      signal: controller.signal,
    })
      .then((result) => {
        setReviews(result.reviews);
        setAverageRating(result.averageRating);
        setReviewCount(result.reviewCount);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setReviewError(requestError.message);
      });
    return () => controller.abort();
  }, [product?.id]);

  const cart = parseCart(cartSnapshot);
  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const selectedVariant = product?.variants?.find((variant) => variant.id === selectedVariantId);
  const selectedPrice = selectedVariant?.price ?? product?.price ?? 0;
  const selectedStock = product?.variants?.length
    ? selectedVariant?.stock || 0
    : product?.stock || 0;
  const wholesalePrice = selectedVariant?.wholesalePrice ?? product?.wholesalePrice;
  const wholesaleAvailable = Number.isSafeInteger(wholesalePrice) && wholesalePrice >= 1;
  const wholesaleMinQuantity = product?.wholesaleMinQuantity || 2;
  const selectedCartQuantity = cart
    .filter((item) =>
      item.productId === product?.id &&
      (item.variantId || "") === (selectedVariant?.id || ""),
    )
    .reduce((total, item) => total + item.quantity, 0);
  const selectedMaxQuantity = Math.max(
    getMaxOrderQuantity(selectedStock) - selectedCartQuantity,
    0,
  );
  const numericQuantity = Number(selectedQuantity);
  const minimumQuantity = selectedPurchaseType === "wholesale" ? wholesaleMinQuantity : 1;
  const selectedUnitPrice = getOrderUnitPrice(
    selectedPrice,
    selectedPurchaseType === "retail" ? product?.discountPercent || 0 : 0,
    selectedPurchaseType === "wholesale" && !wholesaleAvailable ? "retail" : selectedPurchaseType,
    wholesalePrice,
  );
  const canAddToCart = selectedStock > 0 &&
    Number.isSafeInteger(numericQuantity) &&
    numericQuantity >= minimumQuantity &&
    numericQuantity <= selectedMaxQuantity &&
    (selectedPurchaseType !== "wholesale" || wholesaleAvailable);

  function addToCart() {
    if (!product || !canAddToCart || (product.variants?.length && !selectedVariant)) return;
    updateCart((current) => {
      const variantId = selectedVariant?.id;
      const existing = current.find((item) =>
        item.productId === product.id &&
        (item.variantId || "") === (variantId || ""),
      );
      if (existing) {
        return current.map((item) =>
          item.productId === product.id &&
          (item.variantId || "") === (variantId || "")
            ? {
              ...item,
              quantity: item.quantity + numericQuantity,
              purchaseType: selectedPurchaseType,
            }
            : item,
        );
      }
      return [...current, {
        productId: product.id,
        ...(variantId ? { variantId } : {}),
        quantity: numericQuantity,
        purchaseType: selectedPurchaseType,
      }];
    });
    setNotice(`${product.name}${selectedVariant ? ` · ${selectedVariant.name}` : ""} added as a ${selectedPurchaseType} purchase.`);
  }

  async function submitReview(event) {
    event.preventDefault();
    if (!user?.emailVerified) return;
    setReviewBusy(true);
    setReviewError("");
    setReviewNotice("");
    try {
      await apiRequest(`/api/products/${encodeURIComponent(product.id)}/reviews`, {
        user,
        method: "POST",
        body: {
          rating: Number(reviewForm.rating),
          title: reviewForm.title,
          body: reviewForm.body,
        },
      });
      setReviewForm({ rating: "5", title: "", body: "" });
      setReviewNotice("Thanks for sharing. Your review will appear after it is approved.");
    } catch (requestError) {
      setReviewError(requestError.message);
    } finally {
      setReviewBusy(false);
    }
  }

  return (
    <main className="product-detail-page">
      <header className="site-header">
        <Link className="wordmark" href="/">apnology<span>.</span></Link>
        <nav className="main-nav" aria-label="Main navigation">
          <Link href="/#shop">Shop all</Link>
          <Link href="/#story">Our approach</Link>
        </nav>
        <div className="header-actions">
          <AccountMenu />
          <ThemeToggle />
          <Link className="bag-button" href="/#shop">Bag <span className="bag-count">{cartCount}</span></Link>
        </div>
      </header>
      <div className="product-detail-content">
        <p className="eyebrow"><Link href="/#shop">THE COLLECTION</Link> / PRODUCT DETAILS</p>
        {loading ? (
          <p className="loading-message is-loading" role="status">Loading product…</p>
        ) : error ? (
          <div className="configuration-alert" role="alert">{error}<p><Link href="/#shop">Back to the collection →</Link></p></div>
        ) : product && (
          <div className="product-detail-grid">
            <div className="product-detail-gallery">
              <div
                aria-label={`${product.name}, image ${selectedImage + 1}`}
                className="product-detail-art"
                role="img"
              >
                {product.imageUrls?.[selectedImage]
                  ? <span className="product-detail-image-zoom" style={{ backgroundImage: `url("${product.imageUrls[selectedImage]}")` }} aria-hidden="true" />
                  : <span className="product-detail-placeholder">{product.name.slice(0, 1).toUpperCase()}</span>}
              </div>
              {product.imageUrls?.length > 1 && (
                <div className="product-image-thumbnails" aria-label="Product images">
                  {product.imageUrls.map((imageUrl, index) => (
                    <button
                      aria-label={`Show product image ${index + 1}`}
                      aria-pressed={selectedImage === index}
                      className={selectedImage === index ? "selected" : ""}
                      key={`${imageUrl}-${index}`}
                      onClick={() => setSelectedImage(index)}
                      type="button"
                    >
                      <span className="product-thumbnail-zoom" style={{ backgroundImage: `url("${imageUrl}")` }} aria-hidden="true" />
                    </button>
                  ))}
                </div>
              )}
            </div>
            <section className="product-detail-copy">
              <p className="eyebrow">{product.category.toUpperCase()}</p>
              <h1>{product.name}</h1>
              {product.isFeatured && <span className="product-featured-badge">Featured product</span>}
              <p className="product-detail-price">
                {formatPrice(selectedUnitPrice)}
                {selectedPurchaseType === "retail" && product.discountPercent > 0 && <del>{formatPrice(selectedPrice)}</del>}
                <span>{selectedPurchaseType === "wholesale"
                  ? `BDT · wholesale unit price · minimum ${wholesaleMinQuantity}`
                  : `BDT${product.discountPercent > 0 ? ` · ${product.discountPercent}% off` : ""}`}</span>
              </p>
              <ProductDescription
                className="product-detail-description"
                description={product.description || "A considered essential for everyday living."}
              />
              {product.variants?.length > 0 && (
                <label className="variant-picker">
                  Choose an option
                  <select onChange={(event) => {
                    const variantId = event.target.value;
                    const variant = product.variants.find((entry) => entry.id === variantId);
                    setSelectedVariantId(variantId);
                    if (selectedPurchaseType === "wholesale" &&
                      !Number.isSafeInteger(variant?.wholesalePrice ?? product.wholesalePrice)) {
                      setSelectedPurchaseType("retail");
                      setSelectedQuantity("1");
                    }
                  }} value={selectedVariantId}>
                    {product.variants.map((variant) => (
                      <option key={variant.id} value={variant.id}>
                        {variant.name} · {formatPrice(getDiscountedPrice(variant.price, product.discountPercent))} · {variant.stock > 0 ? `${variant.stock} in stock` : "Sold out"}
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <fieldset className="purchase-mode-picker">
                <legend>Purchase type</legend>
                <label>
                  <input
                    checked={selectedPurchaseType === "retail"}
                    name="purchase-type"
                    onChange={() => {
                      setSelectedPurchaseType("retail");
                      setSelectedQuantity("1");
                    }}
                    type="radio"
                    value="retail"
                  />
                  <span><strong>Normal purchase</strong><small>Regular price and current retail discount</small></span>
                </label>
                {wholesaleAvailable && (
                  <label>
                    <input
                      checked={selectedPurchaseType === "wholesale"}
                      disabled={selectedStock < wholesaleMinQuantity}
                      name="purchase-type"
                      onChange={() => {
                        setSelectedPurchaseType("wholesale");
                        setSelectedQuantity(String(Math.max(Number(selectedQuantity) || 1, wholesaleMinQuantity)));
                      }}
                      type="radio"
                      value="wholesale"
                    />
                    <span><strong>Wholesale · {formatPrice(wholesalePrice)} each</strong><small>Minimum {wholesaleMinQuantity} units; wholesale price is separate from retail discount.</small></span>
                  </label>
                )}
              </fieldset>
              <p className="product-detail-stock">{selectedStock > 0 ? `${selectedStock} in stock` : "Currently unavailable"}</p>
              <label className="product-quantity-picker">
                Quantity
                <input
                  max={selectedMaxQuantity}
                  min={minimumQuantity}
                  onChange={(event) => setSelectedQuantity(event.target.value)}
                  required
                  type="number"
                  value={selectedQuantity}
                />
              </label>
              <button className="checkout-button detail-add-button" disabled={!canAddToCart} onClick={addToCart} type="button">
                {selectedStock < 1 ? "Sold out" : selectedMaxQuantity < minimumQuantity ? "Stock limit reached" : "Add to bag"} <span>+</span>
              </button>
              {notice && <p className="form-success" role="status">{notice}</p>}
              <div className="product-detail-policies">
                <p><span>↗</span> Cash on delivery available</p>
                <p><span>✳</span> Delivery fees shown at checkout</p>
                <p><span>♡</span> Product details and stock are verified when ordering</p>
              </div>
              <Link className="back-link" href="/#shop">← Back to the collection</Link>
            </section>
          </div>
        )}
        {product && !loading && !error && (
          <section aria-labelledby="product-reviews-title" className="product-reviews">
            <div className="product-reviews-heading">
              <div>
                <p className="eyebrow">CUSTOMER NOTES</p>
                <h2 id="product-reviews-title">Product reviews</h2>
              </div>
              <p>{averageRating ? `★ ${averageRating} · ${reviewCount} review${reviewCount === 1 ? "" : "s"}` : "No approved reviews yet"}</p>
            </div>
            {reviewError && <p className="form-error" role="alert">{reviewError}</p>}
            {reviewNotice && <p className="form-success" role="status">{reviewNotice}</p>}
            {user?.emailVerified ? (
              <form className="product-review-form" onSubmit={submitReview}>
                <h3>Share your experience</h3>
                <p>Reviews are available to customers with a delivered order and are published after moderation.</p>
                <label>Rating
                  <select onChange={(event) => setReviewForm({ ...reviewForm, rating: event.target.value })} value={reviewForm.rating}>
                    {[5, 4, 3, 2, 1].map((rating) => <option key={rating} value={rating}>{rating} star{rating === 1 ? "" : "s"}</option>)}
                  </select>
                </label>
                <label>Title (optional)
                  <input maxLength="100" onChange={(event) => setReviewForm({ ...reviewForm, title: event.target.value })} value={reviewForm.title} />
                </label>
                <label>Your review
                  <textarea maxLength="1000" minLength="10" onChange={(event) => setReviewForm({ ...reviewForm, body: event.target.value })} required rows="4" value={reviewForm.body} />
                </label>
                <button className="checkout-button admin-save" disabled={reviewBusy} type="submit">{reviewBusy ? "Submitting…" : "Submit review"} <span>→</span></button>
              </form>
            ) : (
              <p className="product-review-signin"><Link href="/login">Sign in with a verified account</Link> to review after a delivered purchase.</p>
            )}
            {reviews.length ? (
              <div className="product-review-list">
                {reviews.map((review) => (
                  <article className="product-review-card" key={review.id}>
                    <p className="product-review-rating" aria-label={`${review.rating} out of 5 stars`}>{"★".repeat(review.rating)}{"☆".repeat(5 - review.rating)}</p>
                    {review.title && <h3>{review.title}</h3>}
                    <p>{review.body}</p>
                    <small>{review.customerName} · {review.createdAt ? new Intl.DateTimeFormat("en-BD", { dateStyle: "medium" }).format(new Date(review.createdAt)) : "Recent"}</small>
                  </article>
                ))}
              </div>
            ) : (
              <p className="product-review-empty">Approved customer reviews will appear here.</p>
            )}
          </section>
        )}
      </div>
    </main>
  );
}
