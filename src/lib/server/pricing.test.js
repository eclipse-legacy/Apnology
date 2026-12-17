import assert from "node:assert/strict";
import test from "node:test";
import {
  getDiscountedPrice,
  getMaxOrderQuantity,
  getNextOrderQuantity,
  getPreviousOrderQuantity,
  getOrderUnitPrice,
  matchesPriceRange,
} from "../pricing.js";

test("discounts calculate whole-BDT sale prices and handle full discounts", () => {
  assert.equal(getDiscountedPrice(1000, 15), 850);
  assert.equal(getDiscountedPrice(99, 10), 89);
  assert.equal(getDiscountedPrice(1000, 0), 1000);
  assert.equal(getDiscountedPrice(1000, 100), 0);
});

test("discount calculator rejects invalid prices and percentages", () => {
  assert.throws(() => getDiscountedPrice(-1, 10), TypeError);
  assert.throws(() => getDiscountedPrice(100, 101), TypeError);
});

test("price ranges compare against the discounted selling price", () => {
  assert.equal(matchesPriceRange(1000, 50, 400, 600), true);
  assert.equal(matchesPriceRange(1000, 50, 600, 900), false);
  assert.equal(matchesPriceRange(1000, 0, null, 1000), true);
});

test("wholesale orders use their explicit price instead of applying retail discounts", () => {
  assert.equal(getOrderUnitPrice(1000, 20, "retail"), 800);
  assert.equal(getOrderUnitPrice(1000, 20, "wholesale", 600), 600);
  assert.throws(() => getOrderUnitPrice(1000, 0, "wholesale"), /wholesale price is required/);
});

test("quantity controls allow retail and wholesale orders up to available stock", () => {
  assert.equal(getMaxOrderQuantity(100), 100);
  assert.equal(getNextOrderQuantity(10, 100), 11);
  assert.equal(getNextOrderQuantity(100, 100), 100);
  assert.equal(getPreviousOrderQuantity(50), 49);
});
