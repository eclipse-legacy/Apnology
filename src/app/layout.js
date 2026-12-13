import "./globals.css";

export const metadata = {
  title: "Apnology — thoughtful finds for everyday living",
  description:
    "Discover considered essentials for your home, work, and everyday adventures. Cash on delivery available across Bangladesh.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
