"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { apiRequest } from "@/lib/api-client";
import ProductDescription from "@/components/product-description";
import SignOutButton from "@/components/sign-out-button";
import ThemeToggle from "@/components/theme-toggle";
import AdminOverview from "@/components/admin-overview";
import AdminOrderManagement from "@/components/admin-order-management";
import AdminProductInsights from "@/components/admin-product-insights";
import AdminReviewManagement from "@/components/admin-review-management";
import AdminAnalytics from "@/components/admin-analytics";
import AdminInventory from "@/components/admin-inventory";
import AdminCustomers from "@/components/admin-customers";
import AdminReturns from "@/components/admin-returns";

const emptyProduct = {
  name: "",
  category: "Home",
  subcategory: "",
  description: "",
  price: "",
  costPrice: "",
  discountPercent: "0",
  wholesalePrice: "",
  wholesaleMinQuantity: "2",
  stock: "",
  sku: "",
  barcode: "",
  variants: [],
  imageUrls: "",
  isActive: true,
  isFeatured: false,
};

function parseImageUrls(value) {
  return value.split(",").map((url) => url.trim()).filter(Boolean);
}

function formatPrice(amount) {
  return `৳${Number(amount || 0).toLocaleString("en-BD")}`;
}

export default function AdminPage() {
  const { user, role, loading: authLoading, configured } = useAuth();
  const [activeTab, setActiveTab] = useState("overview");
  const [products, setProducts] = useState([]);
  const [selectedProductIds, setSelectedProductIds] = useState(new Set());
  const [productCursor, setProductCursor] = useState(null);
  const [hasMoreProducts, setHasMoreProducts] = useState(false);
  const [loadingMoreProducts, setLoadingMoreProducts] = useState(false);
  const [bulkRemovingProducts, setBulkRemovingProducts] = useState(false);
  const [orders, setOrders] = useState([]);
  const [orderCursor, setOrderCursor] = useState(null);
  const [hasMoreOrders, setHasMoreOrders] = useState(false);
  const [loadingMoreOrders, setLoadingMoreOrders] = useState(false);
  const [settings, setSettings] = useState({ insideDhakaFee: 80, outsideDhakaFee: 120 });
  const [categories, setCategories] = useState([]);
  const [manageCategoryId, setManageCategoryId] = useState("");
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newSubcategoryName, setNewSubcategoryName] = useState("");
  const [productForm, setProductForm] = useState(emptyProduct);
  const descriptionTextareaRef = useRef(null);
  const [editingProduct, setEditingProduct] = useState("");
  const [loading, setLoading] = useState(false);
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [descriptionEditorError, setDescriptionEditorError] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const fetchDashboard = useCallback((signal) => Promise.all([
      apiRequest("/api/admin/products", { user, signal }),
      apiRequest("/api/admin/orders", { user, signal }),
      apiRequest("/api/categories", { user, signal }),
      role === "super_admin"
        ? apiRequest("/api/admin/settings", { user, signal })
        : Promise.resolve({ insideDhakaFee: 80, outsideDhakaFee: 120 }),
    ]), [role, user]);

  const loadDashboard = useCallback(async (signal) => {
    const [productData, orderData, categoryData, settingData] = await fetchDashboard(signal);
    setProducts(productData.products);
    setProductCursor(productData.nextCursor);
    setHasMoreProducts(Boolean(productData.nextCursor));
    setOrders(orderData.orders);
    setOrderCursor(orderData.nextCursor);
    setHasMoreOrders(Boolean(orderData.nextCursor));
    setCategories(categoryData.categories);
    setManageCategoryId((current) => current || categoryData.categories[0]?.id || "");
    setSettings(settingData);
    setLoadedUserId(user.uid);
  }, [fetchDashboard, user]);

  useEffect(() => {
    if (authLoading || !user?.emailVerified || !["admin", "super_admin"].includes(role)) return undefined;
    const controller = new AbortController();
    fetchDashboard(controller.signal)
      .then(([productData, orderData, categoryData, settingData]) => {
        setProducts(productData.products);
        setProductCursor(productData.nextCursor);
        setHasMoreProducts(Boolean(productData.nextCursor));
        setOrders(orderData.orders);
        setOrderCursor(orderData.nextCursor);
        setHasMoreOrders(Boolean(orderData.nextCursor));
        setCategories(categoryData.categories);
        setManageCategoryId(categoryData.categories[0]?.id || "");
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
      subcategory: product.subcategory || "",
      description: product.description || "",
      price: String(product.price),
      costPrice: Number.isSafeInteger(product.costPrice) ? String(product.costPrice) : "",
      discountPercent: String(product.discountPercent || 0),
      wholesalePrice: Number.isSafeInteger(product.wholesalePrice)
        ? String(product.wholesalePrice)
        : "",
      wholesaleMinQuantity: String(product.wholesaleMinQuantity || 2),
      stock: String(product.stock),
      sku: product.sku || "",
      barcode: product.barcode || "",
      variants: (product.variants || []).map((variant) => ({
        ...variant,
        price: String(variant.price),
        costPrice: Number.isSafeInteger(variant.costPrice) ? String(variant.costPrice) : "",
        wholesalePrice: Number.isSafeInteger(variant.wholesalePrice)
          ? String(variant.wholesalePrice)
          : "",
        stock: String(variant.stock),
      })),
      imageUrls: (product.imageUrls || []).join(", "),
      isActive: product.isActive,
      isFeatured: product.isFeatured === true,
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function resetProductForm() {
    setEditingProduct("");
    setProductForm(emptyProduct);
    setDescriptionEditorError("");
  }

  function formatDescriptionSelection(format) {
    const descriptionTextarea = descriptionTextareaRef.current;
    if (!descriptionTextarea) return;
    const { selectionStart, selectionEnd } = descriptionTextarea;
    if (selectionStart === selectionEnd ||
      !productForm.description.slice(selectionStart, selectionEnd).trim()) {
      setDescriptionEditorError("Select text in the description before applying formatting.");
      return;
    }

    let updatedDescription;
    let selectionAfter;
    if (format === "bold" || format === "highlight") {
      const marker = format === "bold" ? "**" : "==";
      const selectedText = productForm.description.slice(selectionStart, selectionEnd);
      updatedDescription = `${productForm.description.slice(0, selectionStart)}${marker}${selectedText}${marker}${productForm.description.slice(selectionEnd)}`;
      selectionAfter = { start: selectionStart + marker.length, end: selectionEnd + marker.length };
    } else {
      const headingLevel = Number(format);
      const lineStart = productForm.description.lastIndexOf("\n", selectionStart - 1) + 1;
      const selectedEnd = productForm.description[selectionEnd - 1] === "\n"
        ? selectionEnd - 1
        : selectionEnd;
      const nextLineBreak = productForm.description.indexOf("\n", selectedEnd);
      const lineEnd = nextLineBreak === -1 ? productForm.description.length : nextLineBreak;
      const selectedLines = productForm.description.slice(lineStart, lineEnd);
      const headingMarker = `${"#".repeat(headingLevel)} `;
      const formattedLines = selectedLines.split("\n").map((line) => {
        const content = line.replace(/^#{3,6}[ \t]+/, "");
        return content.trim() ? `${headingMarker}${content}` : "";
      }).join("\n");
      updatedDescription = `${productForm.description.slice(0, lineStart)}${formattedLines}${productForm.description.slice(lineEnd)}`;
      selectionAfter = { start: lineStart + formattedLines.length, end: lineStart + formattedLines.length };
    }

    if (updatedDescription.length > 2000) {
      setDescriptionEditorError("Description is too long to add formatting. Remove some text and try again.");
      return;
    }

    setDescriptionEditorError("");
    setProductForm((current) => ({
      ...current,
      description: updatedDescription,
    }));
    requestAnimationFrame(() => {
      descriptionTextarea.focus();
      descriptionTextarea.setSelectionRange(selectionAfter.start, selectionAfter.end);
    });
  }

  async function saveProduct(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    const payload = {
      name: productForm.name,
      category: productForm.category,
      subcategory: productForm.subcategory,
      description: productForm.description,
      price: Number(productForm.price),
      costPrice: productForm.costPrice === "" ? null : Number(productForm.costPrice),
      discountPercent: Number(productForm.discountPercent),
      wholesalePrice: productForm.wholesalePrice === ""
        ? null
        : Number(productForm.wholesalePrice),
      wholesaleMinQuantity: Number(productForm.wholesaleMinQuantity),
      stock: Number(productForm.stock),
      sku: productForm.sku,
      barcode: productForm.barcode,
      variants: productForm.variants.map((variant) => ({
        ...variant,
        price: Number(variant.price),
        costPrice: variant.costPrice === "" ? null : Number(variant.costPrice),
        wholesalePrice: variant.wholesalePrice === "" ? null : Number(variant.wholesalePrice),
        stock: Number(variant.stock),
      })),
      imageUrls: parseImageUrls(productForm.imageUrls),
      isActive: productForm.isActive,
      isFeatured: productForm.isFeatured,
    };
    try {
      const result = await apiRequest(
        editingProduct
          ? `/api/admin/products/${encodeURIComponent(editingProduct)}`
          : "/api/admin/products",
        { user, method: editingProduct ? "PATCH" : "POST", body: payload },
      );
      await loadDashboard();
      if (!editingProduct) {
        setProducts((current) => [
          result.product,
          ...current.filter((product) => product.id !== result.product.id),
        ]);
      }
      setMessage(editingProduct ? "Product updated." : "Product created.");
      resetProductForm();
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  function updateVariant(index, field, value) {
      setProductForm((current) => {
        const variants = current.variants.map((variant, variantIndex) =>
          variantIndex === index ? { ...variant, [field]: value } : variant,
        );
        if (!variants.length) return { ...current, variants };
        const prices = variants.map((variant) => Number(variant.price)).filter((price) => Number.isSafeInteger(price) && price > 0);
        return {
          ...current,
          variants,
          price: prices.length ? String(Math.min(...prices)) : current.price,
          stock: String(variants.reduce((sum, variant) => sum + (Number(variant.stock) || 0), 0)),
        };
      });
    }

  function addVariant() {
      setProductForm((current) => ({
        ...current,
        variants: [
          ...current.variants,
          {
            id: window.crypto.randomUUID(),
            name: "",
            sku: "",
            barcode: "",
            costPrice: "",
            wholesalePrice: "",
            price: current.price || "1",
            stock: current.variants.length ? "0" : current.stock || "0",
          },
        ],
      }));
    }

  function removeVariant(index) {
      setProductForm((current) => {
        const variants = current.variants.filter((_, variantIndex) => variantIndex !== index);
        if (!variants.length) return { ...current, variants };
        const prices = variants.map((variant) => Number(variant.price)).filter((price) => Number.isSafeInteger(price) && price > 0);
        return {
          ...current,
          variants,
          price: prices.length ? String(Math.min(...prices)) : current.price,
          stock: String(variants.reduce((sum, variant) => sum + (Number(variant.stock) || 0), 0)),
        };
      });
    }

  async function loadMoreProducts() {
      if (!productCursor || loadingMoreProducts || bulkRemovingProducts) return;
      setLoadingMoreProducts(true);
      setError("");
      try {
        const result = await apiRequest(
          `/api/admin/products?cursor=${encodeURIComponent(productCursor)}`,
          { user },
        );
        setProducts((current) => {
          const existingIds = new Set(current.map((product) => product.id));
          return [...current, ...result.products.filter((product) => !existingIds.has(product.id))];
        });
        setProductCursor(result.nextCursor);
        setHasMoreProducts(Boolean(result.nextCursor));
      } catch (requestError) {
        setError(requestError.message);
      } finally {
        setLoadingMoreProducts(false);
      }
    }

  async function manageCategories(event, kind) {
      event.preventDefault();
      const name = kind === "category" ? newCategoryName : newSubcategoryName;
      setError("");
      setMessage("");
      try {
        const result = await apiRequest("/api/categories", {
          user,
          method: "POST",
          body: {
            kind,
            ...(kind === "subcategory" ? { categoryId: manageCategoryId } : {}),
            name,
          },
        });
        setCategories(result.categories);
        if (kind === "category") {
          const created = result.categories.find((category) => category.name === name.trim());
          setManageCategoryId(created?.id || "");
          setNewCategoryName("");
        } else {
          setNewSubcategoryName("");
        }
        setMessage(kind === "category" ? "Category added." : "Subcategory added.");
      } catch (requestError) {
        setError(requestError.message);
      }
    }

  async function removeCategory(category, subcategory = "") {
      const label = subcategory || category.name;
      if (!window.confirm(`Remove ${label}? It can only be removed when no products use it.`)) return;
      setError("");
      setMessage("");
      try {
        const result = await apiRequest("/api/categories", {
          user,
          method: "DELETE",
          body: { categoryId: category.id, ...(subcategory ? { subcategory } : {}) },
        });
        setCategories(result.categories);
        setManageCategoryId((current) => result.categories.some((entry) => entry.id === current)
          ? current
          : result.categories[0]?.id || "");
        if (productForm.category === category.name &&
          (!subcategory || productForm.subcategory === subcategory)) {
          setProductForm((current) => ({ ...current, subcategory: "" }));
        }
        setMessage(`${label} removed.`);
      } catch (requestError) {
        setError(requestError.message);
      }
    }

  async function archiveProduct(product) {
      if (!window.confirm(`Archive “${product.name}”? It will disappear from the storefront, while existing orders remain intact.`)) return;
      setError("");
      setMessage("");
      try {
        await apiRequest(`/api/admin/products/${encodeURIComponent(product.id)}`, {
          user,
          method: "DELETE",
        });
        setProducts((current) => current.map((entry) => entry.id === product.id
          ? { ...entry, isActive: false, isFeatured: false }
          : entry));
        if (editingProduct === product.id) resetProductForm();
        setMessage("Product archived.");
      } catch (requestError) {
        setError(requestError.message);
      }
    }

  function toggleAllProducts() {
    setSelectedProductIds((current) => {
      const next = new Set(current);
      if (products.length && products.every((product) => next.has(product.id))) {
        products.forEach((product) => next.delete(product.id));
      } else {
        products.forEach((product) => next.add(product.id));
      }
      return next;
    });
  }

  async function removeSelectedProducts() {
    const selected = products.filter((product) => selectedProductIds.has(product.id));
    if (!selected.length || bulkRemovingProducts) return;
    if (!window.confirm(
      `PERMANENTLY remove ${selected.length} selected product${selected.length === 1 ? "" : "s"}? Completed order, review, and inventory history will remain. Products with pending or confirmed orders cannot be removed.`,
    )) return;

    setBulkRemovingProducts(true);
    setError("");
    setMessage("");
    try {
      const results = [];
      for (let offset = 0; offset < selected.length; offset += 3) {
        const batchResults = await Promise.all(selected.slice(offset, offset + 3).map(async (product) => {
          try {
            await apiRequest(`/api/admin/products/${encodeURIComponent(product.id)}?permanent=true`, {
              user,
              method: "DELETE",
            });
            return { product, error: null };
          } catch (requestError) {
            return { product, error: requestError.message };
          }
        }));
        results.push(...batchResults);
      }
      const removed = results.filter((result) => !result.error);
      const failed = results.filter((result) => result.error);
      const removedIds = new Set(removed.map((result) => result.product.id));
      const failedIds = new Set(failed.map((result) => result.product.id));
      setSelectedProductIds(failedIds);

      if (editingProduct && removedIds.has(editingProduct)) resetProductForm();
      if (removed.length) {
        setMessage(`Permanently removed ${removed.length} product${removed.length === 1 ? "" : "s"}.`);
        try {
          const refreshed = await apiRequest("/api/admin/products", { user });
          const refreshedProducts = [...refreshed.products];
          const refreshedIds = new Set(refreshedProducts.map((product) => product.id));
          selected.filter((product) => failedIds.has(product.id) && !refreshedIds.has(product.id))
            .forEach((product) => refreshedProducts.push(product));
          setProducts(refreshedProducts);
          setProductCursor(refreshed.nextCursor);
          setHasMoreProducts(Boolean(refreshed.nextCursor));
        } catch (requestError) {
          setProducts((current) => current.filter((product) => !removedIds.has(product.id)));
          setProductCursor(null);
          setHasMoreProducts(false);
          setError(`Products were removed, but the list could not be refreshed: ${requestError.message}`);
        }
      }

      if (failed.length) {
        setError(`Could not remove ${failed.length} product${failed.length === 1 ? "" : "s"}: ${failed.map(({ product, error: failure }) => `${product.name} — ${failure}`).join("; ")}`);
      }
    } finally {
      setBulkRemovingProducts(false);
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

  async function loadMoreOrders() {
    if (!orderCursor || loadingMoreOrders) return;
    setLoadingMoreOrders(true);
    setError("");
    try {
      const orderData = await apiRequest(
        `/api/admin/orders?cursor=${encodeURIComponent(orderCursor)}`,
        { user },
      );
      setOrders((current) => [...current, ...orderData.orders]);
      setOrderCursor(orderData.nextCursor);
      setHasMoreOrders(Boolean(orderData.nextCursor));
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setLoadingMoreOrders(false);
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
          <ThemeToggle />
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
              ["overview", "Overview"],
              ["analytics", "Sales & analytics"],
              ["inventory", "Inventory"],
              ["customers", "Customers"],
              ["returns", "Returns & refunds"],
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
            <p className="loading-message is-loading" role="status">Checking your account…</p>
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
              {loading || loadedUserId !== user.uid ? <p className="loading-message is-loading" role="status">Loading store data…</p> : (
                <>
                  {activeTab === "overview" && (
                    <AdminOverview onNavigate={setActiveTab} user={user} />
                  )}
                  {activeTab === "analytics" && (
                    <AdminAnalytics user={user} />
                  )}
                  {activeTab === "inventory" && (
                    <AdminInventory user={user} />
                  )}
                  {activeTab === "customers" && (
                    <AdminCustomers user={user} />
                  )}
                  {activeTab === "returns" && (
                    <AdminReturns user={user} />
                  )}
                  {activeTab === "products" && (
                    <>
                      <div className="admin-panel">
                        <div className="admin-panel-heading">
                          <div><p className="eyebrow">THE CATALOG</p><h2>{editingProduct ? "Edit product" : "Products"}</h2></div>
                          <span>{products.length} loaded</span>
                        </div>

                        <details className="category-management">
                          <summary>Manage categories &amp; subcategories</summary>
                          <div className="category-manager-grid">
                            <form onSubmit={(event) => manageCategories(event, "category")}>
                              <label>New category<input maxLength="60" onChange={(event) => setNewCategoryName(event.target.value)} required value={newCategoryName} /></label>
                              <button className="secondary-button" type="submit">Add category</button>
                            </form>
                            <form onSubmit={(event) => manageCategories(event, "subcategory")}>
                              <label>Category
                                <select onChange={(event) => setManageCategoryId(event.target.value)} required value={manageCategoryId}>
                                  {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                                </select>
                              </label>
                              <label>New subcategory<input maxLength="60" onChange={(event) => setNewSubcategoryName(event.target.value)} required value={newSubcategoryName} /></label>
                              <button className="secondary-button" disabled={!manageCategoryId} type="submit">Add subcategory</button>
                            </form>
                          </div>
                          <div className="category-manager-list">
                            {categories.map((category) => (
                              <article key={category.id}>
                                <div><strong>{category.name}</strong>
                                  {category.subcategories.length ? (
                                    <div className="subcategory-chip-list">
                                      {category.subcategories.map((subcategory) => (
                                        <span key={subcategory}>{subcategory}<button aria-label={`Remove ${subcategory} subcategory`} onClick={() => removeCategory(category, subcategory)} type="button">×</button></span>
                                      ))}
                                    </div>
                                  ) : <small>No subcategories yet</small>}
                                </div>
                                <button className="text-button" onClick={() => removeCategory(category)} type="button">Remove category</button>
                              </article>
                            ))}
                          </div>
                        </details>

                        <form className="admin-product-form" onSubmit={saveProduct}>
                          <div className="admin-form-grid">
                            <label>Product name<input maxLength="120" onChange={(event) => setProductForm({ ...productForm, name: event.target.value })} required value={productForm.name} /></label>
                            <label>Category
                              <select onChange={(event) => setProductForm({ ...productForm, category: event.target.value, subcategory: "" })} required value={productForm.category}>
                                {categories.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}
                              </select>
                            </label>
                            <label>Subcategory
                              <select
                                disabled={!categories.find((category) => category.name === productForm.category)?.subcategories.length}
                                onChange={(event) => setProductForm({ ...productForm, subcategory: event.target.value })}
                                value={productForm.subcategory}
                              >
                                <option value="">None</option>
                                {(categories.find((category) => category.name === productForm.category)?.subcategories || []).map((subcategory) => <option key={subcategory}>{subcategory}</option>)}
                              </select>
                            </label>
                            <label>Product SKU<input maxLength="64" onChange={(event) => setProductForm({ ...productForm, sku: event.target.value })} placeholder="Optional unique SKU" value={productForm.sku} /></label>
                            <label>Product barcode<input maxLength="64" onChange={(event) => setProductForm({ ...productForm, barcode: event.target.value })} placeholder="Optional unique barcode" value={productForm.barcode} /></label>
                            <label>Price (BDT){productForm.variants.length > 0 && <small>Minimum variant price</small>}<input disabled={productForm.variants.length > 0} inputMode="numeric" min="1" onChange={(event) => setProductForm({ ...productForm, price: event.target.value })} required type="number" value={productForm.price} /></label>
                            <label>Cost price (BDT){productForm.variants.length > 0 && <small>Enter cost on each variant instead</small>}<input disabled={productForm.variants.length > 0} inputMode="numeric" min="0" onChange={(event) => setProductForm({ ...productForm, costPrice: event.target.value })} placeholder="Optional" type="number" value={productForm.costPrice} /></label>
                            <label>Discount (%)<input max="100" min="0" onChange={(event) => setProductForm({ ...productForm, discountPercent: event.target.value })} required type="number" value={productForm.discountPercent} /></label>
                            <label>Stock quantity{productForm.variants.length > 0 && <small>Total variant stock</small>}<input disabled={productForm.variants.length > 0} inputMode="numeric" min="0" onChange={(event) => setProductForm({ ...productForm, stock: event.target.value })} required type="number" value={productForm.stock} /></label>
                            <label>Default wholesale price (BDT)
                              <input
                                inputMode="numeric"
                                min="1"
                                onChange={(event) => setProductForm({ ...productForm, wholesalePrice: event.target.value })}
                                placeholder="Optional"
                                type="number"
                                value={productForm.wholesalePrice}
                              />
                              {productForm.variants.length > 0 && <small>Used when a variant has no separate wholesale price.</small>}
                            </label>
                            <label>Minimum wholesale quantity
                              <input
                                max="1000000"
                                min="1"
                                onChange={(event) => setProductForm({ ...productForm, wholesaleMinQuantity: event.target.value })}
                                required
                                type="number"
                                value={productForm.wholesaleMinQuantity}
                              />
                            </label>
                            <div className="admin-field-wide description-editor">
                              <label htmlFor="product-description-input">Description</label>
                              <div className="description-editor-toolbar">
                                <button className="secondary-button" onClick={() => formatDescriptionSelection("bold")} onMouseDown={(event) => event.preventDefault()} type="button">Bold</button>
                                <button className="secondary-button" onClick={() => formatDescriptionSelection("highlight")} onMouseDown={(event) => event.preventDefault()} type="button">Highlight</button>
                                {[3, 4, 5, 6].map((level) => (
                                  <button className="secondary-button" key={level} onClick={() => formatDescriptionSelection(String(level))} onMouseDown={(event) => event.preventDefault()} type="button">
                                    H{level}
                                  </button>
                                ))}
                                <small>Select text to apply formatting; heading styles apply to selected lines.</small>
                              </div>
                              {descriptionEditorError && <p className="form-error" role="alert">{descriptionEditorError}</p>}
                              <textarea
                                id="product-description-input"
                                maxLength="2000"
                                onChange={(event) => {
                                  setProductForm({ ...productForm, description: event.target.value });
                                  setDescriptionEditorError("");
                                }}
                                ref={descriptionTextareaRef}
                                rows="5"
                                value={productForm.description}
                              />
                              <ProductDescription
                                className="product-description-preview"
                                description={productForm.description}
                              />
                            </div>
                            <div className="variant-editor admin-field-wide">
                              <div className="variant-editor-heading"><div><strong>Product variants</strong><small>Purchasable options, each with its own price, stock, SKU, and barcode.</small></div><button className="secondary-button" onClick={addVariant} type="button">Add variant</button></div>
                              {productForm.variants.map((variant, index) => (
                                <div className="variant-edit-row" key={variant.id}>
                                  <label>Option name<input maxLength="80" onChange={(event) => updateVariant(index, "name", event.target.value)} placeholder="e.g. Blue / Small" required value={variant.name} /></label>
                                  <label>Variant SKU<input maxLength="64" onChange={(event) => updateVariant(index, "sku", event.target.value)} value={variant.sku} /></label>
                                  <label>Variant barcode<input maxLength="64" onChange={(event) => updateVariant(index, "barcode", event.target.value)} value={variant.barcode} /></label>
                                  <label>Price (BDT)<input min="1" onChange={(event) => updateVariant(index, "price", event.target.value)} required type="number" value={variant.price} /></label>
                                  <label>Cost (BDT)<input min="0" onChange={(event) => updateVariant(index, "costPrice", event.target.value)} placeholder="Optional" type="number" value={variant.costPrice ?? ""} /></label>
                                  <label>Wholesale price (BDT)<input min="1" onChange={(event) => updateVariant(index, "wholesalePrice", event.target.value)} placeholder="Use default" type="number" value={variant.wholesalePrice ?? ""} /></label>
                                  <label>Stock<input min="0" onChange={(event) => updateVariant(index, "stock", event.target.value)} required type="number" value={variant.stock} /></label>
                                  <button aria-label={`Remove variant ${variant.name || index + 1}`} className="text-button variant-remove" onClick={() => removeVariant(index)} type="button">Remove</button>
                                </div>
                              ))}
                            </div>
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
                                    <div aria-label={`Product image ${index + 1}`} role="img" style={{ backgroundImage: `url("${imageUrl}")` }} />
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
                            <div className="product-visibility-options">
                              <label className="checkbox-label"><input checked={productForm.isActive} onChange={(event) => setProductForm({ ...productForm, isActive: event.target.checked })} type="checkbox" /> Active in storefront</label>
                              <label className="checkbox-label"><input checked={productForm.isFeatured} onChange={(event) => setProductForm({ ...productForm, isFeatured: event.target.checked })} type="checkbox" /> Featured product</label>
                            </div>
                            <div>
                              {editingProduct && <button className="secondary-button" onClick={resetProductForm} type="button">Cancel edit</button>}
                              <button className="checkout-button admin-save" disabled={saving} type="submit">{saving ? "Saving…" : editingProduct ? "Save changes" : "Add product"} <span>→</span></button>
                            </div>
                          </div>
                        </form>
                        <div className="admin-product-list">
                          <div className="admin-bulk-toolbar product-bulk-toolbar">
                            <label className="bulk-select-all">
                              <input
                                checked={products.length > 0 && products.every((product) => selectedProductIds.has(product.id))}
                                disabled={!products.length || bulkRemovingProducts}
                                onChange={toggleAllProducts}
                                type="checkbox"
                              />
                              Select all loaded products
                            </label>
                            <span className="bulk-selection-count">{selectedProductIds.size} selected</span>
                            <button
                              className="danger-button"
                              disabled={!selectedProductIds.size || bulkRemovingProducts}
                              onClick={removeSelectedProducts}
                              type="button"
                            >
                              {bulkRemovingProducts ? "Removing…" : "Remove selected"}
                            </button>
                          </div>
                          {products.map((product) => (
                            <article className="admin-product-row" key={product.id}>
                              <input
                                aria-label={`Select ${product.name}`}
                                checked={selectedProductIds.has(product.id)}
                                className="bulk-row-checkbox"
                                disabled={bulkRemovingProducts}
                                onChange={() => setSelectedProductIds((current) => {
                                  const next = new Set(current);
                                  if (next.has(product.id)) next.delete(product.id);
                                  else next.add(product.id);
                                  return next;
                                })}
                                type="checkbox"
                              />
                              <div className="admin-product-summary">
                                <span className={product.isActive ? "availability-dot" : "availability-dot inactive"} />
                                <div>
                                  <strong>{product.name}{product.isFeatured ? <span className="featured-admin-label">FEATURED</span> : ""}</strong>
                                  <span>{product.category}{product.subcategory ? ` · ${product.subcategory}` : ""} · {formatPrice(product.price)}{product.discountPercent > 0 ? ` · ${product.discountPercent}% off` : ""} · {product.stock} in stock{product.variants?.length ? ` · ${product.variants.length} variants` : ""}</span>
                                  {(product.sku || product.barcode) && <span>SKU {product.sku || "—"} · Barcode {product.barcode || "—"}</span>}
                                </div>
                              </div>
                              <div className="admin-product-actions">
                                <button className="secondary-button" disabled={bulkRemovingProducts} onClick={() => editProduct(product)} type="button">Edit</button>
                                <button className="secondary-button" disabled={!product.isActive || bulkRemovingProducts} onClick={() => archiveProduct(product)} type="button">Archive</button>
                              </div>
                            </article>
                          ))}
                          {products.length === 0 && <p className="loading-message">The catalog is empty. Add your first product above.</p>}
                        </div>
                        {hasMoreProducts && (
                          <button className="load-more-button" disabled={loadingMoreProducts} onClick={loadMoreProducts} type="button">
                            {loadingMoreProducts ? "Loading products…" : "Load more products"}
                          </button>
                        )}
                      </div>
                      <AdminProductInsights user={user} />
                      <AdminReviewManagement user={user} />
                    </>
                  )}

                  {activeTab === "orders" && (
                    <AdminOrderManagement
                      hasMoreOrders={hasMoreOrders}
                      loadingMoreOrders={loadingMoreOrders}
                      onLoadMore={loadMoreOrders}
                      onOrderUpdated={(updatedOrder) => {
                        setOrders((current) => current.map((order) =>
                          order.id === updatedOrder.id ? updatedOrder : order,
                        ));
                      }}
                      orders={orders}
                      setError={setError}
                      setMessage={setMessage}
                      user={user}
                    />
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
