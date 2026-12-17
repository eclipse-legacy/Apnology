import { ApiError } from "@/lib/server/api-error";
import { FieldValue } from "@/lib/firebase/admin";
import { serializeCustomerOrderItems } from "./order-serialization.js";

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
  const productIds = [...new Set(items.map((item) => item.productId))];
  const productRefs = productIds.map((productId) => db.collection("products").doc(productId));
  const productSnapshots = productRefs.length ? await transaction.getAll(...productRefs) : [];
  if (productSnapshots.some((snapshot) => !snapshot.exists)) {
    throw new ApiError(409, "inventory_record_missing", "Order inventory could not be restored.");
  }
  const inventory = new Map(productSnapshots.map((snapshot) => [snapshot.id, {
    snapshot,
    stock: snapshot.get("stock"),
    variants: Array.isArray(snapshot.get("variants"))
      ? snapshot.get("variants").map((variant) => ({ ...variant }))
      : [],
  }]));
  for (const item of items) {
    const quantity = item.quantity;
    const product = inventory.get(item.productId);
    if (!product || !Number.isSafeInteger(quantity) || quantity < 1) {
      throw new ApiError(409, "inventory_record_invalid", "Order inventory could not be restored.");
    }
    if (!Number.isSafeInteger(product.stock) || product.stock < 0) {
      throw new ApiError(409, "inventory_record_invalid", "Order inventory could not be restored.");
    }

    if (item.variantId) {
      const variant = product.variants.find((entry) => entry.id === item.variantId);
      if (!variant) {
        throw new ApiError(409, "inventory_record_missing", "Order inventory could not be restored.");
      }
      if (!Number.isSafeInteger(variant.stock) || variant.stock < 0) {
        throw new ApiError(409, "inventory_record_invalid", "Order inventory could not be restored.");
      }
      variant.stock += quantity;
    } else if (product.variants.length) {
      throw new ApiError(409, "inventory_record_missing", "Order inventory could not be restored.");
    }
    product.stock += quantity;
    if (!Number.isSafeInteger(product.stock)) {
      throw new ApiError(409, "inventory_record_invalid", "Order inventory could not be restored.");
    }
  }

  const now = FieldValue.serverTimestamp();
  for (const { snapshot, stock, variants } of inventory.values()) {
    transaction.update(snapshot.ref, {
      stock,
      ...(variants.length ? { variants } : {}),
      updatedAt: now,
    });
  }
  for (const item of items) {
    const product = inventory.get(item.productId);
    transaction.set(db.collection("inventory_movements").doc(), {
      productId: item.productId,
      productName: product.snapshot.get("name") || item.name || "Unnamed product",
      variantId: item.variantId || null,
      variantName: item.variantName || "",
      delta: item.quantity,
      movementType: "order_cancelled",
      reason: `Cancelled order ${orderRef.id}`,
      referenceId: orderRef.id,
      actorUid,
      createdAt: now,
    });
  }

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
  const items = serializeCustomerOrderItems(data.items);
  return {
    id: snapshot.id,
    ...data,
    items,
    createdAt: data.createdAt?.toDate?.().toISOString() || null,
    updatedAt: data.updatedAt?.toDate?.().toISOString() || null,
    statusHistory: (data.statusHistory || []).map((entry) => ({
      ...entry,
      at: entry.at?.toDate?.().toISOString() || null,
    })),
  };
}
