import { ApiError } from "@/lib/server/api-error";
import { FieldValue } from "@/lib/firebase/admin";

const CANCELLABLE_STATUSES = new Set(["pending", "confirmed"]);

export async function cancelOrderInTransaction({
  db,
  transaction,
  orderRef,
  actorUid,
  customerUid,
}) {
  const orderSnapshot = await transaction.get(orderRef);
  if (!orderSnapshot.exists) {
    throw new ApiError(404, "order_not_found", "Order not found.");
  }

  const order = orderSnapshot.data();
  if (customerUid && order.userId !== customerUid) {
    throw new ApiError(404, "order_not_found", "Order not found.");
  }
  if (!CANCELLABLE_STATUSES.has(order.status)) {
    throw new ApiError(409, "order_not_cancellable", "This order can no longer be cancelled.");
  }
  if (order.stockRestored === true) {
    throw new ApiError(409, "inventory_already_restored", "Order inventory has already been restored.");
  }

  const items = Array.isArray(order.items) ? order.items : [];
  const productRefs = items.map((item) => db.collection("products").doc(item.productId));
  const productSnapshots = productRefs.length ? await transaction.getAll(...productRefs) : [];
  if (productSnapshots.some((snapshot) => !snapshot.exists)) {
    throw new ApiError(409, "inventory_record_missing", "Order inventory could not be restored.");
  }
  if (
    productSnapshots.some((snapshot, index) => {
      const stock = snapshot.get("stock");
      const quantity = items[index]?.quantity;
      return (
        !Number.isSafeInteger(stock) ||
        stock < 0 ||
        !Number.isSafeInteger(quantity) ||
        quantity < 1
      );
    })
  ) {
    throw new ApiError(409, "inventory_record_invalid", "Order inventory could not be restored.");
  }

  const now = FieldValue.serverTimestamp();
  productSnapshots.forEach((snapshot, index) => {
    transaction.update(snapshot.ref, {
      stock: snapshot.get("stock") + items[index].quantity,
      updatedAt: now,
    });
  });

  transaction.update(orderRef, {
    status: "cancelled",
    stockRestored: true,
    updatedAt: now,
    statusHistory: FieldValue.arrayUnion({
      status: "cancelled",
      actorUid,
      at: new Date(),
    }),
  });
  transaction.set(db.collection("audit_logs").doc(), {
    actorUid,
    action: "order.cancelled",
    entity: "order",
    entityId: orderRef.id,
    timestamp: now,
  });

  return { ...order, status: "cancelled", stockRestored: true };
}

export function serializeOrder(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    ...data,
    createdAt: data.createdAt?.toDate?.().toISOString() || null,
    updatedAt: data.updatedAt?.toDate?.().toISOString() || null,
    statusHistory: (data.statusHistory || []).map((entry) => ({
      ...entry,
      at: entry.at?.toDate?.().toISOString() || null,
    })),
  };
}
