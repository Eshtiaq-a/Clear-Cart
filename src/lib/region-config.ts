export type RegionCode = "BD" | "IN" | "SG" | "GB" | "GLOBAL";

export type RegionConfig = {
  code: RegionCode;
  name: string;
  cityHub: string;
  timezone: string;
  currency: string;
  currencySymbol: string;
  numberLocale: string;
  deliveryLeadDays: number;
  supportsCod: boolean;
  supportsStorePickup: boolean;
  courierEstimateLocal: number;
  foodSafetyLawRef: string;
  supportedLocales: readonly ("en" | "bn")[];
};

export const REGION_PRESETS: Record<RegionCode, RegionConfig> = {
  BD: {
    code: "BD",
    name: "Bangladesh",
    cityHub: "Dhaka",
    timezone: "Asia/Dhaka",
    currency: "BDT",
    currencySymbol: "৳",
    numberLocale: "en-BD",
    deliveryLeadDays: 2,
    supportsCod: true,
    supportsStorePickup: true,
    courierEstimateLocal: 70,
    foodSafetyLawRef: "Bangladesh Food Safety Act 2013 (§29)",
    supportedLocales: ["en", "bn"],
  },
  IN: {
    code: "IN",
    name: "India",
    cityHub: "Kolkata / Bengaluru",
    timezone: "Asia/Kolkata",
    currency: "INR",
    currencySymbol: "₹",
    numberLocale: "en-IN",
    deliveryLeadDays: 2,
    supportsCod: true,
    supportsStorePickup: true,
    courierEstimateLocal: 50,
    foodSafetyLawRef: "FSSAI Labelling & Display Regulations",
    supportedLocales: ["en", "bn"],
  },
  SG: {
    code: "SG",
    name: "Singapore",
    cityHub: "Singapore",
    timezone: "Asia/Singapore",
    currency: "SGD",
    currencySymbol: "S$",
    numberLocale: "en-SG",
    deliveryLeadDays: 1,
    supportsCod: false,
    supportsStorePickup: true,
    courierEstimateLocal: 4,
    foodSafetyLawRef: "Singapore Food Regulations (Sale of Food Act)",
    supportedLocales: ["en"],
  },
  GB: {
    code: "GB",
    name: "United Kingdom",
    cityHub: "London",
    timezone: "Europe/London",
    currency: "GBP",
    currencySymbol: "£",
    numberLocale: "en-GB",
    deliveryLeadDays: 1,
    supportsCod: false,
    supportsStorePickup: true,
    courierEstimateLocal: 4,
    foodSafetyLawRef: "UK Food Safety Act 1990 (Use-By Enforcement)",
    supportedLocales: ["en"],
  },
  GLOBAL: {
    code: "GLOBAL",
    name: "Global Default",
    cityHub: "Regional Hub",
    timezone: "UTC",
    currency: "USD",
    currencySymbol: "$",
    numberLocale: "en-US",
    deliveryLeadDays: 2,
    supportsCod: true,
    supportsStorePickup: true,
    courierEstimateLocal: 5,
    foodSafetyLawRef: "Codex Alimentarius Date Marking Standard",
    supportedLocales: ["en", "bn"],
  },
};

export function getActiveRegion(): RegionConfig {
  const raw = (process.env.NEXT_PUBLIC_CLEAR_CART_REGION ?? "BD").trim().toUpperCase();
  if (raw in REGION_PRESETS) {
    return REGION_PRESETS[raw as RegionCode];
  }
  return REGION_PRESETS.BD;
}
