"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PriceFairnessPanel } from "@/components/price-fairness-panel";
import { marketplaceCategories } from "@/data/categories";
import type { ListingAssistResult } from "@/lib/ai/listing-assist";
import type { PriceFairnessResult } from "@/lib/ai/price-fairness";
import { getDemoCatalog } from "@/lib/demo-catalog";
import { computeSuggestedPrice } from "@/lib/pricing";
import {
  isAllowedProductImage,
  PRODUCT_IMAGES_BUCKET,
  resolveProductImageUrl,
} from "@/lib/product-image";
import {
  assessSellerInventory,
  assessSellerProductRisk,
  urgencyLabel,
} from "@/lib/seller-risk";
import {
  formatStockAmount,
  isValidStockQuantity,
  normalizeStockUnit,
  type StockUnit,
} from "@/lib/stock-unit";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

type SellerProduct = {
  id: string;
  name: string;
  description: string;
  category: string;
  original_price: number;
  discounted_price: number;
  stock: number;
  stock_unit?: StockUnit | null;
  image_url: string;
  expiry_date?: string | null;
  demand_level?: "low" | "medium" | "high" | null;
  price_floor?: number | null;
};

export function SellerWorkspace({
  isSeller,
  initialProducts = [],
}: {
  isSeller: boolean;
  initialProducts?: SellerProduct[];
}) {
  const router = useRouter();
  const imageInputRef = useRef<HTMLInputElement>(null);
  const [sellerEnabled, setSellerEnabled] = useState(isSeller);
  const [products, setProducts] = useState<SellerProduct[]>(initialProducts);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isActivating, setIsActivating] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isAssisting, setIsAssisting] = useState(false);
  const [listingAssist, setListingAssist] = useState<ListingAssistResult | null>(null);
  const [fairness, setFairness] = useState<PriceFairnessResult | null>(null);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState("");
  const [form, setForm] = useState({
    name: "",
    description: "",
    category: "",
    original_price: "",
    discounted_price: "",
    stock: "",
    stock_unit: "piece" as StockUnit,
    image_url: "",
    expiry_date: "",
    demand_level: "medium",
    price_floor: "",
  });

  async function loadProducts() {
    try {
      const response = await fetch("/api/seller/products");
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Unable to load seller products");
      }
      const data = await response.json() as SellerProduct[];
      setProducts(data);
    } catch (caughtError) {
      console.error("Seller products load error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to load seller products");
    }
  }

  async function becomeSeller() {
    setError("");
    setIsActivating(true);
    try {
      const response = await fetch("/api/seller/profile", { method: "PATCH" });
      if (!response.ok) {
        const body = await response.json().catch(() => null);
        throw new Error(body?.error || "Unable to become a seller");
      }
      setSellerEnabled(true);
      await loadProducts();
      router.refresh();
    } catch (caughtError) {
      console.error("Become seller error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to become a seller");
    } finally {
      setIsActivating(false);
    }
  }

  function updateField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function generateListingWithAi() {
    setError("");
    if (!form.name.trim()) {
      setError("Enter a product name first, then generate with AI.");
      return;
    }
    setIsAssisting(true);
    try {
      const response = await fetch("/api/ai/listing-assist", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          category: form.category.trim(),
          description: form.description.trim(),
          original_price: form.original_price,
          stock: form.stock,
          stock_unit: form.stock_unit,
          expiry_date: form.expiry_date,
          demand_level: form.demand_level,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || "Unable to generate listing help");
      }
      const assist = body as ListingAssistResult;
      setListingAssist(assist);
      setForm((current) => ({
        ...current,
        description: assist.description,
        category: assist.suggested_category || current.category,
        demand_level: assist.demand_level,
      }));
      setSuccess(
        assist.source === "gemini"
          ? "AI listing draft filled with Gemini."
          : "AI listing draft filled (local pricing/listing engine).",
      );
    } catch (caughtError) {
      console.error("Listing assist error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to generate listing help");
    } finally {
      setIsAssisting(false);
    }
  }

  useEffect(() => {
    const originalPrice = Number(form.original_price);
    const discountedPrice = Number(form.discounted_price);
    if (
      !Number.isFinite(originalPrice)
      || originalPrice <= 0
      || !Number.isFinite(discountedPrice)
      || discountedPrice < 0
      || !form.expiry_date
    ) {
      setFairness(null);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch("/api/ai/price-fairness", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: form.name.trim() || "Draft product",
            category: form.category.trim(),
            original_price: originalPrice,
            discounted_price: discountedPrice,
            expiry_date: form.expiry_date,
            demand_level: form.demand_level,
            stock: form.stock,
            price_floor: form.price_floor.trim() === "" ? 0 : Number(form.price_floor),
          }),
        });
        if (!response.ok) return;
        const body = await response.json() as PriceFairnessResult;
        setFairness(body);
      } catch (caughtError) {
        console.warn("Price fairness check skipped:", caughtError);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [
    form.name,
    form.category,
    form.original_price,
    form.discounted_price,
    form.expiry_date,
    form.demand_level,
    form.stock,
    form.price_floor,
  ]);

  function clearImageSelection() {
    setImageFile(null);
    setImagePreview((current) => {
      if (current.startsWith("blob:")) {
        URL.revokeObjectURL(current);
      }
      return "";
    });
    if (imageInputRef.current) {
      imageInputRef.current.value = "";
    }
  }

  function onImageFileChange(file: File | null) {
    if (!file) {
      clearImageSelection();
      return;
    }
    const check = isAllowedProductImage(file);
    if (!check.ok) {
      setError(check.error);
      clearImageSelection();
      return;
    }
    setError("");
    setImagePreview((current) => {
      if (current.startsWith("blob:")) {
        URL.revokeObjectURL(current);
      }
      return URL.createObjectURL(file);
    });
    setImageFile(file);
  }

  async function uploadProductImage(file: File): Promise<string> {
    const supabase = createSupabaseBrowserClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) {
      throw new Error("Please log in again to upload an image.");
    }

    const extension = file.name.split(".").pop()?.toLowerCase() || "jpg";
    const path = `${user.id}/${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${extension}`;
    const { error: uploadError } = await supabase.storage
      .from(PRODUCT_IMAGES_BUCKET)
      .upload(path, file, {
        cacheControl: "3600",
        upsert: false,
        contentType: file.type,
      });

    if (uploadError) {
      throw new Error(
        uploadError.message.includes("Bucket not found")
          || uploadError.message.toLowerCase().includes("not found")
          ? "Image storage is not set up yet. Run migrations/005_seller_product_fixes.sql in Supabase, or paste an image URL below."
          : `Image upload failed: ${uploadError.message}`,
      );
    }

    const { data } = supabase.storage.from(PRODUCT_IMAGES_BUCKET).getPublicUrl(path);
    if (!data.publicUrl) {
      throw new Error("Image uploaded but public URL was not returned.");
    }
    return data.publicUrl;
  }

  async function createProduct(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setIsSubmitting(true);
    try {
      const originalPrice = Number(form.original_price);
      const discountedPrice = Number(form.discounted_price);
      const stockValue = Number(form.stock);
      const stockUnit = normalizeStockUnit(form.stock_unit);
      const priceFloor = form.price_floor.trim() === "" ? 0 : Number(form.price_floor);

      if (!form.name.trim()) throw new Error("Product name is required.");
      if (!form.description.trim()) throw new Error("Description is required.");
      if (!form.category.trim()) throw new Error("Category is required.");
      if (!form.expiry_date) throw new Error("Expiry date is required.");
      if (!Number.isFinite(originalPrice) || originalPrice <= 0) {
        throw new Error("Original price must be a number greater than 0.");
      }
      if (!Number.isFinite(discountedPrice) || discountedPrice < 0) {
        throw new Error("Discounted price must be a valid number.");
      }
      if (discountedPrice > originalPrice) {
        throw new Error("Discounted price cannot be higher than the original price.");
      }
      if (!Number.isFinite(priceFloor) || priceFloor < 0) {
        throw new Error("Price floor must be 0 or higher. Leave blank to use 0.");
      }
      if (priceFloor > originalPrice) {
        throw new Error("Price floor cannot be higher than the original price.");
      }
      if (!isValidStockQuantity(stockValue, stockUnit)) {
        throw new Error(
          stockUnit === "kg"
            ? "Stock in kg must be 0 or higher (up to 2 decimal places)."
            : "Stock in pieces must be a whole number (0 or higher).",
        );
      }

      let imageUrl = form.image_url.trim();
      if (imageFile) {
        imageUrl = await uploadProductImage(imageFile);
      }
      imageUrl = resolveProductImageUrl(imageUrl);

      const response = await fetch("/api/seller/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          description: form.description.trim(),
          category: form.category.trim(),
          image_url: imageUrl,
          expiry_date: form.expiry_date,
          demand_level: form.demand_level,
          original_price: originalPrice,
          discounted_price: discountedPrice,
          stock: stockValue,
          stock_unit: stockUnit,
          price_floor: priceFloor,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || `Unable to create product (HTTP ${response.status})`);
      }
      setForm({
        name: "",
        description: "",
        category: "",
        original_price: "",
        discounted_price: "",
        stock: "",
        stock_unit: "piece",
        image_url: "",
        expiry_date: "",
        demand_level: "medium",
        price_floor: "",
      });
      clearImageSelection();
      setListingAssist(null);
      setFairness(null);
      setSuccess("Product added successfully.");
      await loadProducts();
      router.refresh();
    } catch (caughtError) {
      console.error("Seller product create error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to create product");
    } finally {
      setIsSubmitting(false);
    }
  }

  const inventoryRisk = useMemo(() => assessSellerInventory(products), [products]);
  const assessmentById = useMemo(() => {
    const map = new Map(inventoryRisk.assessments.map((item) => [item.productId, item]));
    return map;
  }, [inventoryRisk.assessments]);

  const demoRiskPreview = useMemo(() => {
    if (products.length > 0) return null;
    const demoItems = getDemoCatalog()
      .filter((product) => product.expiryDate)
      .slice(0, 3)
      .map((product) => ({
        id: product.id,
        name: product.name,
        original_price: product.originalPrice,
        discounted_price: product.currentPrice,
        stock: product.remainingStock,
        expiry_date: product.expiry_date ?? product.expiryDate ?? null,
        demand_level: product.demand_level ?? "medium",
        price_floor: product.price_floor ?? 0,
      }));
    return assessSellerInventory(demoItems);
  }, [products.length]);

  const totalProducts = products.length;
  const totalStock = products.reduce((sum, product) => sum + Number(product.stock || 0), 0);
  const potentialRevenue = products.reduce(
    (sum, product) => sum + Number(product.discounted_price || 0) * Number(product.stock || 0),
    0,
  );

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat("en-BD", {
      style: "currency",
      currency: "BDT",
      maximumFractionDigits: 0,
    }).format(value);

  const showSuggestedPrice =
    form.original_price !== ""
    && form.expiry_date !== ""
    && form.stock !== "";
  const draftPriceFloor = form.price_floor.trim() === "" ? 0 : Number(form.price_floor);
  const suggestedPricing = showSuggestedPrice
    ? computeSuggestedPrice({
        original_price: Number(form.original_price),
        expiry_date: form.expiry_date,
        demand_level: form.demand_level,
        stock: Number(form.stock),
        price_floor: Number.isFinite(draftPriceFloor) ? draftPriceFloor : 0,
      })
    : null;
  const draftRisk = showSuggestedPrice
    ? assessSellerProductRisk({
        id: "draft",
        name: form.name || "New product",
        original_price: Number(form.original_price),
        stock: Number(form.stock),
        expiry_date: form.expiry_date,
        demand_level: form.demand_level as "low" | "medium" | "high",
        price_floor: Number.isFinite(draftPriceFloor) ? draftPriceFloor : 0,
      })
    : null;

  return (
    <section className="container page-section">
      <div className="page-intro">
        <p className="eyebrow">Seller workspace</p>
        <h1>{sellerEnabled ? "Manage your products" : "Start selling"}</h1>
        {sellerEnabled && (
          <p>See which stock is at risk of going unsold before expiry — then adjust price early.</p>
        )}
      </div>

      {error && <p className="auth-error seller-error" role="alert">{error}</p>}
      {success && <p className="cart-confirmation seller-success" role="status">{success}</p>}

      {!sellerEnabled ? (
        <div className="empty-state">
          <strong>Become a seller to publish products</strong>
          <span>You can activate seller mode for this account.</span>
          <button className="button button-primary" type="button" onClick={becomeSeller} disabled={isActivating}>
            {isActivating ? "Activating..." : "Become a seller"}
          </button>
        </div>
      ) : (
        <>
          <div className="stats-grid seller-stats" aria-label="Seller dashboard summary">
            <div className="stat-card"><span>Total products listed</span><strong>{totalProducts}</strong></div>
            <div className="stat-card"><span>Total stock remaining</span><strong>{totalStock}</strong></div>
            <div className="stat-card"><span>Potential revenue</span><strong>{formatCurrency(potentialRevenue)}</strong></div>
            <div className={`stat-card ${inventoryRisk.atRiskCount > 0 ? "stat-card-alert" : ""}`}>
              <span>At-risk SKUs</span>
              <strong>{inventoryRisk.atRiskCount}</strong>
              <small>{inventoryRisk.criticalCount} critical · {inventoryRisk.highCount} high</small>
            </div>
          </div>

          {(inventoryRisk.atRisk.length > 0 || demoRiskPreview) && (
            <div className="seller-risk-panel" aria-label="Unsold stock risk alerts">
              <div className="seller-risk-panel-head">
                <div>
                  <p className="eyebrow">Risk alerts</p>
                  <h2>
                    {products.length > 0
                      ? "Stock likely to go unsold"
                      : "Demo preview — how risk alerts look"}
                  </h2>
                  <p>
                    {products.length > 0
                      ? "Prioritized by expiry urgency, stock pressure, and demand."
                      : "Add a near-expiry product above to track your own inventory. Sample alerts below use the demo catalogue."}
                  </p>
                </div>
              </div>
              <ul className="seller-risk-list">
                {(products.length > 0 ? inventoryRisk.atRisk : demoRiskPreview!.atRisk).map((item) => (
                  <li key={item.productId} className={`seller-risk-item tone-${item.blocked ? "critical" : item.urgencyLevel}`}>
                    <div>
                      <strong>{item.productName}</strong>
                      <span>
                        {item.countdownLabel ?? "No expiry set"}
                        {" · "}
                        Risk score {item.riskScore}
                      </span>
                    </div>
                    <span className={`seller-risk-badge tone-${item.blocked ? "critical" : item.urgencyLevel}`}>
                      {urgencyLabel(item.blocked ? "blocked" : item.urgencyLevel)}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <h2 className="seller-form-heading">Add a product</h2>
          <aside className="seller-guide" aria-label="Pricing guide">
            <strong>AI on this form</strong>
            <p>
              Use <em>Generate with AI</em> to draft the listing description, category, and demand signal.
              Price fairness checks your discount against the expiry-aware AI pricing curve.
            </p>
            <strong>How suggested price works</strong>
            <p>
              LastCall starts from your original price, then applies a discount from days left until expiry
              (about 10% when more than 7 days, 25% for 3–7 days, 40% for 0–2 days). High stock can add more discount;
              low demand adds more, high demand reduces it. The result is clamped so it never goes below your price floor.
            </p>
            <strong>What is price floor?</strong>
            <p>
              Your minimum selling price — the lowest amount you will accept. Example: original ৳500 with floor ৳300
              means suggestions can discount toward ৳300, but never below it. Leave blank to use ৳0 (no minimum).
            </p>
          </aside>
          <form className="seller-form" onSubmit={createProduct} noValidate>
            <label>Name<input value={form.name} onChange={(event) => updateField("name", event.target.value)} placeholder="Product name" /></label>
            <div className="seller-ai-actions">
              <button
                className="button button-secondary"
                type="button"
                onClick={generateListingWithAi}
                disabled={isAssisting || isSubmitting}
              >
                {isAssisting ? "Generating with AI..." : "Generate with AI"}
              </button>
              <small className="field-hint">
                Fills description, category, and demand from the product name and expiry details.
              </small>
            </div>
            <label>Description<textarea value={form.description} onChange={(event) => updateField("description", event.target.value)} placeholder="Short product description" /></label>
            {listingAssist && (
              <div className="seller-ai-panel" aria-live="polite">
                <strong>
                  AI listing check
                  <span className="seller-ai-source">
                    {listingAssist.source === "gemini" ? "Gemini" : "Local AI engine"}
                  </span>
                </strong>
                {listingAssist.quality_flags.length > 0 ? (
                  <ul>
                    {listingAssist.quality_flags.map((flag) => <li key={flag}>{flag}</li>)}
                  </ul>
                ) : (
                  <p>Listing looks solid — ready to publish.</p>
                )}
                <ul className="seller-ai-tips">
                  {listingAssist.listing_tips.map((tip) => <li key={tip}>{tip}</li>)}
                </ul>
              </div>
            )}
            <label>
              Category
              <input
                type="text"
                list="seller-category-options"
                value={form.category}
                onChange={(event) => updateField("category", event.target.value)}
                placeholder="Start typing a category"
              />
              <datalist id="seller-category-options">
                {marketplaceCategories
                  .filter((category) => category.slug !== "all")
                  .map((category) => (
                    <option key={category.slug} value={category.name}>{category.name}</option>
                  ))}
              </datalist>
            </label>
            <label>Original price (BDT)<input type="number" min="1" step="0.01" value={form.original_price} onChange={(event) => updateField("original_price", event.target.value)} placeholder="e.g. 500" /></label>
            <label>Discounted price (BDT)<input type="number" min="0" step="0.01" value={form.discounted_price} onChange={(event) => updateField("discounted_price", event.target.value)} placeholder="e.g. 350" /></label>
            {suggestedPricing && (
              <div className="pricing-suggestion" aria-live="polite">
                {suggestedPricing.blocked ? (
                  <>
                    <strong>Pricing blocked</strong>
                    <span>{suggestedPricing.blockedReason}</span>
                  </>
                ) : (
                  <>
                    <strong>Suggested price: {formatCurrency(suggestedPricing.suggestedPrice)}</strong>
                    <small className="pricing-estimate-label">Estimate — not a guarantee</small>
                    <span>{suggestedPricing.discountPercent}% discount</span>
                    {draftRisk && (
                      <span className={`seller-risk-badge tone-${draftRisk.urgencyLevel}`}>
                        {urgencyLabel(draftRisk.urgencyLevel)} · score {draftRisk.riskScore}
                      </span>
                    )}
                    {suggestedPricing.reasons.map((reason) => <span key={reason}>{reason}</span>)}
                    <button
                      className="button button-secondary"
                      type="button"
                      onClick={() => updateField("discounted_price", String(suggestedPricing.suggestedPrice))}
                    >
                      Use suggested price
                    </button>
                  </>
                )}
              </div>
            )}
            {fairness && (
              <PriceFairnessPanel
                fairness={fairness}
                formatCurrency={formatCurrency}
                onUseSuggested={(price) => updateField("discounted_price", String(price))}
              />
            )}
            <label className="seller-stock-field">
              Stock
              <div className="seller-stock-controls">
                <input
                  type="number"
                  min="0"
                  step={form.stock_unit === "kg" ? "0.01" : "1"}
                  value={form.stock}
                  onChange={(event) => updateField("stock", event.target.value)}
                  placeholder={form.stock_unit === "kg" ? "e.g. 2.5" : "e.g. 12"}
                />
                <select
                  aria-label="Stock unit"
                  value={form.stock_unit}
                  onChange={(event) => updateField("stock_unit", event.target.value)}
                >
                  <option value="piece">Pieces</option>
                  <option value="kg">Kg</option>
                </select>
              </div>
            </label>
            <label>Expiry date<input type="date" value={form.expiry_date} onChange={(event) => updateField("expiry_date", event.target.value)} /></label>
            <label>
              Demand level
              <select value={form.demand_level} onChange={(event) => updateField("demand_level", event.target.value)}>
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
              </select>
            </label>
            <label className="seller-price-floor-field">
              Price floor (optional)
              <input
                type="number"
                min="0"
                step="0.01"
                value={form.price_floor}
                onChange={(event) => updateField("price_floor", event.target.value)}
                placeholder="e.g. 300 — leave blank for 0"
              />
              <small className="field-hint">
                Minimum price you will accept. Suggested discounts will not go below this. Leave empty if you have no minimum.
              </small>
            </label>
            <div className="seller-image-field">
              <label>
                Product photo
                <input
                  ref={imageInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  onChange={(event) => onImageFileChange(event.target.files?.[0] ?? null)}
                />
              </label>
              {imagePreview && (
                <div className="seller-image-preview">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={imagePreview} alt="Selected product preview" />
                  <button className="button button-secondary" type="button" onClick={clearImageSelection}>
                    Remove photo
                  </button>
                </div>
              )}
              <label>
                Or paste image URL (optional)
                <input
                  type="url"
                  value={form.image_url}
                  onChange={(event) => updateField("image_url", event.target.value)}
                  placeholder="https://..."
                  disabled={Boolean(imageFile)}
                />
              </label>
              <small className="field-hint">
                Upload a real product photo from your phone/computer (JPG/PNG/WEBP, max 5 MB).
                If you skip both, a default marketplace image is used.
              </small>
            </div>
            <button className="button button-primary seller-submit" type="submit" disabled={isSubmitting}>
              {isSubmitting ? "Adding..." : "Add product"}
            </button>
          </form>

          <div className="seller-products">
            <h2>Your products</h2>
            {products.length === 0 ? (
              <div className="empty-state"><strong>No products yet</strong><span>Add your first product above.</span></div>
            ) : (
              products.map((product) => {
                const risk = assessmentById.get(product.id);
                const tone = risk?.blocked ? "critical" : risk?.urgencyLevel ?? "low";
                return (
                  <article className="seller-product-row" key={product.id}>
                    {product.image_url ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={product.image_url} alt={product.name} />
                    ) : (
                      <div className="seller-product-placeholder" aria-hidden="true">No image</div>
                    )}
                    <div className="seller-product-info">
                      <strong>{product.name}</strong>
                      <span>{product.category}</span>
                      {risk && (
                        <span className={`seller-risk-badge tone-${tone}`}>
                          {urgencyLabel(risk.blocked ? "blocked" : risk.urgencyLevel)}
                          {risk.countdownLabel ? ` · ${risk.countdownLabel}` : ""}
                        </span>
                      )}
                    </div>
                    <div className="seller-product-pricing">
                      <span className="seller-original-price">{formatCurrency(Number(product.original_price))}</span>
                      <strong>{formatCurrency(Number(product.discounted_price))}</strong>
                    </div>
                    <div className="seller-product-stock">
                      <span>Stock</span>
                      <strong>
                        {formatStockAmount(
                          Number(product.stock),
                          normalizeStockUnit(product.stock_unit),
                        )}
                      </strong>
                      {risk && <small>Risk {risk.riskScore}</small>}
                    </div>
                  </article>
                );
              })
            )}
          </div>
        </>
      )}
    </section>
  );
}
