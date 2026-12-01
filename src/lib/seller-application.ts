export type SellerApplicationInput = {
  full_name: string;
  email: string;
  phone: string;
  shop_name: string;
  business_description: string;
  product_categories: string;
  products_plan: string;
  address: string;
};

export type SellerApplicationValidation =
  | { ok: true; value: SellerApplicationInput }
  | { ok: false; error: string };

function clean(value: unknown, field: string, min = 2, max = 500): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim().replace(/\s+/g, " ");
  if (trimmed.length < min || trimmed.length > max) return null;
  return trimmed;
}

export function validateSellerApplicationInput(body: unknown): SellerApplicationValidation {
  if (!body || typeof body !== "object") {
    return { ok: false, error: "Invalid application payload" };
  }
  const raw = body as Record<string, unknown>;

  const full_name = clean(raw.full_name, "full_name", 2, 120);
  const email = clean(raw.email, "email", 5, 160);
  const phone = clean(raw.phone, "phone", 6, 40);
  const shop_name = clean(raw.shop_name, "shop_name", 2, 120);
  const business_description = clean(raw.business_description, "business_description", 20, 2000);
  const product_categories = clean(raw.product_categories, "product_categories", 2, 300);
  const products_plan = clean(raw.products_plan, "products_plan", 20, 2000);
  const address = clean(raw.address, "address", 8, 400);

  if (!full_name) return { ok: false, error: "Enter your full name (2–120 characters)." };
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { ok: false, error: "Enter a valid email address." };
  }
  if (!phone) return { ok: false, error: "Enter a valid phone number." };
  if (!shop_name) return { ok: false, error: "Enter your shop or business name." };
  if (!business_description) {
    return { ok: false, error: "Describe your business (at least 20 characters)." };
  }
  if (!product_categories) {
    return { ok: false, error: "List the product categories you plan to sell." };
  }
  if (!products_plan) {
    return { ok: false, error: "Describe what you plan to sell (at least 20 characters)." };
  }
  if (!address) return { ok: false, error: "Enter a business address or location." };

  return {
    ok: true,
    value: {
      full_name,
      email: email.toLowerCase(),
      phone,
      shop_name,
      business_description,
      product_categories,
      products_plan,
      address,
    },
  };
}
