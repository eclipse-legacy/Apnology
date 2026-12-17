import assert from "node:assert/strict";
import test from "node:test";
import {
  adjustProductStock,
  getProductStockChanges,
  validateInventoryAdjustment,
} from "./inventory.js";

test("inventory adjustments validate product, direction, quantity, and reason", () => {
  assert.deepEqual(validateInventoryAdjustment({
    productId: "lamp-1",
    direction: "increase",
    quantity: 3,
    reason: "New shipment",
  }), {
    productId: "lamp-1",
    direction: "increase",
    quantity: 3,
    reason: "New shipment",
  });
  assert.throws(() => validateInventoryAdjustment({
    productId: "lamp-1",
    direction: "decrease",
    quantity: 0,
    reason: "Damage",
  }), /Adjustment quantity is invalid/);
});

test("stock adjustments update product and selected variant together", () => {
  const result = adjustProductStock({
    stock: 5,
    variants: [
      { id: "black", name: "Black", stock: 2 },
      { id: "white", name: "White", stock: 3 },
    ],
  }, {
    variantId: "black",
    direction: "increase",
    quantity: 4,
  });

  assert.equal(result.stock, 9);
  assert.equal(result.variants[0].stock, 6);
  assert.equal(result.variants[1].stock, 3);
  assert.equal(result.delta, 4);
});

test("stock adjustments reject negative stock and unselected variants", () => {
  assert.throws(() => adjustProductStock({
    stock: 2,
    variants: [],
  }, {
    direction: "decrease",
    quantity: 3,
  }), /stock negative/);
  assert.throws(() => adjustProductStock({
    stock: 2,
    variants: [{ id: "small", name: "Small", stock: 2 }],
  }, {
    direction: "increase",
    quantity: 1,
  }), /Choose a product variant/);
});

test("product stock edits produce per-variant movement deltas", () => {
  assert.deepEqual(getProductStockChanges({
    stock: 5,
    variants: [
      { id: "black", name: "Black", stock: 2 },
      { id: "white", name: "White", stock: 3 },
    ],
  }, {
    stock: 7,
    variants: [
      { id: "black", name: "Black", stock: 4 },
      { id: "white", name: "White", stock: 3 },
    ],
  }), [{
    variantId: "black",
    variantName: "Black",
    delta: 2,
  }]);
});
