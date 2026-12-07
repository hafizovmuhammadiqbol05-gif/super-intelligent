import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "highlight.js/styles/github-dark.css";
import "./globals.css";

// Self-hosted at build time: no requests to Google from users' browsers (better privacy and speed).
const inter = Inter({ subsets: ["latin", "latin-ext", "cyrillic", "cyrillic-ext"], display: "swap", variable: "--font-inter" });

const APP_URL = process.env.APP_URL || "http://localhost:3002";
const DESCRIPTION = "SI is a super intelligent AI assistant. Ask anything, in any language — write, learn, code, plan and solve problems.";

export const metadata: Metadata = {
  metadataBase: new URL(APP_URL),
  title: "SI — Super Intelligent",
  description: DESCRIPTION,
  icons: { icon: [{ url: "/logo.svg", type: "image/svg+xml" }, { url: "/icon-192.png", sizes: "192x192" }], apple: "/apple-touch-icon.png" },
  appleWebApp: { capable: true, title: "SI", statusBarStyle: "black-translucent" },
  applicationName: "SI",
  openGraph: { type: "website", siteName: "SI", title: "SI — Super Intelligent", description: DESCRIPTION, url: "/" },
  twitter: { card: "summary", title: "SI — Super Intelligent", description: DESCRIPTION },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0b0d12",
};

// Applies the saved theme before first paint so there is no flash.
const themeScript = `try{var t=localStorage.getItem("si.theme");t=t?JSON.parse(t):(matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light");document.documentElement.dataset.theme=t}catch(e){}`;

// Reports unexpected browser errors to the server log (see /api/client-error), at most 5 per page load.
const errorScript = `(function(){var n=0;function s(m,st){if(n++>=5)return;try{navigator.sendBeacon("/api/client-error",JSON.stringify({message:String(m).slice(0,500),stack:String(st||"").slice(0,2000),url:location.pathname}))}catch(e){}}addEventListener("error",function(e){s(e.message,e.error&&e.error.stack)});addEventListener("unhandledrejection",function(e){var r=e.reason||{};s(r.message||r,r.stack)})})();`;

// Registers the service worker (installable app + offline screen). Production only, so development stays uncached.
const swScript = process.env.NODE_ENV === "production"
  ? `if("serviceWorker" in navigator){addEventListener("load",function(){navigator.serviceWorker.register("/sw.js").catch(function(){})})}`
  : `if("serviceWorker" in navigator){navigator.serviceWorker.getRegistrations().then(function(r){r.forEach(function(x){x.unregister()})})}`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript + errorScript + swScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
