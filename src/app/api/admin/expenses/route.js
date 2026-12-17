import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";
import { validateExpenseInput } from "@/lib/server/operating-expenses";

export const runtime = "nodejs";

export async function POST(request) {
  try {
    const user = await requireStaff(request);
    const expense = validateExpenseInput(await readJson(request));
    const db = getAdminDb();
    const expenseRef = db.collection("operating_expenses").doc();
    const now = FieldValue.serverTimestamp();
    await db.runTransaction(async (transaction) => {
      transaction.create(expenseRef, {
        ...expense,
        createdAt: now,
        updatedAt: now,
        createdBy: user.uid,
      });
      transaction.set(db.collection("audit_logs").doc(), {
        actorUid: user.uid,
        action: "expense.created",
        entity: "operating_expense",
        entityId: expenseRef.id,
        timestamp: now,
      });
    });
    return Response.json({ expense: { id: expenseRef.id, ...expense } }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
