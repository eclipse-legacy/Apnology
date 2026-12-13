import assert from "node:assert/strict";
import test from "node:test";
import { getDiscountedPrice, matchesPriceRange } from "../pricing.js";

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
