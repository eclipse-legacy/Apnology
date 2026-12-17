import { randomUUID } from "node:crypto";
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
    const variantId = row.variantId === undefined
      ? ""
      : text(row.variantId, "Product variant", 1, 128);
    const purchaseType = row.purchaseType === undefined ? "retail" : row.purchaseType;
    if (!["retail", "wholesale"].includes(purchaseType)) {
      throw new ApiError(400, "invalid_input", "Choose a valid purchase type.");
    }
    const quantity = integer(row.quantity, "Quantity", 1, MAX_STOCK);
    const itemKey = `${productId}:${variantId}`;
    if (seen.has(itemKey)) {
      throw new ApiError(400, "invalid_input", "Your cart contains duplicate products.");
    }
    seen.add(itemKey);
    return {
      productId,
      ...(variantId ? { variantId } : {}),
      quantity,
      purchaseType,
    };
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
  const fields = [
    "name",
    "category",
    "subcategory",
    "description",
    "price",
    "costPrice",
    "discountPercent",
    "wholesalePrice",
    "wholesaleMinQuantity",
    "stock",
    "sku",
    "barcode",
    "variants",
    "imageUrls",
    "isActive",
    "isFeatured",
  ];

  if (Object.keys(input).some((key) => !fields.includes(key))) {
    throw new ApiError(400, "invalid_input", "Product data contains unsupported fields.");
  }

  for (const field of fields) {
    if (!(field in input)) {
      if (!partial) {
        if (field === "description") result.description = "";
        else if (field === "costPrice") result.costPrice = null;
        else if (field === "discountPercent") result.discountPercent = 0;
        else if (field === "wholesalePrice") result.wholesalePrice = null;
        else if (field === "wholesaleMinQuantity") result.wholesaleMinQuantity = 2;
        else if (["subcategory", "sku", "barcode"].includes(field)) result[field] = "";
        else if (field === "variants") result.variants = [];
        else if (field === "imageUrls") result.imageUrls = [];
        else if (field === "isActive") result.isActive = true;
        else if (field === "isFeatured") result.isFeatured = false;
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
        result.category = text(input.category, "Category", 2, 60);
        break;
      case "subcategory":
        result.subcategory = input.subcategory === ""
          ? ""
          : text(input.subcategory, "Subcategory", 2, 60);
        break;
      case "description":
        if (typeof input.description !== "string" || input.description.length > 2000) {
          throw new ApiError(400, "invalid_input", "Description is invalid.");
        }
        result.description = input.description;
        break;
      case "price":
        result.price = integer(input.price, "Price", 1, MAX_PRICE);
        break;
      case "costPrice":
        result.costPrice = input.costPrice === null
          ? null
          : integer(input.costPrice, "Cost price", 0, MAX_PRICE);
        break;
      case "discountPercent":
        result.discountPercent = integer(input.discountPercent, "Discount", 0, 100);
        break;
      case "wholesalePrice":
        result.wholesalePrice = input.wholesalePrice === null || input.wholesalePrice === ""
          ? null
          : integer(input.wholesalePrice, "Wholesale price", 1, MAX_PRICE);
        break;
      case "wholesaleMinQuantity":
        result.wholesaleMinQuantity = integer(
          input.wholesaleMinQuantity,
          "Minimum wholesale quantity",
          1,
          MAX_STOCK,
        );
        break;
      case "stock":
        result.stock = integer(input.stock, "Stock", 0, MAX_STOCK);
        break;
      case "sku":
      case "barcode":
        if (input[field] === "") {
          result[field] = "";
          break;
        }
        result[field] = text(input[field], field.toUpperCase(), 1, 64).toUpperCase();
        if (!/^[A-Z0-9][A-Z0-9._/-]{0,63}$/.test(result[field])) {
          throw new ApiError(400, "invalid_input", `${field.toUpperCase()} is invalid.`);
        }
        break;
      case "variants": {
        if (!Array.isArray(input.variants) || input.variants.length > 50) {
          throw new ApiError(400, "invalid_input", "Product variants are invalid.");
        }
        const variantNames = new Set();
        const variantIds = new Set();
        result.variants = input.variants.map((variant) => {
          const row = objectInput(variant);
          const allowedKeys = ["id", "name", "sku", "barcode", "price", "costPrice", "wholesalePrice", "stock"];
          if (Object.keys(row).some((key) => !allowedKeys.includes(key))) {
            throw new ApiError(400, "invalid_input", "Product variant data contains unsupported fields.");
          }
          const id = row.id ? text(row.id, "Variant reference", 1, 128) : randomUUID();
          const name = text(row.name, "Variant name", 1, 80);
          if (variantIds.has(id) || variantNames.has(name.toLowerCase())) {
            throw new ApiError(400, "invalid_input", "Variant names and references must be unique.");
          }
          variantIds.add(id);
          variantNames.add(name.toLowerCase());
          const sku = row.sku ? text(row.sku, "SKU", 1, 64).toUpperCase() : "";
          const barcode = row.barcode ? text(row.barcode, "Barcode", 1, 64).toUpperCase() : "";
          if (
            (sku && !/^[A-Z0-9][A-Z0-9._/-]{0,63}$/.test(sku)) ||
            (barcode && !/^[A-Z0-9][A-Z0-9._/-]{0,63}$/.test(barcode))
          ) {
            throw new ApiError(400, "invalid_input", "Variant SKU or barcode is invalid.");
          }
          return {
            id,
            name,
            sku,
            barcode,
            price: integer(row.price, "Variant price", 1, MAX_PRICE),
            costPrice: row.costPrice === undefined || row.costPrice === null
              ? null
              : integer(row.costPrice, "Variant cost price", 0, MAX_PRICE),
            wholesalePrice: row.wholesalePrice === undefined || row.wholesalePrice === null || row.wholesalePrice === ""
              ? null
              : integer(row.wholesalePrice, "Variant wholesale price", 1, MAX_PRICE),
            stock: integer(row.stock, "Variant stock", 0, MAX_STOCK),
          };
        });
        break;
      }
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
      case "isFeatured":
        if (typeof input.isFeatured !== "boolean") {
          throw new ApiError(400, "invalid_input", "Featured product setting is invalid.");
        }
        result.isFeatured = input.isFeatured;
        break;
      default:
        break;
    }
  }

  if ("variants" in result && result.variants.length) {
    const codes = new Set();
    const codeValues = [
      ["sku", result.sku],
      ["barcode", result.barcode],
      ...result.variants.flatMap((variant) => [
        ["sku", variant.sku],
        ["barcode", variant.barcode],
      ]),
    ];
    for (const [type, value] of codeValues) {
      if (!value) continue;
      const key = `${type}:${value}`;
      if (codes.has(key)) {
        throw new ApiError(400, "invalid_input", `Product ${type.toUpperCase()} values must be unique.`);
      }
      codes.add(key);
    }
    result.price = Math.min(...result.variants.map((variant) => variant.price));
    result.stock = result.variants.reduce((sum, variant) => sum + variant.stock, 0);
    if (result.stock > MAX_STOCK) {
      throw new ApiError(400, "invalid_input", "Combined variant stock is invalid.");
    }
  }

  return result;
}

export { MAX_PRICE, MAX_STOCK, PRODUCT_CATEGORIES };
