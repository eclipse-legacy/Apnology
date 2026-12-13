import { getAdminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireUser } from "@/lib/server/auth";
import { serializeOrder } from "@/lib/server/orders";
import { validateOrderInput } from "@/lib/server/validation";

export const runtime = "nodejs";

const DEFAULT_SHIPPING_FEE = 80;
const DEFAULT_FREE_SHIPPING_THRESHOLD = 3000;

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
    const user = await requireUser(request);
    const input = validateOrderInput(await readJson(request));
    const db = getAdminDb();
    const orderRef = db
      .collection("orders")
      .doc(`${user.uid}_${input.idempotencyKey}`);

    const result = await db.runTransaction(async (transaction) => {
      const existingOrder = await transaction.get(orderRef);
      if (existingOrder.exists) {
        return { order: serializeOrder(existingOrder), reused: true };
      }

      const productRefs = input.items.map(({ productId }) =>
        db.collection("products").doc(productId),
      );
      const productSnapshots = await transaction.getAll(...productRefs);
      const settingsRef = db.collection("settings").doc("store");
      const settingsSnapshot = await transaction.get(settingsRef);
      const settings = settingsSnapshot.exists ? settingsSnapshot.data() : {};

      const currentItems = input.items.map((item, index) => {
        const snapshot = productSnapshots[index];
        if (!snapshot.exists || snapshot.get("isActive") !== true) {
          throw new ApiError(409, "product_unavailable", "One or more items are no longer available.");
        }
        const stock = snapshot.get("stock");
        const price = snapshot.get("price");
        if (!Number.isSafeInteger(stock) || stock < item.quantity) {
          throw new ApiError(409, "insufficient_stock", `${snapshot.get("name")} does not have enough stock.`);
        }
        if (!Number.isSafeInteger(price) || price < 1) {
          throw new ApiError(409, "invalid_product_price", "A product price is not valid.");
        }
        const product = snapshot.data();
        return {
          productId: snapshot.id,
          name: product.name,
          price,
          quantity: item.quantity,
          imageUrl: Array.isArray(product.imageUrls) ? product.imageUrls[0] || null : null,
          lineTotal: price * item.quantity,
          stock,
          ref: snapshot.ref,
        };
      });

      const subtotal = currentItems.reduce((sum, item) => sum + item.lineTotal, 0);
      const shippingFee = Number.isSafeInteger(settings.shippingFee) && settings.shippingFee >= 0
        ? settings.shippingFee
        : DEFAULT_SHIPPING_FEE;
      const freeThreshold = Number.isSafeInteger(settings.freeShippingThreshold) && settings.freeShippingThreshold >= 0
        ? settings.freeShippingThreshold
        : DEFAULT_FREE_SHIPPING_THRESHOLD;
      const deliveryFee = subtotal >= freeThreshold ? 0 : shippingFee;
      const now = Timestamp.now();
      const order = {
        userId: user.uid,
        customer: input.customer,
        items: currentItems.map(({ ref, stock, ...item }) => item),
        subtotal,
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
          actorUid: user.uid,
          at: now,
        }],
      };

      currentItems.forEach((item) => {
        transaction.update(item.ref, {
          stock: item.stock - item.quantity,
          updatedAt: FieldValue.serverTimestamp(),
        });
      });
      transaction.create(orderRef, order);
      return {
        order: {
          id: orderRef.id,
          ...order,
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
