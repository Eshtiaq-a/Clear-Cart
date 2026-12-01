"use client";

import { FormEvent, useState } from "react";
import type { SellerApplication } from "@/lib/authz";

export function SellerApplicationPanel({
  latest,
  onSubmitted,
}: {
  latest: SellerApplication | null;
  onSubmitted: () => void;
}) {
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [form, setForm] = useState({
    full_name: "",
    email: "",
    phone: "",
    shop_name: "",
    business_description: "",
    product_categories: "",
    products_plan: "",
    address: "",
  });

  function updateField(field: keyof typeof form, value: string) {
    setForm((current) => ({ ...current, [field]: value }));
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    setSuccess("");
    setIsSubmitting(true);
    try {
      const response = await fetch("/api/seller/applications", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const body = await response.json().catch(() => null);
      if (!response.ok) throw new Error(body?.error || "Unable to submit application");
      setSuccess("Application submitted. An admin will review it shortly.");
      onSubmitted();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to submit application");
    } finally {
      setIsSubmitting(false);
    }
  }

  if (latest?.status === "pending") {
    return (
      <div className="seller-application-status">
        <p className="eyebrow">Seller application</p>
        <h2>Pending admin review</h2>
        <p>
          Your application for <strong>{latest.shop_name}</strong> was submitted
          {" "}{new Date(latest.created_at).toLocaleString()}. Seller tools stay locked until an admin approves you.
        </p>
      </div>
    );
  }

  if (latest?.status === "rejected") {
    return (
      <div className="seller-application-status is-rejected">
        <p className="eyebrow">Seller application</p>
        <h2>Application rejected</h2>
        <p>{latest.rejection_reason || "Your application was not approved."}</p>
        <p>You can submit a new application below after updating your details.</p>
        <form className="seller-form" onSubmit={onSubmit}>
          {renderFields()}
          <button className="button button-primary seller-submit" type="submit" disabled={isSubmitting}>
            {isSubmitting ? "Submitting…" : "Reapply to sell"}
          </button>
        </form>
        {error && <p className="auth-error" role="alert">{error}</p>}
        {success && <p className="cart-confirmation" role="status">{success}</p>}
      </div>
    );
  }

  return (
    <div className="seller-application-panel">
      <div className="page-intro">
        <p className="eyebrow">Sell with us</p>
        <h1>Apply to become a seller</h1>
        <p>
          Anyone can apply. An admin reviews your shop details before seller dashboard access is granted.
        </p>
      </div>
      {error && <p className="auth-error" role="alert">{error}</p>}
      {success && <p className="cart-confirmation" role="status">{success}</p>}
      <form className="seller-form" onSubmit={onSubmit}>
        {renderFields()}
        <button className="button button-primary seller-submit" type="submit" disabled={isSubmitting}>
          {isSubmitting ? "Submitting…" : "Submit application"}
        </button>
      </form>
    </div>
  );

  function renderFields() {
    return (
      <>
        <label>Full name<input value={form.full_name} onChange={(e) => updateField("full_name", e.target.value)} required /></label>
        <label>Email<input type="email" value={form.email} onChange={(e) => updateField("email", e.target.value)} required /></label>
        <label>Phone<input value={form.phone} onChange={(e) => updateField("phone", e.target.value)} required /></label>
        <label>Shop / business name<input value={form.shop_name} onChange={(e) => updateField("shop_name", e.target.value)} required /></label>
        <label>Product categories<input value={form.product_categories} onChange={(e) => updateField("product_categories", e.target.value)} placeholder="Groceries & Food, Beauty…" required /></label>
        <label>Address / location<input value={form.address} onChange={(e) => updateField("address", e.target.value)} required /></label>
        <label className="seller-price-floor-field">
          Business description
          <textarea value={form.business_description} onChange={(e) => updateField("business_description", e.target.value)} required rows={4} />
        </label>
        <label className="seller-price-floor-field">
          What do you plan to sell?
          <textarea value={form.products_plan} onChange={(e) => updateField("products_plan", e.target.value)} required rows={4} />
        </label>
      </>
    );
  }
}
