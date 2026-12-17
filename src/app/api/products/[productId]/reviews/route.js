import { getAdminDb, FieldValue, Timestamp } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireUser } from "@/lib/server/auth";

export const runtime = "nodejs";

function isValidProductId(productId) {
  return /^[A-Za-z0-9_-]{1,128}$/.test(productId);
}

function serializeReview(snapshot) {
  const review = snapshot.data();
  return {
    id: snapshot.id,
    rating: review.rating,
    title: review.title || "",
    body: review.body,
    customerName: review.customerName || "Verified customer",
    createdAt: review.createdAt?.toDate?.().toISOString() || null,
  };
}

export async function GET(_request, { params }) {
  try {
    const { productId } = await params;
    if (!isValidProductId(productId)) {
      throw new ApiError(400, "invalid_product_id", "Product reference is invalid.");
    }
    const snapshot = await getAdminDb()
      .collection("reviews")
      .where("productId", "==", productId)
      .get();
    const approved = snapshot.docs
      .filter((document) => document.get("status") === "approved")
      .sort((left, right) =>
        (right.get("createdAt")?.toMillis?.() || 0) -
        (left.get("createdAt")?.toMillis?.() || 0),
      );
    const ratings = approved.map((document) => document.get("rating"));
    return Response.json({
      averageRating: ratings.length
        ? Math.round((ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length) * 10) / 10
        : null,
      reviewCount: ratings.length,
      reviews: approved.slice(0, 30).map(serializeReview),
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function POST(request, { params }) {
  try {
    const user = await requireUser(request);
    const { productId } = await params;
    if (!isValidProductId(productId)) {
      throw new ApiError(400, "invalid_product_id", "Product reference is invalid.");
    }
    const input = await readJson(request);
    const allowedKeys = ["rating", "title", "body"];
    if (
      !input ||
      typeof input !== "object" ||
      Array.isArray(input) ||
      Object.keys(input).some((key) => !allowedKeys.includes(key)) ||
      !Number.isSafeInteger(input.rating) ||
      input.rating < 1 ||
      input.rating > 5 ||
      typeof input.body !== "string" ||
      input.body.trim().length < 10 ||
      input.body.trim().length > 1000 ||
      (input.title !== undefined && (
        typeof input.title !== "string" || input.title.trim().length > 100
      ))
    ) {
      throw new ApiError(400, "invalid_review", "Review details are invalid.");
    }

    const db = getAdminDb();
    const productRef = db.collection("products").doc(productId);
    const productSnapshot = await productRef.get();
    if (!productSnapshot.exists || productSnapshot.get("isActive") !== true) {
      throw new ApiError(404, "product_not_found", "Product not found.");
    }

    const orderSnapshot = await db.collection("orders")
      .where("userId", "==", user.uid)
      .select("items", "status")
      .get();
    const hasDeliveredPurchase = orderSnapshot.docs.some((order) =>
      order.get("status") === "delivered" &&
      (order.get("items") || []).some((item) => item.productId === productId),
    );
    if (!hasDeliveredPurchase) {
      throw new ApiError(
        403,
        "verified_purchase_required",
        "A delivered purchase is required before reviewing this product.",
      );
    }

    const reviewId = `${productId}_${user.uid}`;
    const reviewRef = db.collection("reviews").doc(reviewId);
    const now = Timestamp.now();
    await db.runTransaction(async (transaction) => {
      const [currentProduct, existingReview] = await transaction.getAll(productRef, reviewRef);
      if (!currentProduct.exists || currentProduct.get("isActive") !== true) {
        throw new ApiError(404, "product_not_found", "Product not found.");
      }
      if (existingReview.exists) {
        throw new ApiError(409, "review_already_submitted", "You have already reviewed this product.");
      }
      transaction.create(reviewRef, {
        productId,
        userId: user.uid,
        customerName: typeof user.claims.name === "string"
          ? user.claims.name.trim().slice(0, 80)
          : "Verified customer",
        rating: input.rating,
        title: input.title?.trim() || "",
        body: input.body.trim(),
        status: "pending",
        createdAt: now,
        updatedAt: now,
      });
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: "review.submitted",
        entity: "review",
        entityId: reviewId,
        timestamp: now,
      });
    });

    return Response.json({ review: { id: reviewId, status: "pending" } }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
