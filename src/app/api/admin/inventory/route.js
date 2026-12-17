import { AggregateField } from "firebase-admin/firestore";
import { FieldValue, getAdminDb } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import {
  adjustProductStock,
  validateInventoryAdjustment,
} from "@/lib/server/inventory";

export const runtime = "nodejs";

const PAGE_SIZE = 30;
const HISTORY_PAGE_SIZE = 30;
const LOW_STOCK_THRESHOLD = 5;

function serializeProduct(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    name: data.name || "Unnamed product",
    category: data.category || "",
    stock: data.stock,
    variants: Array.isArray(data.variants)
      ? data.variants.map(({ id, name, stock }) => ({ id, name, stock }))
      : [],
    isActive: data.isActive === true,
  };
}

function serializeMovement(snapshot) {
  const data = snapshot.data();
  return {
    id: snapshot.id,
    productId: data.productId,
    productName: data.productName || "Unnamed product",
    variantId: data.variantId || null,
    variantName: data.variantName || "",
    delta: data.delta,
    movementType: data.movementType,
    reason: data.reason || "",
    referenceId: data.referenceId || null,
    createdAt: data.createdAt?.toDate?.().toISOString() || null,
  };
}

export async function GET(request) {
  try {
    await requireStaff(request);
    const url = new URL(request.url);
    const filter = url.searchParams.get("filter") || "all";
    const resource = url.searchParams.get("resource") || "all";
    const productCursor = url.searchParams.get("productCursor");
    const historyCursor = url.searchParams.get("historyCursor");
    if (!["all", "low", "out"].includes(filter)) {
      throw new ApiError(400, "invalid_inventory_filter", "Inventory filter is invalid.");
    }
    if (!["all", "products", "history"].includes(resource)) {
      throw new ApiError(400, "invalid_inventory_resource", "Inventory resource is invalid.");
    }
    for (const cursor of [productCursor, historyCursor]) {
      if (cursor && !/^[A-Za-z0-9_-]{1,128}$/.test(cursor)) {
        throw new ApiError(400, "invalid_inventory_cursor", "Inventory history cursor is invalid.");
      }
    }

    const db = getAdminDb();
    const products = db.collection("products");
    const productCountsQuery = products;
    const lowStockQuery = products
      .where("stock", ">", 0)
      .where("stock", "<=", LOW_STOCK_THRESHOLD);
    const outOfStockQuery = products.where("stock", "==", 0);

    let productQuery = products;
    if (filter === "low") {
      productQuery = lowStockQuery;
    } else if (filter === "out") {
      productQuery = outOfStockQuery;
    }
    productQuery = productQuery.orderBy("stock");

    if (productCursor) {
      const cursorSnapshot = await products.doc(productCursor).get();
      if (!cursorSnapshot.exists) {
        throw new ApiError(400, "invalid_inventory_cursor", "Inventory product cursor is no longer available.");
      }
      productQuery = productQuery.startAfter(cursorSnapshot);
    }
    let historyCursorSnapshot = null;
    if (historyCursor) {
      historyCursorSnapshot = await db.collection("inventory_movements").doc(historyCursor).get();
      if (!historyCursorSnapshot.exists) {
        throw new ApiError(400, "invalid_inventory_cursor", "Inventory history cursor is no longer available.");
      }
    }

    const productPagePromise = resource === "history"
      ? Promise.resolve(null)
      : productQuery.limit(PAGE_SIZE + 1).get();
    const historyCollection = db.collection("inventory_movements");
    let historyQuery = historyCollection.orderBy("createdAt", "desc");
    if (historyCursorSnapshot) {
      historyQuery = historyQuery.startAfter(historyCursorSnapshot);
    }
    const historyPagePromise = resource === "products"
      ? Promise.resolve(null)
      : historyQuery.limit(HISTORY_PAGE_SIZE + 1).get();
    const metricsPromise = resource === "history"
      ? Promise.resolve(null)
      : Promise.all([
        productCountsQuery.count().get(),
        products.aggregate({ totalUnits: AggregateField.sum("stock") }).get(),
        lowStockQuery.count().get(),
        outOfStockQuery.count().get(),
      ]);
    const [productSnapshot, historySnapshot, metricSnapshots] = await Promise.all([
      productPagePromise,
      historyPagePromise,
      metricsPromise,
    ]);

    const productDocs = productSnapshot?.docs || [];
    const historyDocs = historySnapshot?.docs || [];
    const productsHasMore = productDocs.length > PAGE_SIZE;
    const historyHasMore = historyDocs.length > HISTORY_PAGE_SIZE;
    const productItems = productDocs.slice(0, PAGE_SIZE);
    const historyItems = historyDocs.slice(0, HISTORY_PAGE_SIZE);
    const [totalProducts, totalUnits, lowStock, outOfStock] = metricSnapshots || [];

    return Response.json({
      products: productItems.map(serializeProduct),
      history: historyItems.map(serializeMovement),
      nextProductCursor: productsHasMore ? productItems.at(-1).id : null,
      nextHistoryCursor: historyHasMore ? historyItems.at(-1).id : null,
      metrics: metricSnapshots ? {
        totalProducts: totalProducts.data().count,
        totalUnits: totalUnits.data().totalUnits || 0,
        lowStock: lowStock.data().count,
        outOfStock: outOfStock.data().count,
        lowStockThreshold: LOW_STOCK_THRESHOLD,
      } : null,
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = await requireStaff(request);
    const adjustment = validateInventoryAdjustment(await readJson(request));
    const db = getAdminDb();
    const productRef = db.collection("products").doc(adjustment.productId);
    const movementRef = db.collection("inventory_movements").doc();
    const auditRef = db.collection("audit_logs").doc();
    const result = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(productRef);
      if (!snapshot.exists) {
        throw new ApiError(404, "product_not_found", "Product not found.");
      }
      const product = snapshot.data();
      const stockChange = adjustProductStock(product, adjustment);
      const now = FieldValue.serverTimestamp();
      transaction.update(productRef, {
        stock: stockChange.stock,
        ...(stockChange.variants.length ? { variants: stockChange.variants } : {}),
        updatedAt: now,
      });
      transaction.set(movementRef, {
        productId: snapshot.id,
        productName: product.name || "Unnamed product",
        variantId: adjustment.variantId || null,
        variantName: stockChange.variantName,
        delta: stockChange.delta,
        movementType: "adjustment",
        reason: adjustment.reason,
        actorUid: user.uid,
        createdAt: now,
      });
      transaction.set(auditRef, {
        actorUid: user.uid,
        action: "inventory.adjusted",
        entity: "product",
        entityId: snapshot.id,
        timestamp: now,
      });
      return {
        id: snapshot.id,
        name: product.name,
        stock: stockChange.stock,
        variants: stockChange.variants,
      };
    });

    return Response.json({ product: result });
  } catch (error) {
    return errorResponse(error);
  }
}
