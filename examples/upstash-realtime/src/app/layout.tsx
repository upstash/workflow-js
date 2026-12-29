"use client";

import { RealtimeProvider } from "@upstash/realtime/client";
import "./globals.css";

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <title>Upstash Workflow with Realtime</title>
      </head>
      <body>
        <RealtimeProvider>{children}</RealtimeProvider>
      </body>
    </html>
  );
}
