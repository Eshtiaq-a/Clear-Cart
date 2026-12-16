"use client";

import { FormEvent, useState } from "react";
import { useLocale } from "./locale-provider";

const MIN_BUDGET = 50;
const MAX_BUDGET = 50_000;

function clampBudget(raw: number): number {
  if (!Number.isFinite(raw)) return 500;
  return Math.max(MIN_BUDGET, Math.min(MAX_BUDGET, Math.round(raw)));
}

export function SmartBasketTriggerButton() {
  const { locale } = useLocale();
  const [budgetText, setBudgetText] = useState("500");

  const parsedBudget = clampBudget(Number(budgetText) || 500);

  function adjust(delta: number) {
    const next = clampBudget((Number(budgetText) || 500) + delta);
    setBudgetText(String(next));
  }

  function handleBuild(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = clampBudget(Number(budgetText) || 500);
    setBudgetText(String(amount));
    window.dispatchEvent(
      new CustomEvent("clearcart:open-copilot", {
        detail: {
          budgetBdt: amount,
          prompt:
            locale === "bn"
              ? `৳${amount} বাজেটে গ্রোসারি বাস্কেট সাজিয়ে দাও`
              : `Build a ৳${amount} grocery rescue basket`,
        },
      }),
    );
  }

  return (
    <form
      className="hero-smart-basket-builder"
      onSubmit={handleBuild}
      aria-label={
        locale === "bn"
          ? "কাস্টম বাজেট স্মার্ট বাস্কেট"
          : "Build custom budget Smart Rescue Basket"
      }
    >
      <div className="hero-budget-stepper">
        <button
          type="button"
          className="hero-budget-step-btn"
          onClick={() => adjust(-100)}
          aria-label="Decrease basket budget by 100 Taka"
        >
          −
        </button>
        <label className="hero-budget-input-wrap">
          <span aria-hidden="true">৳</span>
          <input
            type="number"
            inputMode="numeric"
            min={MIN_BUDGET}
            max={MAX_BUDGET}
            step={10}
            value={budgetText}
            onChange={(event) => setBudgetText(event.target.value)}
            aria-label={locale === "bn" ? "বাস্কেট বাজেট (টাকা)" : "Basket budget in BDT"}
          />
        </label>
        <button
          type="button"
          className="hero-budget-step-btn"
          onClick={() => adjust(100)}
          aria-label="Increase basket budget by 100 Taka"
        >
          +
        </button>
      </div>
      <button type="submit" className="button button-secondary hero-basket-ai-btn">
        ✦{" "}
        {locale === "bn"
          ? `৳${parsedBudget} স্মার্ট বাস্কেট`
          : `Build ৳${parsedBudget} Smart Basket`}
      </button>
    </form>
  );
}
