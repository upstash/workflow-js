import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Email analyzer",
  description: "Suggest a reply to a forwarded email with Upstash Workflow",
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
