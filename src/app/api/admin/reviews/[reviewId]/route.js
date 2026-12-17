import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";

export const runtime = "nodejs";

export async function PATCH(request, { params }) {
  try {
    const user = await requireStaff(request);
    const { reviewId } = await params;
    if (!/^[A-Za-z0-9_-]{1,300}$/.test(reviewId)) {
      throw new ApiError(400, "invalid_review_id", "Review reference is invalid.");
    }
    const input = await readJson(request);
    if (!["approved", "rejected"].includes(input.status)) {
      throw new ApiError(400, "invalid_review_status", "Review status is invalid.");
    }

    const db = getAdminDb();
    const reviewRef = db.collection("reviews").doc(reviewId);
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(reviewRef);
      if (!snapshot.exists) {
        throw new ApiError(404, "review_not_found", "Review not found.");
      }
      const now = FieldValue.serverTimestamp();
      transaction.update(reviewRef, {
        status: input.status,
        updatedAt: now,
        moderatedBy: user.uid,
      });
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: `review.${input.status}`,
        entity: "review",
        entityId: reviewId,
        timestamp: now,
      });
    });
    return Response.json({ review: { id: reviewId, status: input.status } });
  } catch (error) {
    return errorResponse(error);
  }
}
