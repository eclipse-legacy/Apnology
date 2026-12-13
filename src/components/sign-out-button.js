"use client";

import { useState } from "react";
import { useAuth } from "@/components/auth-provider";

export default function SignOutButton({ className = "text-button" }) {
  const { signOutUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function signOut() {
    setBusy(true);
    setError("");
    try {
      await signOutUser();
    } catch (signOutError) {
      setError(signOutError.message || "Could not sign out. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <span className="sign-out-control">
      <button className={className} disabled={busy} onClick={signOut} type="button">
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {error && <span className="sign-out-error" role="alert">{error}</span>}
    </span>
  );
}
