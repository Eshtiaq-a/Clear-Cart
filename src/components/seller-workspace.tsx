"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { PriceFairnessPanel } from "@/components/price-fairness-panel";
import { SellerAnalyticsPanel } from "@/components/seller-analytics";
import { SellerBulkImportPanel } from "@/components/seller-bulk-import";
import { SellerOrdersPanel, type SellerOrdersPayload } from "@/components/seller-orders-panel";
import { ProductAnalyticsModal } from "@/components/product-analytics-modal";
import { SmartRescueEngine } from "@/components/smart-rescue-engine";
import { marketplaceCategories } from "@/data/categories";
import type { ListingAssistResult } from "@/lib/ai/listing-assist";
import type { PriceFairnessResult } from "@/lib/ai/price-fairness";
import type { ProductRecognitionResult } from "@/lib/ai/product-recognition";
import { getCategoryExpiryPolicy } from "@/lib/expiry-transparency";
import { decideExpiryRequirement } from "@/lib/food-signals";
import { assessListingQuality } from "@/lib/listing-quality";
import { computeSuggestedPrice } from "@/lib/pricing";
import {
  isAllowedProductImage,
  PRODUCT_IMAGES_BUCKET,
  resolveProductImageUrl,
} from "@/lib/product-image";
import {
  assessSellerInventory,
  urgencyLabel,
} from "@/lib/seller-risk";
import { computeRestockedAmount } from "@/lib/seller-restock";
import {
  formatStockAmount,
  isValidStockQuantity,
  normalizeStockUnit,
  type StockUnit,
} from "@/lib/stock-unit";
import { applyFairnessResult, beginFairnessRequest, type FairnessView } from "@/lib/seller-fairness-state";
import { prefetchInstantJson, readInstantCache, writeInstantCache } from "@/lib/instant-cache";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

function modelSourceLabel(source: string, vision = false): string {
  if (source === "nvidia") return vision ? "NVIDIA NIM vision" : "NVIDIA NIM";
  if (source === "gemini") return vision ? "Gemini vision" : "Gemini";
  return vision ? "Rules fallback" : "Local rules";
}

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
  date_type?: "best_before" | "use_by" | null;
  storage_instructions?: string | null;
  product_condition?: string | null;
  manufacturing_date?: string | null;
  batch_code?: string | null;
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
  const expiryInputRef = useRef<HTMLInputElement>(null);
  const [activeTab, setActiveTab] = useState<"create" | "inventory" | "orders" | "rescue" | "analytics" | "bulk">("create");
  const [isOneSnapping, setIsOneSnapping] = useState(false);
  const [products, setProducts] = useState<SellerProduct[]>(initialProducts);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [isAssisting, setIsAssisting] = useState(false);
  const [isRecognizing, setIsRecognizing] = useState(false);
  const [listingAssist, setListingAssist] = useState<ListingAssistResult | null>(null);
  const [recognition, setRecognition] = useState<ProductRecognitionResult | null>(null);
  const [fairness, setFairness] = useState<PriceFairnessResult | null>(null);
  const fairnessView = useRef<FairnessView<PriceFairnessResult>>({ generation: 0, result: null });
  const [aiProvider, setAiProvider] = useState<{
    provider: "nvidia" | "gemini" | "rules";
    textModel: string | null;
  } | null>(null);
  const [showListingPreview, setShowListingPreview] = useState(false);
  const [analyticsProduct, setAnalyticsProduct] = useState<{ id: string; name: string } | null>(null);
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
    date_type: "best_before",
    storage_instructions: "",
    product_condition: "good",
    manufacturing_date: "",
    batch_code: "",
    demand_level: "medium",
    price_floor: "",
  });
  const [editingExpiryId, setEditingExpiryId] = useState<string | null>(null);
  const [expiryEdit, setExpiryEdit] = useState({
    expiry_date: "",
    date_type: "best_before",
    storage_instructions: "",
    product_condition: "good",
    manufacturing_date: "",
    batch_code: "",
  });
  const [savingExpiryId, setSavingExpiryId] = useState<string | null>(null);
  const [restockingId, setRestockingId] = useState<string | null>(null);
  const [restockDraft, setRestockDraft] = useState({
    add_stock: "",
    expiry_date: "",
    batch_code: "",
  });
  const [savingRestockId, setSavingRestockId] = useState<string | null>(null);
  const [ordersCache, setOrdersCache] = useState<SellerOrdersPayload | null>(() =>
    readInstantCache<SellerOrdersPayload>("/api/seller/orders"),
  );

  useEffect(() => {
    if (!isSeller) return;
    let cancelled = false;
    // Warm Smart Rescue and Analytics tabs in parallel so switching Seller Hub tabs is 0ms instant
    prefetchInstantJson([
      "/api/seller/rescue",
      "/api/seller/analytics?days=30",
      "/api/seller/analytics?days=7",
    ]);
    void (async () => {
      try {
        const res = await fetch("/api/seller/orders", { cache: "no-store" });
        if (!res.ok) return;
        const body = (await res.json().catch(() => null)) as SellerOrdersPayload | null;
        if (!cancelled && body && Array.isArray(body.orders)) {
          writeInstantCache("/api/seller/orders", body);
          setOrdersCache(body);
        }
      } catch {
        // Non-fatal background prefetch
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isSeller]);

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

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch("/api/ai/status");
        const body = await response.json().catch(() => null);
        if (!cancelled) {
          const provider = body?.provider === "nvidia" || body?.provider === "gemini" || body?.provider === "rules"
            ? body.provider
            : "rules";
          setAiProvider({
            provider,
            textModel: typeof body?.textModel === "string" ? body.textModel : null,
          });
        }
      } catch {
        if (!cancelled) setAiProvider({ provider: "rules", textModel: null });
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const listingQuality = useMemo(
    () =>
      assessListingQuality({
        ...form,
        hasLocalImageFile: Boolean(imageFile),
      }),
    [form, imageFile],
  );

  function beginExpiryEdit(product: SellerProduct) {
    setRestockingId(null);
    setEditingExpiryId(product.id);
    setExpiryEdit({
      expiry_date: product.expiry_date ?? "",
      date_type: product.date_type ?? "best_before",
      storage_instructions: product.storage_instructions ?? "",
      product_condition: product.product_condition ?? "good",
      manufacturing_date: product.manufacturing_date ?? "",
      batch_code: product.batch_code ?? "",
    });
  }

  function beginRestock(product: SellerProduct) {
    setEditingExpiryId(null);
    setRestockingId(product.id);
    const unit = normalizeStockUnit(product.stock_unit);
    setRestockDraft({
      add_stock: unit === "kg" ? "2.5" : "5",
      expiry_date: product.expiry_date ?? "",
      batch_code: product.batch_code ?? "",
    });
  }

  async function saveRestock(product: SellerProduct) {
    setError("");
    setSuccess("");
    const unit = normalizeStockUnit(product.stock_unit);
    const preview = computeRestockedAmount({
      currentStock: product.stock,
      addStock: restockDraft.add_stock,
      stockUnit: unit,
    });
    if (!preview.ok) {
      setError(preview.error);
      return;
    }

    setSavingRestockId(product.id);
    try {
      const payload: Record<string, unknown> = {
        add_stock: preview.added,
      };
      if (restockDraft.expiry_date !== (product.expiry_date ?? "")) {
        payload.expiry_date = restockDraft.expiry_date || null;
      }
      if (restockDraft.batch_code !== (product.batch_code ?? "")) {
        payload.batch_code = restockDraft.batch_code || null;
      }

      const response = await fetch(`/api/seller/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || "Unable to add stock to this listing");
      }

      setSuccess(
        `Added +${formatStockAmount(preview.added, unit)} to “${product.name}” (new total: ${formatStockAmount(preview.nextStock, unit)}).`,
      );
      setRestockingId(null);
      await loadProducts();
      router.refresh();
    } catch (caughtError) {
      console.error("Seller restock error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to add stock to this listing");
    } finally {
      setSavingRestockId(null);
    }
  }

  async function saveExpiryEdit(product: SellerProduct) {
    setError("");
    setSuccess("");
    setSavingExpiryId(product.id);
    try {
      const response = await fetch(`/api/seller/products/${product.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expiry_date: expiryEdit.expiry_date || null,
          date_type: expiryEdit.date_type || null,
          storage_instructions: expiryEdit.storage_instructions || null,
          product_condition: expiryEdit.product_condition || null,
          manufacturing_date: expiryEdit.manufacturing_date || null,
          batch_code: expiryEdit.batch_code || null,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || "Unable to update expiry information");
      }
      setSuccess(`Updated expiry transparency for “${product.name}”.`);
      setEditingExpiryId(null);
      await loadProducts();
      router.refresh();
    } catch (caughtError) {
      console.error("Seller expiry update error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to update expiry information");
    } finally {
      setSavingExpiryId(null);
    }
  }

  async function deleteProduct(product: SellerProduct) {
    const confirmed = window.confirm(
      `Delete “${product.name}”? This archives the listing and cannot be undone from the seller dashboard. Past orders keep their history.`,
    );
    if (!confirmed) return;
    setError("");
    setSuccess("");
    setDeletingId(product.id);
    try {
      const response = await fetch(`/api/seller/products/${product.id}`, { method: "DELETE" });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || "Unable to delete product");
      }
      setProducts((current) => current.filter((item) => item.id !== product.id));
      setSuccess(`“${product.name}” was archived.`);
      router.refresh();
    } catch (caughtError) {
      console.error("Seller product delete error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to delete product");
    } finally {
      setDeletingId(null);
    }
  }

  function updateField(field: keyof typeof form, value: string) {
    setShowListingPreview(false);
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
        category: assist.category_change_requires_confirmation
          ? current.category
          : (assist.suggested_category || current.category),
        demand_level: assist.demand_level,
      }));
      setShowListingPreview(true);
      setSuccess(
        assist.source === "rules"
          ? (assist.fallbackReason
            || "AI listing draft filled with local rules (no model provider active).")
          : `AI listing draft filled with ${modelSourceLabel(assist.source)}. Review and edit before publishing.`,
      );
    } catch (caughtError) {
      console.error("Listing assist error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to generate listing help");
    } finally {
      setIsAssisting(false);
    }
  }

  async function analyzeProductImage() {
    setError("");
    if (!imageFile && !form.name.trim()) {
      setError("Add a product photo or product name before running image/category assistance.");
      return;
    }
    setIsRecognizing(true);
    try {
      let image_base64 = "";
      let image_mime_type = "";
      if (imageFile) {
        const buffer = await imageFile.arrayBuffer();
        const bytes = new Uint8Array(buffer);
        let binary = "";
        for (let index = 0; index < bytes.length; index += 1) {
          binary += String.fromCharCode(bytes[index]!);
        }
        image_base64 = btoa(binary);
        image_mime_type = imageFile.type || "image/jpeg";
      }
      const response = await fetch("/api/ai/product-recognition", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: form.name.trim(),
          category: form.category.trim(),
          image_base64: image_base64 || undefined,
          image_mime_type: image_mime_type || undefined,
        }),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) {
        throw new Error(body?.error || "Unable to analyze product image");
      }
      const result = body as ProductRecognitionResult;
      setRecognition(result);
      setForm((current) => ({
        ...current,
        name: result.not_a_product
          ? current.name
          : (current.name.trim() || result.suggested_name || current.name),
        category: result.not_a_product
          ? current.category
          : (result.suggested_category || current.category),
        stock_unit: !result.not_a_product && result.suggested_unit ? result.suggested_unit : current.stock_unit,
        original_price: !result.not_a_product && !current.original_price && result.detected_mrp_bdt
          ? String(result.detected_mrp_bdt)
          : current.original_price,
        batch_code: !result.not_a_product && !current.batch_code && result.detected_batch_code
          ? result.detected_batch_code
          : current.batch_code,
        storage_instructions: !result.not_a_product && !current.storage_instructions && result.suggested_storage
          ? result.suggested_storage
          : current.storage_instructions,
      }));
      setSuccess(
        result.source === "rules"
          ? (result.fallbackReason || "Category suggested from text rules.")
          : `Image/category suggestions from ${modelSourceLabel(result.source, true)} — review before publishing.`,
      );
      return result;
    } catch (caughtError) {
      console.error("Product recognition error:", caughtError);
      setError(caughtError instanceof Error ? caughtError.message : "Unable to analyze product image");
      return null;
    } finally {
      setIsRecognizing(false);
    }
  }

  async function oneSnapAutofill() {
    setError("");
    setSuccess("");
    if (!imageFile && !form.name.trim()) {
      setError("Select a package photo (or enter a product title) first to run 1-Snap AI Autofill.");
      return;
    }
    setIsOneSnapping(true);
    try {
      const rec = await analyzeProductImage();
      const effectiveName = (form.name.trim() || rec?.suggested_name || "").trim();
      const effectiveCategory = (rec?.suggested_category || form.category.trim() || "").trim();
      const effectiveUnit = rec?.suggested_unit ?? form.stock_unit;
      const effectiveMrp = Number(form.original_price) || rec?.detected_mrp_bdt || 0;
      const effectiveStock = Number(form.stock) || (effectiveUnit === "kg" ? 3 : 10);

      if (effectiveName && !rec?.not_a_product) {
        const assistRes = await fetch("/api/ai/listing-assist", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            name: effectiveName,
            category: effectiveCategory,
            original_price: effectiveMrp || undefined,
            stock: effectiveStock,
            stock_unit: effectiveUnit,
            expiry_date: form.expiry_date || undefined,
            demand_level: form.demand_level,
          }),
        });
        const assistBody = (await assistRes.json().catch(() => null)) as ListingAssistResult | null;
        if (assistRes.ok && assistBody) {
          setListingAssist(assistBody);
          const finalCategory = assistBody.suggested_category || effectiveCategory;
          const suggested = effectiveMrp > 0
            ? computeSuggestedPrice({
                name: effectiveName,
                category: finalCategory,
                original_price: effectiveMrp,
                expiry_date: form.expiry_date || null,
                date_type: form.date_type,
                demand_level: assistBody.demand_level,
                stock: effectiveStock,
              })
            : null;

          setForm((current) => ({
            ...current,
            name: current.name.trim() || effectiveName,
            category: current.category.trim() || finalCategory,
            description: assistBody.description || current.description,
            demand_level: assistBody.demand_level || current.demand_level,
            stock: current.stock || String(effectiveStock),
            stock_unit: effectiveUnit,
            original_price: current.original_price || (effectiveMrp > 0 ? String(effectiveMrp) : ""),
            discounted_price:
              current.discounted_price ||
              (suggested && !suggested.blocked && suggested.suggestedPrice > 0
                ? String(suggested.suggestedPrice)
                : ""),
          }));
        }
      }
      setSuccess(
        "1-Snap AI Autofill complete! Verify the printed expiry date on the package label before publishing.",
      );
      expiryInputRef.current?.focus();
    } finally {
      setIsOneSnapping(false);
    }
  }

  useEffect(() => {
    const originalPrice = Number(form.original_price);
    const priceFloor = form.price_floor.trim() === "" ? 0 : Number(form.price_floor);
    const draftDiscounted = form.discounted_price.trim() === ""
      ? null
      : Number(form.discounted_price);
    const invalidPrice = !Number.isFinite(originalPrice) || originalPrice <= 0 || form.stock === "";
    const invalidDiscount = draftDiscounted !== null && (!Number.isFinite(draftDiscounted) || draftDiscounted < 0);
    const needsExpiry = decideExpiryRequirement({
      name: form.name,
      description: form.description,
      category: form.category,
    }).expiryRequired;
    const nextView = beginFairnessRequest(fairnessView.current);
    fairnessView.current = nextView;
    const generation = nextView.generation;

    if (invalidPrice || invalidDiscount || (needsExpiry && !form.expiry_date)) {
      const timer = window.setTimeout(() => {
        if (fairnessView.current.generation !== generation) return;
        setFairness(null);
      }, 0);
      return () => window.clearTimeout(timer);
    }

    const provisionalPrice = draftDiscounted ?? computeSuggestedPrice({
      original_price: originalPrice,
      expiry_date: form.expiry_date || null,
      category: form.category,
      name: form.name,
      date_type: form.date_type,
      demand_level: form.demand_level,
      stock: Number(form.stock),
      price_floor: Number.isFinite(priceFloor) ? priceFloor : 0,
    }).suggestedPrice;

    const clearTimer = window.setTimeout(() => {
      if (fairnessView.current.generation !== generation) return;
      setFairness(null);
    }, 0);

    const fetchTimer = window.setTimeout(() => {
      void (async () => {
        try {
          const response = await fetch("/api/ai/price-fairness", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              name: form.name.trim() || "Draft product",
              category: form.category.trim(),
              original_price: originalPrice,
              discounted_price: provisionalPrice,
              expiry_date: form.expiry_date || null,
              date_type: form.date_type,
              demand_level: form.demand_level,
              stock: form.stock,
              price_floor: Number.isFinite(priceFloor) ? priceFloor : 0,
            }),
          });
          if (!response.ok) return;
          const body = await response.json() as PriceFairnessResult;
          const applied = applyFairnessResult(fairnessView.current, generation, body);
          if (applied === fairnessView.current) return;
          fairnessView.current = applied;
          setFairness(body);
        } catch (caughtError) {
          console.warn("Price fairness check skipped:", caughtError);
        }
      })();
    }, 800);

    return () => {
      window.clearTimeout(clearTimer);
      window.clearTimeout(fetchTimer);
    };
  }, [
    form.name,
    form.description,
    form.category,
    form.original_price,
    form.discounted_price,
    form.expiry_date,
    form.demand_level,
    form.stock,
    form.price_floor,
    form.date_type,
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
    setShowListingPreview(false);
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
      if (!listingQuality.readyToPublish) {
        setShowListingPreview(true);
        const firstGap = listingQuality.items.find((item) => item.severity === "required" && !item.ok);
        throw new Error(firstGap?.detail || listingQuality.summary);
      }
      if (!showListingPreview) {
        setShowListingPreview(true);
        setIsSubmitting(false);
        setSuccess("Listing preview ready — review the checklist and preview, then click Publish listing to confirm.");
        return;
      }
      const confirmed = window.confirm(
        "Publish this listing to the live marketplace?\n\nYou reviewed the AI-assisted draft (if any) and expiry details. Suggested prices are not applied automatically.",
      );
      if (!confirmed) {
        setIsSubmitting(false);
        return;
      }

      const originalPrice = Number(form.original_price);
      const discountedPrice = Number(form.discounted_price);
      const stockValue = Number(form.stock);
      const stockUnit = normalizeStockUnit(form.stock_unit);
      const priceFloor = form.price_floor.trim() === "" ? 0 : Number(form.price_floor);

      if (!form.name.trim()) throw new Error("Product name is required.");
      if (!form.description.trim()) throw new Error("Description is required.");
      if (!form.category.trim()) throw new Error("Category is required.");
      const categoryPolicy = getCategoryExpiryPolicy(form.category.trim());
      if (categoryPolicy.expiryRequiredOnCreate && !form.expiry_date) {
        throw new Error("Expiry or best-before date is required for this category.");
      }
      if (form.expiry_date && !form.date_type) {
        throw new Error("Select whether the date is a use-by or best-before date.");
      }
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
          date_type: form.date_type,
          storage_instructions: form.storage_instructions,
          product_condition: form.product_condition,
          manufacturing_date: form.manufacturing_date || null,
          batch_code: form.batch_code,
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
        date_type: "best_before",
        storage_instructions: "",
        product_condition: "good",
        manufacturing_date: "",
        batch_code: "",
        demand_level: "medium",
        price_floor: "",
      });
      clearImageSelection();
      setListingAssist(null);
      setRecognition(null);
      setFairness(null);
      setShowListingPreview(false);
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

  return (
    <section className="container page-section">
      <div className="page-intro">
        <p className="eyebrow">Seller hub</p>
        <h1>Listings & orders</h1>
        <p>
          Manage inventory, expiry details, and pricing. Use the{" "}
          <a href="#smart-rescue">Smart Rescue Engine</a> when stock is at risk of expiring unsold.
        </p>
      </div>

      {error && <p className="auth-error seller-error" role="alert">{error}</p>}
      {success && <p className="cart-confirmation seller-success" role="status">{success}</p>}

      {!isSeller ? (
        <div className="empty-state">
          <strong>Seller access required</strong>
          <span>Only approved sellers can manage products here.</span>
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

          {ordersCache &&
            ordersCache.summary.pendingCount + ordersCache.summary.confirmedCount > 0 &&
            activeTab !== "orders" && (
              <div className="seller-dispatch-banner" role="region" aria-label="Orders awaiting dispatch">
                <div>
                  <strong>
                    🚚 {ordersCache.summary.pendingCount + ordersCache.summary.confirmedCount} customer{" "}
                    {ordersCache.summary.pendingCount + ordersCache.summary.confirmedCount === 1
                      ? "order awaits"
                      : "orders await"}{" "}
                    dispatch
                  </strong>
                  <span>
                    View buyer contact numbers, delivery addresses, and confirm, deliver, or cancel orders directly.
                  </span>
                </div>
                <button
                  type="button"
                  className="button button-primary"
                  onClick={() => setActiveTab("orders")}
                >
                  Open Orders & Dispatch →
                </button>
              </div>
            )}

          <nav className="seller-tabs" role="tablist" aria-label="Seller workspace sections">
            {(
              [
                ["create", "✦ Quick List & 1-Snap AI"],
                ["inventory", `📦 Inventory (${totalProducts})`],
                ["bulk", "📑 Bulk CSV Import"],
                [
                  "orders",
                  ordersCache
                    ? `🧾 Orders & Dispatch (${ordersCache.summary.pendingCount + ordersCache.summary.confirmedCount})`
                    : "🧾 Orders & Dispatch",
                ],
                ["rescue", `🚨 Smart Rescue (${inventoryRisk.atRiskCount})`],
                ["analytics", "📈 Analytics"],
              ] as const
            ).map(([tabKey, label]) => (
              <button
                key={tabKey}
                type="button"
                role="tab"
                aria-selected={activeTab === tabKey}
                className={activeTab === tabKey ? "seller-tab active" : "seller-tab"}
                onClick={() => setActiveTab(tabKey)}
              >
                {label}
              </button>
            ))}
          </nav>

          {activeTab === "rescue" && (
            <SmartRescueEngine
              onPriceApplied={() => {
                void loadProducts();
                router.refresh();
              }}
            />
          )}

          {activeTab === "orders" && (
            <SellerOrdersPanel
              initialData={ordersCache}
              onDataChange={(payload) => setOrdersCache(payload)}
              onStockRestored={() => {
                void loadProducts();
                router.refresh();
              }}
            />
          )}

          {activeTab === "analytics" && <SellerAnalyticsPanel />}

          {activeTab === "bulk" && (
            <SellerBulkImportPanel
              onImported={() => {
                void loadProducts();
                router.refresh();
              }}
            />
          )}

          {activeTab === "create" && (
            <>
              <h2 className="seller-form-heading" id="ai-listing-workflow">Create a listing</h2>
          <aside className="seller-guide" aria-label="Listing guide">
            <strong>Suggested steps</strong>
            <p>
              Add a photo and product basics, optionally generate a description or price suggestion,
              fill expiry transparency fields from the package label, then publish.
            </p>
            <p className="seller-ai-status">
              AI provider:{" "}
              {aiProvider == null
                ? "Checking…"
                : aiProvider.provider === "nvidia"
                  ? `NVIDIA NIM (${aiProvider.textModel ?? "text model"}). Gemini is used only if NIM fails and GEMINI_API_KEY is set.`
                  : aiProvider.provider === "gemini"
                    ? `Gemini (${aiProvider.textModel ?? "gemini"}). Set NVIDIA_API_KEY to prefer NVIDIA NIM.`
                    : "Local rules. Set NVIDIA_API_KEY in Vercel Project Settings → Environment Variables (Production and Preview) or in .env.local. GEMINI_API_KEY is the fallback."}
            </p>
            <p className="seller-ai-guardrails">
              Guardrails: AI never invents expiry dates or food-safety conclusions. Pricing suggestions are expiry/stock heuristics — confirm before publishing. Enter use-by / best-before from the package label.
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
                className="button button-primary"
                type="button"
                onClick={() => void oneSnapAutofill()}
                disabled={isOneSnapping || isAssisting || isRecognizing || isSubmitting}
              >
                {isOneSnapping ? "Running 1-Snap AI Autofill…" : "⚡ 1-Snap AI Autofill (Photo → Full Draft)"}
              </button>
              <button
                className="button button-secondary"
                type="button"
                onClick={generateListingWithAi}
                disabled={isAssisting || isSubmitting}
              >
                {isAssisting ? "Generating description…" : "Generate description with AI"}
              </button>
              <button
                className="button button-secondary"
                type="button"
                onClick={() => void analyzeProductImage()}
                disabled={isRecognizing || isSubmitting}
              >
                {isRecognizing ? "Analyzing image…" : "Analyze image / suggest category"}
              </button>
              <small className="field-hint">
                1-Snap AI extracts category, unit, storage, visible MRP/batch cues, description, and pricing curve in one click. Image analysis never invents expiry dates.
              </small>
            </div>
            <label>Description<textarea value={form.description} onChange={(event) => updateField("description", event.target.value)} placeholder="Short product description" /></label>
            {listingAssist && (
              <div className="seller-ai-panel" aria-live="polite">
                <strong>
                  AI description assist
                  <span className="seller-ai-source">
                    {modelSourceLabel(listingAssist.source)}
                  </span>
                </strong>
                {listingAssist.source === "rules" && listingAssist.fallbackReason && (
                  <p className="seller-ai-fallback">{listingAssist.fallbackReason}</p>
                )}
                {listingAssist.quality_flags.length > 0 ? (
                  <ul>
                    {listingAssist.quality_flags
                      .filter((flag) => flag !== listingAssist.fallbackReason)
                      .map((flag) => <li key={flag}>{flag}</li>)}
                  </ul>
                ) : (
                  <p>Draft ready — edit any field before publishing.</p>
                )}
                <ul className="seller-ai-tips">
                  {listingAssist.listing_tips.map((tip) => <li key={tip}>{tip}</li>)}
                </ul>
              </div>
            )}
            {recognition && (
              <div className="seller-ai-panel" aria-live="polite">
                <strong>
                  Image / category assistance
                  <span className="seller-ai-source">
                    {modelSourceLabel(recognition.source, true)}
                  </span>
                </strong>
                {recognition.fallbackReason && (
                  <p className="seller-ai-fallback">{recognition.fallbackReason}</p>
                )}
                {recognition.not_a_product ? (
                  <p>This image does not look like a product. No category was applied. Upload a photo of the item you are selling.</p>
                ) : (
                  <p>
                    Suggested category: <b>{recognition.suggested_category || "uncertain"}</b>
                    {recognition.uncertainty === "high" ? " — low confidence, please confirm." : " (override anytime)."}
                  </p>
                )}
                {recognition.visible_characteristics.length > 0 && (
                  <ul>
                    {recognition.visible_characteristics.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                )}
                {recognition.packaging_notes.length > 0 && (
                  <ul className="seller-ai-tips">
                    {recognition.packaging_notes.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                )}
                {recognition.image_quality_warnings.length > 0 && (
                  <ul>
                    {recognition.image_quality_warnings.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                )}
                {recognition.confidence_notes.length > 0 && (
                  <ul className="seller-ai-tips">
                    {recognition.confidence_notes.map((item) => <li key={item}>{item}</li>)}
                  </ul>
                )}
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
            <div className="seller-expiry-pair">
              <label>
                Date type
                <select value={form.date_type} onChange={(event) => updateField("date_type", event.target.value)}>
                  <option value="use_by">Use by (safety)</option>
                  <option value="best_before">Best before (quality)</option>
                </select>
                <span className="field-hint">Use-by is for safety-sensitive food. Best-before is a quality date and is not treated as an automatic ban after it passes.</span>
              </label>
              <label>
                Expiry / best-before date
                <input ref={expiryInputRef} type="date" value={form.expiry_date} onChange={(event) => updateField("expiry_date", event.target.value)} />
                <span className="field-hint">Enter the labelled package date. AI never invents this field.</span>
              </label>
            </div>
            <label>
              Manufacturing date (optional)
              <input type="date" value={form.manufacturing_date} onChange={(event) => updateField("manufacturing_date", event.target.value)} />
            </label>
            <label>
              Product condition
              <select value={form.product_condition} onChange={(event) => updateField("product_condition", event.target.value)}>
                <option value="new">New</option>
                <option value="like_new">Like new</option>
                <option value="good">Good</option>
                <option value="fair">Fair</option>
                <option value="packaging_damaged">Packaging damaged</option>
              </select>
            </label>
            <label className="seller-price-floor-field">
              Storage instructions
              <textarea
                value={form.storage_instructions}
                onChange={(event) => updateField("storage_instructions", event.target.value)}
                placeholder="e.g. Keep refrigerated below 5°C"
                rows={2}
              />
            </label>
            <label>
              Batch / lot code (optional)
              <input value={form.batch_code} onChange={(event) => updateField("batch_code", event.target.value)} placeholder="Optional batch or lot ID" />
            </label>
            {fairness && (
              <PriceFairnessPanel
                fairness={fairness}
                formatCurrency={formatCurrency}
                onUseSuggested={(price) => updateField("discounted_price", String(price))}
              />
            )}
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

            <section className="listing-quality-panel" aria-labelledby="listing-quality-heading">
              <div className="listing-quality-head">
                <strong id="listing-quality-heading">Listing completion checklist</strong>
                <span className={`listing-quality-badge ${listingQuality.readyToPublish ? "is-ready" : "is-blocked"}`}>
                  {listingQuality.readyToPublish ? "Required fields complete" : "Required fields missing"}
                </span>
              </div>
              <p>{listingQuality.summary}</p>
              <ul className="listing-quality-list">
                {listingQuality.items.map((item) => (
                  <li
                    key={item.id}
                    className={`listing-quality-item ${item.ok ? "is-ok" : "is-gap"} severity-${item.severity}`}
                  >
                    <span className="listing-quality-mark" aria-hidden="true">{item.ok ? "✓" : "!"}</span>
                    <span>
                      <span className="listing-quality-title-row">
                        <b>{item.label}</b>
                        <span className="listing-quality-severity">{item.severity}</span>
                      </span>
                      <small>{item.detail}</small>
                    </span>
                  </li>
                ))}
              </ul>
            </section>

            {showListingPreview && (
              <section className="listing-preview-panel" aria-labelledby="listing-preview-heading">
                <strong id="listing-preview-heading">Listing preview</strong>
                <p>Review this draft before publishing. AI content stays editable above.</p>
                <div className="listing-preview-card">
                  {imagePreview || form.image_url ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={imagePreview || form.image_url} alt="" />
                  ) : (
                    <div className="listing-preview-placeholder" aria-hidden="true">No image yet</div>
                  )}
                  <div>
                    <h3>{form.name.trim() || "Untitled product"}</h3>
                    <p className="listing-preview-meta">
                      {form.category.trim() || "No category"} · {form.date_type === "use_by" ? "Use by" : "Best before"}{" "}
                      {form.expiry_date || "not set"}
                    </p>
                    <p>{form.description.trim() || "No description yet."}</p>
                    <p className="listing-preview-price">
                      {form.discounted_price
                        ? `৳${form.discounted_price}`
                        : "Selling price not set"}
                      {form.original_price ? (
                        <span> was ৳{form.original_price}</span>
                      ) : null}
                    </p>
                    <p className="listing-preview-meta">
                      Stock: {form.stock || "—"} {form.stock_unit}
                      {form.product_condition ? ` · Condition: ${form.product_condition.replaceAll("_", " ")}` : ""}
                    </p>
                  </div>
                </div>
              </section>
            )}

            <div className="seller-submit-row">
              <button
                className="button button-secondary"
                type="button"
                onClick={() => setShowListingPreview(true)}
                disabled={isSubmitting}
              >
                Preview listing
              </button>
              <button className="button button-primary seller-submit" type="submit" disabled={isSubmitting}>
                {isSubmitting
                  ? "Publishing…"
                  : showListingPreview
                    ? "Publish listing"
                    : "Review & publish"}
              </button>
            </div>
            <small className="field-hint seller-submit-hint">
              Manual listing still works — fill fields yourself or mix AI drafts. Publication always requires your confirmation.
            </small>
          </form>
            </>
          )}

          {(activeTab === "inventory" || activeTab === "create") && (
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
                      <button
                        type="button"
                        className="seller-product-name-btn"
                        onClick={() => setAnalyticsProduct({ id: product.id, name: product.name })}
                      >
                        {product.name}
                      </button>
                      <span>{product.category}</span>
                      <span className="seller-expiry-meta">
                        {product.date_type === "use_by" ? "Use by" : product.date_type === "best_before" ? "Best before" : "Expiry"}
                        {": "}
                        {product.expiry_date || "not set"}
                      </span>
                      {risk && (
                        <span className={`seller-risk-badge tone-${tone}`}>
                          {urgencyLabel(risk.blocked ? "blocked" : risk.urgencyLevel)}
                          {risk.countdownLabel ? ` · ${risk.countdownLabel}` : ""}
                        </span>
                      )}
                      {editingExpiryId === product.id ? (
                        <div className="seller-expiry-editor">
                          <label>
                            Date type
                            <select
                              value={expiryEdit.date_type}
                              onChange={(event) => setExpiryEdit((current) => ({ ...current, date_type: event.target.value }))}
                            >
                              <option value="use_by">Use by</option>
                              <option value="best_before">Best before</option>
                            </select>
                          </label>
                          <label>
                            Labelled date
                            <input
                              type="date"
                              value={expiryEdit.expiry_date}
                              onChange={(event) => setExpiryEdit((current) => ({ ...current, expiry_date: event.target.value }))}
                            />
                          </label>
                          <label>
                            Manufacturing
                            <input
                              type="date"
                              value={expiryEdit.manufacturing_date}
                              onChange={(event) => setExpiryEdit((current) => ({ ...current, manufacturing_date: event.target.value }))}
                            />
                          </label>
                          <label>
                            Condition
                            <select
                              value={expiryEdit.product_condition}
                              onChange={(event) => setExpiryEdit((current) => ({ ...current, product_condition: event.target.value }))}
                            >
                              <option value="new">New</option>
                              <option value="like_new">Like new</option>
                              <option value="good">Good</option>
                              <option value="fair">Fair</option>
                              <option value="packaging_damaged">Packaging damaged</option>
                            </select>
                          </label>
                          <label className="seller-expiry-editor-wide">
                            Storage
                            <input
                              value={expiryEdit.storage_instructions}
                              onChange={(event) => setExpiryEdit((current) => ({ ...current, storage_instructions: event.target.value }))}
                              placeholder="Storage instructions"
                            />
                          </label>
                          <label>
                            Batch
                            <input
                              value={expiryEdit.batch_code}
                              onChange={(event) => setExpiryEdit((current) => ({ ...current, batch_code: event.target.value }))}
                              placeholder="Batch / lot"
                            />
                          </label>
                          <div className="seller-expiry-editor-actions">
                            <button
                              type="button"
                              className="button button-primary"
                              disabled={savingExpiryId === product.id}
                              onClick={() => void saveExpiryEdit(product)}
                            >
                              {savingExpiryId === product.id ? "Saving…" : "Save expiry info"}
                            </button>
                            <button
                              type="button"
                              className="button button-secondary"
                              onClick={() => setEditingExpiryId(null)}
                            >
                              Cancel
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="seller-inline-action-links">
                          <button
                            type="button"
                            className="seller-edit-expiry-btn"
                            onClick={() => beginExpiryEdit(product)}
                          >
                            Edit expiry transparency
                          </button>
                          <button
                            type="button"
                            className="seller-edit-expiry-btn seller-restock-link"
                            onClick={() =>
                              restockingId === product.id ? setRestockingId(null) : beginRestock(product)
                            }
                          >
                            {restockingId === product.id ? "Close restock" : "+ Add more stock"}
                          </button>
                        </div>
                      )}
                      {restockingId === product.id && (() => {
                        const unit = normalizeStockUnit(product.stock_unit);
                        const presets = unit === "kg" ? [1, 2.5, 5, 10] : [1, 5, 10, 25];
                        const calc = computeRestockedAmount({
                          currentStock: product.stock,
                          addStock: restockDraft.add_stock,
                          stockUnit: unit,
                        });
                        return (
                          <div className="seller-restock-editor" role="region" aria-label={`Add stock to ${product.name}`}>
                            <div className="seller-restock-head">
                              <strong>Add more stock to “{product.name}”</strong>
                              <span>
                                Current: <b>{formatStockAmount(Number(product.stock), unit)}</b>
                                {calc.ok && (
                                  <>
                                    {" → "}New total: <b>{formatStockAmount(calc.nextStock, unit)}</b>
                                  </>
                                )}
                              </span>
                            </div>
                            <div className="seller-restock-presets" role="group" aria-label="Quick add presets">
                              {presets.map((amt) => (
                                <button
                                  key={amt}
                                  type="button"
                                  className={
                                    Number(restockDraft.add_stock) === amt
                                      ? "urgency-chip active"
                                      : "urgency-chip"
                                  }
                                  onClick={() =>
                                    setRestockDraft((curr) => ({ ...curr, add_stock: String(amt) }))
                                  }
                                >
                                  +{amt} {unit === "kg" ? "kg" : "pcs"}
                                </button>
                              ))}
                            </div>
                            <div className="seller-restock-fields">
                              <label>
                                Quantity to add ({unit === "kg" ? "kg" : "pieces"})
                                <input
                                  type="number"
                                  min={unit === "kg" ? "0.01" : "1"}
                                  step={unit === "kg" ? "0.01" : "1"}
                                  value={restockDraft.add_stock}
                                  onChange={(event) =>
                                    setRestockDraft((curr) => ({ ...curr, add_stock: event.target.value }))
                                  }
                                />
                              </label>
                              <label>
                                Batch expiry date (optional update)
                                <input
                                  type="date"
                                  value={restockDraft.expiry_date}
                                  onChange={(event) =>
                                    setRestockDraft((curr) => ({ ...curr, expiry_date: event.target.value }))
                                  }
                                />
                              </label>
                              <label>
                                Batch / lot code (optional)
                                <input
                                  value={restockDraft.batch_code}
                                  placeholder="Same or new batch ID"
                                  onChange={(event) =>
                                    setRestockDraft((curr) => ({ ...curr, batch_code: event.target.value }))
                                  }
                                />
                              </label>
                            </div>
                            <div className="seller-expiry-editor-actions">
                              <button
                                type="button"
                                className="button button-primary"
                                disabled={savingRestockId === product.id || !calc.ok}
                                onClick={() => void saveRestock(product)}
                              >
                                {savingRestockId === product.id
                                  ? "Adding stock…"
                                  : calc.ok
                                    ? `Add +${formatStockAmount(calc.added, unit)}`
                                    : "Enter valid amount"}
                              </button>
                              <button
                                type="button"
                                className="button button-secondary"
                                onClick={() => setRestockingId(null)}
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        );
                      })()}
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
                      <button
                        type="button"
                        className="seller-restock-btn"
                        onClick={() =>
                          restockingId === product.id ? setRestockingId(null) : beginRestock(product)
                        }
                      >
                        + Add stock
                      </button>
                      <button
                        type="button"
                        className="seller-delete-btn"
                        onClick={() => void deleteProduct(product)}
                        disabled={deletingId === product.id}
                      >
                        {deletingId === product.id ? "Deleting…" : "Delete"}
                      </button>
                    </div>
                  </article>
                );
              })
            )}
          </div>
          )}

          {analyticsProduct && (
            <ProductAnalyticsModal
              productId={analyticsProduct.id}
              productName={analyticsProduct.name}
              onClose={() => setAnalyticsProduct(null)}
            />
          )}
        </>
      )}
    </section>
  );
}
