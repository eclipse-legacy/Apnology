"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState, useSyncExternalStore } from "react";
import AccountMenu from "@/components/account-menu";
import { apiRequest } from "@/lib/api-client";
import { getDiscountedPrice } from "@/lib/pricing";
import { getCartSnapshot, getServerCartSnapshot, parseCart, subscribeToCart, updateCart } from "@/lib/cart-store";

function formatPrice(amount) {
  return `৳${Number(amount || 0).toLocaleString("en-BD")}`;
}

export default function ProductPage() {
  const { productId } = useParams();
  const cartSnapshot = useSyncExternalStore(subscribeToCart, getCartSnapshot, getServerCartSnapshot);
  const [product, setProduct] = useState(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(true);
  const [selectedImage, setSelectedImage] = useState(0);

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
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") setError(requestError.message);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => controller.abort();
  }, [productId]);

  const cartCount = parseCart(cartSnapshot).reduce((total, item) => total + item.quantity, 0);

  function addToCart() {
    if (!product || product.stock < 1) return;
    updateCart((current) => {
      const existing = current.find((item) => item.productId === product.id);
      if (existing) {
        return current.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: Math.min(item.quantity + 1, 10) }
            : item,
        );
      }
      return [...current, { productId: product.id, quantity: 1 }];
    });
    setNotice(`${product.name} added to your bag.`);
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
          <Link className="bag-button" href="/#shop">Bag <span className="bag-count">{cartCount}</span></Link>
        </div>
      </header>
      <div className="product-detail-content">
        <p className="eyebrow"><Link href="/#shop">THE COLLECTION</Link> / PRODUCT DETAILS</p>
        {loading ? (
          <p className="loading-message">Loading product…</p>
        ) : error ? (
          <div className="configuration-alert" role="alert">{error}<p><Link href="/#shop">Back to the collection →</Link></p></div>
        ) : product && (
          <div className="product-detail-grid">
            <div className="product-detail-gallery">
              <div
                aria-label={`${product.name}, image ${selectedImage + 1}`}
                className="product-detail-art"
                role="img"
                style={product.imageUrls?.[selectedImage] ? { backgroundImage: `url("${product.imageUrls[selectedImage]}")` } : undefined}
              >
                {!product.imageUrls?.[selectedImage] && <span>{product.name.slice(0, 1).toUpperCase()}</span>}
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
                      style={{ backgroundImage: `url("${imageUrl}")` }}
                      type="button"
                    />
                  ))}
                </div>
              )}
            </div>
            <section className="product-detail-copy">
              <p className="eyebrow">{product.category.toUpperCase()}</p>
              <h1>{product.name}</h1>
              <p className="product-detail-price">
                {formatPrice(getDiscountedPrice(product.price, product.discountPercent))}
                {product.discountPercent > 0 && <del>{formatPrice(product.price)}</del>}
                <span>BDT{product.discountPercent > 0 ? ` · ${product.discountPercent}% off` : ""}</span>
              </p>
              <p className="product-detail-description">{product.description || "A considered essential for everyday living."}</p>
              <p className="product-detail-stock">{product.stock > 0 ? `${product.stock} in stock` : "Currently unavailable"}</p>
              <button className="checkout-button detail-add-button" disabled={product.stock < 1} onClick={addToCart} type="button">
                {product.stock > 0 ? "Add to bag" : "Sold out"} <span>+</span>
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
      </div>
    </main>
  );
}
