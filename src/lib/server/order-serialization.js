export function serializeCustomerOrderItems(items) {
  return (items || []).map(({ costPrice, ...item }) => item);
}
