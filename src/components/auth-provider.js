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
  EmailAuthProvider,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithCredential,
  reload,
  sendPasswordResetEmail,
  sendEmailVerification,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  updatePassword,
} from "firebase/auth";
import {
  getFirebaseAuth,
  isFirebaseClientConfigured,
} from "@/lib/firebase/client";

const AuthContext = createContext(null);

async function reauthenticateCurrentUser(currentPassword) {
  const currentUser = getFirebaseAuth().currentUser;
  if (!currentUser?.email) {
    throw new Error("Sign in with email and password to manage account security.");
  }
  await reauthenticateWithCredential(
    currentUser,
    EmailAuthProvider.credential(currentUser.email, currentPassword),
  );
  return currentUser;
}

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
    async signInWithGoogle() {
      const provider = new GoogleAuthProvider();
      provider.setCustomParameters({ prompt: "select_account" });
      return signInWithPopup(getFirebaseAuth(), provider);
    },
    async register(name, email, password) {
      const credential = await createUserWithEmailAndPassword(
        getFirebaseAuth(),
        email,
        password,
      );
      await updateProfile(credential.user, { displayName: name });
      await sendEmailVerification(credential.user);
      return credential;
    },
    async sendVerificationEmail(targetUser) {
      const currentUser = targetUser || getFirebaseAuth().currentUser;
      if (!currentUser) throw new Error("Sign in before requesting a verification email.");
      await sendEmailVerification(currentUser);
    },
    async refreshVerificationStatus(targetUser) {
      const currentUser = targetUser || getFirebaseAuth().currentUser;
      if (!currentUser) return false;
      await reload(currentUser);
      await currentUser.getIdToken(true);
      return currentUser.emailVerified;
    },
    async resetPassword(email) {
      return sendPasswordResetEmail(getFirebaseAuth(), email);
    },
    async changePassword(currentPassword, newPassword) {
      const currentUser = await reauthenticateCurrentUser(currentPassword);
      await updatePassword(currentUser, newPassword);
    },
    async reauthenticateAccount(currentPassword) {
      const currentUser = await reauthenticateCurrentUser(currentPassword);
      return currentUser.getIdToken(true);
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
