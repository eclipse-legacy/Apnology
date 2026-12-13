import "server-only";

import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { FieldValue, getFirestore, Timestamp } from "firebase-admin/firestore";
import { ApiError } from "@/lib/server/api-error";

export function getAdminApp() {
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  const projectId = process.env.FIREBASE_PROJECT_ID;

  if (!rawServiceAccount || !projectId) {
    throw new ApiError(
      503,
      "firebase_not_configured",
      "Firebase server credentials have not been configured.",
    );
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(rawServiceAccount);
  } catch {
    throw new ApiError(
      503,
      "firebase_configuration_invalid",
      "Firebase server credentials are invalid.",
    );
  }

  if (
    serviceAccount.project_id !== projectId ||
    !serviceAccount.client_email ||
    !serviceAccount.private_key
  ) {
    throw new ApiError(
      503,
      "firebase_configuration_invalid",
      "Firebase server credentials do not match the configured project.",
    );
  }

  const appName = "apnology-server";
  const existingApp = getApps().find((app) => app.name === appName);
  if (existingApp) return existingApp;

  return initializeApp(
    { credential: cert(serviceAccount), projectId },
    appName,
  );
}

export function getAdminAuth() {
  return getAuth(getAdminApp());
}

export function getAdminDb() {
  return getFirestore(getAdminApp());
}

export { FieldValue, Timestamp };
