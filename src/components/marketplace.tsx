"use client";

import type { Product } from "@/data/products";
import { productRepository } from "@/lib/products";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getWishlist, setWishlist } from "@/lib/demo-commerce";
import { useCart } from "./cart-provider";
import { marketplaceCategories } from "@/data/categories";
import { Badge, Card, Icon } from "./ui";
import { ExpiryCountdown } from "./expiry-countdown";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { VerifiedCo2Impact } from "@/components/verified-co2-impact";
import { formatStockAvailability, normalizeStockUnit } from "@/lib/stock-unit";

export function ProductCard({ product, onWishlistChange }: { product: Product; onWishlistChange?: (saved: boolean) => void }) {
  const router = useRouter();
  const [imageFailed, setImageFailed] = useState(false);
  const [isAdding, setIsAdding] = useState(false);
  const [isBuying, setIsBuying] = useState(false);
  const [added, setAdded] = useState(false);
  const { addItem, cartError } = useCart();
  const discountPercentage = productRepository.calculateDiscountPercentage(product);
  const [saved, setSaved] = useState(() => getWishlist().includes(product.id));
  const unavailable = product.status === "sold-out" || product.remainingStock <= 0;
  useEffect(() => {
    const syncWishlist = () => setSaved(getWishlist().includes(product.id));
    window.addEventListener("lastcall-wishlist-updated", syncWishlist);
    window.addEventListener("storage", syncWishlist);
    return () => {
      window.removeEventListener("lastcall-wishlist-updated", syncWishlist);
      window.removeEventListener("storage", syncWishlist);
    };
  }, [product.id]);
  function toggleWishlist() {
    const wishlist = getWishlist();
    const next = saved
      ? wishlist.filter((id) => id !== product.id)
      : [...new Set([...wishlist, product.id])];
    setWishlist(next);
    setSaved(!saved);
    onWishlistChange?.(!saved);
  }

  async function handleAddToCart() {
    if (isAdding || isBuying || unavailable) return;
    setIsAdding(true);
    const result = await addItem(product, 1);
    if (result.ok) {
      setAdded(true);
      window.setTimeout(() => setAdded(false), 1800);
    }
    window.setTimeout(() => setIsAdding(false), 350);
  }

  async function handleBuyNow() {
    if (isAdding || isBuying || unavailable) return;
    setIsBuying(true);
    const result = await addItem(product, 1);
    if (result.ok) {
      router.push("/checkout");
      return;
    }
    setIsBuying(false);
    if (!result.ok && result.unauthorized) {
      const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
      router.push(`/login?next=${next}`);
    }
  }
  const stockUnit = normalizeStockUnit(product.stock_unit ?? product.stockUnit);
  const stockLabel = formatStockAvailability(
    product.remainingStock,
    stockUnit,
    product.status,
  );
  const lowStockThreshold = stockUnit === "kg" ? 2 : 5;

  return (
    <Card className="product-card">
      <div className="product-image">
        {product.image && !imageFailed ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={product.image}
            alt={product.name}
            className="product-card-image"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="missing-card-image"><Icon name="leaf" size={24} /><span>Image unavailable</span></div>
        )}
        <Badge tone={product.status === "sold-out" ? "ink" : "coral"}>
          {product.status === "sold-out" ? "Sold out" : `${discountPercentage}% off`}
        </Badge>
        <button className={saved ? "icon-button image-heart active" : "icon-button image-heart"} type="button" onClick={toggleWishlist} aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name}`} aria-pressed={saved}>
          <Icon name="heart" size={18} />
        </button>
      </div>
      <div className="product-info">
        <div className="product-meta"><span>{product.brand}</span><span>{product.category}</span></div>
        <h3><Link href={`/product/${product.id}`}>{product.name}</Link></h3>
        <div className="price-row">
          <strong>{productRepository.formatPrice(product.currentPrice)}</strong>
          <span className="original-price">{productRepository.formatPrice(product.originalPrice)}</span>
        </div>
        <div className="product-foot">
          <span className={product.remainingStock <= lowStockThreshold ? "stock-urgent" : ""}>{stockLabel}</span>
          <ExpiryCountdown
            expiryDate={product.expiry_date ?? product.expiryDate}
            dateType={product.date_type}
            category={product.category}
            compact
          />
        </div>
        <VerifiedCo2Impact
          category={product.category}
          quantity={1}
          stockUnit={stockUnit}
          compact
        />
        <div className="card-purchase-actions">
          <button
            className="card-add-button"
            type="button"
            onClick={handleAddToCart}
            disabled={isAdding || isBuying || unavailable}
          >
            <Icon name="bag" size={16} />
            {added ? "Added" : unavailable ? "Sold out" : "Add to cart"}
          </button>
          <button
            className="card-buy-now-button"
            type="button"
            onClick={() => void handleBuyNow()}
            disabled={isAdding || isBuying || unavailable}
          >
            {isBuying ? "Going to checkout…" : "Buy now"}
          </button>
        </div>
        {cartError && <p className="auth-error" role="alert">{cartError}</p>}
      </div>
    </Card>
  );
}

export function SectionHeading({ eyebrow, title, action, href = "/search" }: { eyebrow?: string; title: string; action?: string; href?: string }) {
  return (
    <div className="section-heading">
      <div>{eyebrow && <p className="eyebrow">{eyebrow}</p>}<h2>{title}</h2></div>
      {action && <Link className="text-link" href={href}>{action}<Icon name="arrow" size={16} /></Link>}
    </div>
  );
}

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { itemCount } = useCart();
  const [userName, setUserName] = useState("");
  const [userEmail, setUserEmail] = useState("");
  const [isSeller, setIsSeller] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(false);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();

    async function loadUser() {
      const { data: { user } } = await supabase.auth.getUser();
      setUserEmail(user?.email ?? "");

      if (!user) {
        setUserName("");
        setIsSeller(false);
        setIsAdmin(false);
        setIsSuperAdmin(false);
        return;
      }

      const profileQuery = await supabase
        .from("profiles")
        .select("full_name, is_seller, is_admin, admin_role")
        .eq("id", user.id)
        .maybeSingle();

      const profile = profileQuery.data ?? (
        await supabase
          .from("profiles")
          .select("full_name, is_seller")
          .eq("id", user.id)
          .maybeSingle()
      ).data;

      const admin = ("is_admin" in (profile || {}) ? (profile as { is_admin?: boolean }).is_admin : false) === true;
      const role = ("admin_role" in (profile || {})
        ? (profile as { admin_role?: string | null }).admin_role
        : null) || null;
      setIsSeller(profile?.is_seller === true);
      setIsAdmin(admin);
      setIsSuperAdmin(admin && role === "super_admin");
      setUserName(
        profile?.full_name?.trim()
          || user.user_metadata?.full_name
          || user.email?.split("@")[0]
          || "Account",
      );
    }

    loadUser();
    const { data: { subscription } } = supabase.auth.onAuthStateChange(() => {
      loadUser();
    });

    return () => subscription.unsubscribe();
  }, []);

  async function handleLogout() {
    const supabase = createSupabaseBrowserClient();
    const { error } = await supabase.auth.signOut();
    if (error) {
      console.error("Supabase logout error:", error);
      return;
    }
    setAccountMenuOpen(false);
    router.replace("/");
    router.refresh();
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" href="/">Clear <span>Cart</span><i>.</i></Link>
        <nav className="desktop-nav" aria-label="Primary navigation">
          <Link className={pathname === "/" ? "active" : ""} href="/">Shop</Link>
          <Link className={pathname.startsWith("/search") || pathname.startsWith("/category") ? "active" : ""} href="/search">Categories</Link>
          <Link className={pathname.startsWith("/seller") ? "active" : ""} href="/seller">
            {isSeller ? "Seller hub" : "Apply to sell"}
          </Link>
        </nav>
        <form className="search-box" action="/search">
          <Icon name="search" size={18} />
          <input name="q" placeholder="Search fresh finds..." aria-label="Search products" />
        </form>
        <div className="header-actions">
          <Link className="header-action" href="/wishlist" aria-label="Wishlist"><Icon name="heart" /></Link>
          <Link className="header-action bag-action" href="/cart" aria-label={`Cart with ${itemCount} items`}><Icon name="bag" /><b>{itemCount}</b></Link>
          {userName && (
            <Link className="header-action" href="/account/orders" aria-label="My Orders"><Icon name="orders" size={21} /></Link>
          )}
          {userName ? (
            <div className="account-menu">
              <button
                className="account-menu-trigger"
                type="button"
                aria-expanded={accountMenuOpen}
                onClick={() => setAccountMenuOpen((open) => !open)}
              >
                <span className="avatar">{userName.charAt(0).toUpperCase()}</span>
                <span className="account-name">{userName}</span>
              </button>
              {accountMenuOpen && (
                <div className="account-dropdown">
                  <span>{userEmail}</span>
                  <Link href="/account" onClick={() => setAccountMenuOpen(false)}>Account</Link>
                  <Link href="/account/orders" onClick={() => setAccountMenuOpen(false)}>My Orders</Link>
                  <Link href="/account/impact" onClick={() => setAccountMenuOpen(false)}>My Impact</Link>
                  {isSeller && (
                    <Link href="/seller" onClick={() => setAccountMenuOpen(false)}>Seller Dashboard</Link>
                  )}
                  {!isSeller && (
                    <Link href="/seller" onClick={() => setAccountMenuOpen(false)}>Apply to sell</Link>
                  )}
                  {isAdmin && (
                    <Link href="/admin" onClick={() => setAccountMenuOpen(false)}>
                      {isSuperAdmin ? "Super Admin Dashboard" : "Admin Dashboard"}
                    </Link>
                  )}
                  <button type="button" onClick={handleLogout}>Log out</button>
                </div>
              )}
            </div>
          ) : (
            <div className="auth-links">
              <Link href="/login">Log in</Link>
              <Link className="auth-signup-link" href="/signup">Sign up</Link>
            </div>
          )}
        </div>
      </div>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        <Link className={pathname === "/" ? "active" : ""} href="/">Shop</Link>
        <Link className={pathname.startsWith("/search") || pathname.startsWith("/category") ? "active" : ""} href="/search">Categories</Link>
        <Link className={pathname.startsWith("/seller") ? "active" : ""} href="/seller">Sell</Link>
      </nav>
    </header>
  );
}

export function CategoryRail() {
  return (
    <div className="category-rail">
      {marketplaceCategories.map((category) => (
        <Link className="category-pill" href={category.slug === "all" ? "/search" : `/category/${category.slug}`} key={category.name}>
          <span className={`category-icon ${category.tone}`}>{category.symbol}</span>
          <span>{category.name}</span>
        </Link>
      ))}
    </div>
  );
}

export function TrustBar() {
  const items = [
    ["✓", "Verified sellers", "Every seller is reviewed"],
    ["↺", "Simple returns", "Shop with confidence"],
    ["♧", "Less waste", "Good products, rescued"],
  ];

  return (
    <section className="trust-bar container" aria-label="Why shop with Clear Cart">
      {items.map(([symbol, title, description]) => (
        <div className="trust-item" key={title}>
          <span className="trust-icon">{symbol}</span>
          <div><strong>{title}</strong><span>{description}</span></div>
        </div>
      ))}
    </section>
  );
}

export function FlashDeals({ products }: { products: readonly Product[] }) {
  return (
    <section className="flash-section">
      <div className="container">
        <div className="flash-heading">
          <div><Badge tone="coral"><Icon name="spark" size={14} /> Moving quickly</Badge><h2>Flash deals</h2><p>Great products, ready for a better ending.</p></div>
          <Link className="text-link" href="/search">Shop all deals <Icon name="arrow" size={16} /></Link>
        </div>
        <div className="product-grid flash-grid">{products.slice(0, 4).map((product) => <ProductCard key={product.id} product={product} />)}</div>
      </div>
    </section>
  );
}

export function SellerCta() {
  return (
    <section className="seller-cta container">
      <div className="seller-cta-copy">
        <Badge tone="mint"><Icon name="spark" size={14} /> For thoughtful businesses</Badge>
        <h2>Turn surplus into<br /><em>something good.</em></h2>
        <p>Join sellers who are recovering value, reaching new customers, and keeping quality products in use.</p>
        <Link className="button button-primary" href="/seller">
          Start selling with us <Icon name="arrow" size={17} />
        </Link>
      </div>
      <div className="seller-cta-art" aria-hidden="true">
        <div className="seller-circle circle-one" />
        <div className="seller-circle circle-two" />
        {/* No seller review/rating schema exists — keep a truthful CTA card instead of a fabricated score. */}
        <div className="seller-card seller-card-truthful">
          <span>SELLER ACCESS</span>
          <strong>Admin reviewed</strong>
          <small>Shops apply and wait for approval before they can list.</small>
        </div>
      </div>
    </section>
  );
}

export function SiteFooter() {
  return (
    <footer className="site-footer container">
      <div className="footer-brand"><Link className="brand" href="/">Clear <span>Cart</span><i>.</i></Link><p>Good products, better endings.</p></div>
      <div className="footer-links"><div><strong>Explore</strong><Link href="/search">All products</Link><Link href="/search?sort=discount">Best discounts</Link><Link href="/account/impact">My Impact</Link></div><div><strong>For sellers</strong><Link href="/seller">Sell with Clear Cart</Link><Link href="/seller">Seller guidelines</Link><Link href="/seller">Seller help</Link></div><div><strong>Help</strong><Link href="/account">Your account</Link><Link href="/account/orders">Orders & returns</Link><Link href="/account/settings">Contact us</Link></div></div>
      <div className="footer-bottom"><span>© 2026 Clear Cart · A fictional demo marketplace</span><span>English · BDT ৳</span></div>
    </footer>
  );
}
