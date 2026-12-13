"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { apiRequest } from "@/lib/api-client";
import SignOutButton from "@/components/sign-out-button";

const categories = ["Home", "Accessories", "Kitchen", "Workspace"];
const nextStatuses = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["processing", "cancelled"],
  processing: ["shipped"],
  shipped: ["delivered"],
  delivered: [],
  cancelled: [],
};
const emptyProduct = {
  name: "",
  category: "Home",
  description: "",
  price: "",
  discountPercent: "0",
  stock: "",
  imageUrls: "",
  isActive: true,
};

function parseImageUrls(value) {
  return value.split(",").map((url) => url.trim()).filter(Boolean);
}

function formatPrice(amount) {
  return `৳${Number(amount || 0).toLocaleString("en-BD")}`;
}

export default function AdminPage() {
  const { user, role, loading: authLoading, configured } = useAuth();
  const [activeTab, setActiveTab] = useState("products");
  const [products, setProducts] = useState([]);
  const [orders, setOrders] = useState([]);
  const [settings, setSettings] = useState({ insideDhakaFee: 80, outsideDhakaFee: 120 });
  const [productForm, setProductForm] = useState(emptyProduct);
  const [editingProduct, setEditingProduct] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [busyOrder, setBusyOrder] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const fetchDashboard = useCallback((signal) => Promise.all([
      apiRequest("/api/admin/products", { user, signal }),
      apiRequest("/api/admin/orders", { user, signal }),
      role === "super_admin"
        ? apiRequest("/api/admin/settings", { user, signal })
        : Promise.resolve({ insideDhakaFee: 80, outsideDhakaFee: 120 }),
    ]), [role, user]);

  const loadDashboard = useCallback(async (signal) => {
    const [productData, orderData, settingData] = await fetchDashboard(signal);
    setProducts(productData.products);
    setOrders(orderData.orders);
    setSettings(settingData);
    setLoadedUserId(user.uid);
  }, [fetchDashboard, user]);

  useEffect(() => {
    if (authLoading || !user?.emailVerified || !["admin", "super_admin"].includes(role)) return undefined;
    const controller = new AbortController();
    fetchDashboard(controller.signal)
      .then(([productData, orderData, settingData]) => {
        setProducts(productData.products);
        setOrders(orderData.orders);
        setSettings(settingData);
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
  }, [authLoading, fetchDashboard, user, role]);

  function editProduct(product) {
    setEditingProduct(product.id);
    setProductForm({
      name: product.name,
      category: product.category,
      description: product.description || "",
      price: String(product.price),
      discountPercent: String(product.discountPercent || 0),
      stock: String(product.stock),
      imageUrls: (product.imageUrls || []).join(", "),
      isActive: product.isActive,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetProductForm() {
    setEditingProduct("");
    setProductForm(emptyProduct);
  }

  async function saveProduct(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    const payload = {
      name: productForm.name,
      category: productForm.category,
      description: productForm.description,
      price: Number(productForm.price),
      discountPercent: Number(productForm.discountPercent),
      stock: Number(productForm.stock),
      imageUrls: parseImageUrls(productForm.imageUrls),
      isActive: productForm.isActive,
    };
    try {
      await apiRequest(
        editingProduct
          ? `/api/admin/products/${encodeURIComponent(editingProduct)}`
          : "/api/admin/products",
        { user, method: editingProduct ? "PATCH" : "POST", body: payload },
      );
      await loadDashboard();
      setMessage(editingProduct ? "Product updated." : "Product created.");
      resetProductForm();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function uploadImage(event) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";
    if (!files.length) return;
    const currentUrls = parseImageUrls(productForm.imageUrls);
    if (currentUrls.length + files.length > 8) {
      setError("A product can have up to 8 images. Remove an image or select fewer files.");
      return;
    }
    if (files.some((file) => file.size > 8 * 1024 * 1024)) {
      setError("Product images must be 8 MB or smaller.");
      return;
    }

    setUploadingImage(true);
    setError("");
    setMessage("");
    try {
      for (const file of files) {
        const { uploadUrl, imageUrl } = await apiRequest("/api/admin/images/upload-url", {
          user,
          method: "POST",
          body: { contentType: file.type, size: file.size },
        });
        const response = await fetch(uploadUrl, {
          method: "PUT",
          headers: { "Content-Type": file.type },
          body: file,
        });
        if (!response.ok) {
          throw new Error("Image upload failed. Check the R2 bucket CORS settings and try again.");
        }
        currentUrls.push(imageUrl);
        setProductForm((current) => ({ ...current, imageUrls: currentUrls.join(", ") }));
      }
      setMessage(`${files.length} image${files.length === 1 ? "" : "s"} uploaded. Save the product to attach them to the catalog.`);
    } catch (uploadError) {
      setError(uploadError.message);
    } finally {
      setUploadingImage(false);
    }
  }

  async function updateOrderStatus(orderId, status) {
    setBusyOrder(orderId);
    setError("");
    setMessage("");
    try {
      await apiRequest(`/api/admin/orders/${encodeURIComponent(orderId)}`, {
        user,
        method: "PATCH",
        body: { status },
      });
      await loadDashboard();
      setMessage(`Order ${orderId} updated.`);
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusyOrder("");
    }
  }

  async function saveSettings(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const saved = await apiRequest("/api/admin/settings", {
        user,
        method: "PATCH",
        body: {
          insideDhakaFee: Number(settings.insideDhakaFee),
          outsideDhakaFee: Number(settings.outsideDhakaFee),
        },
      });
      setSettings(saved);
      setMessage("Delivery settings saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <main className="admin-page">
      <header className="admin-header">
        <Link className="wordmark" href="/">apnology<span>.</span></Link>
        <div className="admin-header-actions">
          <span>{user?.email}</span>
          <Link href="/account/profile">Profile</Link>
          <Link href="/">View store ↗</Link>
          {user && <SignOutButton className="admin-sign-out" />}
        </div>
      </header>
      <div className="admin-shell">
        <aside className="admin-sidebar">
          <p className="eyebrow">STORE MANAGEMENT</p>
          <h1>Good morning.</h1>
          <p className="admin-user-role">{role.replace("_", " ")} access</p>
          <nav aria-label="Admin sections" className="admin-tabs">
            {[
              ["products", "Products"],
              ["orders", "Orders"],
              ...(role === "super_admin" ? [["settings", "Delivery settings"]] : []),
            ].map(([tab, title]) => (
              <button
                aria-pressed={activeTab === tab}
                className={activeTab === tab ? "admin-tab active" : "admin-tab"}
                key={tab}
                onClick={() => setActiveTab(tab)}
                type="button"
              >
                {title}
                {tab === "orders" && <span>{orders.filter((order) => !["delivered", "cancelled"].includes(order.status)).length}</span>}
              </button>
            ))}
          </nav>
          <div className="admin-sidebar-note">
            <span>✳</span>
            <p>Every good detail helps make a better everyday.</p>
          </div>
        </aside>

        <section className="admin-main">
          {!configured ? (
            <div className="configuration-alert">Configure Firebase to use protected store management. See the Firebase setup in README.</div>
          ) : authLoading ? (
            <p className="loading-message">Checking your account…</p>
          ) : !user ? (
            <div className="empty-orders"><p>Sign in with an authorized staff account to manage the store.</p><Link className="primary-button" href="/login">Sign in <span>→</span></Link></div>
          ) : !user.emailVerified ? (
            <div className="configuration-alert">Verify your email before using store management. <Link href="/login">Open verification options →</Link></div>
          ) : !["admin", "super_admin"].includes(role) ? (
            <div className="configuration-alert">Your account does not have staff access. Contact the store owner.</div>
          ) : (
            <>
              {error && <div className="form-error admin-alert" role="alert">{error}</div>}
              {message && <div className="form-success admin-alert" role="status">{message}</div>}
              {loading || loadedUserId !== user.uid ? <p className="loading-message">Loading store data…</p> : (
                <>
                  {activeTab === "products" && (
                    <div className="admin-panel">
                      <div className="admin-panel-heading">
                        <div><p className="eyebrow">THE CATALOG</p><h2>{editingProduct ? "Edit product" : "Products"}</h2></div>
                        <span>{products.length} items</span>
                      </div>
                      <form className="admin-product-form" onSubmit={saveProduct}>
                        <div className="admin-form-grid">
                          <label>Product name<input maxLength="120" onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} required value={productForm.name} /></label>
                          <label>Category<select onChange={(event) => setProductForm({ ...productForm, category: event.target.value })} value={productForm.category}>{categories.map((category) => <option key={category}>{category}</option>)}</select></label>
                          <label>Price (BDT)<input inputMode="numeric" min="1" onChange={(event) => setProductForm({ ...productForm, price: event.target.value })} required type="number" value={productForm.price} /></label>
                          <label>Discount (%)<input max="100" min="0" onChange={(event) => setProductForm({ ...productForm, discountPercent: event.target.value })} required type="number" value={productForm.discountPercent} /></label>
                          <label>Stock quantity<input inputMode="numeric" min="0" onChange={(event) => setProductForm({ ...productForm, stock: event.target.value })} required type="number" value={productForm.stock} /></label>
                          <label className="admin-field-wide">Description<textarea maxLength="2000" onChange={(event) => setProductForm({ ...productForm, description: event.target.value })} rows="2" value={productForm.description} /></label>
                          <label className="admin-field-wide">Image URLs (HTTPS, comma-separated)<input onChange={(event) => setProductForm({ ...productForm, imageUrls: event.target.value })} placeholder="https://images.example.com/product.webp" value={productForm.imageUrls} /></label>
                          <label className="admin-field-wide image-upload-field">
                            Upload images to Cloudflare R2
                            <input accept="image/jpeg,image/png,image/webp,image/avif" disabled={uploadingImage || parseImageUrls(productForm.imageUrls).length >= 8} multiple onChange={uploadImage} type="file" />
                            <span>{uploadingImage ? "Uploading securely…" : `${parseImageUrls(productForm.imageUrls).length}/8 images · select multiple · JPEG, PNG, WebP, or AVIF · 8 MB each`}</span>
                          </label>
                          {parseImageUrls(productForm.imageUrls).length > 0 && (
                            <div className="image-preview-list admin-field-wide" aria-label="Product images">
                              {parseImageUrls(productForm.imageUrls).map((imageUrl, index) => (
                                <div className="image-preview" key={`${imageUrl}-${index}`}>
                                  <div
                                    aria-label={`Product image ${index + 1}`}
                                    role="img"
                                    style={{ backgroundImage: `url("${imageUrl}")` }}
                                  />
                                  <button aria-label={`Remove product image ${index + 1}`} onClick={() => setProductForm((current) => ({
                                    ...current,
                                    imageUrls: parseImageUrls(current.imageUrls).filter((_, imageIndex) => imageIndex !== index).join(", "),
                                  }))} type="button">×</button>
                                </div>
                              ))}
                            </div>
                          )}
                        </div>
                        <div className="admin-form-actions">
                          <label className="checkbox-label"><input checked={productForm.isActive} onChange={(event) => setProductForm({ ...productForm, isActive: event.target.checked })} type="checkbox" /> Active in storefront</label>
                          <div>
                            {editingProduct && <button className="secondary-button" onClick={resetProductForm} type="button">Cancel edit</button>}
                            <button className="checkout-button admin-save" disabled={saving} type="submit">{saving ? "Saving…" : editingProduct ? "Save changes" : "Add product"} <span>→</span></button>
                          </div>
                        </div>
                      </form>
                      <div className="admin-product-list">
                        {products.map((product) => (
                          <article className="admin-product-row" key={product.id}>
                            <div className="admin-product-summary">
                              <span className={product.isActive ? "availability-dot" : "availability-dot inactive"} />
                              <div><strong>{product.name}</strong><span>{product.category} · {formatPrice(product.price)}{product.discountPercent > 0 ? ` · ${product.discountPercent}% off` : ""} · {product.stock} in stock</span></div>
                            </div>
                            <button className="secondary-button" onClick={() => editProduct(product)} type="button">Edit</button>
                          </article>
                        ))}
                        {products.length === 0 && <p className="loading-message">The catalog is empty. Add your first product above.</p>}
                      </div>
                    </div>
                  )}

                  {activeTab === "orders" && (
                    <div className="admin-panel">
                      <div className="admin-panel-heading">
                        <div><p className="eyebrow">FULFILLMENT</p><h2>Recent orders</h2></div>
                        <span>{orders.length} orders</span>
                      </div>
                      {orders.length === 0 ? <p className="loading-message">No orders have been placed yet.</p> : (
                        <div className="admin-order-list">
                          {orders.map((order) => (
                            <article className="admin-order-card" key={order.id}>
                              <div className="admin-order-top">
                                <div><strong>{order.id}</strong><span>{order.customer?.name} · {order.customer?.phone}{order.guestCheckout ? " · Guest checkout" : ""}</span></div>
                                <span className={`status-pill status-${order.status}`}>{order.status}</span>
                              </div>
                              <p className="admin-order-address">
                                {order.customer?.address} · {order.customer?.deliveryArea === "inside_dhaka" ? "Inside Dhaka" : order.customer?.deliveryArea === "outside_dhaka" ? "Outside Dhaka" : "Area not recorded"} · Delivery {formatPrice(order.deliveryFee)}
                              </p>
                              <div className="admin-order-lines">
                                {order.items.map((item) => <span key={item.productId}>{item.name} × {item.quantity}</span>)}
                              </div>
                              <div className="admin-order-bottom">
                                <strong>{formatPrice(order.total)} <small>COD</small></strong>
                                <label>
                                  Update status
                                  <select disabled={busyOrder === order.id} onChange={(event) => updateOrderStatus(order.id, event.target.value)} value="">
                                    <option value="" disabled>Choose next step</option>
                                    {(nextStatuses[order.status] || []).map((status) => <option key={status} value={status}>{status}</option>)}
                                  </select>
                                </label>
                              </div>
                            </article>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {activeTab === "settings" && (
                    <div className="admin-panel admin-settings-panel">
                      <div className="admin-panel-heading">
                        <div><p className="eyebrow">STORE POLICY</p><h2>Delivery fees</h2></div>
                      </div>
                      <p className="admin-settings-copy">Set delivery fees by customer location. Fees are charged on every order; customers cannot submit their own delivery fee.</p>
                      <form className="admin-product-form settings-form" onSubmit={saveSettings}>
                        <label>Inside Dhaka (BDT)<input min="0" onChange={(event) => setSettings({ ...settings, insideDhakaFee: event.target.value })} required type="number" value={settings.insideDhakaFee} /></label>
                        <label>Outside Dhaka (BDT)<input min="0" onChange={(event) => setSettings({ ...settings, outsideDhakaFee: event.target.value })} required type="number" value={settings.outsideDhakaFee} /></label>
                        <button className="checkout-button admin-save" disabled={saving} type="submit">{saving ? "Saving…" : "Save delivery fees"} <span>→</span></button>
                      </form>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
