export const DEFAULT_SHIPPING_SETTINGS = {
  insideDhakaFee: 80,
  outsideDhakaFee: 120,
};

export function resolveShippingSettings(settings = {}) {
  return {
    insideDhakaFee: Number.isSafeInteger(settings.insideDhakaFee) && settings.insideDhakaFee >= 0
      ? settings.insideDhakaFee
      : Number.isSafeInteger(settings.shippingFee) && settings.shippingFee >= 0
        ? settings.shippingFee
        : DEFAULT_SHIPPING_SETTINGS.insideDhakaFee,
    outsideDhakaFee: Number.isSafeInteger(settings.outsideDhakaFee) && settings.outsideDhakaFee >= 0
      ? settings.outsideDhakaFee
      : DEFAULT_SHIPPING_SETTINGS.outsideDhakaFee,
  };
}
