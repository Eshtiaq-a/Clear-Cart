export type AppLocale = "en" | "bn";
export type DisplayCurrency = "BDT" | "USD" | "INR" | "SGD" | "GBP";

export const LOCALE_STORAGE_KEY = "clearcart.locale";
export const CURRENCY_STORAGE_KEY = "clearcart.currency";

const CURRENCY_RATES_FROM_BDT: Record<
  DisplayCurrency,
  { symbol: string; rate: number; locale: string }
> = {
  BDT: { symbol: "৳", rate: 1, locale: "en-BD" },
  USD: { symbol: "$", rate: 1 / 120, locale: "en-US" },
  INR: { symbol: "₹", rate: 0.71, locale: "en-IN" },
  SGD: { symbol: "S$", rate: 1 / 90, locale: "en-SG" },
  GBP: { symbol: "£", rate: 1 / 152, locale: "en-GB" },
};

export function normalizeCurrency(input?: string | null): DisplayCurrency {
  const code = (input ?? "").trim().toUpperCase();
  if (code === "USD" || code === "INR" || code === "SGD" || code === "GBP") return code;
  return "BDT";
}

export function formatDisplayPrice(
  bdtAmount: number,
  currency: DisplayCurrency = "BDT",
): string {
  const cfg = CURRENCY_RATES_FROM_BDT[currency] ?? CURRENCY_RATES_FROM_BDT.BDT;
  const converted = Math.max(0, Number(bdtAmount) || 0) * cfg.rate;
  if (currency === "BDT" || currency === "INR") {
    return `${cfg.symbol}${Math.round(converted).toLocaleString(cfg.locale)}`;
  }
  return `${cfg.symbol}${converted.toFixed(2)}`;
}

const DICTIONARY = {
  en: {
    navShop: "Shop",
    navBrowse: "Browse",
    navSell: "Sell",
    navSellWithUs: "Sell with us",
    searchPlaceholder: "Search food, groceries, deals…",
    saved: "Saved",
    cart: "Cart",
    orders: "Orders",
    account: "Account",
    myImpact: "My impact",
    sellerDashboard: "Seller dashboard",
    applyToSell: "Apply to sell",
    switchAccount: "Switch account",
    logOut: "Log out",
    logIn: "Log in",
    signUp: "Sign up",
    searchBtn: "Search",
    soldOut: "Sold out",
    offSuffix: "% off",
    addToCart: "Add to cart",
    added: "Added",
    buyNow: "Buy now",
    goingToCheckout: "Going to checkout…",
    trust1Title: "Reviewed sellers",
    trust1Desc: "Shops are approved before they can list",
    trust2Title: "Clear expiry details",
    trust2Desc: "Know how long food stays good to buy",
    trust3Title: "COD or free pickup",
    trust3Desc: "Pay on delivery or collect directly at the shop",
    footerTagline: "Discounted surplus food from verified sellers — buy before it expires.",
    urgency48h: "Expiring ≤48h",
    urgency7d: "Expiring ≤7d",
    urgency50Off: "50%+ Off",
    urgencyPickup: "Free Pickup Ready",
    sortExpirySoon: "Expiry: Soonest first",
  },
  bn: {
    navShop: "হোম",
    navBrowse: "সব ডিল",
    navSell: "বিক্রয় কেন্দ্র",
    navSellWithUs: "বিক্রেতা হোন",
    searchPlaceholder: "দই, রুটি, চাল বা ডিল খুঁজুন…",
    saved: "পছন্দ",
    cart: "ব্যাগ",
    orders: "অর্ডার",
    account: "অ্যাকাউন্ট",
    myImpact: "আমার সাশ্রয়",
    sellerDashboard: "বিক্রেতা ড্যাশবোর্ড",
    applyToSell: "বিক্রির আবেদন",
    switchAccount: "অ্যাকাউন্ট বদলান",
    logOut: "লগ আউট",
    logIn: "লগ ইন",
    signUp: "সাইন আপ",
    searchBtn: "খুঁজুন",
    soldOut: "স্টক শেষ",
    offSuffix: "% ছাড়",
    addToCart: "ব্যাগে যোগ করুন",
    added: "যোগ হয়েছে",
    buyNow: "এখনই কিনুন",
    goingToCheckout: "চেকআউটে যাচ্ছে…",
    trust1Title: "যাচাইকৃত বিক্রেতা",
    trust1Desc: "অনুমোদনের পরেই কেবল পণ্য তালিকাভুক্ত হয়",
    trust2Title: "স্পষ্ট মেয়াদের তথ্য",
    trust2Desc: "কেনার আগেই মেয়াদ ও সংরক্ষণ বিধি দেখুন",
    trust3Title: "ক্যাশ অন ডেলিভারি বা পিকআপ",
    trust3Desc: "হাতে পেয়ে মূল্য পরিশোধ অথবা ফ্রি স্টোর পিকআপ",
    footerTagline: "যাচাইকৃত বিক্রেতাদের বাড়তি ও মেয়াদ-ঘনিয়ে আসা ভালো পণ্য সাশ্রয়ী দামে কিনুন।",
    urgency48h: "৪৮ ঘণ্টার কম মেয়াদ",
    urgency7d: "৭ দিনের মধ্যে মেয়াদ",
    urgency50Off: "৫০%+ ছাড়",
    urgencyPickup: "ফ্রি স্টোর পিকআপ",
    sortExpirySoon: "মেয়াদ: আগে শেষ হবে",
  },
} as const;

export type TranslationKey = keyof typeof DICTIONARY.en;

export function normalizeLocale(input?: string | null): AppLocale {
  return input === "bn" ? "bn" : "en";
}

export function t(locale: AppLocale, key: TranslationKey): string {
  return DICTIONARY[locale]?.[key] ?? DICTIONARY.en[key];
}

export function localizedProductName(
  product: { name: string; nameBn?: string | null },
  locale: AppLocale,
): string {
  if (locale === "bn" && product.nameBn && product.nameBn.trim().length > 0) {
    return product.nameBn.trim();
  }
  return product.name;
}
