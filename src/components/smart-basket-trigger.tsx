"use client";

import { useLocale } from "./locale-provider";

export function SmartBasketTriggerButton() {
  const { locale } = useLocale();
  return (
    <button
      type="button"
      className="button button-secondary hero-basket-ai-btn"
      onClick={() => {
        window.dispatchEvent(
          new CustomEvent("clearcart:open-copilot", {
            detail: {
              prompt:
                locale === "bn"
                  ? "৳৪০০ বাজেটে গ্রোসারি বাস্কেট সাজিয়ে দাও"
                  : "Build a ৳400 grocery rescue basket",
            },
          }),
        );
      }}
    >
      ✦ {locale === "bn" ? "৳৪০০ স্মার্ট বাস্কেট এআই" : "Build ৳400 Smart Basket"}
    </button>
  );
}
