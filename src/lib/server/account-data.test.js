import assert from "node:assert/strict";
import test from "node:test";
import { anonymizeOrderData, hasRecentAuthentication } from "./account-data.js";

test("account deletion anonymizes order identity while retaining business records", () => {
  const anonymized = anonymizeOrderData({
    userId: "user-123",
    customer: {
      name: "Customer Name",
      email: "customer@example.com",
      phone: "0123456789",
      address: "Private delivery address",
      deliveryArea: "outside_dhaka",
    },
    total: 1200,
    items: [{ productId: "lamp-1", quantity: 1 }],
    statusHistory: [
      { status: "pending", actorUid: "user-123" },
      { status: "confirmed", actorUid: "staff-456" },
    ],
  });

  test("account deletion requires recent authentication", () => {
    assert.equal(hasRecentAuthentication(1000, 1200), true);
    assert.equal(hasRecentAuthentication(800, 1200), false);
    assert.equal(hasRecentAuthentication(1300, 1200), false);
  });

  assert.equal("userId" in anonymized, false);
  assert.deepEqual(anonymized.customer, {
    name: "Deleted customer",
    phone: "",
    address: "",
    deliveryArea: "outside_dhaka",
  });
  assert.equal(anonymized.total, 1200);
  assert.deepEqual(anonymized.items, [{ productId: "lamp-1", quantity: 1 }]);
  assert.deepEqual(anonymized.statusHistory, [
    { status: "pending" },
    { status: "confirmed", actorUid: "staff-456" },
  ]);
});
