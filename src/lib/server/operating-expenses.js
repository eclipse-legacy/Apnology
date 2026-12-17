import { ApiError } from "./api-error.js";

function dhakaDate(date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  return `${values.year}-${values.month}-${values.day}`;
}

export function validateExpenseInput(value, now = new Date()) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "invalid_expense", "Expense details are invalid.");
  }
  const allowedFields = ["amount", "category", "description", "expenseDate"];
  if (Object.keys(value).some((field) => !allowedFields.includes(field))) {
    throw new ApiError(400, "invalid_expense", "Expense details contain unsupported fields.");
  }
  const { amount, category, description, expenseDate } = value;
  if (!Number.isSafeInteger(amount) || amount < 1 || amount > 100_000_000) {
    throw new ApiError(400, "invalid_expense", "Enter a valid expense amount in BDT.");
  }
  if (typeof category !== "string" || category.trim().length < 2 || category.trim().length > 60) {
    throw new ApiError(400, "invalid_expense", "Expense category is invalid.");
  }
  if (typeof description !== "string" || description.trim().length > 200) {
    throw new ApiError(400, "invalid_expense", "Expense description must be 200 characters or fewer.");
  }
  const parsedDate = typeof expenseDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(expenseDate)
    ? new Date(`${expenseDate}T00:00:00Z`)
    : null;
  if (!parsedDate || !Number.isFinite(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== expenseDate) {
    throw new ApiError(400, "invalid_expense", "Expense date is invalid.");
  }
  if (expenseDate > dhakaDate(now)) {
    throw new ApiError(400, "invalid_expense", "Expense date cannot be in the future.");
  }
  return {
    amount,
    category: category.trim(),
    description: description.trim(),
    expenseDate,
  };
}
