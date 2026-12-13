export function anonymizeOrderData(order) {
  const { customer, ...retainedOrderData } = order;
  const deletedUserId = retainedOrderData.userId;
  delete retainedOrderData.userId;
  if (Array.isArray(order.statusHistory)) {
    retainedOrderData.statusHistory = order.statusHistory.map((entry) => {
      if (entry.actorUid !== deletedUserId) return entry;
      const anonymizedEntry = { ...entry };
      delete anonymizedEntry.actorUid;
      return anonymizedEntry;
    });
  }
  const deliveryArea = customer?.deliveryArea;
  return {
    ...retainedOrderData,
    customer: {
      name: "Deleted customer",
      phone: "",
      address: "",
      ...(deliveryArea === "inside_dhaka" || deliveryArea === "outside_dhaka"
        ? { deliveryArea }
        : {}),
    },
  };
}

export function hasRecentAuthentication(authTime, now = Math.floor(Date.now() / 1000)) {
  return Number.isSafeInteger(authTime) && authTime <= now + 60 && now - authTime <= 300;
}
