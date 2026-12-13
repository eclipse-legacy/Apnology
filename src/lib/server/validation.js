import { ApiError } from "./api-error.js";

const MAX_PRICE = 10_000_000;
const MAX_STOCK = 1_000_000;
const PRODUCT_CATEGORIES = ["Home", "Accessories", "Kitchen", "Workspace"];

function objectInput(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "invalid_input", "Request data is invalid.");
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

function integer(value, field, minimum, maximum) {
  if (!Number.isSafeInteger(value) || value < minimum || value > maximum) {
    throw new ApiError(400, "invalid_input", `${field} is invalid.`);
  }
  return value;
}

export function validateOrderInput(value, guest = false) {
  const input = objectInput(value);
  const idempotencyKey = text(input.idempotencyKey, "Order request", 16, 80);
  if (!/^[A-Za-z0-9_-]+$/.test(idempotencyKey)) {
    throw new ApiError(400, "invalid_input", "Order request is invalid.");
  }
  if (
    guest &&
    !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(idempotencyKey)
  ) {
    throw new ApiError(400, "invalid_input", "Guest checkout request is invalid.");
  }
  if (!Array.isArray(input.items) || input.items.length < 1 || input.items.length > 30) {
    throw new ApiError(400, "invalid_input", "Your cart is invalid.");
  }

  const seen = new Set();
  const items = input.items.map((item) => {
    const row = objectInput(item);
    const productId = text(row.productId, "Product", 1, 128);
    const quantity = integer(row.quantity, "Quantity", 1, 10);
    if (seen.has(productId)) {
      throw new ApiError(400, "invalid_input", "Your cart contains duplicate products.");
    }
    seen.add(productId);
    return { productId, quantity };
  });

  const customer = objectInput(input.customer);
  const name = text(customer.name, "Name", 2, 100);
  const phone = text(customer.phone, "Phone number", 8, 20).replace(/[\s-]/g, "");
  const address = text(customer.address, "Delivery address", 8, 500);
  const deliveryArea = customer.deliveryArea;
  if (!["inside_dhaka", "outside_dhaka"].includes(deliveryArea)) {
    throw new ApiError(400, "invalid_input", "Choose a valid delivery area.");
  }
  if (!/^\+?[0-9]{8,15}$/.test(phone)) {
    throw new ApiError(400, "invalid_input", "Enter a valid phone number.");
  }

  return { idempotencyKey, items, customer: { name, phone, address, deliveryArea } };
}

export function validateProductInput(value, partial = false) {
  const input = objectInput(value);
  const result = {};
  const keys = ["name", "category", "description", "price", "discountPercent", "stock", "imageUrls", "isActive"];

  if (Object.keys(input).some((key) => !keys.includes(key))) {
    throw new ApiError(400, "invalid_input", "Product data contains unsupported fields.");
  }

  for (const field of ["name", "category", "description", "price", "discountPercent", "stock", "imageUrls", "isActive"]) {
    if (!(field in input)) {
      if (!partial) {
        if (field === "description") result.description = "";
        else if (field === "discountPercent") result.discountPercent = 0;
        else if (field === "imageUrls") result.imageUrls = [];
        else if (field === "isActive") result.isActive = true;
        else throw new ApiError(400, "invalid_input", "Product data is incomplete.");
      }
      continue;
    }

    switch (field) {
      case "name":
        result.name = text(input.name, "Product name", 2, 120);
        result.searchKey = result.name.toLowerCase();
        result.slug = result.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
        break;
      case "category":
        result.category = text(input.category, "Category", 2, 40);
        if (!PRODUCT_CATEGORIES.includes(result.category)) {
          throw new ApiError(400, "invalid_input", "Choose a valid product category.");
        }
        break;
      case "description":
        result.description = text(input.description, "Description", 0, 2000);
        break;
      case "price":
        result.price = integer(input.price, "Price", 1, MAX_PRICE);
        break;
      case "discountPercent":
        result.discountPercent = integer(input.discountPercent, "Discount", 0, 100);
        break;
      case "stock":
        result.stock = integer(input.stock, "Stock", 0, MAX_STOCK);
        break;
      case "imageUrls":
        if (
          !Array.isArray(input.imageUrls) ||
          input.imageUrls.length > 8 ||
          input.imageUrls.some((value) => {
            if (typeof value !== "string" || value.length > 2048) return true;
            try {
              return new URL(value).protocol !== "https:";
            } catch {
              return true;
            }
          })
        ) {
          throw new ApiError(400, "invalid_input", "Product images must use valid HTTPS URLs.");
        }
        result.imageUrls = input.imageUrls;
        break;
      case "isActive":
        if (typeof input.isActive !== "boolean") {
          throw new ApiError(400, "invalid_input", "Product availability is invalid.");
        }
        result.isActive = input.isActive;
        break;
      default:
        break;
    }
  }

  return result;
}

export { MAX_PRICE, MAX_STOCK, PRODUCT_CATEGORIES };
