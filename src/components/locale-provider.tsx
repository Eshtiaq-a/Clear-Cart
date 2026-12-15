"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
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

const LocaleContext = createContext<LocaleContextValue>({
  locale: "en",
  setLocale: () => {},
  toggleLocale: () => {},
  tr: (key) => t("en", key),
  region,
});

export function LocaleProvider({ children }: { children: ReactNode }) {
  const [locale, setLocaleState] = useState<AppLocale>("en");

  useEffect(() => {
    try {
      const stored = normalizeLocale(window.localStorage.getItem(LOCALE_STORAGE_KEY));
      setLocaleState(stored);
      document.documentElement.lang = stored;
    } catch {
      // Ignore storage access errors in restricted modes.
    }
  }, []);

  const setLocale = useCallback((next: AppLocale) => {
    const valid = normalizeLocale(next);
    setLocaleState(valid);
    try {
      window.localStorage.setItem(LOCALE_STORAGE_KEY, valid);
      document.documentElement.lang = valid;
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
