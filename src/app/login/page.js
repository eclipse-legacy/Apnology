"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/components/auth-provider";
import SignOutButton from "@/components/sign-out-button";
import ThemeToggle from "@/components/theme-toggle";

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
    case "auth/popup-closed-by-user":
      return "Google sign-in was cancelled.";
    case "auth/popup-blocked":
      return "Your browser blocked the Google sign-in window. Allow popups and try again.";
    case "auth/account-exists-with-different-credential":
      return "An account already uses this email. Sign in with its existing method.";
    case "auth/unauthorized-domain":
      return "This website domain is not authorized for Google sign-in in Firebase.";
    case "auth/operation-not-allowed":
      return "This sign-in method is disabled in Firebase Authentication.";
    default:
      return "We could not complete authentication. Check your Firebase setup and try again.";
  }
}

async function signInGoogle() {
  setError("");
  setMessage("");
  setBusy(true);
  setGoogleBusy(true);
  try {
    const credential = await signInWithGoogle();
    if (!credential.user.emailVerified) {
      await sendVerificationEmail(credential.user);
      await signOutUser();
      setMessage(`Verify your email before signing in. A verification link was sent to ${credential.user.email || "your email address"}.`);
      return;
    }
    const token = await credential.user.getIdTokenResult();
    router.push(
      token.claims.role === "admin" || token.claims.role === "super_admin"
        ? "/admin"
        : "/account/orders",
    );
  } catch (authError) {
    setError(authErrorMessage(authError));
  } finally {
    setBusy(false);
    setGoogleBusy(false);
  }
}

export default function LoginPage() {
  const router = useRouter();
  const {
    configured,
    loading,
    user,
    role,
    signIn,
    signInWithGoogle,
    register,
    resetPassword,
    sendVerificationEmail,
    refreshVerificationStatus,
    signOutUser,
  } = useAuth();
  const [mode, setMode] = useState("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [googleBusy, setGoogleBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setError("");
    setMessage("");
    setBusy(true);
    try {
      if (mode === "register") {
        await register(name.trim(), email.trim(), password);
        await signOutUser();
        setMode("signin");
        setPassword("");
        setMessage(`A verification link was sent to ${email.trim()}. Verify your email before signing in.`);
      } else {
        const credential = await signIn(email.trim(), password);
        if (!credential.user.emailVerified) {
          await sendVerificationEmail(credential.user);
          await signOutUser();
          setMessage(`Your email is not verified yet. We sent a verification link to ${email.trim()}.`);
          return;
        }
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

  async function resendVerification() {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      await sendVerificationEmail(user);
      setMessage(`A verification link was sent to ${user.email}.`);
    } catch (authError) {
      setError(authErrorMessage(authError));
    } finally {
      setBusy(false);
    }
  }

  async function checkVerification() {
    setError("");
    setMessage("");
    setBusy(true);
    try {
      const verified = await refreshVerificationStatus(user);
      if (!verified) {
        setMessage("Email is not verified yet. Open the link in your inbox, then check again.");
        return;
      }
      router.replace(role === "admin" || role === "super_admin" ? "/admin" : "/account/orders");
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
        <div className="account-header-actions">
          <ThemeToggle />
          <Link href="/" className="back-link">← Back to shop</Link>
        </div>
      </header>
      <section className="account-card">
        <p className="eyebrow">{user ? "YOUR ACCOUNT" : "WELCOME TO APNOLOGY"}</p>
        {user && !user.emailVerified ? (
          <>
            <h1>Verify your email.</h1>
            <p className="account-description">Verify {user.email} before using account features. Check your inbox, including the spam folder.</p>
            {error && <p className="form-error" role="alert">{error}</p>}
            {message && <p className="form-success" role="status">{message}</p>}
            <div className="verification-actions">
              <button className="checkout-button" disabled={busy} onClick={resendVerification} type="button">Resend verification email <span>→</span></button>
              <button className="secondary-button" disabled={busy} onClick={checkVerification} type="button">I&apos;ve verified my email</button>
              <SignOutButton />
            </div>
          </>
        ) : user ? (
          <>
            <h1>You&apos;re signed in.</h1>
            <p className="account-description">{user.email} · {role.replace("_", " ")}</p>
            <div className="account-actions">
              <Link className="checkout-button account-action" href={role === "admin" || role === "super_admin" ? "/admin" : "/account/orders"}>
                {role === "admin" || role === "super_admin" ? "Open admin dashboard" : "View your orders"} <span>→</span>
              </Link>
              <Link className="text-button" href="/account/profile">Profile &amp; security</Link>
              <SignOutButton />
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
              <>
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
                <div className="login-divider"><span>or continue with</span></div>
                <button
                  className="google-signin-button"
                  disabled={busy || loading}
                  onClick={signInGoogle}
                  type="button"
                >
                  {googleBusy
                    ? <span className="google-spinner" aria-hidden="true" />
                    : <span className="google-signin-mark" aria-hidden="true">G</span>}
                  {googleBusy ? "Connecting to Google…" : "Continue with Google"}
                </button>
              </>
            )}
          </>
        )}
      </section>
      <p className="account-footnote">Your details are used only to look after your Apnology orders.</p>
    </main>
  );
}
