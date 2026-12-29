import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "User onboarding workflow",
  description: "Onboard Clerk users with Stripe trials and Resend emails",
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
