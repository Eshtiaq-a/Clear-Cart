import type { Metadata } from "next";
import type { ReactNode } from "react";
import { DM_Sans, Fraunces } from "next/font/google";
import "./globals.css";
import { AiChatbot } from "@/components/ai-chatbot";
import { AuthTabBridge } from "@/components/auth-tab-bridge";
import { CartProvider } from "@/components/cart-provider";
import { LocaleProvider } from "@/components/locale-provider";

const dmSans = DM_Sans({
  variable: "--font-dm-sans",
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
});

const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin"],
  weight: ["500", "600", "700"],
});

export const metadata: Metadata = {
  title: "Clear Cart",
  description: "Discounted surplus food from verified sellers — buy before it expires.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html
      lang="en"
      className={`${dmSans.variable} ${fraunces.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        <AuthTabBridge />
        <a className="skip-link" href="#main-content">
          Skip to content
        </a>
        <LocaleProvider>
          <CartProvider>
            {children}
            <AiChatbot />
          </CartProvider>
        </LocaleProvider>
      </body>
    </html>
  );
}
