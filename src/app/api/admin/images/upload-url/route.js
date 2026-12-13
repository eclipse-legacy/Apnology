import { randomUUID } from "node:crypto";
import { S3Client, PutObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { ApiError, errorResponse, readJson } from "@/lib/server/api-error";
import { requireStaff } from "@/lib/server/auth";

export const runtime = "nodejs";

const IMAGE_TYPES = new Map([
  ["image/jpeg", "jpg"],
  ["image/png", "png"],
  ["image/webp", "webp"],
  ["image/avif", "avif"],
]);
const MAX_FILE_SIZE = 8 * 1024 * 1024;

function getR2Client() {
  const {
    R2_ACCOUNT_ID,
    R2_ACCESS_KEY_ID,
    R2_SECRET_ACCESS_KEY,
    R2_BUCKET_NAME,
  } = process.env;
  if (!R2_ACCOUNT_ID || !R2_ACCESS_KEY_ID || !R2_SECRET_ACCESS_KEY || !R2_BUCKET_NAME) {
    throw new ApiError(
      503,
      "r2_not_configured",
      "Product image storage has not been configured.",
    );
  }
  return new S3Client({
    region: "auto",
    endpoint: `https://${R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId: R2_ACCESS_KEY_ID,
      secretAccessKey: R2_SECRET_ACCESS_KEY,
    },
  });
}

export async function POST(request) {
  try {
    await requireStaff(request);
    const input = await readJson(request);
    const extension = IMAGE_TYPES.get(input?.contentType);
    if (
      !extension ||
      !Number.isSafeInteger(input.size) ||
      input.size < 1 ||
      input.size > MAX_FILE_SIZE
    ) {
      throw new ApiError(
        400,
        "invalid_image",
        "Choose a JPEG, PNG, WebP, or AVIF image up to 8 MB.",
      );
    }

    const objectKey = `products/${randomUUID()}.${extension}`;
    let publicUrl;
    try {
      const base = new URL(process.env.R2_PUBLIC_BASE_URL);
      if (base.protocol !== "https:" || base.search || base.hash || base.username || base.password) {
        throw new Error("A public HTTPS base URL is required");
      }
      publicUrl = `${base.toString().replace(/\/+$/, "")}/${objectKey}`;
    } catch {
      throw new ApiError(
        503,
        "r2_not_configured",
        "Set a valid HTTPS R2_PUBLIC_BASE_URL before uploading images.",
      );
    }

    const command = new PutObjectCommand({
      Bucket: process.env.R2_BUCKET_NAME,
      Key: objectKey,
      ContentType: input.contentType,
      ContentLength: input.size,
      CacheControl: "public, max-age=31536000, immutable",
    });
    const uploadUrl = await getSignedUrl(getR2Client(), command, {
      expiresIn: 300,
      signableHeaders: new Set(["content-type", "content-length"]),
    });
    return Response.json({ uploadUrl, imageUrl: publicUrl, expiresIn: 300 });
  } catch (error) {
    return errorResponse(error);
  }
}
