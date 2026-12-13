import nextEnv from "@next/env";
import { cert, getApps, initializeApp } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

nextEnv.loadEnvConfig(process.cwd());

export function getAdminApp() {
  const projectId = process.env.FIREBASE_PROJECT_ID;
  const rawServiceAccount = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!projectId || !rawServiceAccount) {
    throw new Error(
      "Set FIREBASE_PROJECT_ID and FIREBASE_SERVICE_ACCOUNT_JSON in .env.local.",
    );
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(rawServiceAccount);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON must contain valid JSON.");
  }
  if (
    serviceAccount.project_id !== projectId ||
    !serviceAccount.client_email ||
    !serviceAccount.private_key
  ) {
    throw new Error("The service account does not match FIREBASE_PROJECT_ID.");
  }

  const existing = getApps().find((app) => app.name === "apnology-script");
  return existing || initializeApp(
    { credential: cert(serviceAccount), projectId },
    "apnology-script",
  );
}

export function getScriptAuth() {
  return getAuth(getAdminApp());
}

export function getScriptDb() {
  return getFirestore(getAdminApp());
}
