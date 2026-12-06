import type { Metadata, Viewport } from "next";
import "./globals.css";
import { ToastProvider } from "@/components/ui/toast";

export const metadata: Metadata = {
  title: { default: "HORRIFY AI — cinematic horror production", template: "%s · HORRIFY AI" },
  description:
    "Turn an idea into an original narrated story, a scene plan, visuals and a finished video. Provider-independent AI storytelling and production.",
  applicationName: "HORRIFY AI",
  robots: { index: true, follow: true },
};

export const viewport: Viewport = {
  themeColor: "#0A0B0D",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body>
        <ToastProvider>{children}</ToastProvider>
      </body>
    </html>
  );
}
