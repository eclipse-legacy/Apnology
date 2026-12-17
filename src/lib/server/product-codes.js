import { createHash } from "node:crypto";
import { ApiError } from "@/lib/server/api-error";
import { FieldValue } from "@/lib/firebase/admin";

function entriesForProduct(product) {
  const entries = [];
  for (const type of ["sku", "barcode"]) {
    if (product[type]) entries.push({ type, value: product[type], variantId: null });
  }
  for (const variant of product.variants || []) {
    for (const type of ["sku", "barcode"]) {
      if (variant[type]) entries.push({ type, value: variant[type], variantId: variant.id });
    }
  }
  return entries;
}

function codeDocumentId(type, value) {
  return createHash("sha256")
    .update(`${type}:${value.toUpperCase()}`)
    .digest("hex");
}

export async function syncProductCodes(transaction, db, productId, previousProduct, nextProduct) {
  const previous = entriesForProduct(previousProduct || {});
  const next = entriesForProduct(nextProduct);
  const entriesById = new Map(
    [...previous, ...next].map((entry) => [codeDocumentId(entry.type, entry.value), entry]),
  );
  const refs = new Map(
    [...entriesById.keys()].map((id) => [id, db.collection("product_codes").doc(id)]),
  );
  if (!refs.size) return;

  const snapshots = await transaction.getAll(...refs.values());
  const snapshotsById = new Map(
    snapshots.map((snapshot) => [snapshot.id, snapshot]),
  );
  const nextIds = new Set(next.map((entry) => codeDocumentId(entry.type, entry.value)));

  for (const entry of next) {
    const snapshot = snapshotsById.get(codeDocumentId(entry.type, entry.value));
    if (!snapshot.exists) continue;
    const current = snapshot.data();
    if (current.productId !== productId || (current.variantId || null) !== entry.variantId) {
      throw new ApiError(
        409,
        "product_code_in_use",
        `${entry.type.toUpperCase()} is already assigned to another product or variant.`,
      );
    }
  }

  for (const entry of previous) {
    const id = codeDocumentId(entry.type, entry.value);
    if (!nextIds.has(id)) {
      const snapshot = snapshotsById.get(id);
      if (snapshot?.exists && snapshot.get("productId") === productId) {
        transaction.delete(refs.get(id));
      }
    }
  }

  for (const entry of next) {
    const id = codeDocumentId(entry.type, entry.value);
    transaction.set(refs.get(id), {
      ...entry,
      productId,
      updatedAt: FieldValue.serverTimestamp(),
    });
  }
}
