export function getDiscountedPrice(price, discountPercent = 0) {
  if (!Number.isSafeInteger(price) || price < 0) {
    throw new TypeError("Price must be a non-negative safe integer.");
  }
  if (!Number.isSafeInteger(discountPercent) || discountPercent < 0 || discountPercent > 100) {
    throw new TypeError("Discount percentage must be an integer from 0 to 100.");
  }
  return price - Math.round((price * discountPercent) / 100);
}

export function matchesPriceRange(price, discountPercent, minimum, maximum) {
  const salePrice = getDiscountedPrice(price, discountPercent);
  return (minimum === null || salePrice >= minimum) &&
    (maximum === null || salePrice <= maximum);
}

export function getOrderUnitPrice(price, discountPercent, purchaseType = "retail", wholesalePrice = null) {
  if (purchaseType === "wholesale") {
    if (!Number.isSafeInteger(wholesalePrice) || wholesalePrice < 1) {
      throw new TypeError("A valid wholesale price is required.");
    }
    return wholesalePrice;
  }
  if (purchaseType !== "retail") {
    throw new TypeError("Purchase type must be retail or wholesale.");
  }
  return getDiscountedPrice(price, discountPercent);
}

export function getMaxOrderQuantity(stock) {
  return Number.isSafeInteger(stock) && stock > 0 ? stock : 0;
}

export function getNextOrderQuantity(quantity, stock) {
  const maximum = getMaxOrderQuantity(stock);
  return Math.min(quantity + 1, maximum);
}

export function getPreviousOrderQuantity(quantity) {
  return Math.max(quantity - 1, 0);
}
