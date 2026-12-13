export class ApiClientError extends Error {
  constructor(status, code, message) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest(path, { user, idToken, method = "GET", body, signal } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (idToken) headers.Authorization = `Bearer ${idToken}`;
  else if (user) headers.Authorization = `Bearer ${await user.getIdToken()}`;

  const response = await fetch(path, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    signal,
    cache: "no-store",
  });

  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new ApiClientError(response.status, "invalid_response", "The server returned an invalid response.");
  }

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      payload?.error?.code || "request_failed",
      payload?.error?.message || "The request could not be completed.",
    );
  }

  return payload;
}
