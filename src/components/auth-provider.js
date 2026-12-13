"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut,
  updateProfile,
} from "firebase/auth";
import {
  getFirebaseAuth,
  isFirebaseClientConfigured,
} from "@/lib/firebase/client";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [role, setRole] = useState("customer");
  const [loading, setLoading] = useState(isFirebaseClientConfigured);

  useEffect(() => {
    if (!isFirebaseClientConfigured) return undefined;
    const auth = getFirebaseAuth();
    return onAuthStateChanged(
      auth,
      async (nextUser) => {
        setUser(nextUser);
        if (!nextUser) {
          setRole("customer");
          setLoading(false);
          return;
        }

        try {
          const token = await nextUser.getIdTokenResult();
          setRole(token.claims.role || "customer");
        } catch (error) {
          console.error("Could not read Firebase user role claims", error);
          setRole("customer");
        } finally {
          setLoading(false);
        }
      },
      () => setLoading(false),
    );
  }, []);

  const actions = useMemo(() => ({
    async signIn(email, password) {
      return signInWithEmailAndPassword(getFirebaseAuth(), email, password);
    },
    async register(name, email, password) {
      const credential = await createUserWithEmailAndPassword(
        getFirebaseAuth(),
        email,
        password,
      );
      await updateProfile(credential.user, { displayName: name });
      return credential;
    },
    async resetPassword(email) {
      return sendPasswordResetEmail(getFirebaseAuth(), email);
    },
    async signOutUser() {
      await signOut(getFirebaseAuth());
    },
  }), []);

  const value = useMemo(() => ({
    user,
    role,
    loading,
    configured: isFirebaseClientConfigured,
    ...actions,
  }), [actions, loading, role, user]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const value = useContext(AuthContext);
  if (!value) throw new Error("useAuth must be used inside AuthProvider.");
  return value;
}
