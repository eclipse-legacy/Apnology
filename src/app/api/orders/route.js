import { getAdminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireUser } from "@/lib/server/auth";
import { serializeOrder } from "@/lib/server/orders";
import { validateOrderInput } from "@/lib/server/validation";
import { getDiscountedPrice } from "@/lib/pricing";
import { resolveShippingSettings } from "@/lib/server/store-settings";
import { serializeCustomerOrderItems } from "@/lib/server/order-serialization.js";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    const user = await requireUser(request);
    const db = getAdminDb();
    const snapshot = await db
      .collection("orders")
      .where("userId", "==", user.uid)
      .orderBy("createdAt", "desc")
      .limit(50)
      .get();
    return Response.json({ orders: snapshot.docs.map(serializeOrder) });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request) {
  try {
    const user = request.headers.get("authorization")
      ? await requireUser(request)
      : null;
    const input = validateOrderInput(await readJson(request), !user);
    const db = getAdminDb();
    const orderRef = db
      .collection("orders")
      .doc(user ? `${user.uid}_${input.idempotencyKey}` : `guest_${input.idempotencyKey}`);

    const result = await db.runTransaction(async (transaction) => {
      const existingOrder = await transaction.get(orderRef);
      if (existingOrder.exists) {
        if (user) return { order: serializeOrder(existingOrder), reused: true };
        return {
          order: {
            id: orderRef.id,
            total: existingOrder.get("total"),
            status: existingOrder.get("status"),
          },
          reused: true,
        };
      }

      const productRefs = [...new Set(input.items.map(({ productId }) => productId))]
        .map((productId) => db.collection("products").doc(productId));
      const productSnapshots = await transaction.getAll(...productRefs);
      const productsById = new Map(productSnapshots.map((snapshot) => [snapshot.id, snapshot]));
      const settingsRef = db.collection("settings").doc("store");
      const settingsSnapshot = await transaction.get(settingsRef);
      const settings = settingsSnapshot.exists ? settingsSnapshot.data() : {};

      const currentItems = input.items.map((item) => {
        const snapshot = productsById.get(item.productId);
        if (!snapshot.exists || snapshot.get("isActive") !== true) {
          throw new ApiError(409, "product_unavailable", "One or more items are no longer available.");
        }
        const product = snapshot.data();
        const variants = Array.isArray(product.variants) ? product.variants : [];
        const variant = item.variantId
          ? variants.find((entry) => entry.id === item.variantId)
          : null;
        if ((variants.length && !variant) || (!variants.length && item.variantId)) {
          throw new ApiError(409, "product_variant_unavailable", "One or more selected product options are no longer available.");
        }
        const stock = variant ? variant.stock : snapshot.get("stock");
        const price = variant ? variant.price : snapshot.get("price");
        const discountPercent = Number.isSafeInteger(product.discountPercent)
          ? product.discountPercent
          : 0;
        if (!Number.isSafeInteger(stock) || stock < item.quantity) {
          throw new ApiError(409, "insufficient_stock", `${snapshot.get("name")} does not have enough stock.`);
        }
        if (!Number.isSafeInteger(price) || price < 1 || discountPercent < 0 || discountPercent > 100) {
          throw new ApiError(409, "invalid_product_price", "A product price is not valid.");
        }
        const discountedPrice = getDiscountedPrice(price, discountPercent);
        return {
          productId: snapshot.id,
          name: product.name,
          category: product.category || "",
          subcategory: product.subcategory || "",
          ...(variant ? {
            variantId: variant.id,
            variantName: variant.name,
            sku: variant.sku || "",
            barcode: variant.barcode || "",
          } : {
            sku: product.sku || "",
            barcode: product.barcode || "",
          }),
          price: discountedPrice,
          originalPrice: price,
          discountPercent,
          quantity: item.quantity,
          costPrice: Number.isSafeInteger(variant?.costPrice)
            ? variant.costPrice
            : variant
              ? null
              : Number.isSafeInteger(product.costPrice) ? product.costPrice : null,
          imageUrl: Array.isArray(product.imageUrls) ? product.imageUrls[0] || null : null,
          lineTotal: discountedPrice * item.quantity,
          lineDiscount: (price - discountedPrice) * item.quantity,
          stock,
          ref: snapshot.ref,
          variantId: variant?.id || null,
        };
      });

      const subtotal = currentItems.reduce((sum, item) => sum + item.lineTotal, 0);
      const { insideDhakaFee, outsideDhakaFee } = resolveShippingSettings(settings);
      const deliveryFee = input.customer.deliveryArea === "inside_dhaka"
        ? insideDhakaFee
        : outsideDhakaFee;
      const grossSubtotal = currentItems.reduce(
        (sum, item) => sum + item.originalPrice * item.quantity,
        0,
      );
      const discountTotal = grossSubtotal - subtotal;
      const now = Timestamp.now();
      const order = {
        userId: user?.uid || null,
        guestCheckout: !user,
        customer: input.customer,
        items: currentItems.map(({ ref, stock, ...item }) => item),
        subtotal,
        grossSubtotal,
        discountTotal,
        deliveryFee,
        total: subtotal + deliveryFee,
        currency: "BDT",
        paymentMethod: "cash_on_delivery",
        paymentStatus: "pending",
        status: "pending",
        stockRestored: false,
        createdAt: now,
        updatedAt: now,
        statusHistory: [{
          status: "pending",
          actorUid: user?.uid || null,
          at: now,
        }],
      };

      const inventoryUpdates = new Map();
      for (const item of currentItems) {
        let update = inventoryUpdates.get(item.productId);
        if (!update) {
          const productSnapshot = productsById.get(item.productId);
          update = {
            ref: item.ref,
            stock: productSnapshot.get("stock"),
            variants: Array.isArray(productSnapshot.get("variants"))
              ? productSnapshot.get("variants").map((variant) => ({ ...variant }))
              : null,
          };
          inventoryUpdates.set(item.productId, update);
        }
        update.stock -= item.quantity;
        if (item.variantId && update.variants) {
          const variant = update.variants.find((entry) => entry.id === item.variantId);
          variant.stock -= item.quantity;
        }
      }
      for (const update of inventoryUpdates.values()) {
        transaction.update(update.ref, {
          stock: update.stock,
          ...(update.variants ? { variants: update.variants } : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });
      }
      transaction.create(orderRef, order);
      return {
        order: {
          id: orderRef.id,
          ...order,
          items: serializeCustomerOrderItems(order.items),
          createdAt: now.toDate().toISOString(),
          updatedAt: now.toDate().toISOString(),
        },
        reused: false,
      };
    });

    return Response.json(result, { status: result.reused ? 200 : 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
