import { ApiError } from "./api-error.js";

const MAX_STOCK = 1_000_000;

function objectInput(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "invalid_input", "Inventory adjustment data is invalid.");
  }
  return value;
}

function text(value, field, minLength, maxLength) {
  if (
    typeof value !== "string" ||
    value.trim().length < minLength ||
    value.trim().length > maxLength
  ) {
    throw new ApiError(400, "invalid_input", `${field} is invalid.`);
  }
  return value.trim();
}

export function validateInventoryAdjustment(value) {
  const input = objectInput(value);
  const allowedKeys = ["productId", "variantId", "direction", "quantity", "reason"];
  if (Object.keys(input).some((key) => !allowedKeys.includes(key))) {
    throw new ApiError(400, "invalid_input", "Inventory adjustment contains unsupported fields.");
  }

  const productId = text(input.productId, "Product", 1, 128);
  const variantId = input.variantId === undefined || input.variantId === ""
    ? ""
    : text(input.variantId, "Product variant", 1, 128);
  if (!/^[A-Za-z0-9_-]+$/.test(productId) || (variantId && !/^[A-Za-z0-9_-]+$/.test(variantId))) {
    throw new ApiError(400, "invalid_input", "Product reference is invalid.");
  }
  if (!["increase", "decrease"].includes(input.direction)) {
    throw new ApiError(400, "invalid_input", "Choose an inventory adjustment direction.");
  }
  if (!Number.isSafeInteger(input.quantity) || input.quantity < 1 || input.quantity > MAX_STOCK) {
    throw new ApiError(400, "invalid_input", "Adjustment quantity is invalid.");
  }
  return {
    productId,
    ...(variantId ? { variantId } : {}),
    direction: input.direction,
    quantity: input.quantity,
    reason: text(input.reason, "Reason", 3, 250),
  };
}

export function adjustProductStock(product, adjustment) {
  if (!Number.isSafeInteger(product.stock) || product.stock < 0 || product.stock > MAX_STOCK) {
    throw new ApiError(409, "inventory_record_invalid", "Product stock data is invalid.");
  }

  const delta = adjustment.direction === "increase"
    ? adjustment.quantity
    : -adjustment.quantity;
  const stock = product.stock + delta;
  if (!Number.isSafeInteger(stock) || stock < 0 || stock > MAX_STOCK) {
    throw new ApiError(
      409,
      "inventory_adjustment_out_of_range",
      stock < 0 ? "This adjustment would make stock negative." : "This adjustment exceeds the stock limit.",
    );
  }

  const variants = Array.isArray(product.variants) ? product.variants.map((variant) => ({ ...variant })) : [];
  let variantName = "";
  if (variants.length) {
    if (!adjustment.variantId) {
      throw new ApiError(400, "variant_required", "Choose a product variant to adjust.");
    }
    const variant = variants.find((entry) => entry.id === adjustment.variantId);
    if (!variant) {
      throw new ApiError(404, "product_variant_not_found", "Product variant not found.");
    }
    if (!Number.isSafeInteger(variant.stock) || variant.stock < 0 || variant.stock + delta < 0 || variant.stock + delta > MAX_STOCK) {
      throw new ApiError(
        409,
        "inventory_adjustment_out_of_range",
        variant.stock + delta < 0 ? "This adjustment would make variant stock negative." : "This adjustment exceeds the stock limit.",
      );
    }
    variant.stock += delta;
    variantName = variant.name;
    if (variants.reduce((sum, entry) => sum + entry.stock, 0) !== stock) {
      throw new ApiError(409, "inventory_record_invalid", "Product and variant stock totals do not match.");
    }
  } else if (adjustment.variantId) {
    throw new ApiError(404, "product_variant_not_found", "Product variant not found.");
  }

  return { stock, variants, delta, variantName };
}

export function getProductStockChanges(previous, next) {
  const previousVariants = Array.isArray(previous.variants) ? previous.variants : [];
  const nextVariants = Array.isArray(next.variants) ? next.variants : [];
  const previousStock = previousVariants.length
    ? previousVariants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      stock: variant.stock,
    }))
    : [{ id: "", name: "", stock: previous.stock }];
  const nextStock = nextVariants.length
    ? nextVariants.map((variant) => ({
      id: variant.id,
      name: variant.name,
      stock: variant.stock,
    }))
    : [{ id: "", name: "", stock: next.stock }];
  const previousById = new Map(previousStock.map((variant) => [variant.id, variant]));
  const nextById = new Map(nextStock.map((variant) => [variant.id, variant]));

  return [...new Set([...previousById.keys(), ...nextById.keys()])]
    .map((id) => {
      const before = previousById.get(id);
      const after = nextById.get(id);
      return {
        variantId: id || null,
        variantName: after?.name || before?.name || "",
        delta: (after?.stock || 0) - (before?.stock || 0),
      };
    })
    .filter((change) => change.delta !== 0);
}
