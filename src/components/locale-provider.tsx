"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  CURRENCY_STORAGE_KEY,
  formatDisplayPrice,
  LOCALE_STORAGE_KEY,
  normalizeCurrency,
  normalizeLocale,
  t,
  type AppLocale,
  type DisplayCurrency,
  type TranslationKey,
} from "@/lib/i18n";
import { getActiveRegion, type RegionConfig } from "@/lib/region-config";

type LocaleContextValue = {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  toggleLocale: () => void;
  currency: DisplayCurrency;
  setCurrency: (next: DisplayCurrency) => void;
  formatPrice: (bdtAmount: number) => string;
  tr: (key: TranslationKey) => string;
  region: RegionConfig;
};

const region = getActiveRegion();
const LOCALE_EVENT = "clearcart:locale-changed";
const CURRENCY_EVENT = "clearcart:currency-changed";

function subscribeLocale(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(LOCALE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(LOCALE_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function subscribeCurrency(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(CURRENCY_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(CURRENCY_EVENT, onStoreChange);
    window.removeEventListener("storage", onStoreChange);
  };
}

function readClientLocale(): AppLocale {
  if (typeof window === "undefined") return "en";
  try {
    return normalizeLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
  } catch {
    return "en";
  }
}

function readClientCurrency(): DisplayCurrency {
  if (typeof window === "undefined") return "BDT";
  try {
    return normalizeCurrency(window.localStorage.getItem(CURRENCY_STORAGE_KEY));
  } catch {
    return "BDT";
  }
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: "en",
  setLocale: () => {},
  toggleLocale: () => {},
  currency: "BDT",
  setCurrency: () => {},
  formatPrice: (bdt) => formatDisplayPrice(bdt, "BDT"),
  tr: (key) => t("en", key),
  region,
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore<AppLocale>(subscribeLocale, readClientLocale, () => "en");
  const currency = useSyncExternalStore<DisplayCurrency>(subscribeCurrency, readClientCurrency, () => "BDT");

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  const setLocale = useCallback((next: AppLocale) => {
    const valid = normalizeLocale(next);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, valid);
      document.documentElement.lang = valid;
      window.dispatchEvent(new Event(LOCALE_EVENT));
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  const setCurrency = useCallback((next: DisplayCurrency) => {
    const valid = normalizeCurrency(next);
    try {
      window.localStorage.setItem(CURRENCY_STORAGE_KEY, valid);
      window.dispatchEvent(new Event(CURRENCY_EVENT));
    } catch {
      // Ignore storage access errors.
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === "en" ? "bn" : "en");
  }, [locale, setLocale]);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      currency,
      setCurrency,
      formatPrice: (bdtAmount: number) => formatDisplayPrice(bdtAmount, currency),
      tr: (key: TranslationKey) => t(locale, key),
      region,
    }),
    [locale, setLocale, toggleLocale, currency, setCurrency],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}
