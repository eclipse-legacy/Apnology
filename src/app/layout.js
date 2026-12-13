import "./globals.css";
import { AuthProvider } from "@/components/auth-provider";

export const metadata = {
  title: "Apnology — thoughtful finds for everyday living",
  description:
    "Discover considered essentials for everyday living. Shop securely with cash on delivery across Bangladesh.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body><AuthProvider>{children}</AuthProvider></body>
    </html>
  );
}
