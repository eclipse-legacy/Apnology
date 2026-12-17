import { createHash } from "node:crypto";
import { ApiError } from "@/lib/server/api-error";
import { PRODUCT_CATEGORIES } from "@/lib/server/validation";

const INITIALIZED_CATEGORY_ID = "_catalog_initialized";

export function categoryDocumentId(name) {
  return `category_${createHash("sha256").update(name.trim().toLowerCase()).digest("hex")}`;
}

export async function getCatalogCategories(db) {
  const [snapshot, initialized] = await Promise.all([
    db.collection("categories").orderBy("name").get(),
    db.collection("categories").doc(INITIALIZED_CATEGORY_ID).get(),
  ]);
  const categories = snapshot.docs
    .filter((document) => typeof document.get("name") === "string")
    .map((document) => ({
      id: document.id,
      name: document.get("name"),
      subcategories: Array.isArray(document.get("subcategories"))
        ? document.get("subcategories")
        : [],
    }));
  if (categories.length) return categories;
  if (initialized.exists) return [];
  return PRODUCT_CATEGORIES.map((name) => ({
    id: categoryDocumentId(name),
    name,
    subcategories: [],
  }));
}

export async function ensureDefaultCategories(db) {
  const snapshot = await db.collection("categories").get();
  if (snapshot.docs.some((document) => document.id === INITIALIZED_CATEGORY_ID)) return;
  const existingNames = new Set(snapshot.docs.map((document) =>
    String(document.get("name") || "").toLowerCase(),
  ));
  const missing = PRODUCT_CATEGORIES.filter((name) => !existingNames.has(name.toLowerCase()));
  if (!missing.length) return;

  const batch = db.batch();
  for (const name of missing) {
    batch.set(db.collection("categories").doc(categoryDocumentId(name)), {
      name,
      subcategories: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }
  batch.set(db.collection("categories").doc(INITIALIZED_CATEGORY_ID), {
    initialized: true,
    createdAt: new Date(),
  });
  await batch.commit();
}

export async function validateProductTaxonomy(transaction, db, product) {
  const categoryRef = db.collection("categories").doc(categoryDocumentId(product.category));
  const categorySnapshot = await transaction.get(categoryRef);
  if (!categorySnapshot.exists) {
    const initialized = await transaction.get(
      db.collection("categories").doc(INITIALIZED_CATEGORY_ID),
    );
    const defaultCategory = PRODUCT_CATEGORIES.find(
      (name) => name.toLowerCase() === product.category.toLowerCase(),
    );
    if (!initialized.exists && defaultCategory) return;
    throw new ApiError(400, "invalid_product_category", "Choose a category from the store catalog.");
  }

  const categoryName = categorySnapshot.get("name");
  if (categoryName !== product.category) {
    throw new ApiError(400, "invalid_product_category", "Choose a category from the store catalog.");
  }
  if (
    product.subcategory &&
    !(categorySnapshot.get("subcategories") || []).includes(product.subcategory)
  ) {
    throw new ApiError(400, "invalid_product_subcategory", "Choose a subcategory from the selected category.");
  }
}
