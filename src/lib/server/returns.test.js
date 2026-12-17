import assert from "node:assert/strict";
import test from "node:test";
import {
  getReturnEligibility,
  RETURN_WINDOW_MS,
  validateRefundPayout,
  validateReturnDecision,
  validateReturnRequest,
} from "./returns.js";

test("return requests are limited to seven days after delivery", () => {
  const deliveredAt = new Date("2026-01-01T12:00:00.000Z");
  const order = {
    status: "delivered",
    statusHistory: [{ status: "delivered", at: deliveredAt }],
  };

  assert.equal(getReturnEligibility(order, deliveredAt.getTime() + RETURN_WINDOW_MS).eligible, true);
  assert.equal(getReturnEligibility(order, deliveredAt.getTime() + RETURN_WINDOW_MS + 1).eligible, false);
  assert.equal(getReturnEligibility({ ...order, status: "shipped" }, deliveredAt.getTime()).eligible, false);
});

test("return requests validate reason and required details", () => {
  assert.deepEqual(validateReturnRequest({
    reason: "damaged",
    details: "The item arrived with a broken part.",
  }), {
    reason: "damaged",
    details: "The item arrived with a broken part.",
  });
  assert.throws(() => validateReturnRequest({ reason: "other", details: "bad" }), /Return details is invalid/);
});

test("return rejection requires an explanation", () => {
  assert.throws(() => validateReturnDecision({
    status: "rejected",
    rejectionReason: "",
  }), /Rejection reason is invalid/);
  assert.deepEqual(validateReturnDecision({ status: "approved" }), {
    status: "approved",
    rejectionReason: "",
  });
});

test("non-cash refund payouts require a transaction reference", () => {
  assert.throws(() => validateRefundPayout({ method: "bkash" }), /payout transaction or bank reference/);
  assert.deepEqual(validateRefundPayout({ method: "cash" }), {
    method: "cash",
    reference: "",
  });
});
