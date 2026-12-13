export class ApiError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function errorResponse(error) {
  if (error instanceof ApiError) {
    return Response.json(
      { error: { code: error.code, message: error.message } },
      { status: error.status },
    );
  }

  if (
    error?.code === 9 &&
    /requires an index/i.test(`${error.message || ""} ${error.details || ""}`)
  ) {
    return Response.json(
      {
        error: {
          code: "firestore_index_required",
          message: "A Firestore index is missing or still building. Deploy the indexes and retry.",
        },
      },
      { status: 503 },
    );
  }

  console.error("Unhandled API error", error);
  return Response.json(
    {
      error: {
        code: "internal_error",
        message: "The request could not be completed.",
      },
    },
    { status: 500 },
  );
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    throw new ApiError(400, "invalid_json", "Request body must be valid JSON.");
  }
}
