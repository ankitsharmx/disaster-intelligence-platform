import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import "./globals.css";
import "leaflet/dist/leaflet.css";
import { AppProvider } from "@/context/AppContext";
import AccessibilityBar from "@/components/AccessibilityBar";
import Navbar from "@/components/Navbar";
import MobileBottomNav from "@/components/MobileBottomNav";
import LanguageSelectorModal from "@/components/LanguageSelectorModal";
import CitizenFooter from "@/components/CitizenFooter";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});
const geistMono = localFont({
  src: "./fonts/GeistMonoVF.woff",
  variable: "--font-geist-mono",
  weight: "100 900",
});

const isAdminPortal = process.env.NEXT_PUBLIC_PORTAL_MODE === "admin";

export const metadata: Metadata = {
  title: isAdminPortal
    ? "Apat-Rakshak | Government Command & Officer Admin Portal"
    : "Apat-Rakshak | Citizen Disaster Management & Hazard Portal",
  description: isAdminPortal
    ? "Restricted government operations portal for alert issuance, citizen report verification, and emergency response planning."
    : "Real-time disaster alerts, verified incident reporting, spatial safety maps, and life safety guidance.",
  manifest: "/manifest.json",
  icons: {
    icon: "/favicon.ico",
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0f172a",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased min-h-screen flex flex-col ${
          isAdminPortal
            ? "govt-theme bg-[#0b0d11] text-[#e9ebef]"
            : "citizen-theme bg-[#F2F6FC] text-[#0F1F3D]"
        }`}
      >
        <AppProvider>
          <AccessibilityBar />
          <Navbar />
          <main
            id="main-content"
            tabIndex={-1}
            className={`flex-1 w-full mx-auto outline-none ${
              isAdminPortal
                ? "max-w-7xl px-4 sm:px-6 lg:px-8 py-6"
                : "max-w-[1240px] px-0 sm:px-6 py-0 sm:py-6 pb-24 lg:pb-8"
            }`}
          >
            {children}
          </main>
          {!isAdminPortal && <MobileBottomNav />}
          {!isAdminPortal && <LanguageSelectorModal />}
          <CitizenFooter />
        </AppProvider>
      </body>
    </html>
  );
}
