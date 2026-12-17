import assert from "node:assert/strict";
import test from "node:test";
import { parseCart } from "../cart-store.js";

test("cart quantities are not capped at ten and legacy items remain retail", () => {
  const cart = parseCart(JSON.stringify([
    { productId: "product_1", quantity: 75 },
    { productId: "product_2", quantity: 3, purchaseType: "wholesale" },
  ]));

  assert.equal(cart[0].quantity, 75);
  assert.equal(cart[0].purchaseType, undefined);
  assert.equal(cart[1].purchaseType, "wholesale");
});

test("cart prevents duplicate lines for the same product option", () => {
  const cart = parseCart(JSON.stringify([
    { productId: "product_1", quantity: 2, purchaseType: "retail" },
    { productId: "product_1", quantity: 10, purchaseType: "wholesale" },
  ]));

  assert.equal(cart.length, 1);
});
