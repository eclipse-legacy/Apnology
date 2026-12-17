import "./globals.css";
import Script from "next/script";
import { AuthProvider } from "@/components/auth-provider";

export const metadata = {
  title: "Apnology — thoughtful finds for everyday living",
  description:
    "Discover considered essentials for everyday living. Shop securely with cash on delivery across Bangladesh.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AuthProvider>{children}</AuthProvider>
        <Script id="theme-initializer" strategy="beforeInteractive">
          {`try {
            const storedTheme = localStorage.getItem("apnology-theme");
            const systemTheme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
            document.documentElement.dataset.theme = storedTheme === "dark" || storedTheme === "light" ? storedTheme : systemTheme;
          } catch (error) {
            console.warn("Could not restore the theme preference", error);
            document.documentElement.dataset.theme = window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
          }`}
        </Script>
      </body>
    </html>
  );
}
