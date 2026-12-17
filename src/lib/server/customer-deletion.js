import { getAdminAuth, getAdminDb, FieldValue } from "@/lib/firebase/admin";
import {
  anonymizeInventoryMovementData,
  anonymizeOrderData,
  anonymizeReturnRequestData,
  anonymizeReviewData,
} from "@/lib/server/account-data";

export async function deleteCustomerAccount(userId) {
  const db = getAdminDb();
  while (true) {
    const snapshot = await db.collection("orders")
      .where("userId", "==", userId)
      .limit(30)
      .get();
    if (snapshot.empty) break;

    const orderIds = snapshot.docs.map((orderSnapshot) => orderSnapshot.id);
    const [returnsSnapshot, refundsSnapshot] = await Promise.all([
      db.collection("return_requests").where("orderId", "in", orderIds).get(),
      db.collection("refunds").where("orderId", "in", orderIds).get(),
    ]);
    const replacementRefs = new Map(snapshot.docs.map((orderSnapshot) => [
      orderSnapshot.id,
      db.collection("orders").doc(),
    ]));
    const batch = db.batch();
    snapshot.docs.forEach((orderSnapshot) => {
      const order = orderSnapshot.data();
      const replacement = {
        ...anonymizeOrderData(order),
        accountDeletedAt: FieldValue.serverTimestamp(),
      };
      batch.create(replacementRefs.get(orderSnapshot.id), replacement);
      batch.delete(orderSnapshot.ref);
    });
    for (const requestSnapshot of returnsSnapshot.docs) {
      const replacementRef = replacementRefs.get(requestSnapshot.get("orderId"));
      if (!replacementRef) continue;
      const requestData = anonymizeReturnRequestData(requestSnapshot.data());
      batch.create(db.collection("return_requests").doc(replacementRef.id), {
        ...requestData,
        orderId: replacementRef.id,
        accountDeletedAt: FieldValue.serverTimestamp(),
      });
      batch.delete(requestSnapshot.ref);
    }
    for (const refundSnapshot of refundsSnapshot.docs) {
      const replacementRef = replacementRefs.get(refundSnapshot.get("orderId"));
      if (!replacementRef) continue;
      const refundData = refundSnapshot.data();
      delete refundData.userId;
      batch.create(db.collection("refunds").doc(replacementRef.id), {
        ...refundData,
        orderId: replacementRef.id,
        accountDeletedAt: FieldValue.serverTimestamp(),
      });
      batch.delete(refundSnapshot.ref);
    }
    await batch.commit();
  }

  while (true) {
    const movements = await db.collection("inventory_movements")
      .where("actorUid", "==", userId)
      .limit(400)
      .get();
    if (movements.empty) break;
    const batch = db.batch();
    movements.docs.forEach((movement) => {
      batch.update(movement.ref, {
        ...anonymizeInventoryMovementData(movement.data(), userId),
        accountDeletedAt: FieldValue.serverTimestamp(),
      });
    });
    await batch.commit();
  }

  while (true) {
    const reviews = await db.collection("reviews")
      .where("userId", "==", userId)
      .limit(200)
      .get();
    if (reviews.empty) break;
    const batch = db.batch();
    reviews.docs.forEach((review) => {
      batch.create(db.collection("reviews").doc(), {
        ...anonymizeReviewData(review.data()),
        accountDeletedAt: FieldValue.serverTimestamp(),
      });
      batch.delete(review.ref);
    });
    await batch.commit();
  }

  await db.collection("users").doc(userId).delete();
  try {
    await getAdminAuth().deleteUser(userId);
  } catch (error) {
    if (error?.code !== "auth/user-not-found") throw error;
  }
}
