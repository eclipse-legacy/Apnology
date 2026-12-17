import { getAdminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireUser } from "@/lib/server/auth";
import { serializeOrder } from "@/lib/server/orders";
import { validateOrderInput } from "@/lib/server/validation";
import { getOrderUnitPrice } from "@/lib/pricing";
import { resolveShippingSettings } from "@/lib/server/store-settings";
import { serializeCustomerOrderItems } from "@/lib/server/order-serialization.js";
import { getReturnEligibility } from "@/lib/server/returns";

export const runtime = "nodejs";

export async function GET(request) {
  try {
    const user = await requireUser(request);
    const db = getAdminDb();
    const [snapshot, returnSnapshot, refundSnapshot] = await Promise.all([
      db.collection("orders")
        .where("userId", "==", user.uid)
        .orderBy("createdAt", "desc")
        .limit(50)
        .get(),
      db.collection("return_requests").where("userId", "==", user.uid).get(),
      db.collection("refunds").where("userId", "==", user.uid).get(),
    ]);
    const returnsByOrderId = new Map(returnSnapshot.docs.map((document) => [
      document.get("orderId"),
      document.data(),
    ]));
    const refundsByOrderId = new Map(refundSnapshot.docs.map((document) => [
      document.get("orderId"),
      document.data(),
    ]));
    return Response.json({
      orders: snapshot.docs.map((orderSnapshot) => {
        const order = orderSnapshot.data();
        const eligibility = getReturnEligibility(order);
        const returnRequest = returnsByOrderId.get(orderSnapshot.id);
        const refund = refundsByOrderId.get(orderSnapshot.id);
        return {
          ...serializeOrder(orderSnapshot),
          returnEligible: eligibility.eligible,
          returnWindowEndsAt: eligibility.endsAt,
          returnRequest: returnRequest ? {
            status: returnRequest.status,
            rejectionReason: returnRequest.rejectionReason || "",
          } : null,
          refund: refund ? {
            amount: refund.amount,
            status: refund.status,
          } : null,
        };
      }),
    });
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
        const wholesalePrice = variant?.wholesalePrice ?? product.wholesalePrice;
        const wholesaleMinQuantity = Number.isSafeInteger(product.wholesaleMinQuantity) &&
          product.wholesaleMinQuantity >= 1
          ? product.wholesaleMinQuantity
          : 2;
        if (item.purchaseType === "wholesale" &&
          (!Number.isSafeInteger(wholesalePrice) || wholesalePrice < 1)) {
          throw new ApiError(
            409,
            "wholesale_unavailable",
            `Wholesale pricing is not configured for ${snapshot.get("name")}.`,
          );
        }
        if (item.purchaseType === "wholesale" && item.quantity < wholesaleMinQuantity) {
          throw new ApiError(
            409,
            "wholesale_minimum_quantity",
            `Wholesale orders for ${snapshot.get("name")} require at least ${wholesaleMinQuantity} units.`,
          );
        }
        const unitPrice = getOrderUnitPrice(
          price,
          item.purchaseType === "wholesale" ? 0 : discountPercent,
          item.purchaseType,
          wholesalePrice,
        );
        const lineTotal = unitPrice * item.quantity;
        if (!Number.isSafeInteger(lineTotal)) {
          throw new ApiError(409, "order_total_too_large", "This quantity is too large to price safely.");
        }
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
          price: unitPrice,
          originalPrice: item.purchaseType === "wholesale" ? unitPrice : price,
          discountPercent: item.purchaseType === "wholesale" ? 0 : discountPercent,
          purchaseType: item.purchaseType,
          quantity: item.quantity,
          costPrice: Number.isSafeInteger(variant?.costPrice)
            ? variant.costPrice
            : variant
              ? null
              : Number.isSafeInteger(product.costPrice) ? product.costPrice : null,
          imageUrl: Array.isArray(product.imageUrls) ? product.imageUrls[0] || null : null,
          lineTotal,
          lineDiscount: item.purchaseType === "wholesale"
            ? 0
            : (price - unitPrice) * item.quantity,
          stock,
          ref: snapshot.ref,
          variantId: variant?.id || null,
        };
      });

      const subtotal = currentItems.reduce((sum, item) => sum + item.lineTotal, 0);
      if (!Number.isSafeInteger(subtotal)) {
        throw new ApiError(409, "order_total_too_large", "This order total is too large to price safely.");
      }
      const { insideDhakaFee, outsideDhakaFee } = resolveShippingSettings(settings);
      const deliveryFee = input.customer.deliveryArea === "inside_dhaka"
        ? insideDhakaFee
        : outsideDhakaFee;
      const grossSubtotal = currentItems.reduce(
        (sum, item) => sum + item.originalPrice * item.quantity,
        0,
      );
      if (!Number.isSafeInteger(grossSubtotal)) {
        throw new ApiError(409, "order_total_too_large", "This order total is too large to price safely.");
      }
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
      if (!Number.isSafeInteger(order.total)) {
        throw new ApiError(409, "order_total_too_large", "This order total is too large to price safely.");
      }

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
      for (const item of currentItems) {
        transaction.set(db.collection("inventory_movements").doc(), {
          productId: item.productId,
          productName: item.name,
          variantId: item.variantId,
          variantName: item.variantName || "",
          delta: -item.quantity,
          movementType: "order",
          reason: `Order ${orderRef.id}`,
          referenceId: orderRef.id,
          actorUid: user?.uid || null,
          createdAt: now,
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
