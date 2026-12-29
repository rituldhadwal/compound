import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Compound — Missed today?",
  description:
    "Resolutions don't die from laziness — they die on the first missed day. We'll shrink the day instead of cancelling it.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
