import type { Product } from "../../data/products.ts";
import { assessExpiryTransparency } from "../expiry-transparency.ts";
import { FOOD_WASTE_CO2E_PER_KG, wasteKgForQuantity } from "../impact.ts";
import { isPublicCatalogProduct } from "../public-catalog-guards.ts";
import { scoreSearchMatch } from "../search-text.ts";
import { generateAssistantText, getAiStatus, type ModelBackedSource } from "./provider.ts";

export type ChatLocale = "en" | "bn";

export type ChatProductCard = {
  id: string;
  name: string;
  nameBn?: string | null;
  category: string;
  currentPrice: number;
  originalPrice: number;
  discountPercentage: number;
  remainingStock: number;
  stockUnit: "piece" | "kg";
  image: string;
  daysRemaining: number | null;
  sellerName: string;
};

export type SmartBasketLine = {
  product: ChatProductCard;
  quantity: number;
  lineTotal: number;
  lineSavings: number;
};

export type SmartBasketPlan = {
  budgetBdt: number;
  totalPrice: number;
  totalOriginalPrice: number;
  totalSavings: number;
  estimatedWasteKg: number;
  estimatedCo2eKg: number;
  lines: SmartBasketLine[];
};

export type RescueChatIntent =
  | "basket"
  | "expiring_soon"
  | "top_discounts"
  | "product_search"
  | "policy_expiry"
  | "policy_delivery"
  | "policy_seller"
  | "policy_impact"
  | "greeting";

export type RescueChatResponse = {
  reply: string;
  intent: RescueChatIntent;
  products: ChatProductCard[];
  basket: SmartBasketPlan | null;
  suggestions: string[];
  provenance: {
    source: ModelBackedSource | "rules";
    model: string;
    tokenMode: "zero-token-rules" | "grounded-llm";
    cached?: boolean;
    latencyMs?: number;
    deterministicGuard: true;
  };
};

function toCard(product: Product): ChatProductCard {
  const expiry = product.expiry_date ?? product.expiryDate ?? null;
  const transparency = assessExpiryTransparency({
    name: product.name,
    description: product.description,
    category: product.category,
    expiry_date: expiry,
    date_type: product.date_type ?? null,
  });
  const discount =
    product.originalPrice > product.currentPrice && product.originalPrice > 0
      ? Math.round(((product.originalPrice - product.currentPrice) / product.originalPrice) * 100)
      : 0;
  return {
    id: product.id,
    name: product.name,
    nameBn: product.nameBn ?? null,
    category: product.category,
    currentPrice: product.currentPrice,
    originalPrice: product.originalPrice,
    discountPercentage: discount,
    remainingStock: product.remainingStock,
    stockUnit: product.stock_unit === "kg" || product.stockUnit === "kg" ? "kg" : "piece",
    image: product.image,
    daysRemaining: transparency.daysRemaining,
    sellerName: product.seller?.name ?? product.brand ?? "Verified Seller",
  };
}

function sellableCatalog(products: readonly Product[]): Product[] {
  return products.filter(
    (p) => isPublicCatalogProduct(p) && p.status !== "sold-out" && p.remainingStock > 0,
  );
}

const BANGLA_DIGITS: Record<string, string> = {
  "০": "0",
  "১": "1",
  "২": "2",
  "৩": "3",
  "৪": "4",
  "৫": "5",
  "৬": "6",
  "৭": "7",
  "৮": "8",
  "৯": "9",
};

function normalizeDigits(text: string): string {
  return text.replace(/[০-৯]/g, (d) => BANGLA_DIGITS[d] ?? d);
}

export function parseBudgetBdt(message: string): number | null {
  const clean = normalizeDigits(message.toLowerCase());
  const patterns = [
    /(?:৳|bdt|tk|taka|টাকা)\s*(\d{2,5})/i,
    /(\d{2,5})\s*(?:৳|bdt|tk|taka|টাকা|টাকার)/i,
    /(?:under|below|within|budget|max|around|for)\s*৳?\s*(\d{2,5})/i,
  ];
  for (const regex of patterns) {
    const match = clean.match(regex);
    if (match?.[1]) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value >= 50 && value <= 50_000) {
        return value;
      }
    }
  }
  return null;
}

export function buildSmartRescueBasket(
  catalog: readonly Product[],
  options: {
    budgetBdt: number;
    maxDaysToExpiry?: number | null;
    queryHint?: string;
    foodOnly?: boolean;
  },
): SmartBasketPlan {
  const budget = Math.max(50, Math.min(50_000, Math.round(options.budgetBdt)));
  const pool = sellableCatalog(catalog)
    .map((raw) => ({ raw, card: toCard(raw) }))
    .filter(({ card }) => card.currentPrice > 0 && card.currentPrice <= budget)
    .filter(({ card }) =>
      options.foodOnly ? card.category === "Groceries & Food" : true,
    )
    .filter(({ card }) => {
      if (options.maxDaysToExpiry == null) return true;
      return card.daysRemaining !== null && card.daysRemaining >= 0 && card.daysRemaining <= options.maxDaysToExpiry;
    });

  const hint = (options.queryHint ?? "").trim();

  // Score items by urgency, savings ratio, and optional query relevance.
  const scored = pool
    .map(({ raw, card }) => {
      const hay = `${raw.name} ${raw.nameBn ?? ""} ${raw.description} ${raw.category}`;
      const queryBoost = hint ? scoreSearchMatch(hint, hay) * 35 : 0;
      const foodBoost = card.category === "Groceries & Food" ? 20 : 0;
      const urgencyBoost =
        card.daysRemaining !== null && card.daysRemaining <= 2
          ? 28
          : card.daysRemaining !== null && card.daysRemaining <= 7
            ? 16
            : 4;
      const discountBoost = Math.min(35, card.discountPercentage * 0.6);
      return {
        raw,
        card,
        utility: queryBoost + foodBoost + urgencyBoost + discountBoost,
      };
    })
    .sort((a, b) => {
      if (b.utility !== a.utility) return b.utility - a.utility;
      return a.card.currentPrice - b.card.currentPrice;
    });

  const lines: SmartBasketLine[] = [];
  let remaining = budget;

  // Pass 1: diversify across top distinct products first
  for (const entry of scored) {
    if (lines.length >= 8) break;
    if (entry.card.currentPrice <= remaining && entry.card.remainingStock >= 1) {
      const savingsPerUnit = Math.max(0, entry.card.originalPrice - entry.card.currentPrice);
      lines.push({
        product: entry.card,
        quantity: 1,
        lineTotal: entry.card.currentPrice,
        lineSavings: savingsPerUnit,
      });
      remaining -= entry.card.currentPrice;
    }
  }

  // Pass 2: top up quantities proportionally for larger custom budgets while stock permits
  let toppedUp = true;
  while (toppedUp && remaining > 0) {
    toppedUp = false;
    for (const line of lines) {
      const maxWhole = Math.floor(line.product.remainingStock);
      if (line.quantity < Math.min(5, maxWhole) && line.product.currentPrice <= remaining) {
        line.quantity += 1;
        line.lineTotal += line.product.currentPrice;
        line.lineSavings += Math.max(0, line.product.originalPrice - line.product.currentPrice);
        remaining -= line.product.currentPrice;
        toppedUp = true;
      }
    }
  }

  const totalPrice = lines.reduce((sum, l) => sum + l.lineTotal, 0);
  const totalSavings = lines.reduce((sum, l) => sum + l.lineSavings, 0);
  const totalOriginalPrice = totalPrice + totalSavings;
  const estimatedWasteKg =
    Math.round(
      lines.reduce(
        (sum, l) =>
          sum +
          wasteKgForQuantity(l.quantity, l.product.category, l.product.stockUnit),
        0,
      ) * 100,
    ) / 100;
  const estimatedCo2eKg = Math.round(estimatedWasteKg * FOOD_WASTE_CO2E_PER_KG * 100) / 100;

  return {
    budgetBdt: budget,
    totalPrice,
    totalOriginalPrice,
    totalSavings,
    estimatedWasteKg,
    estimatedCo2eKg,
    lines,
  };
}

function detectIntent(message: string): { intent: RescueChatIntent; budget: number | null } {
  const lower = normalizeDigits(message.toLowerCase().trim());
  const budget = parseBudgetBdt(lower);

  if (
    budget !== null ||
    /\b(basket|bundle|meal plan|grocery list|ঝুড়ি|বাস্কেট|বাজেট)\b/i.test(lower)
  ) {
    return { intent: "basket", budget: budget ?? 400 };
  }
  if (/^(hi|hello|hey|assalamu|salam|হ্যালো|সালাম|হাই)\b/i.test(lower) && lower.length < 28) {
    return { intent: "greeting", budget: null };
  }
  if (/(expir\w*|use[- ]by|best[- ]before|food safety|safe to eat|মেয়াদ|নিরাপদ)/i.test(lower) && /(how|what|work|rule|law|why|difference|policy|কীভাবে|নিয়ম|কী)/i.test(lower)) {
    return { intent: "policy_expiry", budget: null };
  }
  if (/\b(deliver|cod|cash on delivery|pickup|pick up|collect|shipping|courier|ডেলিভারি|পিকআপ|কুরিয়ার)\b/i.test(lower)) {
    return { intent: "policy_delivery", budget: null };
  }
  if (/\b(become a seller|apply to sell|sell surplus|list product|বিক্রেতা|বিক্রি করতে)\b/i.test(lower)) {
    return { intent: "policy_seller", budget: null };
  }
  if (/\b(co2|carbon|climate|waste kg|fao|impact|কার্বন|অপচয়)\b/i.test(lower)) {
    return { intent: "policy_impact", budget: null };
  }
  if (/\b(ending soon|48h|48 hour|expiring soon|going fast|আজই|শীঘ্রই শেষ)\b/i.test(lower)) {
    return { intent: "expiring_soon", budget: null };
  }
  if (/\b(biggest discount|best deal|cheapest|50%|highest discount|সবচেয়ে বেশি ছাড়|সেরা ডিল)\b/i.test(lower)) {
    return { intent: "top_discounts", budget: null };
  }
  return { intent: "product_search", budget: null };
}

function defaultSuggestions(locale: ChatLocale): string[] {
  return locale === "bn"
    ? [
        "৪৮ ঘণ্টার মধ্যে মেয়াদ শেষ হবে এমন ডিল",
        "আজকের সবচেয়ে বেশি ছাড়ের পণ্য",
        "ফ্রি স্টোর পিকআপ বনাম ক্যাশ অন ডেলিভারি",
        "মেয়াদ ও খাদ্য নিরাপত্তা নিয়ম কী?",
      ]
    : [
        "Show deals expiring within 48h",
        "Biggest clearance discounts today",
        "Free store pickup vs Cash on Delivery",
        "How does expiry safety work?",
      ];
}

function rulesProvenance(): RescueChatResponse["provenance"] {
  return {
    source: "rules",
    model: "clearcart-grounded-copilot-v1",
    tokenMode: "zero-token-rules",
    deterministicGuard: true,
  };
}

export async function answerRescueChat(options: {
  message: string;
  catalog: readonly Product[];
  locale?: ChatLocale;
  allowModelNarration?: boolean;
}): Promise<RescueChatResponse> {
  const locale: ChatLocale = options.locale === "bn" ? "bn" : "en";
  const message = options.message.trim().slice(0, 400);
  const suggestions = defaultSuggestions(locale);
  const live = sellableCatalog(options.catalog);
  const { intent, budget } = detectIntent(message);

  if (!message || intent === "greeting") {
    return {
      reply:
        locale === "bn"
          ? "স্বাগতম! আমি Clear Cart AI সহায়ক। বাজেট অনুযায়ী গ্রোসারি বাস্কেট সাজাতে, ৪৮ ঘণ্টার ডিল খুঁজতে বা মেয়াদ ও পিকআপ নিয়ম জানতে আমাকে প্রশ্ন করুন।"
          : "Hi! I'm the Clear Cart Rescue Copilot. I can build a discounted grocery basket under your BDT budget, find deals expiring within 48 hours, or explain our expiry safety and free store pickup.",
      intent: "greeting",
      products: live.slice(0, 3).map(toCard),
      basket: null,
      suggestions,
      provenance: rulesProvenance(),
    };
  }

  if (intent === "policy_expiry") {
    return {
      reply:
        locale === "bn"
          ? "Clear Cart বাংলাদেশ নিরাপদ খাদ্য আইন ২০১৩ (ধারা ২৯) মেনে চলে: কোনো মেয়াদোত্তীর্ণ খাবার বিক্রি করা হয় না। 'Use-by' পণ্যের ক্ষেত্রে ২ দিনের COD ডেলিভারি সময়ের আগে মেয়াদ শেষ হলে অর্ডার ব্লক হয়, তবে সরাসরি স্টোর পিকআপে মেয়াদের দিন পর্যন্ত সংগ্রহ করা যায়।"
          : "Clear Cart enforces deterministic expiry gates aligned with Bangladesh Food Safety Act 2013 (§29): expired food is automatically blocked. 'Use-by' items inside the 2-day COD window cannot be shipped via courier, while 'Best-before' items remain eligible up to their printed date in Asia/Dhaka time.",
      intent,
      products: [],
      basket: null,
      suggestions,
      provenance: rulesProvenance(),
    };
  }

  if (intent === "policy_delivery") {
    return {
      reply:
        locale === "bn"
          ? "আপনি দুটি উপায়ে অর্ডার নিতে পারেন: ১) ফ্রি স্টোর পিকআপ (৳০ ডেলিভারি চার্জ — চেকআউটের পর তাৎক্ষণিক পিকআপ ভেরিফিকেশন কোড পাবেন), অথবা ২) ক্যাশ অন ডেলিভারি (প্রায় ২ দিনে ডেলিভারি, পণ্য হাতে পেয়ে পরিশোধ)।"
          : "You have two fulfillment options at checkout: (1) Free Store Pickup (৳0 fee — get an instant pickup verification code for small baskets so courier fees don't eat your savings), or (2) Cash on Delivery (~2-day delivery, pay when your order arrives).",
      intent,
      products: [],
      basket: null,
      suggestions,
      provenance: rulesProvenance(),
    };
  }

  if (intent === "policy_seller") {
    return {
      reply:
        locale === "bn"
          ? "বিক্রেতা হতে '/seller' পেজে আবেদন করুন। অ্যাডমিন যাচাইয়ের পর আপনি ১-ক্লিক এআই ফটো রিকগনিশন, প্রাইস ফেয়ারনেস কার্ভ, স্মার্ট রেসকিউ ইঞ্জিন এবং অর্ডার ম্যানেজমেন্ট ব্যবহার করতে পারবেন।"
          : "Open '/seller' to submit a shop application. Once approved by an admin, you get 1-Snap AI photo autofill, expiry-curve Price Fairness guidance, the Smart Rescue Engine for at-risk stock, and direct order fulfillment.",
      intent,
      products: [],
      basket: null,
      suggestions,
      provenance: rulesProvenance(),
    };
  }

  if (intent === "policy_impact") {
    return {
      reply:
        locale === "bn"
          ? "আমাদের CO₂e হিসাবটি কেবল নিশ্চিত ও ডেলিভারিকৃত গ্রোসারি অর্ডারের ওপর ভিত্তি করে তৈরি একটি প্রাক্কলন (FAO বৈশ্বিক গড় অনুযায়ী প্রতি কেজি খাবারে ২.৫ কেজি CO₂e)।"
          : "Clear Cart's environmental stats count only confirmed/delivered 'Groceries & Food' orders using FAO's 2.5 kg CO₂e per kg food-wastage estimate (using parsed package weight or kg units). Non-food items count money saved only, never fake CO₂e.",
      intent,
      products: [],
      basket: null,
      suggestions,
      provenance: rulesProvenance(),
    };
  }

  if (intent === "basket") {
    const targetBudget = budget ?? 400;
    const foodOnly = /\b(grocery|groceries|food|meal|breakfast|dinner|lunch|খাবার|গ্রোসারি|বাজার|নাস্তা)\b/i.test(
      message,
    );
    const maxDays = /\b(48h|48 hour|2 day|two day|৪৮)\b/i.test(message)
      ? 2
      : /\b(3 day|three day|৩ দিন)\b/i.test(message)
        ? 3
        : /\b(7 day|week|৭ দিন)\b/i.test(message)
          ? 7
          : null;

    let plan = buildSmartRescueBasket(live, {
      budgetBdt: targetBudget,
      maxDaysToExpiry: maxDays,
      queryHint: message,
      foodOnly,
    });
    // Relax strict window if no items fit the narrow expiry filter
    if (plan.lines.length === 0 && (maxDays !== null || foodOnly)) {
      plan = buildSmartRescueBasket(live, {
        budgetBdt: targetBudget,
        queryHint: message,
      });
    }

    if (plan.lines.length === 0) {
      return {
        reply:
          locale === "bn"
            ? `দুঃখিত, ৳${targetBudget} বাজেটের মধ্যে বর্তমানে কোনো সক্রিয় পণ্য পাওয়া যায়নি। একটু বেশি বাজেট দিয়ে চেষ্টা করুন।`
            : `No active listings currently fit under ৳${targetBudget}. Try a slightly higher budget (for example ৳500) or browse our lowest-priced deals.`,
        intent,
        products: [...live]
          .sort((a, b) => a.currentPrice - b.currentPrice)
          .slice(0, 3)
          .map(toCard),
        basket: null,
        suggestions,
        provenance: rulesProvenance(),
      };
    }

    const itemCount = plan.lines.reduce((s, l) => s + l.quantity, 0);
    const baseReply =
      locale === "bn"
        ? `আপনার ৳${plan.budgetBdt} বাজেটের মধ্যে ${itemCount}টি পণ্যের একটি স্মার্ট রেসকিউ বাস্কেট সাজিয়েছি — মোট খরচ ৳${plan.totalPrice} (সাশ্রয় ৳${plan.totalSavings}${plan.estimatedCo2eKg > 0 ? `, আনুমানিক ${plan.estimatedCo2eKg} kg CO₂e সাশ্রয়` : ""})। নিচের বাটনে ক্লিক করে একসাথে ব্যাগে যোগ করুন!`
        : `Built a ${itemCount}-item Smart Rescue Basket under your ৳${plan.budgetBdt} budget: total ৳${plan.totalPrice} (you save ৳${plan.totalSavings}${plan.estimatedCo2eKg > 0 ? `, ~${plan.estimatedCo2eKg} kg CO₂e est. avoided` : ""}). Tip: choose Free Store Pickup at checkout to keep 100% of your savings!`;

    return {
      reply: baseReply,
      intent,
      products: [],
      basket: plan,
      suggestions,
      provenance: rulesProvenance(),
    };
  }

  if (intent === "expiring_soon") {
    const urgent = live
      .map(toCard)
      .filter((c) => c.daysRemaining !== null && c.daysRemaining >= 0 && c.daysRemaining <= 7)
      .sort((a, b) => (a.daysRemaining ?? 99) - (b.daysRemaining ?? 99))
      .slice(0, 4);
    const fallback = urgent.length > 0 ? urgent : live.slice(0, 4).map(toCard);
    return {
      reply:
        urgent.length > 0
          ? locale === "bn"
            ? `শীঘ্রই মেয়াদ শেষ হবে এমন ${urgent.length}টি যাচাইকৃত ডিল পাওয়া গেছে:`
            : `Found ${urgent.length} verified near-expiry rescue deals ordered by urgency:`
          : locale === "bn"
            ? "বর্তমানে ৪৮ ঘণ্টার মধ্যে মেয়াদ শেষ হওয়ার কোনো পণ্য নেই, তবে নিচের সক্রিয় ডিলগুলো দেখতে পারেন:"
            : "No listings expire inside 48 hours right now—here are our freshest active clearance deals:",
      intent,
      products: fallback,
      basket: null,
      suggestions,
      provenance: rulesProvenance(),
    };
  }

  if (intent === "top_discounts") {
    const top = live
      .map(toCard)
      .sort((a, b) => b.discountPercentage - a.discountPercentage)
      .slice(0, 4);
    return {
      reply:
        locale === "bn"
          ? "আজকের সবচেয়ে বেশি ছাড়ের ডিলগুলো নিচে দেওয়া হলো:"
          : "Here are today's steepest verified clearance discounts:",
      intent,
      products: top,
      basket: null,
      suggestions,
      provenance: rulesProvenance(),
    };
  }

  // Product search intent
  const matched = live
    .map((raw) => {
      const hay = `${raw.name} ${raw.nameBn ?? ""} ${raw.description} ${raw.category} ${raw.brand}`;
      return { card: toCard(raw), score: scoreSearchMatch(message, hay) };
    })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((entry) => entry.card);

  const defaultReply =
    matched.length > 0
      ? locale === "bn"
        ? `"${message}" এর সাথে মিলে যাওয়া ${matched.length}টি সক্রিয় ডিল পাওয়া গেছে:`
        : `Found ${matched.length} live sellable ${matched.length === 1 ? "listing" : "listings"} matching "${message}":`
      : locale === "bn"
        ? `"${message}" এর জন্য সরাসরি কোনো পণ্য পাওয়া যায়নি। নিচে আমাদের জনপ্রিয় কয়েকটি ছাড়ের পণ্য দেখুন:`
        : `No exact live stock matched "${message}" right now, so here are top discounted picks currently in stock:`;

  const shown = matched.length > 0 ? matched : live.slice(0, 3).map(toCard);

  // Ultra-low-token optional model narration ONLY when configured & allowed
  const aiStatus = getAiStatus();
  if (options.allowModelNarration && aiStatus.provider !== "rules" && shown.length > 0) {
    const compactContext = shown
      .map((p) => `${p.name}: ৳${p.currentPrice} (${p.discountPercentage}% off, stock ${p.remainingStock} ${p.stockUnit})`)
      .join("; ");
    const prompt = `You are Clear Cart AI (Bangladesh surplus marketplace). Reply in ${locale === "bn" ? "Bangla" : "English"} in 1-2 short sentences (max 35 words). Mention ONLY items/prices from this live list, never invent products, medical/safety claims, or discounts: [${compactContext}]. User asked: ${JSON.stringify(message)}`;
    const generated = await generateAssistantText(prompt, {
      temperature: 0.2,
      maxOutputTokens: 90,
    });
    const clean = generated?.text?.replace(/```[a-z]*|```/gi, "").trim() ?? "";
    const unsafe = /\b(fda|bsti|certified|guaranteed safe|cure|heal)\b/i.test(clean);
    if (clean.length >= 12 && clean.length <= 280 && !unsafe && generated) {
      return {
        reply: clean,
        intent,
        products: shown,
        basket: null,
        suggestions,
        provenance: {
          source: generated.provider,
          model: aiStatus.textModel ?? generated.provider,
          tokenMode: "grounded-llm",
          deterministicGuard: true,
        },
      };
    }
  }

  return {
    reply: defaultReply,
    intent,
    products: shown,
    basket: null,
    suggestions,
    provenance: rulesProvenance(),
  };
}
