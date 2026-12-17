import assert from "node:assert/strict";
import test from "node:test";
import { errorResponse } from "./api-error.js";
import { validateOrderInput, validateProductInput } from "./validation.js";

const validOrder = {
  idempotencyKey: "client-generated-order-key-123",
  items: [{ productId: "catalog_item_1", quantity: 2 }],
  customer: {
    name: "Apnology Customer",
    phone: "+8801712345678",
    address: "12 Example Road, Dhaka",
    deliveryArea: "inside_dhaka",
  },
};

test("checkout validation keeps only product IDs and quantities", () => {
  const result = validateOrderInput({
    ...validOrder,
    items: [{ ...validOrder.items[0], price: 1, total: 2 }],
  });

  assert.deepEqual(result.items, [{
    productId: "catalog_item_1",
    quantity: 2,
    purchaseType: "retail",
  }]);
  assert.equal("price" in result.items[0], false);
  assert.equal(result.customer.phone, "+8801712345678");
});

test("checkout validation rejects duplicate products and invalid quantities", () => {
  assert.throws(
    () => validateOrderInput({
      ...validOrder,
      items: [...validOrder.items, validOrder.items[0]],
    }),
    { code: "invalid_input" },
  );
  assert.throws(
    () => validateOrderInput({
      ...validOrder,
      items: [{ productId: "catalog_item_1", quantity: 0 }],
    }),
    { code: "invalid_input" },
  );
});

test("checkout validation accepts separate variants of the same product", () => {
  const result = validateOrderInput({
    ...validOrder,
    items: [
      { productId: "catalog_item_1", variantId: "blue", quantity: 1 },
      { productId: "catalog_item_1", variantId: "green", quantity: 2 },
    ],
  });
  assert.deepEqual(result.items, [
    { productId: "catalog_item_1", variantId: "blue", quantity: 1, purchaseType: "retail" },
    { productId: "catalog_item_1", variantId: "green", quantity: 2, purchaseType: "retail" },
  ]);
  assert.deepEqual(validateOrderInput({
    ...validOrder,
    items: [{ productId: "catalog_item_1", quantity: 50, purchaseType: "wholesale" }],
  }).items[0], {
    productId: "catalog_item_1",
    quantity: 50,
    purchaseType: "wholesale",
  });
  assert.throws(
    () => validateOrderInput({
      ...validOrder,
      items: [
        { productId: "catalog_item_1", quantity: 2, purchaseType: "retail" },
        { productId: "catalog_item_1", quantity: 10, purchaseType: "wholesale" },
      ],
    }),
    { code: "invalid_input" },
  );
  assert.equal(validateOrderInput({
    ...validOrder,
    items: [{ productId: "catalog_item_1", quantity: 50 }],
  }).items[0].quantity, 50);
  assert.throws(
    () => validateOrderInput({
      ...validOrder,
      items: [
        { productId: "catalog_item_1", variantId: "blue", quantity: 1 },
        { productId: "catalog_item_1", variantId: "blue", quantity: 2 },
      ],
    }),
    { code: "invalid_input" },
  );
});

test("checkout validation rejects malformed customer phone numbers", () => {
  assert.throws(
    () => validateOrderInput({
      ...validOrder,
      customer: { ...validOrder.customer, phone: "call me" },
    }),
    { code: "invalid_input" },
  );
});

test("checkout validation requires a supported delivery area", () => {
  assert.equal(validateOrderInput(validOrder).customer.deliveryArea, "inside_dhaka");
  assert.throws(
    () => validateOrderInput({
      ...validOrder,
      customer: { ...validOrder.customer, deliveryArea: "Chittagong" },
    }),
    { code: "invalid_input" },
  );
});

test("guest checkout requires an unpredictable UUID request key", () => {
  const guestOrder = {
    ...validOrder,
    idempotencyKey: "9ef9c077-773f-42c1-8c8f-6839d724d31f",
  };
  assert.equal(validateOrderInput(guestOrder, true).idempotencyKey, guestOrder.idempotencyKey);
  assert.throws(
    () => validateOrderInput({ ...guestOrder, idempotencyKey: "easy-to-guess-order-key" }, true),
    { code: "invalid_input" },
  );
});

test("product validation rejects insecure image URLs and invalid stock", () => {
  assert.throws(
    () => validateProductInput({
      name: "Useful Lamp",
      category: "Home",
      price: 2500,
      stock: 3,
      imageUrls: ["http://images.example.com/lamp.png"],
    }),
    { code: "invalid_input" },
  );
  assert.throws(
    () => validateProductInput({
      name: "Useful Lamp",
      category: "Home",
      price: 2500,
      stock: -1,
    }),
    { code: "invalid_input" },
  );
});

test("product validation accepts discounts from zero through one hundred percent", () => {
  const product = validateProductInput({
    name: "Useful Lamp",
    category: "Home",
    price: 2500,
    discountPercent: 20,
    stock: 3,
    imageUrls: [],
  });
  assert.equal(product.discountPercent, 20);
  assert.throws(
    () => validateProductInput({
      name: "Useful Lamp",
      category: "Home",
      price: 2500,
      discountPercent: 101,
      stock: 3,
    }),
    { code: "invalid_input" },
  );
});

test("product validation preserves description spacing and line breaks", () => {
  const description = "  First line\n  indented line  ";
  const product = validateProductInput({
    name: "Useful Lamp",
    category: "Home",
    description,
    price: 2500,
    stock: 3,
  });
  assert.equal(product.description, description);
  assert.throws(
    () => validateProductInput({
      name: "Useful Lamp",
      category: "Home",
      description: "x".repeat(2001),
      price: 2500,
      stock: 3,
    }),
    { code: "invalid_input" },
  );
});

test("product validation accepts optional wholesale pricing and a minimum quantity", () => {
  const product = validateProductInput({
    name: "Useful Lamp",
    category: "Home",
    price: 2500,
    stock: 100,
    wholesalePrice: 1200,
    wholesaleMinQuantity: 12,
  });
  assert.equal(product.wholesalePrice, 1200);
  assert.equal(product.wholesaleMinQuantity, 12);
  assert.throws(
    () => validateProductInput({
      name: "Useful Lamp",
      category: "Home",
      price: 2500,
      stock: 100,
      wholesalePrice: 0,
    }),
    { code: "invalid_input" },
  );
  assert.throws(
    () => validateProductInput({
      name: "Useful Lamp",
      category: "Home",
      price: 2500,
      stock: 100,
      wholesalePrice: 1200,
      wholesaleMinQuantity: 1_000_001,
    }),
    { code: "invalid_input" },
  );
});

test("product validation supports up to eight HTTPS images", () => {
  const imageUrls = Array.from({ length: 8 }, (_, index) => `https://images.example.com/${index}.png`);
  assert.equal(validateProductInput({
    name: "Useful Lamp",
    category: "Home",
    price: 2500,
    stock: 3,
    imageUrls,
  }).imageUrls.length, 8);
  assert.throws(
    () => validateProductInput({
      name: "Useful Lamp",
      category: "Home",
      price: 2500,
      stock: 3,
      imageUrls: [...imageUrls, "https://images.example.com/extra.png"],
    }),
    { code: "invalid_input" },
  );
});

test("product validation accepts optional costs on products and purchasable variants", () => {
  const product = validateProductInput({
    name: "Useful Lamp",
    category: "Home",
    price: 2500,
    costPrice: 1200,
    stock: 3,
    variants: [
      { id: "black", name: "Black", sku: "", barcode: "", price: 2500, costPrice: 1300, stock: 3 },
    ],
  });
  assert.equal(product.costPrice, 1200);
  assert.equal(product.variants[0].costPrice, 1300);
  assert.equal(product.variants[0].wholesalePrice, null);

  const withoutCost = validateProductInput({
    name: "Useful Lamp",
    category: "Home",
    price: 2500,
    stock: 3,
  });
  assert.equal(withoutCost.costPrice, null);
  assert.equal(withoutCost.variants.length, 0);
  assert.throws(
    () => validateProductInput({
      name: "Useful Lamp",
      category: "Home",
      price: 2500,
      costPrice: -1,
      stock: 3,
    }),
    { code: "invalid_input" },
  );
});

test("product validation derives price and stock from unique variants", () => {
  const product = validateProductInput({
    name: "Useful Lamp",
    category: "Home",
    price: 2500,
    stock: 9,
    variants: [
      { id: "black", name: "Black", sku: "LAMP-BLK", barcode: "", price: 2800, stock: 2 },
      { id: "white", name: "White", sku: "LAMP-WHT", barcode: "", price: 2400, stock: 3 },
    ],
  });
  assert.equal(product.price, 2400);
  assert.equal(product.stock, 5);
  assert.throws(
    () => validateProductInput({
      name: "Useful Lamp",
      category: "Home",
      price: 2500,
      stock: 9,
      variants: [
        { id: "same", name: "Black", sku: "", barcode: "", price: 2800, stock: 2 },
        { id: "same", name: "White", sku: "", barcode: "", price: 2400, stock: 3 },
      ],
    }),
    { code: "invalid_input" },
  );
  assert.throws(
    () => validateProductInput({
      name: "Useful Lamp",
      category: "Home",
      price: 2500,
      stock: 9,
      sku: "LAMP-001",
      variants: [
        { id: "black", name: "Black", sku: "lamp-001", barcode: "", price: 2800, stock: 2 },
      ],
    }),
    { code: "invalid_input" },
  );
});

test("Firestore index errors return actionable setup guidance", async () => {
  const response = errorResponse({
    code: 9,
    details: "The query requires an index.",
  });
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: {
      code: "firestore_index_required",
      message: "A Firestore index is missing or still building. Deploy the indexes and retry.",
    },
  });
});
