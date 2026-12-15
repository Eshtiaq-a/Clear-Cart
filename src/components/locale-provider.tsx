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
  LOCALE_STORAGE_KEY,
  normalizeLocale,
  t,
  type AppLocale,
  type TranslationKey,
} from "@/lib/i18n";
import { getActiveRegion, type RegionConfig } from "@/lib/region-config";

type LocaleContextValue = {
  locale: AppLocale;
  setLocale: (next: AppLocale) => void;
  toggleLocale: () => void;
  tr: (key: TranslationKey) => string;
  region: RegionConfig;
};

const region = getActiveRegion();
const LOCALE_EVENT = "clearcart:locale-changed";

function subscribeLocale(onStoreChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(LOCALE_EVENT, onStoreChange);
  window.addEventListener("storage", onStoreChange);
  return () => {
    window.removeEventListener(LOCALE_EVENT, onStoreChange);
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

function readServerLocale(): AppLocale {
  return "en";
}

const LocaleContext = createContext<LocaleContextValue>({
  locale: "en",
  setLocale: () => {},
  toggleLocale: () => {},
  tr: (key) => t("en", key),
  region,
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const locale = useSyncExternalStore(subscribeLocale, readClientLocale, readServerLocale);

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

  const toggleLocale = useCallback(() => {
    setLocale(locale === "en" ? "bn" : "en");
  }, [locale, setLocale]);

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      setLocale,
      toggleLocale,
      tr: (key: TranslationKey) => t(locale, key),
      region,
    }),
    [locale, setLocale, toggleLocale],
  );

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale(): LocaleContextValue {
  return useContext(LocaleContext);
}
