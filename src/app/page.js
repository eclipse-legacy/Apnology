"use client";

import { useEffect, useMemo, useState, useSyncExternalStore } from "react";

const products = [
  {
    id: "arc-lamp",
    name: "Arc Table Lamp",
    category: "Home",
    price: 2850,
    previousPrice: 3500,
    rating: "4.9",
    color: "lavender",
    icon: "◒",
    label: "BESTSELLER",
    description: "A soft glow for slow evenings and thoughtful corners.",
  },
  {
    id: "everyday-tote",
    name: "Everyday Canvas Tote",
    category: "Accessories",
    price: 1250,
    rating: "4.8",
    color: "sand",
    icon: "▱",
    label: "MADE TO LAST",
    description: "Your over-everywhere carryall, cut from sturdy cotton.",
  },
  {
    id: "pour-over",
    name: "Morning Pour-over Set",
    category: "Kitchen",
    price: 1950,
    rating: "4.9",
    color: "mint",
    icon: "♨",
    label: "SLOW MORNINGS",
    description: "A simple ritual for a better cup, every single day.",
  },
  {
    id: "desk-organizer",
    name: "Modular Desk Tray",
    category: "Workspace",
    price: 1650,
    rating: "4.7",
    color: "peach",
    icon: "▤",
    label: "NEW ARRIVAL",
    description: "Bring a little calm to the place where ideas happen.",
  },
  {
    id: "linen-throw",
    name: "Washed Linen Throw",
    category: "Home",
    price: 3200,
    rating: "4.8",
    color: "blue",
    icon: "▰",
    label: "",
    description: "Easy, airy texture for the sofa, the bed, or a quiet day.",
  },
  {
    id: "travel-bottle",
    name: "Daytrip Bottle",
    category: "Accessories",
    price: 1450,
    rating: "4.6",
    color: "yellow",
    icon: "♜",
    label: "",
    description: "Keep your daily water close, wherever the day goes.",
  },
];

const categories = ["Everything", "Home", "Accessories", "Kitchen", "Workspace"];
const CART_KEY = "apnology-cart-v1";
const ORDERS_KEY = "apnology-demo-orders-v1";
const CART_EVENT = "apnology-cart-change";

function subscribeToCart(callback) {
  window.addEventListener("storage", callback);
  window.addEventListener(CART_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CART_EVENT, callback);
  };
}

function getCartSnapshot() {
  return localStorage.getItem(CART_KEY) || "[]";
}

function getServerCartSnapshot() {
  return "[]";
}

function parseCart(snapshot) {
  try {
    const savedCart = JSON.parse(snapshot);
    if (!Array.isArray(savedCart)) return [];
    return savedCart.filter(
      (item) =>
        item &&
        products.some((product) => product.id === item.id) &&
        Number.isInteger(item.quantity) &&
        item.quantity > 0 &&
        item.quantity <= 10,
    );
  } catch {
    return [];
  }
}

function updateCart(updater) {
  const current = parseCart(getCartSnapshot());
  const next = typeof updater === "function" ? updater(current) : updater;
  localStorage.setItem(CART_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CART_EVENT));
}

function formatPrice(amount) {
  return `৳${amount.toLocaleString("en-BD")}`;
}

function BagIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M5 8h14l1 13H4L5 8Z" />
      <path d="M9 9V6a3 3 0 0 1 6 0v3" />
    </svg>
  );
}

export default function Home() {
  const cartSnapshot = useSyncExternalStore(
    subscribeToCart,
    getCartSnapshot,
    getServerCartSnapshot,
  );
  const cart = useMemo(() => parseCart(cartSnapshot), [cartSnapshot]);
  const [activeCategory, setActiveCategory] = useState("Everything");
  const [search, setSearch] = useState("");
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [notice, setNotice] = useState("");
  const [orderComplete, setOrderComplete] = useState(null);
  const [customer, setCustomer] = useState({ name: "", phone: "", address: "" });

  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(""), 2600);
    return () => window.clearTimeout(timer);
  }, [notice]);

  const visibleProducts = useMemo(() => {
    const normalizedSearch = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory =
        activeCategory === "Everything" || product.category === activeCategory;
      const matchesSearch =
        !normalizedSearch ||
        `${product.name} ${product.category} ${product.description}`
          .toLowerCase()
          .includes(normalizedSearch);
      return matchesCategory && matchesSearch;
    });
  }, [activeCategory, search]);

  const cartCount = cart.reduce((total, item) => total + item.quantity, 0);
  const subtotal = cart.reduce((total, item) => {
    const product = products.find((entry) => entry.id === item.id);
    return total + (product ? product.price * item.quantity : 0);
  }, 0);
  const deliveryFee = subtotal > 0 && subtotal < 3000 ? 80 : 0;

  function addToCart(product) {
    updateCart((current) => {
      const existing = current.find((item) => item.id === product.id);
      if (existing) {
        return current.map((item) =>
          item.id === product.id
            ? { ...item, quantity: Math.min(item.quantity + 1, 10) }
            : item,
        );
      }
      return [...current, { id: product.id, quantity: 1 }];
    });
    setNotice(`${product.name} added to your bag`);
  }

  function changeQuantity(productId, delta) {
    updateCart((current) =>
      current
        .map((item) =>
          item.id === productId
            ? { ...item, quantity: item.quantity + delta }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  }

  function placeDemoOrder(event) {
    event.preventDefault();
    if (!cart.length) return;

    const order = {
      id: `AP-${Date.now().toString().slice(-7)}`,
      customer: { ...customer },
      items: cart.map((item) => ({ ...item })),
      total: subtotal + deliveryFee,
      createdAt: new Date().toISOString(),
    };
    const previousOrders = JSON.parse(localStorage.getItem(ORDERS_KEY) || "[]");
    localStorage.setItem(ORDERS_KEY, JSON.stringify([order, ...previousOrders]));
    setCart([]);
    setCheckoutOpen(false);
    setCartOpen(false);
    setOrderComplete(order);
    setCustomer({ name: "", phone: "", address: "" });
  }

  return (
    <main>
      <div className="announcement">
        <span>Thoughtful finds, delivered to your door</span>
        <span className="announcement-detail">Free delivery over ৳3,000 · Cash on delivery</span>
      </div>

      <header className="site-header">
        <a className="wordmark" href="#" aria-label="Apnology home">
          apnology<span>.</span>
        </a>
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
          <button className="bag-button" onClick={() => setCartOpen(true)} type="button">
            <BagIcon />
            <span>Bag</span>
            <span className="bag-count">{cartCount}</span>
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
          <div className="hero-footnote">
            <span>✳</span> Considered design. Made for real life.
          </div>
        </div>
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
            {categories.map((category) => (
              <button
                aria-pressed={activeCategory === category}
                className={`category-button${activeCategory === category ? " selected" : ""}`}
                key={category}
                onClick={() => setActiveCategory(category)}
                type="button"
              >
                {category}
              </button>
            ))}
          </div>
          <span className="result-count">{visibleProducts.length} considered essentials</span>
        </div>
        {visibleProducts.length ? (
          <div className="product-grid">
            {visibleProducts.map((product, index) => (
              <article className="product-card" key={product.id}>
                <div className={`product-image ${product.color}`}>
                  {product.label && <span className="product-label">{product.label}</span>}
                  <span className={`product-illustration illustration-${index % 6}`} aria-hidden="true">
                    {product.icon}
                  </span>
                  <button
                    aria-label={`Add ${product.name} to bag`}
                    className="quick-add"
                    onClick={() => addToCart(product)}
                    type="button"
                  >
                    +
                  </button>
                  <span className="image-index">0{products.indexOf(product) + 1}</span>
                </div>
                <div className="product-info">
                  <div className="product-title-row">
                    <h3>{product.name}</h3>
                    <span className="rating">★ {product.rating}</span>
                  </div>
                  <div className="product-meta">
                    <span>{product.category}</span>
                    <span className="price">
                      {formatPrice(product.price)}
                      {product.previousPrice && (
                        <del>{formatPrice(product.previousPrice)}</del>
                      )}
                    </span>
                  </div>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="empty-results">
            <span>⌕</span>
            <h3>Nothing in this little corner yet.</h3>
            <p>Try a different search or browse everything we have.</p>
            <button onClick={() => { setSearch(""); setActiveCategory("Everything"); }} type="button">
              Show all products
            </button>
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
          <a className="wordmark footer-wordmark" href="#">apnology<span>.</span></a>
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
                    const product = products.find((entry) => entry.id === item.id);
                    if (!product) return null;
                    return (
                      <div className="cart-item" key={item.id}>
                        <div className={`cart-thumbnail ${product.color}`}><span>{product.icon}</span></div>
                        <div className="cart-item-copy">
                          <h3>{product.name}</h3>
                          <span>{formatPrice(product.price)}</span>
                          <div className="quantity-control">
                            <button aria-label={`Decrease ${product.name} quantity`} onClick={() => changeQuantity(item.id, -1)} type="button">−</button>
                            <span>{item.quantity}</span>
                            <button aria-label={`Increase ${product.name} quantity`} onClick={() => changeQuantity(item.id, 1)} type="button">+</button>
                          </div>
                        </div>
                        <button aria-label={`Remove ${product.name}`} className="remove-item" onClick={() => updateCart((current) => current.filter((entry) => entry.id !== item.id))} type="button">×</button>
                      </div>
                    );
                  })}
                </div>
                <div className="drawer-summary">
                  <p><span>Subtotal</span><strong>{formatPrice(subtotal)}</strong></p>
                  <p><span>Delivery</span><strong>{deliveryFee ? formatPrice(deliveryFee) : "Free"}</strong></p>
                  {deliveryFee > 0 && <div className="delivery-hint">Add {formatPrice(3000 - subtotal)} more for free delivery.</div>}
                  <p className="total-line"><span>Total</span><strong>{formatPrice(subtotal + deliveryFee)}</strong></p>
                  <button className="checkout-button" onClick={() => { setCartOpen(false); setCheckoutOpen(true); }} type="button">
                    Continue to checkout <span>→</span>
                  </button>
                  <p className="cod-note">Cash on delivery · No payment needed now</p>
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
            <form className="checkout-form" onSubmit={placeDemoOrder}>
              <label>
                Full name
                <input autoComplete="name" minLength="2" onChange={(event) => setCustomer({ ...customer, name: event.target.value })} required value={customer.name} />
              </label>
              <label>
                Phone number
                <input autoComplete="tel" inputMode="tel" pattern="[\+]?[0-9\s-]{8,15}" placeholder="01XXXXXXXXX" onChange={(event) => setCustomer({ ...customer, phone: event.target.value })} required value={customer.phone} />
              </label>
              <label>
                Delivery address
                <textarea autoComplete="street-address" minLength="8" onChange={(event) => setCustomer({ ...customer, address: event.target.value })} required rows="3" value={customer.address} />
              </label>
              <div className="checkout-total"><span>Total due on delivery</span><strong>{formatPrice(subtotal + deliveryFee)}</strong></div>
              <div className="demo-warning"><span>ⓘ</span> Demo checkout — this order is saved only in this browser. Live order processing is not connected yet.</div>
              <button className="checkout-button" type="submit">Place demo order <span>→</span></button>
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
            <p className="eyebrow">DEMO ORDER SAVED</p>
            <h2 id="order-success-title">Thanks, {orderComplete.customer.name.split(" ")[0]}.</h2>
            <p>Your demo reference is <strong>{orderComplete.id}</strong>. This order is stored in this browser only — the store owner has not received it.</p>
            <button className="primary-button" onClick={() => setOrderComplete(null)} type="button">Back to the good stuff <span>↗</span></button>
          </section>
        </div>
      )}
    </main>
  );
}
