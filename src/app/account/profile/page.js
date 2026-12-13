"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-provider";
import { apiRequest } from "@/lib/api-client";

function emptyAddress() {
  return { label: "Home", address: "", isDefault: false };
}

export default function CustomerProfilePage() {
  const { user, loading: authLoading, configured } = useAuth();
  const [profile, setProfile] = useState({ name: "", phone: "", addresses: [] });
  const [loadedUserId, setLoadedUserId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    if (authLoading || !user) return undefined;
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
        body: profile,
      });
      setProfile({ ...saved, email: profile.email });
      setMessage("Your profile and delivery addresses are saved.");
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setSaving(false);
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
          <Link href="/account/orders">Orders</Link>
          <Link href="/account/profile" aria-current="page">Profile</Link>
          <Link href="/">Shop</Link>
        </nav>
      </header>
      <section className="orders-content profile-content">
        <p className="eyebrow">YOUR APNOLOGY ACCOUNT</p>
        <h1>Your details.</h1>
        {!configured ? (
          <div className="configuration-alert">Set up Firebase to sign in and manage your delivery addresses.</div>
        ) : authLoading ? (
          <p className="loading-message">Checking your account…</p>
        ) : !user ? (
          <div className="empty-orders"><p>Sign in to manage your details and delivery addresses.</p><Link className="primary-button" href="/login">Sign in <span>→</span></Link></div>
        ) : isLoading ? (
          <p className="loading-message">Loading your profile…</p>
        ) : (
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
        )}
      </section>
    </main>
  );
}
