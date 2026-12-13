"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/components/auth-provider";
import SignOutButton from "@/components/sign-out-button";

export default function AccountMenu() {
  const { user, role } = useAuth();
  const [open, setOpen] = useState(false);

  if (!user) return <Link className="account-link" href="/login">Sign in</Link>;

  return (
    <div className="account-menu">
      <button
        aria-expanded={open}
        className="account-link account-menu-trigger"
        onClick={() => setOpen((current) => !current)}
        type="button"
      >
        Account <span aria-hidden="true">⌄</span>
      </button>
      {open && (
        <div className="account-menu-panel">
          {!user.emailVerified ? (
            <Link href="/login" onClick={() => setOpen(false)}>Verify email</Link>
          ) : (
            <>
              {role === "customer" && <Link href="/account/orders" onClick={() => setOpen(false)}>Orders</Link>}
              <Link href="/account/profile" onClick={() => setOpen(false)}>Profile &amp; security</Link>
              {["admin", "super_admin"].includes(role) && (
                <Link href="/admin" onClick={() => setOpen(false)}>Admin dashboard</Link>
              )}
            </>
          )}
          <SignOutButton className="account-menu-sign-out" />
        </div>
      )}
    </div>
  );
}
