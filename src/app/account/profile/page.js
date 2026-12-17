"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { apiRequest } from "@/lib/api-client";
import SignOutButton from "@/components/sign-out-button";
import ThemeToggle from "@/components/theme-toggle";

function emptyAddress() {
  return { label: "Home", address: "", isDefault: false };
}

function passwordErrorMessage(error) {
  switch (error?.code) {
    case "auth/wrong-password":
    case "auth/invalid-credential":
      return "Your current password is incorrect.";
    case "auth/weak-password":
      return "Choose a stronger password with at least 8 characters.";
    case "auth/requires-recent-login":
    case "recent_login_required":
      return "Your session is no longer recent enough. Re-enter your current password and try again.";
    default:
      return error?.message || "The account security request could not be completed.";
  }
}

export default function CustomerProfilePage() {
  const { user, role, loading: authLoading, configured, changePassword, reauthenticateAccount, signOutUser } = useAuth();
  const router = useRouter();
  const [profile, setProfile] = useState({ name: "", phone: "", addresses: [] });
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [passwords, setPasswords] = useState({ current: "", next: "", confirm: "" });
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState("");
  const [passwordError, setPasswordError] = useState("");
  const [deletePassword, setDeletePassword] = useState("");
  const [deleteConfirmation, setDeleteConfirmation] = useState("");
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState("");

  useEffect(() => {
    if (authLoading || !user?.emailVerified) return undefined;
    const controller = new AbortController();
    apiRequest("/api/account/profile", { user, signal: controller.signal })
      .then((data) => {
        setProfile(data);
        setLoadedUserId(user.uid);
      })
      .catch((requestError) => {
        if (requestError.name !== "AbortError") {
          setError(requestError.message);
          setLoadedUserId(user.uid);
        }
      });
    return () => controller.abort();
  }, [authLoading, user]);

  async function saveProfile(event) {
    event.preventDefault();
    setSaving(true);
    setMessage("");
    setError("");
    try {
      const saved = await apiRequest("/api/account/profile", {
        user,
        method: "PATCH",
        body: {
          name: profile.name,
          phone: profile.phone,
          addresses: profile.addresses,
        },
      });
      setProfile({ ...saved, email: profile.email });
      setMessage("Your profile and delivery addresses are saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
    }
  }

  async function savePassword(event) {
    event.preventDefault();
    setPasswordMessage("");
    setPasswordError("");
    if (passwords.next !== passwords.confirm) {
      setPasswordError("The new passwords do not match.");
      return;
    }

    setPasswordBusy(true);
    try {
      await changePassword(passwords.current, passwords.next);
      setPasswords({ current: "", next: "", confirm: "" });
      setPasswordMessage("Your password has been updated.");
    } catch (requestError) {
      setPasswordError(passwordErrorMessage(requestError));
    } finally {
      setPasswordBusy(false);
    }
  }

  async function deleteAccount(event) {
    event.preventDefault();
    setDeleteError("");
    if (deleteConfirmation !== "DELETE") {
      setDeleteError('Type "DELETE" to confirm account deletion.');
      return;
    }

    setDeleteBusy(true);
    try {
      const idToken = await reauthenticateAccount(deletePassword);
      await apiRequest("/api/account/profile", { user, idToken, method: "DELETE" });
      await signOutUser();
      router.replace("/");
    } catch (requestError) {
      setDeleteError(passwordErrorMessage(requestError));
    } finally {
      setDeleteBusy(false);
    }
  }

  function updateAddress(index, changes) {
    setProfile((current) => ({
      ...current,
      addresses: current.addresses.map((address, addressIndex) =>
        addressIndex === index ? { ...address, ...changes } : address,
      ),
    }));
  }

  const isLoading = authLoading || (user && loadedUserId !== user.uid);

  return (
    <main className="account-page account-page-wide">
      <header className="account-header">
        <Link className="wordmark" href="/">apnology<span>.</span></Link>
        <nav className="account-navigation" aria-label="Account navigation">
          <ThemeToggle />
          <Link href={role === "admin" || role === "super_admin" ? "/admin" : "/account/orders"}>
            {role === "admin" || role === "super_admin" ? "Admin" : "Orders"}
          </Link>
          <Link href="/account/profile" aria-current="page">Profile</Link>
          <Link href="/">Shop</Link>
          {user && <SignOutButton className="text-button account-nav-sign-out" />}
        </nav>
      </header>
      <section className="orders-content profile-content">
        <p className="eyebrow">YOUR APNOLOGY ACCOUNT</p>
        <h1>Your details.</h1>
        {!configured ? (
          <div className="configuration-alert">Set up Firebase to sign in and manage your delivery addresses.</div>
        ) : authLoading ? (
          <p className="loading-message is-loading" role="status">Checking your account…</p>
        ) : !user ? (
          <div className="empty-orders"><p>Sign in to manage your details and delivery addresses.</p><Link className="primary-button" href="/login">Sign in <span>→</span></Link></div>
        ) : !user.emailVerified ? (
          <div className="configuration-alert">Verify your email before managing account details. <Link href="/login">Open verification options →</Link></div>
        ) : isLoading ? (
          <p className="loading-message is-loading" role="status">Loading your profile…</p>
        ) : (
          <>
            <form className="profile-form" onSubmit={saveProfile}>
              <label>
                Full name
                <input autoComplete="name" minLength="2" onChange={(event) => setProfile({ ...profile, name: event.target.value })} required value={profile.name} />
              </label>
              <label>
                Email address
                <input disabled type="email" value={profile.email || ""} />
              </label>
              <label>
                Phone number
                <input autoComplete="tel" inputMode="tel" pattern="[\+]?[0-9\s-]{8,20}" placeholder="01XXXXXXXXX" required value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} />
              </label>
              <div className="profile-address-heading">
                <div><h2>Delivery addresses</h2><p>Save up to five addresses for faster checkout.</p></div>
                <button className="secondary-button" disabled={profile.addresses.length >= 5} onClick={() => setProfile((current) => ({
                  ...current,
                  addresses: [...current.addresses, {
                    ...emptyAddress(),
                    isDefault: current.addresses.length === 0,
                  }],
                }))} type="button">Add address +</button>
              </div>
              {profile.addresses.map((address, index) => (
                <div className="profile-address-card" key={`${index}-${address.label}`}>
                  <div className="profile-address-top">
                    <label>
                      Label
                      <input maxLength="40" onChange={(event) => updateAddress(index, { label: event.target.value })} required value={address.label} />
                    </label>
                    <button className="text-button remove-address" onClick={() => setProfile((current) => {
                        let addresses = current.addresses.filter((_, addressIndex) => addressIndex !== index);
                        if (addresses.length && !addresses.some((item) => item.isDefault)) {
                          addresses = addresses.map((item, addressIndex) => ({
                            ...item,
                            isDefault: addressIndex === 0,
                          }));
                        }
                      return { ...current, addresses };
                    })} type="button">Remove</button>
                  </div>
                  <label>
                    Full delivery address
                    <textarea autoComplete="street-address" minLength="8" maxLength="500" onChange={(event) => updateAddress(index, { address: event.target.value })} required rows="3" value={address.address} />
                  </label>
                  <label className="checkbox-label"><input checked={address.isDefault} onChange={() => setProfile((current) => ({
                    ...current,
                    addresses: current.addresses.map((entry, addressIndex) => ({ ...entry, isDefault: addressIndex === index })),
                  }))} type="checkbox" /> Make this my default address</label>
                </div>
              ))}
              {error && <p className="form-error" role="alert">{error}</p>}
              {message && <p className="form-success" role="status">{message}</p>}
              <button className="checkout-button profile-save" disabled={saving} type="submit">{saving ? "Saving…" : "Save profile"} <span>→</span></button>
            </form>
            <section className="account-security-panel">
              <h2>Change password</h2>
              <p>Confirm your current password before choosing a new one.</p>
              <form className="security-form" onSubmit={savePassword}>
                <label>Current password<input autoComplete="current-password" onChange={(event) => setPasswords({ ...passwords, current: event.target.value })} required type="password" value={passwords.current} /></label>
                <label>New password<input autoComplete="new-password" minLength="8" onChange={(event) => setPasswords({ ...passwords, next: event.target.value })} required type="password" value={passwords.next} /></label>
                <label>Confirm new password<input autoComplete="new-password" minLength="8" onChange={(event) => setPasswords({ ...passwords, confirm: event.target.value })} required type="password" value={passwords.confirm} /></label>
                {passwordError && <p className="form-error" role="alert">{passwordError}</p>}
                {passwordMessage && <p className="form-success" role="status">{passwordMessage}</p>}
                <button className="secondary-button" disabled={passwordBusy} type="submit">{passwordBusy ? "Updating…" : "Update password"}</button>
              </form>
            </section>
            <section className="danger-zone">
              <h2>Delete account</h2>
              <p>This permanently removes your sign-in and saved profile. Past orders are kept for store records, but your name, phone, address, and account link are removed.</p>
              <form className="security-form" onSubmit={deleteAccount}>
                <label>Current password<input autoComplete="current-password" onChange={(event) => setDeletePassword(event.target.value)} required type="password" value={deletePassword} /></label>
                <label>Type DELETE to confirm<input autoComplete="off" onChange={(event) => setDeleteConfirmation(event.target.value)} pattern="DELETE" required value={deleteConfirmation} /></label>
                {deleteError && <p className="form-error" role="alert">{deleteError}</p>}
                <button className="delete-account-button" disabled={deleteBusy} type="submit">{deleteBusy ? "Deleting account…" : "Permanently delete account"}</button>
              </form>
            </section>
          </>
        )}
      </section>
    </main>
  );
}
