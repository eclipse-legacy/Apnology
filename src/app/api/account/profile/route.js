import { getAdminDb, FieldValue } from "@/lib/firebase/admin";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireUser } from "@/lib/server/auth";

export const runtime = "nodejs";

function validateProfile(input) {
  if (
    !input ||
    typeof input !== "object" ||
    Array.isArray(input) ||
    Object.keys(input).some((key) => !["name", "phone", "addresses"].includes(key))
  ) {
    throw new ApiError(400, "invalid_profile", "Profile details are invalid.");
  }
  const name = typeof input.name === "string" ? input.name.trim() : "";
  const phone = typeof input.phone === "string" ? input.phone.replace(/[\s-]/g, "") : "";
  if (name.length < 2 || name.length > 100 || !/^\+?[0-9]{8,15}$/.test(phone)) {
    throw new ApiError(400, "invalid_profile", "Enter a valid name and phone number.");
  }
  if (!Array.isArray(input.addresses) || input.addresses.length > 5) {
    throw new ApiError(400, "invalid_profile", "You can save up to five delivery addresses.");
  }
  const addresses = input.addresses.map((entry) => {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new ApiError(400, "invalid_profile", "A delivery address is invalid.");
    }
    const label = typeof entry.label === "string" ? entry.label.trim() : "";
    const address = typeof entry.address === "string" ? entry.address.trim() : "";
    if (label.length < 1 || label.length > 40 || address.length < 8 || address.length > 500) {
      throw new ApiError(400, "invalid_profile", "A delivery address is invalid.");
    }
    return { label, address, isDefault: entry.isDefault === true };
  });
  if (addresses.length && addresses.filter((entry) => entry.isDefault).length !== 1) {
    throw new ApiError(400, "invalid_profile", "Choose one default delivery address.");
  }
  return { name, phone, addresses };
}

export async function GET(request) {
  try {
    const user = await requireUser(request);
    const snapshot = await getAdminDb().collection("users").doc(user.uid).get();
    const data = snapshot.exists ? snapshot.data() : {};
    return Response.json({
      name: data.name || user.claims.name || "",
      email: user.claims.email || "",
      phone: data.phone || "",
      addresses: Array.isArray(data.addresses) ? data.addresses : [],
    });
  } catch (error) {
    return errorResponse(error);
  }
}

export async function PATCH(request) {
  try {
    const user = await requireUser(request);
    const profile = validateProfile(await readJson(request));
    const db = getAdminDb();
    await db.collection("users").doc(user.uid).set(
      {
        ...profile,
        email: user.claims.email || null,
        updatedAt: FieldValue.serverTimestamp(),
      },
      { merge: true },
    );
    return Response.json(profile);
  } catch (error) {
    return errorResponse(error);
  }
}
