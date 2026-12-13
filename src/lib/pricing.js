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
