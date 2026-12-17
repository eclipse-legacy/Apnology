import { ApiError } from "./api-error.js";

export const RETURN_WINDOW_DAYS = 7;
export const RETURN_WINDOW_MS = RETURN_WINDOW_DAYS * 24 * 60 * 60 * 1000;

const RETURN_REASONS = new Set(["damaged", "wrong_item", "not_as_described", "other"]);
const REFUND_METHODS = new Set(["bkash", "nagad", "bank_transfer", "cash", "other"]);

function objectInput(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ApiError(400, "invalid_input", "Return request data is invalid.");
  }
  return value;
}

function text(value, field, minLength, maxLength) {
  if (
    typeof value !== "string" ||
    value.trim().length < minLength ||
    value.trim().length > maxLength
  ) {
    throw new ApiError(400, "invalid_input", `${field} is invalid.`);
  }
  return value.trim();
}

function timestampMilliseconds(value) {
  if (value?.toDate) return value.toDate().getTime();
  if (value instanceof Date) return value.getTime();
  const parsed = typeof value === "string" ? Date.parse(value) : NaN;
  return Number.isFinite(parsed) ? parsed : null;
}

export function getDeliveredAt(order) {
  const statusHistory = Array.isArray(order.statusHistory) ? order.statusHistory : [];
  const deliveredStatus = [...statusHistory]
    .reverse()
    .find((entry) => entry.status === "delivered");
  return timestampMilliseconds(deliveredStatus?.at)
    ?? (order.status === "delivered" ? timestampMilliseconds(order.updatedAt) : null);
}

export function getReturnEligibility(order, now = Date.now()) {
  const deliveredAt = order.status === "delivered" ? getDeliveredAt(order) : null;
  const endsAt = deliveredAt === null ? null : deliveredAt + RETURN_WINDOW_MS;
  return {
    deliveredAt: deliveredAt === null ? null : new Date(deliveredAt).toISOString(),
    endsAt: endsAt === null ? null : new Date(endsAt).toISOString(),
    eligible: endsAt !== null && now <= endsAt,
  };
}

export function validateReturnRequest(value) {
  const input = objectInput(value);
  if (Object.keys(input).some((key) => !["reason", "details"].includes(key))) {
    throw new ApiError(400, "invalid_input", "Return request contains unsupported fields.");
  }
  if (!RETURN_REASONS.has(input.reason)) {
    throw new ApiError(400, "invalid_input", "Choose a valid return reason.");
  }
  return {
    reason: input.reason,
    details: text(input.details, "Return details", 5, 1000),
  };
}

export function validateReturnDecision(value) {
  const input = objectInput(value);
  if (!["approved", "rejected"].includes(input.status)) {
    throw new ApiError(400, "invalid_return_status", "Choose approval or rejection.");
  }
  if (Object.keys(input).some((key) => !["status", "rejectionReason"].includes(key))) {
    throw new ApiError(400, "invalid_input", "Return decision contains unsupported fields.");
  }
  return {
    status: input.status,
    rejectionReason: input.status === "rejected"
      ? text(input.rejectionReason, "Rejection reason", 5, 500)
      : "",
  };
}

export function validateRefundPayout(value) {
  const input = objectInput(value);
  if (Object.keys(input).some((key) => !["method", "reference"].includes(key))) {
    throw new ApiError(400, "invalid_input", "Refund payout contains unsupported fields.");
  }
  if (!REFUND_METHODS.has(input.method)) {
    throw new ApiError(400, "invalid_input", "Choose a valid refund payout method.");
  }
  const reference = input.reference === undefined || input.reference === ""
    ? ""
    : text(input.reference, "Payout reference", 2, 120);
  if (input.method !== "cash" && !reference) {
    throw new ApiError(400, "invalid_input", "Enter the payout transaction or bank reference.");
  }
  return { method: input.method, reference };
}
