"use client";

import { useRouter } from "next/navigation";
import { SellerApplicationPanel } from "@/components/seller-application-form";
import { SellerWorkspace } from "@/components/seller-workspace";
import type { SellerApplication } from "@/lib/authz";

type SellerProduct = {
  id: string;
  name: string;
  description: string;
  category: string;
  original_price: number;
  discounted_price: number;
  stock: number;
  stock_unit?: "piece" | "kg" | null;
  image_url: string;
  expiry_date?: string | null;
  demand_level?: "low" | "medium" | "high" | null;
  price_floor?: number | null;
};

export function SellerApplicationGate({
  isSeller,
  initialProducts,
  latestApplication,
}: {
  isSeller: boolean;
  initialProducts: SellerProduct[];
  latestApplication: SellerApplication | null;
}) {
  const router = useRouter();

  if (isSeller) {
    return <SellerWorkspace isSeller initialProducts={initialProducts} />;
  }

  return (
    <section className="container page-section">
      <SellerApplicationPanel
        latest={latestApplication}
        onSubmitted={() => router.refresh()}
      />
    </section>
  );
}
