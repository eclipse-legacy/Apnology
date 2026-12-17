import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import {
  categoryDocumentId,
  ensureDefaultCategories,
  getCatalogCategories,
} from "@/lib/server/catalog-categories";

export const runtime = "nodejs";

function readName(value, field) {
  if (typeof value !== "string" || value.trim().length < 2 || value.trim().length > 60) {
    throw new ApiError(400, "invalid_input", `${field} is invalid.`);
  }
  return value.trim();
}

export async function GET() {
  try {
    const categories = await getCatalogCategories(getAdminDb());
    return Response.json({ categories }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requireStaff(request);
    const input = await readJson(request);
    const db = getAdminDb();
    await ensureDefaultCategories(db);
    const categoryCollection = db.collection("categories");
    const now = FieldValue.serverTimestamp();

    if (input.kind === "category") {
      const name = readName(input.name, "Category");
      const categoryRef = categoryCollection.doc(categoryDocumentId(name));
      await db.runTransaction(async (transaction) => {
        const existing = await transaction.get(categoryRef);
        if (existing.exists) {
          throw new ApiError(409, "category_already_exists", "That category already exists.");
        }
        transaction.create(categoryRef, { name, subcategories: [], createdAt: now, updatedAt: now });
        transaction.set(db.collection("audit_logs").doc(), {
          actorUid: user.uid,
          action: "category.created",
          entity: "category",
          entityId: categoryRef.id,
          timestamp: now,
        });
      });
    } else if (input.kind === "subcategory") {
      const categoryId = readName(input.categoryId, "Category reference");
      if (!/^category_[a-f0-9]{64}$/.test(categoryId)) {
        throw new ApiError(400, "invalid_category_id", "Category reference is invalid.");
      }
      const name = readName(input.name, "Subcategory");
      const categoryRef = categoryCollection.doc(categoryId);
      await db.runTransaction(async (transaction) => {
        const categorySnapshot = await transaction.get(categoryRef);
        if (!categorySnapshot.exists) {
          throw new ApiError(404, "category_not_found", "Category not found.");
        }
        const subcategories = categorySnapshot.get("subcategories") || [];
        if (subcategories.some((subcategory) => subcategory.toLowerCase() === name.toLowerCase())) {
          throw new ApiError(409, "subcategory_already_exists", "That subcategory already exists.");
        }
        transaction.update(categoryRef, {
          subcategories: [...subcategories, name],
          updatedAt: now,
        });
        transaction.set(db.collection("audit_logs").doc(), {
          actorUid: user.uid,
          action: "subcategory.created",
          entity: "category",
          entityId: categoryId,
          timestamp: now,
        });
      });
    } else {
      throw new ApiError(400, "invalid_input", "Category operation is invalid.");
    }

    return Response.json({ categories: await getCatalogCategories(db) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request) {
  try {
    const user = await requireStaff(request);
    const input = await readJson(request);
    const categoryId = readName(input.categoryId, "Category reference");
    if (!/^category_[a-f0-9]{64}$/.test(categoryId)) {
      throw new ApiError(400, "invalid_category_id", "Category reference is invalid.");
    }
    const db = getAdminDb();
    await ensureDefaultCategories(db);
    const categoryRef = db.collection("categories").doc(categoryId);
    const categorySnapshot = await categoryRef.get();
    if (!categorySnapshot.exists) {
      throw new ApiError(404, "category_not_found", "Category not found.");
    }
    const categoryName = categorySnapshot.get("name");
    const productsSnapshot = await db.collection("products")
      .where("category", "==", categoryName)
      .get();
    const now = FieldValue.serverTimestamp();

    if (typeof input.subcategory === "string" && input.subcategory) {
      const subcategory = readName(input.subcategory, "Subcategory");
      if (!productsSnapshot.docs.every((product) => product.get("subcategory") !== subcategory)) {
        throw new ApiError(
          409,
          "subcategory_in_use",
          "Reassign products before removing this subcategory.",
        );
      }
      await db.runTransaction(async (transaction) => {
        const current = await transaction.get(categoryRef);
        if (!current.exists) throw new ApiError(404, "category_not_found", "Category not found.");
        const subcategories = current.get("subcategories") || [];
        if (!subcategories.includes(subcategory)) {
          throw new ApiError(404, "subcategory_not_found", "Subcategory not found.");
        }
        transaction.update(categoryRef, {
          subcategories: subcategories.filter((value) => value !== subcategory),
          updatedAt: now,
        });
        transaction.set(db.collection("audit_logs").doc(), {
          actorUid: user.uid,
          action: "subcategory.deleted",
          entity: "category",
          entityId: categoryId,
          timestamp: now,
        });
      });
    } else {
      if (!productsSnapshot.empty) {
        throw new ApiError(409, "category_in_use", "Reassign or archive products before removing this category.");
      }
      await db.runTransaction(async (transaction) => {
        const current = await transaction.get(categoryRef);
        if (!current.exists) throw new ApiError(404, "category_not_found", "Category not found.");
        transaction.delete(categoryRef);
        transaction.set(db.collection("audit_logs").doc(), {
          actorUid: user.uid,
          action: "category.deleted",
          entity: "category",
          entityId: categoryId,
          timestamp: now,
        });
      });
    }

    return Response.json({ categories: await getCatalogCategories(db) });
  } catch (error) {
    return errorResponse(error);
  }
}
