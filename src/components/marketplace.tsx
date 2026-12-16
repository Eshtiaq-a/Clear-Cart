"use client";

import type { Product } from "@/data/products";
import { productRepository } from "@/lib/products";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { getWishlist, setWishlist } from "@/lib/demo-commerce";
import { useCart } from "./cart-provider";
import { useLocale } from "./locale-provider";
import { localizedProductName, type DisplayCurrency } from "@/lib/i18n";
import { marketplaceCategories } from "@/data/categories";
import { Badge, Card, Icon } from "./ui";
import { ExpiryCountdown } from "./expiry-countdown";
import {
  allocateFreshAuthSlot,
  type AuthSlot,
  getClientAuthSlot,
  isCurrentSlotSharedWithAnotherTab,
  withAuthSlotQuery,
} from "@/lib/auth-tab-slot";
import { createSupabaseBrowserClient, resetSupabaseBrowserClient } from "@/lib/supabase/client";
import { formatStockAvailability, normalizeStockUnit } from "@/lib/stock-unit";

export function ProductCard({ product, onWishlistChange }: { product: Product; onWishlistChange?: (saved: boolean) => void }) {
  const router = useRouter();
  const { locale, tr, formatPrice } = useLocale();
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
    } else if (result.unauthorized) {
      const next = encodeURIComponent(`${window.location.pathname}${window.location.search}`);
      router.push(`/login?next=${next}`);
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

  const sellerName = product.seller?.name ?? product.brand;

  return (
    <Card className="product-card">
      <Link className="product-image-link" href={`/product/${product.id}`} aria-label={`View ${product.name}`}>
        <div className="product-image">
          {product.image && !imageFailed ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={product.image}
              alt=""
              className="product-card-image"
              loading="lazy"
              decoding="async"
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div className="missing-card-image"><Icon name="leaf" size={24} /><span>Image unavailable</span></div>
          )}
          <Badge tone={unavailable ? "ink" : "coral"}>
            {unavailable ? tr("soldOut") : `${discountPercentage}${tr("offSuffix")}`}
          </Badge>
        </div>
      </Link>
      <button
        className={saved ? "icon-button image-heart active" : "icon-button image-heart"}
        type="button"
        onClick={toggleWishlist}
        aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name}`}
        aria-pressed={saved}
      >
        <Icon name="heart" size={18} />
      </button>
      <div className="product-info">
        <div className="product-meta">
          <span>{product.category}</span>
          <span className="product-seller">{sellerName}</span>
        </div>
        <h3><Link href={`/product/${product.id}`}>{localizedProductName(product, locale)}</Link></h3>
        <div className="price-row">
          <strong>{formatPrice(product.currentPrice)}</strong>
          {product.originalPrice > product.currentPrice ? (
            <span className="original-price">{formatPrice(product.originalPrice)}</span>
          ) : null}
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
        <div className="card-purchase-actions">
          <button
            className="card-add-button"
            type="button"
            onClick={handleAddToCart}
            disabled={isAdding || isBuying || unavailable}
          >
            <Icon name="bag" size={16} />
            {added ? tr("added") : unavailable ? tr("soldOut") : tr("addToCart")}
          </button>
          <button
            className="card-buy-now-button"
            type="button"
            onClick={() => void handleBuyNow()}
            disabled={isAdding || isBuying || unavailable}
          >
            {isBuying ? tr("goingToCheckout") : tr("buyNow")}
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

type HeaderUserState = {
  userName: string;
  userEmail: string;
  isSeller: boolean;
  isAdmin: boolean;
  isSuperAdmin: boolean;
  at: number;
};

/** Survives client-side route changes per tab slot so the header never flashes logged-out. */
const headerUserCacheBySlot = new Map<AuthSlot, HeaderUserState>();
const HEADER_CACHE_TTL_MS = 120_000;

export function SiteHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const { itemCount } = useCart();
  const { locale, toggleLocale, tr } = useLocale();
  const initialCached =
    typeof window !== "undefined" ? headerUserCacheBySlot.get(getClientAuthSlot()) : undefined;
  const [userName, setUserName] = useState(() => initialCached?.userName ?? "");
  const [userEmail, setUserEmail] = useState(() => initialCached?.userEmail ?? "");
  const [isSeller, setIsSeller] = useState(() => initialCached?.isSeller ?? false);
  const [isAdmin, setIsAdmin] = useState(() => initialCached?.isAdmin ?? false);
  const [isSuperAdmin, setIsSuperAdmin] = useState(() => initialCached?.isSuperAdmin ?? false);
  const [tabSlot, setTabSlot] = useState<AuthSlot>(() =>
    typeof window !== "undefined" ? getClientAuthSlot() : "default",
  );
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  useEffect(() => {
    let activeSubscription: { unsubscribe: () => void } | null = null;

    async function loadUser(force = false) {
      const slot = getClientAuthSlot();
      setTabSlot(slot);
      const cached = headerUserCacheBySlot.get(slot);
      if (!force && cached && Date.now() - cached.at < HEADER_CACHE_TTL_MS) {
        setUserName(cached.userName);
        setUserEmail(cached.userEmail);
        setIsSeller(cached.isSeller);
        setIsAdmin(cached.isAdmin);
        setIsSuperAdmin(cached.isSuperAdmin);
        return;
      }

      const supabase = createSupabaseBrowserClient(slot);
      const { data: { user } } = await supabase.auth.getUser();
      setUserEmail(user?.email ?? "");

      if (!user) {
        setUserName("");
        setIsSeller(false);
        setIsAdmin(false);
        setIsSuperAdmin(false);
        headerUserCacheBySlot.set(slot, {
          userName: "",
          userEmail: "",
          isSeller: false,
          isAdmin: false,
          isSuperAdmin: false,
          at: Date.now(),
        });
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
      const resolvedName =
        profile?.full_name?.trim()
        || user.user_metadata?.full_name
        || user.email?.split("@")[0]
        || "Account";
      setIsSeller(profile?.is_seller === true);
      setIsAdmin(admin);
      setIsSuperAdmin(admin && role === "super_admin");
      setUserName(resolvedName);
      headerUserCacheBySlot.set(slot, {
        userName: resolvedName,
        userEmail: user.email ?? "",
        isSeller: profile?.is_seller === true,
        isAdmin: admin,
        isSuperAdmin: admin && role === "super_admin",
        at: Date.now(),
      });
    }

    function bindAuthListener() {
      activeSubscription?.unsubscribe();
      const slot = getClientAuthSlot();
      const supabase = createSupabaseBrowserClient(slot);
      const cached = headerUserCacheBySlot.get(slot);
      const cacheFresh = Boolean(cached && Date.now() - cached.at < HEADER_CACHE_TTL_MS);
      const { data: { subscription } } = supabase.auth.onAuthStateChange((event) => {
        if (event === "INITIAL_SESSION" && cacheFresh) return;
        headerUserCacheBySlot.delete(getClientAuthSlot());
        window.setTimeout(() => {
          void loadUser(true);
        }, 0);
      });
      activeSubscription = subscription;
    }

    void loadUser(false);
    bindAuthListener();

    function onSlotOrAuthChange() {
      headerUserCacheBySlot.delete(getClientAuthSlot());
      bindAuthListener();
      void loadUser(true);
    }

    function refreshOnFocus() {
      if (!document.hidden) void loadUser(true);
    }
    window.addEventListener("clearcart:auth-slot-changed", onSlotOrAuthChange);
    window.addEventListener("clearcart:auth-changed", onSlotOrAuthChange);
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);

    return () => {
      activeSubscription?.unsubscribe();
      window.removeEventListener("clearcart:auth-slot-changed", onSlotOrAuthChange);
      window.removeEventListener("clearcart:auth-changed", onSlotOrAuthChange);
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, []);

  async function handleLogout() {
    const currentSlot = getClientAuthSlot();
    if (isCurrentSlotSharedWithAnotherTab()) {
      const fresh = allocateFreshAuthSlot();
      headerUserCacheBySlot.delete(fresh);
      setAccountMenuOpen(false);
      router.replace(withAuthSlotQuery("/", fresh));
      router.refresh();
      return;
    }

    const supabase = createSupabaseBrowserClient(currentSlot);
    const { error } = await supabase.auth.signOut({ scope: "local" });
    headerUserCacheBySlot.delete(currentSlot);
    resetSupabaseBrowserClient(currentSlot);
    if (error) {
      console.error("Supabase logout error:", error);
      return;
    }
    window.dispatchEvent(new Event("clearcart:auth-changed"));
    setAccountMenuOpen(false);
    router.replace(withAuthSlotQuery("/", currentSlot));
    router.refresh();
  }

  async function handleSwitchAccount() {
    const currentSlot = getClientAuthSlot();
    let targetSlot = currentSlot;
    if (isCurrentSlotSharedWithAnotherTab()) {
      targetSlot = allocateFreshAuthSlot();
      headerUserCacheBySlot.delete(targetSlot);
    } else {
      const supabase = createSupabaseBrowserClient(currentSlot);
      await supabase.auth.signOut({ scope: "local" });
      headerUserCacheBySlot.delete(currentSlot);
      resetSupabaseBrowserClient(currentSlot);
      window.dispatchEvent(new Event("clearcart:auth-changed"));
    }
    setAccountMenuOpen(false);
    router.replace(withAuthSlotQuery("/login", targetSlot));
    router.refresh();
  }

  function handleOpenNewAccountTab() {
    setAccountMenuOpen(false);
    window.open("/login?acct=new", "_blank", "noopener");
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" href={withAuthSlotQuery("/", tabSlot)} aria-label="Clear Cart home">Clear <span>Cart</span></Link>
        <nav className="desktop-nav" aria-label="Primary navigation">
          <Link className={pathname === "/" ? "active" : ""} href={withAuthSlotQuery("/", tabSlot)}>{tr("navShop")}</Link>
          <Link className={pathname.startsWith("/search") || pathname.startsWith("/category") ? "active" : ""} href={withAuthSlotQuery("/search", tabSlot)}>{tr("navBrowse")}</Link>
          <Link className={pathname.startsWith("/seller") ? "active" : ""} href={withAuthSlotQuery("/seller", tabSlot)}>
            {isSeller ? tr("navSell") : tr("navSellWithUs")}
          </Link>
        </nav>
        <form className="search-box" action="/search" role="search">
          <Icon name="search" size={18} />
          <input name="q" placeholder={tr("searchPlaceholder")} aria-label="Search products" />
        </form>
        <div className="header-actions">
          <button
            type="button"
            className="locale-switch-pill"
            onClick={toggleLocale}
            aria-label={locale === "en" ? "Switch language to Bangla" : "Switch language to English"}
            title={locale === "en" ? "বাংলা ভাষায় দেখুন" : "Switch to English"}
          >
            <span className={locale === "en" ? "active" : ""}>EN</span>
            <i aria-hidden="true">/</i>
            <span className={locale === "bn" ? "active" : ""}>বাং</span>
          </button>
          <Link className="header-action has-label" href="/wishlist" aria-label="Wishlist" title="Wishlist">
            <Icon name="heart" />
            <span className="header-action-label">{tr("saved")}</span>
          </Link>
          <Link className="header-action bag-action has-label" href="/cart" aria-label={`Cart with ${itemCount} items`} title="Cart">
            <Icon name="bag" />
            <span className="header-action-label">{tr("cart")}</span>
            <b aria-hidden="true">{itemCount}</b>
          </Link>
          {userName && (
            <Link className="header-action has-label" href="/account/orders" aria-label="My orders" title="Orders">
              <Icon name="orders" size={21} />
              <span className="header-action-label">{tr("orders")}</span>
            </Link>
          )}
          {userName ? (
            <div className="account-menu">
              <button
                className="account-menu-trigger"
                type="button"
                aria-expanded={accountMenuOpen}
                aria-haspopup="menu"
                onClick={() => setAccountMenuOpen((open) => !open)}
              >
                <span className="avatar" aria-hidden="true">{userName.charAt(0).toUpperCase()}</span>
                <span className="account-name">{userName}</span>
              </button>
              {accountMenuOpen && (
                <div className="account-dropdown" role="menu">
                  <span>
                    {userEmail}
                    {tabSlot !== "default" ? ` · Tab ${tabSlot.replace("slot", "#")}` : ""}
                  </span>
                  <Link href={withAuthSlotQuery("/account", tabSlot)} role="menuitem" onClick={() => setAccountMenuOpen(false)}>{tr("account")}</Link>
                  <Link href={withAuthSlotQuery("/account/orders", tabSlot)} role="menuitem" onClick={() => setAccountMenuOpen(false)}>{tr("orders")}</Link>
                  <Link href={withAuthSlotQuery("/account/impact", tabSlot)} role="menuitem" onClick={() => setAccountMenuOpen(false)}>{tr("myImpact")}</Link>
                  {isSeller && (
                    <Link href={withAuthSlotQuery("/seller", tabSlot)} role="menuitem" onClick={() => setAccountMenuOpen(false)}>{tr("sellerDashboard")}</Link>
                  )}
                  {!isSeller && (
                    <Link href={withAuthSlotQuery("/seller", tabSlot)} role="menuitem" onClick={() => setAccountMenuOpen(false)}>{tr("applyToSell")}</Link>
                  )}
                  {isAdmin && (
                    <Link href={withAuthSlotQuery("/admin", tabSlot)} role="menuitem" onClick={() => setAccountMenuOpen(false)}>
                      {isSuperAdmin ? "Super admin" : "Admin"}
                    </Link>
                  )}
                  <button type="button" role="menuitem" onClick={handleOpenNewAccountTab}>
                    + Open another account tab
                  </button>
                  <button type="button" role="menuitem" onClick={handleSwitchAccount}>
                    {tr("switchAccount")} (this tab)
                  </button>
                  <button type="button" role="menuitem" onClick={handleLogout}>{tr("logOut")}</button>
                </div>
              )}
            </div>
          ) : (
            <div className="auth-links">
              <Link href="/login">{tr("logIn")}</Link>
              <Link className="auth-signup-link" href="/signup">{tr("signUp")}</Link>
            </div>
          )}
        </div>
      </div>
      <form className="mobile-search" action="/search" role="search">
        <Icon name="search" size={18} />
        <input name="q" placeholder={tr("searchPlaceholder")} aria-label="Search products" />
        <button type="submit">{tr("searchBtn")}</button>
      </form>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        <Link className={pathname === "/" ? "active" : ""} href="/">{tr("navShop")}</Link>
        <Link className={pathname.startsWith("/search") || pathname.startsWith("/category") ? "active" : ""} href="/search">{tr("navBrowse")}</Link>
        <Link className={pathname.startsWith("/cart") ? "active" : ""} href="/cart">
          {tr("cart")}{itemCount > 0 ? ` (${itemCount})` : ""}
        </Link>
        <Link className={pathname.startsWith("/account") || pathname.startsWith("/login") ? "active" : ""} href={userName ? "/account" : "/login"}>
          {userName ? tr("account") : tr("logIn")}
        </Link>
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
  const { tr } = useLocale();
  const items = [
    ["1", tr("trust1Title"), tr("trust1Desc")],
    ["2", tr("trust2Title"), tr("trust2Desc")],
    ["3", tr("trust3Title"), tr("trust3Desc")],
  ];

  return (
    <section className="trust-bar container" aria-label="Why shop with Clear Cart">
      {items.map(([symbol, title, description]) => (
        <div className="trust-item" key={title}>
          <span className="trust-icon" aria-hidden="true">{symbol}</span>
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
          <div>
            <Badge tone="coral">Going soon</Badge>
            <h2>More to rescue</h2>
            <p>Additional discounted listings from the live catalog.</p>
          </div>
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
        <Badge tone="mint">For sellers</Badge>
        <h2>List surplus stock<br /><em>before it expires.</em></h2>
        <p>Apply once, get reviewed by Clear Cart, then manage listings, pricing help, and orders from your seller hub.</p>
        <Link className="button button-primary" href="/seller">
          Open seller hub <Icon name="arrow" size={17} />
        </Link>
      </div>
      <div className="seller-cta-art" aria-hidden="true">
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
  const { locale, tr, region, currency, setCurrency } = useLocale();
  return (
    <footer className="site-footer container">
      <div className="footer-brand">
        <Link className="brand" href="/">Clear <span>Cart</span></Link>
        <p>{tr("footerTagline")}</p>
      </div>
      <div className="footer-links">
        <div>
          <strong>{tr("navShop")}</strong>
          <Link href="/search">All products</Link>
          <Link href="/search?sort=discount">Biggest discounts</Link>
          <Link href="/showcase">Live AI Demo &amp; Simulator</Link>
          <Link href="/account/impact">{tr("myImpact")}</Link>
        </div>
        <div>
          <strong>{tr("navSell")}</strong>
          <Link href="/seller">{tr("sellerDashboard")}</Link>
          <Link href="/seller">{tr("applyToSell")}</Link>
        </div>
        <div>
          <strong>{tr("account")}</strong>
          <Link href="/account">Overview</Link>
          <Link href="/account/orders">{tr("orders")}</Link>
          <Link href="/account/settings">Settings</Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© 2026 Clear Cart · {region.name} ({region.timezone})</span>
        <label className="footer-currency-label">
          <span>{locale === "bn" ? "বাংলা" : "English"} · Display currency</span>
          <select
            aria-label="Display currency"
            value={currency}
            onChange={(e) => setCurrency(e.target.value as DisplayCurrency)}
          >
            <option value="BDT">BDT ৳</option>
            <option value="USD">USD $</option>
            <option value="INR">INR ₹</option>
            <option value="SGD">SGD S$</option>
            <option value="GBP">GBP £</option>
          </select>
        </label>
      </div>
    </footer>
  );
}
