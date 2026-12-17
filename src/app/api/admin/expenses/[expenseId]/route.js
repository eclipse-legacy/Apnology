import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { validateExpenseInput } from "@/lib/server/operating-expenses";

export const runtime = "nodejs";

export async function PATCH(request, { params }) {
  try {
    const user = await requireStaff(request);
    const { expenseId } = await params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(expenseId)) {
      throw new ApiError(400, "invalid_expense_id", "Expense reference is invalid.");
    }
    const input = await readJson(request);
    if (!input || typeof input !== "object" || Array.isArray(input)) {
      throw new ApiError(400, "invalid_expense", "Expense details are invalid.");
    }
    const db = getAdminDb();
    const expenseRef = db.collection("operating_expenses").doc(expenseId);
    const existing = await expenseRef.get();
    if (!existing.exists) {
      throw new ApiError(404, "expense_not_found", "Expense record not found.");
    }
    const expense = validateExpenseInput(input);
    const now = FieldValue.serverTimestamp();
    await db.runTransaction(async (transaction) => {
      const current = await transaction.get(expenseRef);
      if (!current.exists) {
        throw new ApiError(404, "expense_not_found", "Expense record not found.");
      }
      transaction.update(expenseRef, {
        ...expense,
        updatedAt: now,
      });
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: "expense.updated",
        entity: "operating_expense",
        entityId: expenseId,
        timestamp: now,
      });
    });
    return Response.json({ expense: { id: expenseId, ...expense } });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function DELETE(request, { params }) {
  try {
    const user = await requireStaff(request);
    const { expenseId } = await params;
    if (!/^[A-Za-z0-9_-]{1,128}$/.test(expenseId)) {
      throw new ApiError(400, "invalid_expense_id", "Expense reference is invalid.");
    }
    const db = getAdminDb();
    const expenseRef = db.collection("operating_expenses").doc(expenseId);
    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(expenseRef);
      if (!snapshot.exists) {
        throw new ApiError(404, "expense_not_found", "Expense record not found.");
      }
      const now = FieldValue.serverTimestamp();
      transaction.delete(expenseRef);
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: "expense.deleted",
        entity: "operating_expense",
        entityId: expenseId,
        timestamp: now,
      });
    });
    return Response.json({ expense: { id: expenseId, deleted: true } });
  } catch (error) {
    return errorResponse(error);
  }
}
