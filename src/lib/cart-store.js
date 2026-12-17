export const CART_KEY = "apnology-cart-v2";
export const MAX_CART_QUANTITY = 1_000_000;
const CART_EVENT = "apnology-cart-change";

export function subscribeToCart(callback) {
  window.addEventListener("storage", callback);
  window.addEventListener(CART_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(CART_EVENT, callback);
  };
}

export function getCartSnapshot() {
  return localStorage.getItem(CART_KEY) || "[]";
}

export function getServerCartSnapshot() {
  return "[]";
}

export function parseCart(snapshot) {
  try {
    const savedCart = JSON.parse(snapshot);
    if (!Array.isArray(savedCart)) return [];
    const uniqueProducts = new Set();
    return savedCart.filter((item) => {
      if (
        !item ||
        typeof item.productId !== "string" ||
        !/^[A-Za-z0-9_-]{1,128}$/.test(item.productId) ||
        (item.variantId !== undefined && (
          typeof item.variantId !== "string" ||
          !/^[A-Za-z0-9_-]{1,128}$/.test(item.variantId)
        )) ||
        !Number.isInteger(item.quantity) ||
        item.quantity < 1 ||
        item.quantity > MAX_CART_QUANTITY ||
        (item.purchaseType !== undefined && !["retail", "wholesale"].includes(item.purchaseType)) ||
        uniqueProducts.has(`${item.productId}:${item.variantId || ""}`)
      ) {
        return false;
      }
      uniqueProducts.add(`${item.productId}:${item.variantId || ""}`);
      return true;
    });
  } catch {
    return [];
  }
}

export function updateCart(updater) {
  const current = parseCart(getCartSnapshot());
  const next = typeof updater === "function" ? updater(current) : updater;
  localStorage.setItem(CART_KEY, JSON.stringify(next));
  window.dispatchEvent(new Event(CART_EVENT));
}
