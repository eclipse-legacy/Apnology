import assert from "node:assert/strict";
import test from "node:test";
import { resolveShippingSettings } from "./store-settings.js";

test("shipping settings apply regional defaults and retain the legacy Dhaka fee", () => {
  assert.deepEqual(resolveShippingSettings(), {
    insideDhakaFee: 80,
    outsideDhakaFee: 120,
  });
  assert.deepEqual(resolveShippingSettings({ shippingFee: 95 }), {
    insideDhakaFee: 95,
    outsideDhakaFee: 120,
  });
  assert.deepEqual(resolveShippingSettings({
    insideDhakaFee: 70,
    outsideDhakaFee: 130,
  }), {
    insideDhakaFee: 70,
    outsideDhakaFee: 130,
  });
});
