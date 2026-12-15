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
              onError={() => setImageFailed(true)}
            />
          ) : (
            <div className="missing-card-image"><Icon name="leaf" size={24} /><span>Image unavailable</span></div>
          )}
          <Badge tone={unavailable ? "ink" : "coral"}>
            {unavailable ? "Sold out" : `${discountPercentage}% off`}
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
        <h3><Link href={`/product/${product.id}`}>{product.name}</Link></h3>
        <div className="price-row">
          <strong>{productRepository.formatPrice(product.currentPrice)}</strong>
          {product.originalPrice > product.currentPrice ? (
            <span className="original-price">{productRepository.formatPrice(product.originalPrice)}</span>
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
      window.setTimeout(() => {
        void loadUser();
      }, 0);
    });

    function refreshOnFocus() {
      if (!document.hidden) loadUser();
    }
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);

    return () => {
      subscription.unsubscribe();
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
    };
  }, [pathname]);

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

  async function handleSwitchAccount() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    setAccountMenuOpen(false);
    router.replace("/login");
    router.refresh();
  }

  return (
    <header className="site-header">
      <div className="header-inner">
        <Link className="brand" href="/" aria-label="Clear Cart home">Clear <span>Cart</span></Link>
        <nav className="desktop-nav" aria-label="Primary navigation">
          <Link className={pathname === "/" ? "active" : ""} href="/">Shop</Link>
          <Link className={pathname.startsWith("/search") || pathname.startsWith("/category") ? "active" : ""} href="/search">Browse</Link>
          <Link className={pathname.startsWith("/seller") ? "active" : ""} href="/seller">
            {isSeller ? "Sell" : "Sell with us"}
          </Link>
        </nav>
        <form className="search-box" action="/search" role="search">
          <Icon name="search" size={18} />
          <input name="q" placeholder="Search food deals…" aria-label="Search products" />
        </form>
        <div className="header-actions">
          <Link className="header-action has-label" href="/wishlist" aria-label="Wishlist" title="Wishlist">
            <Icon name="heart" />
            <span className="header-action-label">Saved</span>
          </Link>
          <Link className="header-action bag-action has-label" href="/cart" aria-label={`Cart with ${itemCount} items`} title="Cart">
            <Icon name="bag" />
            <span className="header-action-label">Cart</span>
            <b aria-hidden="true">{itemCount}</b>
          </Link>
          {userName && (
            <Link className="header-action has-label" href="/account/orders" aria-label="My orders" title="Orders">
              <Icon name="orders" size={21} />
              <span className="header-action-label">Orders</span>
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
                  <span>{userEmail}</span>
                  <Link href="/account" role="menuitem" onClick={() => setAccountMenuOpen(false)}>Account</Link>
                  <Link href="/account/orders" role="menuitem" onClick={() => setAccountMenuOpen(false)}>Orders</Link>
                  <Link href="/account/impact" role="menuitem" onClick={() => setAccountMenuOpen(false)}>My impact</Link>
                  {isSeller && (
                    <Link href="/seller" role="menuitem" onClick={() => setAccountMenuOpen(false)}>Seller dashboard</Link>
                  )}
                  {!isSeller && (
                    <Link href="/seller" role="menuitem" onClick={() => setAccountMenuOpen(false)}>Apply to sell</Link>
                  )}
                  {isAdmin && (
                    <Link href="/admin" role="menuitem" onClick={() => setAccountMenuOpen(false)}>
                      {isSuperAdmin ? "Super admin" : "Admin"}
                    </Link>
                  )}
                  <button type="button" role="menuitem" onClick={handleSwitchAccount}>
                    Switch account
                  </button>
                  <button type="button" role="menuitem" onClick={handleLogout}>Log out</button>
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
      <form className="mobile-search" action="/search" role="search">
        <Icon name="search" size={18} />
        <input name="q" placeholder="Search food deals…" aria-label="Search products" />
        <button type="submit">Search</button>
      </form>
      <nav className="mobile-nav" aria-label="Mobile navigation">
        <Link className={pathname === "/" ? "active" : ""} href="/">Shop</Link>
        <Link className={pathname.startsWith("/search") || pathname.startsWith("/category") ? "active" : ""} href="/search">Browse</Link>
        <Link className={pathname.startsWith("/cart") ? "active" : ""} href="/cart">
          Cart{itemCount > 0 ? ` (${itemCount})` : ""}
        </Link>
        <Link className={pathname.startsWith("/account") || pathname.startsWith("/login") ? "active" : ""} href={userName ? "/account" : "/login"}>
          {userName ? "Account" : "Log in"}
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
  const items = [
    ["1", "Reviewed sellers", "Shops are approved before they can list"],
    ["2", "Clear expiry details", "Know how long food stays good to buy"],
    ["3", "Cash on delivery", "Pay when your order arrives"],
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
  return (
    <footer className="site-footer container">
      <div className="footer-brand">
        <Link className="brand" href="/">Clear <span>Cart</span></Link>
        <p>Discounted surplus food from verified sellers — buy before it expires.</p>
      </div>
      <div className="footer-links">
        <div>
          <strong>Shop</strong>
          <Link href="/search">All products</Link>
          <Link href="/search?sort=discount">Biggest discounts</Link>
          <Link href="/account/impact">Your impact</Link>
        </div>
        <div>
          <strong>Sell</strong>
          <Link href="/seller">Seller hub</Link>
          <Link href="/seller">Apply to sell</Link>
        </div>
        <div>
          <strong>Account</strong>
          <Link href="/account">Overview</Link>
          <Link href="/account/orders">Orders</Link>
          <Link href="/account/settings">Settings</Link>
        </div>
      </div>
      <div className="footer-bottom">
        <span>© 2026 Clear Cart</span>
        <span>English · BDT ৳</span>
      </div>
    </footer>
  );
}
