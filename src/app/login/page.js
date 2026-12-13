"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/auth-provider";

function authErrorMessage(error) {
  switch (error?.code) {
    case "auth/email-already-in-use":
      return "An account already uses that email. Try signing in instead.";
    case "auth/invalid-email":
      return "Enter a valid email address.";
    case "auth/invalid-credential":
    case "auth/user-not-found":
    case "auth/wrong-password":
      return "The email or password is not correct.";
    case "auth/weak-password":
      return "Choose a password with at least 8 characters.";
    case "auth/too-many-requests":
      return "There have been too many attempts. Try again later.";
    default:
      return "We could not complete authentication. Check your Firebase setup and try again.";
  }
}

export default function LoginPage() {
  const router = useRouter();
  const { configured, loading, user, role, signIn, register, resetPassword, signOutUser } = useAuth();
  const [mode, setMode] = useState("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      if (mode === "register") {
        await register(name.trim(), email.trim(), password);
        router.push("/account/orders");
      } else {
        const credential = await signIn(email.trim(), password);
        const token = await credential.user.getIdTokenResult();
        router.push(
          token.claims.role === "admin" || token.claims.role === "super_admin"
            ? "/admin"
            : "/account/orders",
        );
      }
    } catch (authError) {
      setError(authErrorMessage(authError));
    } finally {
      setBusy(false);
    }
  }

  async function sendReset() {
    setError("");
    setMessage("");
    if (!email.trim()) {
      setError("Enter your email address first.");
      return;
    }
    setBusy(true);
    try {
      await resetPassword(email.trim());
      setMessage("If an account exists for that address, a reset email has been sent.");
    } catch (authError) {
      setError(authErrorMessage(authError));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="account-page">
      <header className="account-header">
        <Link className="wordmark" href="/">apnology<span>.</span></Link>
        <Link href="/" className="back-link">← Back to shop</Link>
      </header>
      <section className="account-card">
        <p className="eyebrow">{user ? "YOUR ACCOUNT" : "WELCOME TO APNOLOGY"}</p>
        {user ? (
          <>
            <h1>You&apos;re signed in.</h1>
            <p className="account-description">{user.email} · {role.replace("_", " ")}</p>
            <div className="account-actions">
              <Link className="checkout-button account-action" href={role === "admin" || role === "super_admin" ? "/admin" : "/account/orders"}>
                {role === "admin" || role === "super_admin" ? "Open admin dashboard" : "View your orders"} <span>→</span>
              </Link>
              <button className="text-button" onClick={async () => { await signOutUser(); setMessage("You have signed out."); }} type="button">Sign out</button>
            </div>
          </>
        ) : (
          <>
            <h1>{mode === "signin" ? "Good to see you." : "Make yourself at home."}</h1>
            <p className="account-description">
              {mode === "signin" ? "Sign in to see your orders and check out." : "Create an account to keep your orders close."}
            </p>
            {!configured ? (
              <div className="configuration-alert" role="status">
                Firebase Authentication is not configured. Add the public Firebase settings from `.env.example` to `.env.local`, then restart the app.
              </div>
            ) : (
              <form className="checkout-form" onSubmit={submit}>
                {mode === "register" && (
                  <label>
                    Full name
                    <input autoComplete="name" minLength="2" onChange={(event) => setName(event.target.value)} required value={name} />
                  </label>
                )}
                <label>
                  Email address
                  <input autoComplete="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} />
                </label>
                <label>
                  Password
                  <input autoComplete={mode === "register" ? "new-password" : "current-password"} minLength="8" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} />
                </label>
                {error && <p className="form-error" role="alert">{error}</p>}
                {message && <p className="form-success" role="status">{message}</p>}
                <button className="checkout-button" disabled={busy || loading} type="submit">
                  {busy ? "One moment…" : mode === "signin" ? "Sign in" : "Create account"} <span>→</span>
                </button>
                {mode === "signin" && (
                  <button className="text-button forgot-button" disabled={busy} onClick={sendReset} type="button">Forgot your password?</button>
                )}
                <p className="mode-switch">
                  {mode === "signin" ? "New here?" : "Already have an account?"}{" "}
                  <button onClick={() => { setMode(mode === "signin" ? "register" : "signin"); setError(""); setMessage(""); }} type="button">
                    {mode === "signin" ? "Create an account" : "Sign in"}
                  </button>
                </p>
              </form>
            )}
          </>
        )}
      </section>
      <p className="account-footnote">Your details are used only to look after your Apnology orders.</p>
    </main>
  );
}
