"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useCallback, useEffect, useRef, useState } from "react";
import type { Product, ProductCategory } from "@/data/products";
import type {
  ChatProductCard,
  RescueChatResponse,
  SmartBasketPlan,
} from "@/lib/ai/rescue-assistant";
import { localizedProductName } from "@/lib/i18n";
import { useCart } from "./cart-provider";
import { useLocale } from "./locale-provider";

type ChatTurn = {
  id: string;
  role: "user" | "assistant";
  text: string;
  products?: ChatProductCard[];
  basket?: SmartBasketPlan | null;
  provenance?: RescueChatResponse["provenance"];
};

function cardToCartProduct(card: ChatProductCard): Product {
  return {
    id: card.id,
    name: card.name,
    nameBn: card.nameBn ?? undefined,
    description: card.name,
    category: card.category as ProductCategory,
    currentPrice: card.currentPrice,
    originalPrice: card.originalPrice,
    discountPercentage: card.discountPercentage,
    image: card.image,
    brand: card.sellerName,
    featured: false,
    remainingStock: card.remainingStock,
    stockUnit: card.stockUnit,
    stock_unit: card.stockUnit,
    status: card.remainingStock > 0 ? "active" : "sold-out",
    keywords: [],
    createdAt: new Date().toISOString(),
  };
}

function provenanceBadgeText(prov: RescueChatResponse["provenance"]): string {
  const src =
    prov.source === "nvidia"
      ? "NVIDIA NIM"
      : prov.source === "gemini"
        ? "Gemini"
        : "Zero-Token Rules";
  const cacheLabel = prov.cached ? " · Cache HIT" : "";
  const latency = typeof prov.latencyMs === "number" ? ` · ${prov.latencyMs}ms` : "";
  return `${src}${cacheLabel}${latency} · Safety Guard ✓`;
}

export function AiChatbot() {
  const router = useRouter();
  const { addItem } = useCart();
  const { locale } = useLocale();
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [addingId, setAddingId] = useState<string | null>(null);
  const [addedIds, setAddedIds] = useState<Set<string>>(() => new Set());
  const [basketAdded, setBasketAdded] = useState(false);
  const [customBudget, setCustomBudget] = useState("500");
  const scrollRef = useRef<HTMLDivElement>(null);

  const starterChips =
    locale === "bn"
      ? [
          "৪৮ ঘণ্টার মধ্যে মেয়াদ শেষ হবে এমন ডিল",
          "আজকের সবচেয়ে বেশি ছাড়ের পণ্য",
          "ফ্রি স্টোর পিকআপ বনাম COD",
          "মেয়াদ ও খাদ্য নিরাপত্তা নিয়ম কী?",
        ]
      : [
          "Deals expiring within 48h",
          "Biggest clearance discounts today",
          "Free store pickup vs COD",
          "How does expiry safety work?",
        ];

  const [turns, setTurns] = useState<ChatTurn[]>(() => [
    {
      id: "welcome",
      role: "assistant",
      text:
        "Hi! I'm Clear Cart Rescue AI. Ask me to build a grocery basket under any BDT budget, find deals expiring soon, or check our food-safety & free pickup options.",
      provenance: {
        source: "rules",
        model: "clearcart-grounded-copilot-v1",
        tokenMode: "zero-token-rules",
        deterministicGuard: true,
      },
    },
  ]);

  const [suggestions, setSuggestions] = useState<string[]>(starterChips);

  useEffect(() => {
    setSuggestions(starterChips);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [locale]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [turns, open, loading]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || loading) return;
      setInput("");
      setBasketAdded(false);

      const userTurn: ChatTurn = {
        id: `u-${Date.now()}`,
        role: "user",
        text: trimmed,
      };
      setTurns((prev) => [...prev, userTurn]);
      setLoading(true);

      try {
        const res = await fetch("/api/ai/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: trimmed, locale }),
        });
        const body = (await res.json().catch(() => null)) as
          | (RescueChatResponse & { error?: string })
          | null;

        if (!res.ok || !body || body.error) {
          throw new Error(body?.error || "Unable to reach Clear Cart AI");
        }

        setTurns((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: "assistant",
            text: body.reply,
            products: body.products,
            basket: body.basket,
            provenance: body.provenance,
          },
        ]);
        if (Array.isArray(body.suggestions) && body.suggestions.length > 0) {
          setSuggestions(body.suggestions);
        }
      } catch (err) {
        setTurns((prev) => [
          ...prev,
          {
            id: `err-${Date.now()}`,
            role: "assistant",
            text:
              err instanceof Error
                ? err.message
                : "Something went wrong. Please try again in a moment.",
          },
        ]);
      } finally {
        setLoading(false);
      }
    },
    [loading, locale],
  );

  useEffect(() => {
    function handleOpenEvent(event: Event) {
      const custom = event as CustomEvent<{ prompt?: string; budgetBdt?: number }>;
      setOpen(true);
      if (typeof custom.detail?.budgetBdt === "number" && Number.isFinite(custom.detail.budgetBdt)) {
        setCustomBudget(String(Math.max(50, Math.min(50_000, Math.round(custom.detail.budgetBdt)))));
      }
      if (custom.detail?.prompt) {
        void sendMessage(custom.detail.prompt);
      }
    }
    window.addEventListener("clearcart:open-copilot", handleOpenEvent);
    return () => window.removeEventListener("clearcart:open-copilot", handleOpenEvent);
  }, [sendMessage]);

  function onBuildCustomBasket(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const amount = Math.max(50, Math.min(50_000, Math.round(Number(customBudget) || 500)));
    setCustomBudget(String(amount));
    const prompt =
      locale === "bn"
        ? `৳${amount} বাজেটে গ্রোসারি বাস্কেট সাজিয়ে দাও`
        : `Build a ৳${amount} grocery rescue basket`;
    void sendMessage(prompt);
  }

  function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(input);
  }

  async function handleQuickAdd(card: ChatProductCard, qty = 1) {
    setAddingId(card.id);
    const result = await addItem(cardToCartProduct(card), qty);
    setAddingId(null);
    if (result.ok) {
      setAddedIds((prev) => new Set(prev).add(card.id));
    } else if (result.unauthorized) {
      setOpen(false);
      const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
      router.push(`/login?next=${next}`);
    }
  }

  async function handleAddWholeBasket(plan: SmartBasketPlan) {
    setAddingId("basket");
    for (const line of plan.lines) {
      const result = await addItem(cardToCartProduct(line.product), line.quantity);
      if (!result.ok && result.unauthorized) {
        setAddingId(null);
        setOpen(false);
        const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
        router.push(`/login?next=${next}`);
        return;
      }
    }
    setAddingId(null);
    setBasketAdded(true);
  }

  return (
    <div className="cc-chatbot-root" aria-live="polite">
      {open && (
        <section
          className="cc-chatbot-panel"
          role="dialog"
          aria-label="Clear Cart Rescue AI Assistant"
        >
          <header className="cc-chatbot-header">
            <div className="cc-chatbot-title-wrap">
              <span className="cc-chatbot-dot" aria-hidden="true" />
              <div>
                <strong>{locale === "bn" ? "Clear Cart এআই সহায়ক" : "Clear Cart Rescue AI"}</strong>
                <small>
                  {locale === "bn"
                    ? "লাইভ ক্যাটালগ ও বাজেট বাস্কেট কোপাইলট"
                    : "Grounded Catalog & Smart Basket Copilot"}
                </small>
              </div>
            </div>
            <button
              type="button"
              className="cc-chatbot-close"
              onClick={() => setOpen(false)}
              aria-label="Close AI assistant"
            >
              ✕
            </button>
          </header>

          <div className="cc-chatbot-messages" ref={scrollRef}>
            {turns.map((turn) => (
              <div
                key={turn.id}
                className={
                  turn.role === "user"
                    ? "cc-chat-turn cc-chat-user"
                    : "cc-chat-turn cc-chat-assistant"
                }
              >
                <div className="cc-chat-bubble">
                  <p>{turn.text}</p>

                  {turn.basket && turn.basket.lines.length > 0 && (
                    <div className="cc-chat-basket">
                      <div className="cc-chat-basket-head">
                        <strong>
                          🧺 {locale === "bn" ? "স্মার্ট রেসকিউ বাস্কেট" : "Smart Rescue Basket"}
                        </strong>
                        <span>
                          ৳{turn.basket.totalPrice} ·{" "}
                          <em>Save ৳{turn.basket.totalSavings}</em>
                        </span>
                      </div>
                      <ul className="cc-chat-basket-list">
                        {turn.basket.lines.map((line) => (
                          <li key={line.product.id}>
                            <Link
                              href={`/product/${line.product.id}`}
                              onClick={() => setOpen(false)}
                            >
                              {localizedProductName(line.product, locale)} × {line.quantity}
                            </Link>
                            <b>৳{line.lineTotal}</b>
                          </li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        className="cc-chat-basket-btn"
                        disabled={addingId === "basket"}
                        onClick={() => void handleAddWholeBasket(turn.basket!)}
                      >
                        {basketAdded
                          ? locale === "bn"
                            ? "✓ সম্পূর্ণ বাস্কেট ব্যাগে যোগ হয়েছে"
                            : "✓ Entire basket added to cart"
                          : addingId === "basket"
                            ? "Adding basket…"
                            : locale === "bn"
                              ? "সবগুলো ব্যাগে যোগ করুন"
                              : "Add entire basket to cart"}
                      </button>
                    </div>
                  )}

                  {turn.products && turn.products.length > 0 && (
                    <div className="cc-chat-cards">
                      {turn.products.map((card) => {
                        const isAdded = addedIds.has(card.id);
                        return (
                          <div key={card.id} className="cc-chat-product-card">
                            <div className="cc-chat-product-meta">
                              <Link
                                href={`/product/${card.id}`}
                                onClick={() => setOpen(false)}
                                className="cc-chat-product-title"
                              >
                                {localizedProductName(card, locale)}
                              </Link>
                              <small>
                                <strong>৳{card.currentPrice}</strong>
                                {card.discountPercentage > 0
                                  ? ` · ${card.discountPercentage}% off`
                                  : ""}
                                {card.daysRemaining !== null
                                  ? ` · ${card.daysRemaining}d left`
                                  : ""}
                              </small>
                            </div>
                            <button
                              type="button"
                              className="cc-chat-mini-add"
                              disabled={addingId === card.id}
                              onClick={() => void handleQuickAdd(card)}
                            >
                              {isAdded ? "✓" : "+ Bag"}
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {turn.provenance && (
                    <span className="cc-chat-provenance">
                      {provenanceBadgeText(turn.provenance)}
                    </span>
                  )}
                </div>
              </div>
            ))}

            {loading && (
              <div className="cc-chat-turn cc-chat-assistant">
                <div className="cc-chat-bubble cc-chat-typing">
                  <span>Checking live catalog & safety gates…</span>
                </div>
              </div>
            )}
          </div>

          <form
            className="cc-chatbot-budget-bar"
            onSubmit={onBuildCustomBasket}
            aria-label="Build custom BDT grocery rescue basket"
          >
            <span className="cc-budget-label">
              🧺 {locale === "bn" ? "কাস্টম বাজেট:" : "Basket budget:"}
            </span>
            <div className="cc-budget-controls">
              <label className="cc-budget-input">
                <span aria-hidden="true">৳</span>
                <input
                  type="number"
                  inputMode="numeric"
                  min={50}
                  max={50000}
                  step={10}
                  value={customBudget}
                  onChange={(event) => setCustomBudget(event.target.value)}
                  aria-label="Custom basket budget in BDT"
                />
              </label>
              {[250, 500, 1000].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  className={
                    Number(customBudget) === preset
                      ? "cc-budget-preset active"
                      : "cc-budget-preset"
                  }
                  disabled={loading}
                  onClick={() => {
                    setCustomBudget(String(preset));
                    void sendMessage(
                      locale === "bn"
                        ? `৳${preset} বাজেটে গ্রোসারি বাস্কেট সাজিয়ে দাও`
                        : `Build a ৳${preset} grocery rescue basket`,
                    );
                  }}
                >
                  ৳{preset}
                </button>
              ))}
              <button
                type="submit"
                className="cc-budget-build-btn"
                disabled={loading}
              >
                {locale === "bn" ? "বাস্কেট গড়ুন" : "Build"}
              </button>
            </div>
          </form>

          <div className="cc-chatbot-chips" aria-label="Suggested prompts">
            {suggestions.slice(0, 3).map((chip) => (
              <button
                key={chip}
                type="button"
                className="cc-chatbot-chip"
                disabled={loading}
                onClick={() => void sendMessage(chip)}
              >
                {chip}
              </button>
            ))}
          </div>

          <form className="cc-chatbot-form" onSubmit={onSubmit}>
            <input
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                locale === "bn"
                  ? "যেমন: ৳৬৫০ বাজেটে গ্রোসারি দাও…"
                  : "Ask for deals, any custom ৳ basket, or safety rules…"
              }
              aria-label="Ask Clear Cart AI"
              maxLength={400}
            />
            <button type="submit" disabled={loading || !input.trim()}>
              {locale === "bn" ? "পাঠান" : "Send"}
            </button>
          </form>
        </section>
      )}

      <button
        type="button"
        className={open ? "cc-chatbot-fab open" : "cc-chatbot-fab"}
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={open ? "Close Clear Cart AI chat" : "Open Clear Cart AI chat"}
      >
        <span className="cc-chatbot-fab-icon" aria-hidden="true">
          {open ? "✕" : "✦"}
        </span>
        <span className="cc-chatbot-fab-label">
          {locale === "bn" ? "এআই সহায়ক" : "Rescue AI"}
        </span>
      </button>
    </div>
  );
}
