import assert from "node:assert/strict";
import test from "node:test";
import { validateOrderInput, validateProductInput } from "./validation.js";

const validOrder = {
  idempotencyKey: "client-generated-order-key-123",
  items: [{ productId: "catalog_item_1", quantity: 2 }],
  customer: {
    name: "Apnology Customer",
    phone: "+8801712345678",
    address: "12 Example Road, Dhaka",
  },
};

test("checkout validation keeps only product IDs and quantities", () => {
  const result = validateOrderInput({
    ...validOrder,
    items: [{ ...validOrder.items[0], price: 1, total: 2 }],
  });

  assert.deepEqual(result.items, [{ productId: "catalog_item_1", quantity: 2 }]);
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

test("checkout validation rejects malformed customer phone numbers", () => {
  assert.throws(
    () => validateOrderInput({
      ...validOrder,
      customer: { ...validOrder.customer, phone: "call me" },
    }),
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
