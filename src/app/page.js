"use client";

import Link from "next/link";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useAuth } from "@/components/auth-provider";
import AccountMenu from "@/components/account-menu";
import ProductDescription from "@/components/product-description";
import ThemeToggle from "@/components/theme-toggle";
import { apiRequest } from "@/lib/api-client";
import {
  getDiscountedPrice,
  getOrderUnitPrice,
  getMaxOrderQuantity,
  getNextOrderQuantity,
  getPreviousOrderQuantity,
} from "@/lib/pricing";
import {
  getCartSnapshot,
  getServerCartSnapshot,
  parseCart,
  subscribeToCart,
  updateCart,
} from "@/lib/cart-store";

const initialCategories = ["Home", "Accessories", "Kitchen", "Workspace"]
  .map((name) => ({ id: name.toLowerCase(), name, subcategories: [] }));

function formatPrice(amount) {
  return `৳${Number(amount || 0).toLocaleString("en-BD")}`;
}

function BagIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 8h14l1 13H4L5 8Z" />
      <path d="M9 9V6a3 3 0 0 1 6 0v3" />
    </svg>
  );
}

function ProductArtwork({ product, index }) {
  const imageUrl = product.imageUrls?.[0];
  return (
    <div
      aria-label={imageUrl ? product.name : `${product.category} product`}
      className={`product-image ${["lavender", "sand", "mint", "peach", "blue", "yellow"][index % 6]}`}
      role="img"
    >
      {imageUrl && <span className="product-image-zoom" style={{ backgroundImage: `url("${imageUrl}")` }} aria-hidden="true" />}
      {!imageUrl && <span className="product-placeholder" aria-hidden="true">{product.name.slice(0, 1).toUpperCase()}</span>}
      {product.isFeatured && <span className="product-label product-featured-label">FEATURED</span>}
      {product.discountPercent > 0 && <span className="product-label product-discount-label">{product.discountPercent}% OFF</span>}
      {product.stock === 0 && <span className="product-label">SOLD OUT</span>}
    </div>
  );
}

export default function Home() {
  const { user, configured } = useAuth();
  const cartSnapshot = useSyncExternalStore(
    subscribeToCart,
    getCartSnapshot,
    getServerCartSnapshot,
  );
  const cart = useMemo(() => parseCart(cartSnapshot), [cartSnapshot]);
  const verifiedUser = user?.emailVerified ? user : null;
  const [activeCategory, setActiveCategory] = useState("Everything");
  const [activeSubcategory, setActiveSubcategory] = useState("");
  const [categoryData, setCategoryData] = useState(initialCategories);
  const [categoryError, setCategoryError] = useState("");
  const [search, setSearch] = useState("");
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [products, setProducts] = useState([]);
  const [heroSlideIndex, setHeroSlideIndex] = useState(0);
  const [heroCarouselPaused, setHeroCarouselPaused] = useState(false);
  const [heroCarouselPointerPaused, setHeroCarouselPointerPaused] = useState(false);
  const [heroCarouselFocusPaused, setHeroCarouselFocusPaused] = useState(false);
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false);
  const [nextCursor, setNextCursor] = useState(null);
  const [catalogState, setCatalogState] = useState("loading");
  const [catalogError, setCatalogError] = useState("");
  const [cartProducts, setCartProducts] = useState({});
  const [cartError, setCartError] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [orderComplete, setOrderComplete] = useState(null);
  const [checkoutError, setCheckoutError] = useState("");
  const [checkoutBusy, setCheckoutBusy] = useState(false);
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [customer, setCustomer] = useState({ name: "", phone: "", address: "", deliveryArea: "" });
  const [deliveryFees, setDeliveryFees] = useState({ insideDhakaFee: 80, outsideDhakaFee: 120 });
  const [deliverySettingsError, setDeliverySettingsError] = useState("");
  const heroSlides = useMemo(() => {
    const priority = (product) =>
      Number(Boolean(product.isFeatured)) * 2 + Number(product.discountPercent > 0);
    return [...products].sort((left, right) => priority(right) - priority(left)).slice(0, 5);
  }, [products]);
  const activeHeroSlide = heroSlides.length
    ? heroSlides[heroSlideIndex % heroSlides.length]
    : null;
  const carouselPaused = heroCarouselPaused ||
    heroCarouselPointerPaused ||
    heroCarouselFocusPaused ||
    prefersReducedMotion;

  useEffect(() => {
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => setPrefersReducedMotion(preference.matches);
    updatePreference();
    preference.addEventListener("change", updatePreference);
    return () => preference.removeEventListener("change", updatePreference);
  }, []);

  useEffect(() => {
    if (heroSlides.length < 2 || carouselPaused) return undefined;
    const timer = window.setTimeout(() => {
      setHeroSlideIndex((current) => (current + 1) % heroSlides.length);
    }, 2000);
    return () => window.clearTimeout(timer);
  }, [carouselPaused, heroSlideIndex, heroSlides.length]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/categories", { signal: controller.signal })
      .then((result) => {
        setCategoryData(result.categories);
        setCategoryError("");
      })
      .catch((error) => {
        if (error.name !== "AbortError") setCategoryError(error.message);
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      setCatalogState("loading");
      setCatalogError("");
      setProducts([]);
      setNextCursor(null);
      const params = new URLSearchParams({ limit: "24" });
      if (activeCategory !== "Everything") params.set("category", activeCategory);
      if (activeSubcategory) params.set("subcategory", activeSubcategory);
      if (search.trim()) params.set("q", search.trim());
      if (minPrice !== "") params.set("minPrice", minPrice);
      if (maxPrice !== "") params.set("maxPrice", maxPrice);
      apiRequest(`/api/products?${params}`, { signal: controller.signal })
        .then((result) => {
          setProducts(result.products);
          setNextCursor(result.nextCursor);
          setCatalogState("ready");
        })
        .catch((error) => {
          if (error.name === "AbortError") return;
          setCatalogError(error.message);
          setCatalogState("error");
        });
    }, 180);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeCategory, activeSubcategory, maxPrice, minPrice, search]);

  useEffect(() => {
    const controller = new AbortController();
    apiRequest("/api/storefront/settings", { signal: controller.signal })
      .then((settings) => {
        setDeliveryFees(settings);
        setDeliverySettingsError("");
      })
      .catch((error) => {
        if (error.name !== "AbortError") setDeliverySettingsError(error.message);
      });
    return () => controller.abort();
  }, []);

  const cartProductIds = [...new Set(cart.map((item) => item.productId))].join(",");
  useEffect(() => {
    if (!cartProductIds) return undefined;
    const controller = new AbortController();
    apiRequest(`/api/products?ids=${encodeURIComponent(cartProductIds)}`, {
      signal: controller.signal,
    })
      .then((result) => {
        setCartProducts(
          Object.fromEntries(result.products.map((product) => [product.id, product])),
        );
        setCartError("");
      })
      .catch((error) => {
        if (error.name !== "AbortError") setCartError(error.message);
      });
    return () => controller.abort();
  }, [cartProductIds]);

  useEffect(() => {
    if (!notice) return undefined;
    const timer = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  useEffect(() => {
    if (!checkoutOpen || !verifiedUser) return undefined;
    const controller = new AbortController();
    apiRequest("/api/account/profile", { user: verifiedUser, signal: controller.signal })
      .then((profile) => {
        const defaultAddress = profile.addresses.find((address) => address.isDefault);
        setCustomer((current) => ({
          ...current,
          name: current.name || profile.name || verifiedUser.displayName || "",
          phone: current.phone || profile.phone || "",
          address: current.address || defaultAddress?.address || "",
        }));
      })
      .catch((error) => {
        if (error.name !== "AbortError") setCheckoutError(error.message);
      });
    return () => controller.abort();
  }, [checkoutOpen, verifiedUser]);

  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const pricedItems = cart
    .map((item) => ({
      ...item,
      product: cartProducts[item.productId],
      variant: cartProducts[item.productId]?.variants?.find((variant) => variant.id === item.variantId),
    }))
    .filter((item) => item.product);
  const subtotal = pricedItems.reduce(
    (total, item) => {
      const wholesalePrice = item.variant?.wholesalePrice ?? item.product.wholesalePrice;
      const purchaseType = item.purchaseType || "retail";
      const unitPrice = getOrderUnitPrice(
        item.variant?.price ?? item.product.price,
        item.product.discountPercent,
        purchaseType === "wholesale" &&
        (!Number.isSafeInteger(wholesalePrice) || wholesalePrice < 1)
          ? "retail"
          : purchaseType,
        wholesalePrice,
      );
      return total + unitPrice * item.quantity;
    },
    0,
  );
  const selectedCategory = categoryData.find((category) => category.name === activeCategory);
  const allCartItemsAvailable =
    pricedItems.length === cart.length &&
    pricedItems.every((item) => {
      const purchaseType = item.purchaseType || "retail";
      const wholesalePrice = item.variant?.wholesalePrice ?? item.product.wholesalePrice;
      const wholesaleMinQuantity = item.product.wholesaleMinQuantity || 2;
      if (purchaseType === "wholesale" &&
        (!Number.isSafeInteger(wholesalePrice) ||
          wholesalePrice < 1 ||
          item.quantity < wholesaleMinQuantity)) {
        return false;
      }
      if (item.product.variants?.length) {
        return item.variant && item.variant.stock >= item.quantity;
      }
      return item.product.stock >= item.quantity;
    });
  const deliveryFee = customer.deliveryArea === "inside_dhaka"
    ? deliveryFees.insideDhakaFee
    : customer.deliveryArea === "outside_dhaka"
      ? deliveryFees.outsideDhakaFee
      : 0;

  function addToCart(product) {
    if (product.stock < 1 || product.variants?.length) return;
    updateCart((current) => {
      const existing = current.find((item) =>
        item.productId === product.id &&
        !item.variantId,
      );
      if (existing) {
        return current.map((item) =>
          item.productId === product.id && !item.variantId
            ? {
              ...item,
              quantity: getNextOrderQuantity(item.quantity, product.stock),
              purchaseType: "retail",
            }
            : item,
        );
      }
      return [...current, { productId: product.id, quantity: 1, purchaseType: "retail" }];
    });
    setCartProducts((current) => ({ ...current, [product.id]: product }));
    setNotice(`${product.name} added to your bag`);
  }

  function changeQuantity(productId, variantId, purchaseType, delta) {
    updateCart((current) =>
      current
        .map((item) => {
          if (
            item.productId !== productId ||
            (item.variantId || "") !== (variantId || "") ||
            (item.purchaseType || "retail") !== purchaseType
          ) {
            return item;
          }
          const product = cartProducts[productId];
          const variant = product?.variants?.find((entry) => entry.id === variantId);
          const stock = product?.variants?.length ? variant?.stock || 0 : product?.stock || 0;
          const quantity = delta > 0
            ? getNextOrderQuantity(item.quantity, stock)
            : getPreviousOrderQuantity(item.quantity);
          return { ...item, quantity };
        })
        .filter((item) => item.quantity > 0),
    );
  }

  function changePurchaseType(item, product, purchaseType) {
    const variantId = item.variantId || "";
    const variant = product?.variants?.find((entry) => entry.id === variantId);
    const stock = product?.variants?.length ? variant?.stock || 0 : product?.stock || 0;
    const wholesalePrice = variant?.wholesalePrice ?? product?.wholesalePrice;
    const minQuantity = product?.wholesaleMinQuantity || 2;
    if (purchaseType === "wholesale" &&
      (!Number.isSafeInteger(wholesalePrice) || wholesalePrice < 1)) {
      setCartError("Wholesale pricing is unavailable for this option.");
      return;
    }
    const quantity = purchaseType === "wholesale"
      ? Math.max(item.quantity, minQuantity)
      : item.quantity;
    if (purchaseType === "wholesale" && quantity > stock) {
      setCartError(`Wholesale orders require at least ${minQuantity} units, but only ${stock} are in stock.`);
      return;
    }

    updateCart((current) => {
      return current.map((entry) =>
        entry.productId === item.productId &&
        (entry.variantId || "") === variantId
          ? { ...entry, quantity, purchaseType }
          : entry,
      );
    });
    setCartError("");
  }

  async function loadMoreProducts() {
    if (!nextCursor) return;
    setCatalogState("loading-more");
    setCatalogError("");
    const params = new URLSearchParams({ limit: "24", cursor: nextCursor });
    if (activeCategory !== "Everything") params.set("category", activeCategory);
    if (activeSubcategory) params.set("subcategory", activeSubcategory);
    if (search.trim()) params.set("q", search.trim());
    if (minPrice !== "") params.set("minPrice", minPrice);
    if (maxPrice !== "") params.set("maxPrice", maxPrice);
    try {
      const result = await apiRequest(`/api/products?${params}`);
      setProducts((current) => [...current, ...result.products]);
      setNextCursor(result.nextCursor);
      setCatalogState("ready");
    } catch (error) {
      setCatalogError(error.message);
      setCatalogState("ready");
    }
  }

  async function placeOrder(event) {
    event.preventDefault();
    if (!allCartItemsAvailable) {
      setCheckoutError("Some products are unavailable or no longer have enough stock. Update your bag and try again.");
      return;
    }

    const requestKey = idempotencyKey || window.crypto.randomUUID();
    setIdempotencyKey(requestKey);
    setCheckoutBusy(true);
    setCheckoutError("");
    try {
      const result = await apiRequest("/api/orders", {
        user: verifiedUser,
        method: "POST",
        body: {
          idempotencyKey: requestKey,
          customer,
          items: cart.map(({ productId, variantId, quantity }) => ({
            productId,
            ...(variantId ? { variantId } : {}),
            quantity,
          })),
        },
      });
      updateCart([]);
      setCheckoutOpen(false);
      setCartOpen(false);
      setOrderComplete({
        ...result.order,
        customerName: customer.name,
        accountOrder: Boolean(verifiedUser),
      });
      setCustomer({ name: verifiedUser?.displayName || "", phone: "", address: "", deliveryArea: "" });
      setIdempotencyKey("");
    } catch (error) {
      setCheckoutError(error.message);
    } finally {
      setCheckoutBusy(false);
    }
  }

  return (
    <main>
      <div className="announcement">
        <span>Thoughtful finds, delivered to your door</span>
        <span className="announcement-detail">Delivery across Bangladesh · Cash on delivery</span>
      </div>

      <header className="site-header">
        <Link className="wordmark" href="/" aria-label="Apnology home">apnology<span>.</span></Link>
        <nav className="main-nav" aria-label="Main navigation">
          <a href="#shop">Shop all</a>
          <a href="#story">Our approach</a>
          <a href="#footer">Help</a>
        </nav>
        <div className="header-actions">
          <label className="search-box">
            <span className="search-glyph" aria-hidden="true">⌕</span>
            <input
              aria-label="Search products"
              onChange={(event) => {
                setSearch(event.target.value);
                document.getElementById("shop")?.scrollIntoView({ behavior: "smooth" });
              }}
              placeholder="Find your thing"
              value={search}
            />
            <kbd>⌘ K</kbd>
          </label>
          <AccountMenu />
          <ThemeToggle />
          <button className="bag-button" onClick={() => setCartOpen(true)} type="button">
            <BagIcon /><span>Bag</span><span className="bag-count">{cartCount}</span>
          </button>
        </div>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <p className="eyebrow"><span className="eyebrow-dot" /> A LITTLE MORE INTENTIONAL</p>
          <h1>Good things,<br />for <em>everyday</em> living.</h1>
          <p className="hero-description">
            Useful, well-made pieces that make the everyday feel a little more like you.
          </p>
          <a className="primary-button" href="#shop">Explore the collection <span>↗</span></a>
          <div className="hero-footnote"><span>✳</span> Considered design. Made for real life.</div>
        </div>
        {activeHeroSlide ? (
          <div
            aria-label="Featured products and offers"
            aria-roledescription="carousel"
            className={`hero-carousel${carouselPaused ? " paused" : ""}`}
            onBlurCapture={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) {
                setHeroCarouselFocusPaused(false);
              }
            }}
            onFocusCapture={() => setHeroCarouselFocusPaused(true)}
            onPointerEnter={() => setHeroCarouselPointerPaused(true)}
            onPointerLeave={() => setHeroCarouselPointerPaused(false)}
            role="region"
          >
            <Link
              aria-label={`View ${activeHeroSlide.name}${activeHeroSlide.discountPercent > 0 ? `, ${activeHeroSlide.discountPercent}% off` : ""}`}
              className="hero-carousel-slide"
              href={`/products/${encodeURIComponent(activeHeroSlide.id)}`}
              key={activeHeroSlide.id}
            >
              {activeHeroSlide.imageUrls?.[0] ? (
                <span
                  aria-hidden="true"
                  className="hero-carousel-image-zoom"
                  style={{ backgroundImage: `url("${activeHeroSlide.imageUrls[0]}")` }}
                />
              ) : (
                <span aria-hidden="true" className="hero-carousel-placeholder">
                  {activeHeroSlide.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span aria-hidden="true" className="hero-carousel-shade" />
              <span className="hero-carousel-info">
                <span className="hero-carousel-badge">
                  {activeHeroSlide.discountPercent > 0
                    ? `${activeHeroSlide.discountPercent}% OFF`
                    : activeHeroSlide.isFeatured ? "FEATURED" : "EXPLORE"}
                </span>
                <span className="hero-carousel-category">{activeHeroSlide.category}</span>
                <strong>{activeHeroSlide.name}</strong>
                <span className="hero-carousel-price">
                  {activeHeroSlide.variants?.length ? "From " : ""}
                  {formatPrice(getDiscountedPrice(activeHeroSlide.price, activeHeroSlide.discountPercent))}
                  {activeHeroSlide.discountPercent > 0 && <del>{formatPrice(activeHeroSlide.price)}</del>}
                </span>
                <span className="hero-carousel-cta">Explore product <span aria-hidden="true">↗</span></span>
              </span>
            </Link>
            {heroSlides.length > 1 && (
              <div className="hero-carousel-controls">
                <div className="hero-carousel-dots" aria-label="Choose a featured product" role="group">
                  {heroSlides.map((slide, index) => (
                    <button
                      aria-label={`Show ${slide.name}`}
                      aria-pressed={heroSlideIndex % heroSlides.length === index}
                      className={heroSlideIndex % heroSlides.length === index ? "selected" : ""}
                      key={slide.id}
                      onClick={() => setHeroSlideIndex(index)}
                      type="button"
                    />
                  ))}
                </div>
                <div className="hero-carousel-arrows">
                  {!prefersReducedMotion && (
                    <button
                      aria-label={heroCarouselPaused ? "Resume automatic slide changes" : "Pause automatic slide changes"}
                      onClick={() => {
                        if (heroCarouselPaused) {
                          setHeroCarouselPaused(false);
                          setHeroCarouselPointerPaused(false);
                          setHeroCarouselFocusPaused(false);
                        } else {
                          setHeroCarouselPaused(true);
                        }
                      }}
                      type="button"
                    >
                      <span aria-hidden="true">{heroCarouselPaused ? "▶" : "Ⅱ"}</span>
                    </button>
                  )}
                  <button
                    aria-label="Previous featured product"
                    onClick={() => setHeroSlideIndex((current) =>
                      (current - 1 + heroSlides.length) % heroSlides.length)}
                    type="button"
                  >
                    <span aria-hidden="true">←</span>
                  </button>
                  <button
                    aria-label="Next featured product"
                    onClick={() => setHeroSlideIndex((current) =>
                      (current + 1) % heroSlides.length)}
                    type="button"
                  >
                    <span aria-hidden="true">→</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="hero-art" aria-label="A curated collection of home and lifestyle essentials">
            <div className="art-sun" />
            <div className="art-caption">THE SLOW<br />LIVING EDIT <span>№ 01</span></div>
            <div className="art-object art-vase"><i /></div>
            <div className="art-object art-book"><i /><i /><i /></div>
            <div className="art-object art-plant"><i /><i /><i /><b /></div>
            <div className="art-shadow" />
            <div className="art-sticker">A little<br />better,<br /><em>daily.</em></div>
            <span className="art-note">OBJECTS WITH A PURPOSE</span>
          </div>
        )}
      </section>

      <div className="trust-strip">
        <span><b>✳</b> Carefully considered</span>
        <span><b>↗</b> Made for the everyday</span>
        <span><b>♡</b> Packed with care</span>
        <span><b>৳</b> Pay when it arrives</span>
      </div>

      <section className="shop-section" id="shop">
        <div className="section-heading">
          <div>
            <p className="eyebrow">THE GOOD STUFF</p>
            <h2>Find your new <em>favourite.</em></h2>
          </div>
          <p className="section-aside">Small upgrades. Everyday joy.</p>
        </div>
        <div className="shop-controls">
          <div className="category-list" aria-label="Filter by category">
            {["Everything", ...categoryData.map((category) => category.name)].map((category) => (
              <button
                aria-pressed={activeCategory === category}
                className={`category-button${activeCategory === category ? " selected" : ""}`}
                key={category}
                onClick={() => {
                  setActiveCategory(category);
                  setActiveSubcategory("");
                }}
                type="button"
              >
                {category}
              </button>
            ))}
          </div>
          {selectedCategory?.subcategories?.length > 0 && (
            <div className="subcategory-list" aria-label={`Filter ${activeCategory} by subcategory`}>
              <button
                aria-pressed={!activeSubcategory}
                className={!activeSubcategory ? "subcategory-button selected" : "subcategory-button"}
                onClick={() => setActiveSubcategory("")}
                type="button"
              >
                All {activeCategory}
              </button>
              {selectedCategory.subcategories.map((subcategory) => (
                <button
                  aria-pressed={activeSubcategory === subcategory}
                  className={activeSubcategory === subcategory ? "subcategory-button selected" : "subcategory-button"}
                  key={subcategory}
                  onClick={() => setActiveSubcategory(subcategory)}
                  type="button"
                >
                  {subcategory}
                </button>
              ))}
            </div>
          )}
          <div className="price-filter" aria-label="Filter products by price">
            <label>Min ৳<input aria-label="Minimum price in BDT" max="10000000" min="0" onChange={(event) => setMinPrice(event.target.value)} placeholder="Any" type="number" value={minPrice} /></label>
            <label>Max ৳<input aria-label="Maximum price in BDT" max="10000000" min="0" onChange={(event) => setMaxPrice(event.target.value)} placeholder="Any" type="number" value={maxPrice} /></label>
          </div>
          <span className="result-count">
            {catalogState === "loading" ? "Loading the collection…" : `${products.length}${nextCursor ? "+" : ""} products`}
          </span>
        </div>
        {categoryError && <p className="inline-error" role="alert">Categories could not be loaded: {categoryError}</p>}

        {catalogState === "error" ? (
          <div className="configuration-alert catalog-alert" role="alert">
            <strong>We couldn&apos;t load the catalog.</strong>
            <span>{catalogError}</span>
            {!configured && <span>Add the Firebase configuration in `.env.local`, deploy the Firestore rules, and seed the catalog to load live products.</span>}
          </div>
        ) : products.length ? (
          <>
            <div className="product-grid">
              {products.map((product, index) => {
                const quantityInCart = cart.find((item) =>
                  item.productId === product.id &&
                  !item.variantId &&
                  (item.purchaseType || "retail") === "retail",
                )?.quantity || 0;
                const maxQuantity = getMaxOrderQuantity(product.stock);
                const wholesaleAvailable = (Number.isSafeInteger(product.wholesalePrice) && product.wholesalePrice >= 1) ||
                  product.variants?.some((variant) => Number.isSafeInteger(variant.wholesalePrice) && variant.wholesalePrice >= 1);
                return (
                  <article className="product-card" key={product.id}>
                  <a className="product-detail-link" href={`/products/${encodeURIComponent(product.id)}`} aria-label={`View ${product.name}`}>
                    <ProductArtwork index={index} product={product} />
                  </a>
                  <div className="product-info">
                    <div className="product-title-row">
                      <h3><a href={`/products/${encodeURIComponent(product.id)}`}>{product.name}</a></h3>
                      <span className="stock-note">{product.stock > 0 ? `${product.stock} left` : "Sold out"}</span>
                    </div>
                    <div className="product-meta">
                      <span>{product.category}{product.subcategory ? ` · ${product.subcategory}` : ""}</span>
                      <span className="price">
                        {product.variants?.length ? "From " : ""}
                        {formatPrice(getDiscountedPrice(product.price, product.discountPercent))}
                        {product.discountPercent > 0 && <del>{formatPrice(product.price)}</del>}
                      </span>
                    </div>
                    {wholesaleAvailable && (
                      <p className="wholesale-product-note">
                        Wholesale available from {product.wholesaleMinQuantity || 2} units
                        {Number.isSafeInteger(product.wholesalePrice) && ` · ${formatPrice(product.wholesalePrice)} each`}
                      </p>
                    )}
                    <ProductDescription
                      className="product-description"
                      description={product.description}
                      productId={product.id}
                      wordLimit={100}
                    />
                    {product.variants?.length && product.stock > 0 ? (
                      <Link className="add-product-button" href={`/products/${encodeURIComponent(product.id)}`}>
                        Choose options <span>→</span>
                      </Link>
                    ) : (
                      <button
                        className="add-product-button"
                        disabled={product.stock < 1 || quantityInCart >= maxQuantity}
                        onClick={() => addToCart(product)}
                        type="button"
                      >
                        {product.stock < 1 ? "Sold out" : quantityInCart >= maxQuantity ? "In bag" : "Add to bag"} <span>+</span>
                      </button>
                    )}
                  </div>
                </article>
                );
              })}
            </div>
            {nextCursor && (
              <button className="load-more-button" disabled={catalogState === "loading-more"} onClick={loadMoreProducts} type="button">
                {catalogState === "loading-more" ? "Loading…" : "Load more"}
              </button>
            )}
            {catalogError && <p className="inline-error" role="alert">{catalogError}</p>}
          </>
        ) : catalogState === "loading" ? (
          <p className="loading-message is-loading" role="status">Finding the good things…</p>
        ) : (
          <div className="empty-results">
            <span>⌕</span>
            <h3>{search ? "No products matched that search." : "The catalog is waiting for its first products."}</h3>
            <p>{search ? "Try another search or choose a different category." : "An authorized store admin can add products from the admin dashboard."}</p>
            {(search || minPrice || maxPrice || activeCategory !== "Everything" || activeSubcategory) && <button onClick={() => { setSearch(""); setMinPrice(""); setMaxPrice(""); setActiveCategory("Everything"); setActiveSubcategory(""); }} type="button">Show all products</button>}
          </div>
        )}
      </section>

      <section className="story-section" id="story">
        <div className="story-mark">a<span>.</span></div>
        <div>
          <p className="eyebrow">LESS, BUT A LITTLE BETTER</p>
          <h2>Things that earn<br />their place in your <em>everyday.</em></h2>
        </div>
        <p className="story-copy">
          We believe the best things aren’t the loudest. Just useful, lovely pieces
          that do their job well — and make you smile while they’re at it.
        </p>
      </section>

      <footer className="site-footer" id="footer">
        <div>
          <Link className="wordmark footer-wordmark" href="/">apnology<span>.</span></Link>
          <p>Good things, for everyday living.</p>
        </div>
        <div className="footer-note">Made with care in Bangladesh <span>✳</span></div>
        <div className="footer-copyright">© 2026 APNOLOGY</div>
      </footer>

      {notice && <div className="toast" role="status">{notice}</div>}

      {cartOpen && (
        <div className="overlay" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCartOpen(false);
        }}>
          <aside aria-label="Your shopping bag" aria-modal="true" className="drawer" role="dialog">
            <div className="drawer-header">
              <div><p className="eyebrow">YOUR GOOD THINGS</p><h2>Your bag <span>({cartCount})</span></h2></div>
              <button aria-label="Close bag" className="icon-button" onClick={() => setCartOpen(false)} type="button">×</button>
            </div>
            {!cart.length ? (
              <div className="drawer-empty">
                <div className="empty-bag-icon"><BagIcon /></div>
                <h3>Your bag is taking a breather.</h3>
                <p>Find something lovely to bring home.</p>
                <button className="primary-button" onClick={() => setCartOpen(false)} type="button">Keep exploring <span>↗</span></button>
              </div>
            ) : (
              <>
                <div className="cart-items">
                  {cart.map((item) => {
                    const product = cartProducts[item.productId];
                    const variant = product?.variants?.find((entry) => entry.id === item.variantId);
                    const lineStock = product?.variants?.length ? variant?.stock || 0 : product?.stock || 0;
                    const linePrice = variant?.price ?? product?.price ?? 0;
                    const maxQuantity = getMaxOrderQuantity(lineStock);
                    const purchaseType = item.purchaseType || "retail";
                    const wholesalePrice = variant?.wholesalePrice ?? product?.wholesalePrice;
                    const wholesaleAvailable = Number.isSafeInteger(wholesalePrice) && wholesalePrice >= 1;
                    const unitPrice = getOrderUnitPrice(
                      linePrice,
                      product?.discountPercent || 0,
                      purchaseType === "wholesale" && !wholesaleAvailable ? "retail" : purchaseType,
                      wholesalePrice,
                    );
                    return (
                      <div className="cart-item" key={`${item.productId}:${item.variantId || ""}`}>
                        <div className={`cart-thumbnail ${product ? "mint" : "sand"}`}>
                          <span>{product?.name?.slice(0, 1) || "?"}</span>
                        </div>
                        <div className="cart-item-copy">
                          <h3>{product?.name || "Product unavailable"}</h3>
                          {variant && <span className="cart-variant-name">{variant.name}</span>}
                          {product && (
                            <label className="cart-purchase-type">
                              Purchase type
                              <select
                                onChange={(event) => changePurchaseType(item, product, event.target.value)}
                                value={purchaseType}
                              >
                                <option value="retail">Normal purchase</option>
                                {(wholesaleAvailable || purchaseType === "wholesale") && (
                                  <option
                                    disabled={!wholesaleAvailable || lineStock < (product.wholesaleMinQuantity || 2)}
                                    value="wholesale"
                                  >
                                    {wholesaleAvailable
                                      ? `Wholesale · min ${product.wholesaleMinQuantity || 2}`
                                      : "Wholesale unavailable"}
                                  </option>
                                )}
                              </select>
                            </label>
                          )}
                          <span>
                            {product && (!product.variants?.length || variant)
                              ? <>{formatPrice(unitPrice)}{purchaseType === "retail" && product.discountPercent > 0 && <del> {formatPrice(linePrice)}</del>}</>
                              : product?.variants?.length
                                ? "Selected option unavailable"
                                : cartError || "Checking current availability…"}
                          </span>
                          {purchaseType === "wholesale" && item.quantity < (product?.wholesaleMinQuantity || 2) && (
                            <span className="inline-error">Add at least {product?.wholesaleMinQuantity || 2} units for wholesale.</span>
                          )}
                          {product && (!product.variants?.length || variant) && (
                            <div className="quantity-control">
                              <button aria-label={`Decrease ${product.name} quantity`} disabled={item.quantity <= (purchaseType === "wholesale" ? product?.wholesaleMinQuantity || 2 : 1)} onClick={() => changeQuantity(item.productId, item.variantId, purchaseType, -1)} type="button">−</button>
                              <span>{item.quantity}</span>
                              <button aria-label={`Increase ${product.name} quantity`} disabled={item.quantity >= maxQuantity} onClick={() => changeQuantity(item.productId, item.variantId, purchaseType, 1)} type="button">+</button>
                            </div>
                          )}
                          {purchaseType === "wholesale" && (
                            <span className="wholesale-cart-note">Wholesale unit price selected</span>
                          )}
                          {product && lineStock < item.quantity && <span className="inline-error">Only {lineStock} in stock</span>}
                        </div>
                        <button aria-label={`Remove ${product?.name || "unavailable product"}`} className="remove-item" onClick={() => updateCart((current) => current.filter((entry) => entry.productId !== item.productId || (entry.variantId || "") !== (item.variantId || "")))} type="button">×</button>
                      </div>
                    );
                  })}
                </div>
                <div className="drawer-summary">
                  <p><span>Estimated subtotal</span><strong>{formatPrice(subtotal)}</strong></p>
                  <p><span>Estimated delivery</span><strong>{customer.deliveryArea ? formatPrice(deliveryFee) : "Choose area at checkout"}</strong></p>
                  <p className="total-line"><span>Estimated total</span><strong>{formatPrice(subtotal + deliveryFee)}</strong></p>
                  {cartError && <p className="inline-error" role="alert">{cartError}</p>}
                  {deliverySettingsError && <p className="inline-error" role="alert">Delivery fees could not be loaded: {deliverySettingsError}</p>}
                  <button
                    className="checkout-button"
                    disabled={!allCartItemsAvailable || !cartProducts || pricedItems.length !== cart.length}
                    onClick={() => {
                      setCustomer((current) => ({ ...current, name: current.name || verifiedUser?.displayName || "" }));
                      setCheckoutError("");
                      setCheckoutOpen(true);
                    }}
                    type="button"
                  >
                    {verifiedUser ? "Continue to checkout" : "Checkout as guest"} <span>→</span>
                  </button>
                  <p className="cod-note">Cash on delivery · No account required · Prices and stock are rechecked at checkout</p>
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {checkoutOpen && (
        <div className="overlay" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setCheckoutOpen(false);
        }}>
          <section aria-labelledby="checkout-title" aria-modal="true" className="checkout-modal" role="dialog">
            <div className="drawer-header">
              <div><p className="eyebrow">ALMOST YOURS</p><h2 id="checkout-title">Delivery details</h2></div>
              <button aria-label="Close checkout" className="icon-button" onClick={() => setCheckoutOpen(false)} type="button">×</button>
            </div>
            {!verifiedUser && <p className="guest-checkout-note">Checking out as a guest. Your order will be available to the store team, but won&apos;t appear in an account order history.</p>}
            <form className="checkout-form" onSubmit={placeOrder}>
              <label>
                Full name
                <input autoComplete="name" minLength="2" onChange={(event) => setCustomer({ ...customer, name: event.target.value })} required value={customer.name} />
              </label>
              <label>
                Phone number
                <input autoComplete="tel" inputMode="tel" pattern="[\+]?[0-9\s-]{8,20}" placeholder="01XXXXXXXXX" onChange={(event) => setCustomer({ ...customer, phone: event.target.value })} required value={customer.phone} />
              </label>
              <label>
                Delivery address
                <textarea autoComplete="street-address" minLength="8" onChange={(event) => setCustomer({ ...customer, address: event.target.value })} required rows="3" value={customer.address} />
              </label>
              <label>
                Delivery area
                <select onChange={(event) => setCustomer({ ...customer, deliveryArea: event.target.value })} required value={customer.deliveryArea}>
                  <option value="">Choose your delivery area</option>
                  <option value="inside_dhaka">Inside Dhaka · {formatPrice(deliveryFees.insideDhakaFee)}</option>
                  <option value="outside_dhaka">Outside Dhaka · {formatPrice(deliveryFees.outsideDhakaFee)}</option>
                </select>
              </label>
              <div className="checkout-total"><span>Estimated total due on delivery</span><strong>{formatPrice(subtotal + deliveryFee)}</strong></div>
              {deliverySettingsError && <p className="form-error" role="alert">Delivery fees could not be loaded: {deliverySettingsError}</p>}
              {checkoutError && <p className="form-error" role="alert">{checkoutError}</p>}
              <button className="checkout-button" disabled={checkoutBusy || !allCartItemsAvailable || !customer.deliveryArea || Boolean(deliverySettingsError)} type="submit">
                {checkoutBusy ? "Placing order…" : "Place COD order"} <span>→</span>
              </button>
              <p className="cod-note">Your order total and stock are verified securely before it is created.</p>
            </form>
          </section>
        </div>
      )}

      {orderComplete && (
        <div className="overlay" onMouseDown={(event) => {
          if (event.target === event.currentTarget) setOrderComplete(null);
        }}>
          <section aria-labelledby="order-success-title" aria-modal="true" className="success-modal" role="dialog">
            <div className="success-mark">✓</div>
            <p className="eyebrow">ORDER RECEIVED</p>
            <h2 id="order-success-title">Thanks, {orderComplete.customerName.split(" ")[0] || user?.displayName || "there"}.</h2>
            <p>Your order <strong>{orderComplete.id}</strong> is confirmed as pending. Pay {formatPrice(orderComplete.total)} by cash on delivery.</p>
            {orderComplete.accountOrder ? (
              <a className="primary-button" href="/account/orders">Track your order <span>↗</span></a>
            ) : (
              <p className="guest-order-followup">Keep your order reference and contact the store to check its status. Guest orders do not appear in account history.</p>
            )}
          </section>
        </div>
      )}
    </main>
  );
}
