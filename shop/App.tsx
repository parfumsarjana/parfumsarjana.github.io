import { useEffect, useMemo, useState } from 'react';
import {
  Check,
  ChevronDown,
  LayoutGrid,
  MapPin,
  MoreHorizontal,
  PackageSearch,
  ShoppingCart,
  Star,
  ThumbsUp,
  TicketCheck,
  Truck,
  X,
} from 'lucide-react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  onSnapshot,
  query,
  where,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './firebase';
import {
  DEFAULT_STORE_SETTINGS,
  STARTER_PRODUCTS,
} from './seedData';
import {
  ADMIN_EMAIL,
  CATEGORIES,
  formatCompactIdr,
  formatSoldCount,
  type CartItem,
  type Product,
  type ProductVariant,
  type Promo,
  type StoreSettings,
} from './types';
import { Navbar, type ActivePage } from './components/Navbar';
import { ImageWithFallback } from './components/ImageWithFallback';
import { ProductDetailModal } from './components/ProductDetailModal';
import { CartDrawer } from './components/CartDrawer';
import { CheckoutView } from './components/CheckoutView';
import { OrderTrackingView } from './components/OrderTrackingView';
import { AdminDashboard } from './components/AdminDashboard';

const CART_STORAGE_KEY = 'ps_shop_cart_v1';

function getPageFromPath(pathname: string): ActivePage {
  if (/^\/shop\/admin\/?$/i.test(pathname)) return 'admin';
  if (/^\/shop\/cek-pesanan\/?$/i.test(pathname)) return 'tracking';
  if (/^\/shop\/checkout\/?$/i.test(pathname)) return 'checkout';
  return 'store';
}

function getPathForPage(page: ActivePage): string {
  if (page === 'admin') return '/shop/admin/';
  if (page === 'tracking') return '/shop/cek-pesanan';
  if (page === 'checkout') return '/shop/checkout';
  return '/shop/';
}

export default function App({
  initialPage,
}: {
  initialPage?: ActivePage;
} = {}) {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [firestoreProducts, setFirestoreProducts] = useState<Product[]>([]);
  const [productsLoaded, setProductsLoaded] = useState(false);
  const [storeSettings, setStoreSettings] = useState<StoreSettings>(
    DEFAULT_STORE_SETTINGS,
  );

  const [activePage, setActivePage] = useState<ActivePage>(
    () => initialPage ?? getPageFromPath(window.location.pathname),
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<string>('Semua');
  const [categoryModalOpen, setCategoryModalOpen] = useState(false);

  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [cartOpen, setCartOpen] = useState(false);
  const [cartNotice, setCartNotice] = useState('');
  const [appliedPromo, setAppliedPromo] = useState<Promo | null>(null);
  const [appliedShippingPromo, setAppliedShippingPromo] =
    useState<Promo | null>(null);

  const [trackingTarget, setTrackingTarget] = useState<{
    orderCode: string;
    last4: string;
    gatewayRedirectUrl?: string | null;
    biteshipOrderId?: string | null;
    biteshipError?: string | null;
  }>({
    orderCode: '',
    last4: '',
    gatewayRedirectUrl: null,
    biteshipOrderId: null,
    biteshipError: null,
  });

  const [cartItems, setCartItems] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem(CART_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // Ignore storage errors
    }
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cartItems));
    } catch {
      // Ignore storage quota errors
    }
  }, [cartItems]);

  useEffect(() => {
    testConnection();
    const unsubAuth = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);
    });
    const onPopState = () => {
      setActivePage(getPageFromPath(window.location.pathname));
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      unsubAuth();
      window.removeEventListener('popstate', onPopState);
    };
  }, []);

  const isAdmin =
    Boolean(user?.emailVerified) &&
    user?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  useEffect(() => {
    if (!authReady) return;

    const productsRef = isAdmin
      ? collection(db, 'products')
      : query(collection(db, 'products'), where('active', '==', true));

    const unsubProducts = onSnapshot(
      productsRef,
      (snap) => {
        const list = snap.docs.map((d) => ({
          ...(d.data() as Omit<Product, 'id'>),
          id: d.id,
        }));
        setFirestoreProducts(list);
        setProductsLoaded(true);
      },
      (err) => {
        setProductsLoaded(true);
        handleFirestoreError(err, OperationType.LIST, 'products');
      },
    );

    const unsubSettings = onSnapshot(
      doc(db, 'storeSettings', 'main'),
      (snap) => {
        if (snap.exists()) {
          setStoreSettings(snap.data() as StoreSettings);
        }
      },
      () => {
        // Use default settings if storeSettings/main not yet created
      },
    );

    return () => {
      unsubProducts();
      unsubSettings();
    };
  }, [authReady, isAdmin]);

  const catalogProducts = useMemo(() => {
    if (firestoreProducts.length > 0) {
      return isAdmin
        ? firestoreProducts
        : firestoreProducts.filter((p) => p.active);
    }
    return productsLoaded ? STARTER_PRODUCTS : STARTER_PRODUCTS;
  }, [firestoreProducts, productsLoaded, isAdmin]);

  const storefrontProducts = useMemo(
    () => catalogProducts.filter((p) => p.active),
    [catalogProducts],
  );

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = storefrontProducts.filter((product) => {
      const productCats =
        Array.isArray(product.categories) && product.categories.length > 0
          ? product.categories
          : [product.category];
      const matchCategory =
        selectedCategory === 'Semua' || productCats.includes(selectedCategory);
      const matchQuery =
        !q ||
        product.title.toLowerCase().includes(q) ||
        productCats.some((c) => c.toLowerCase().includes(q)) ||
        product.variants.some((v) =>
          (v.sku || '').toLowerCase().includes(q),
        ) ||
        product.notesTop.toLowerCase().includes(q) ||
        product.notesMiddle.toLowerCase().includes(q) ||
        product.notesBase.toLowerCase().includes(q);
      return matchCategory && matchQuery;
    });

    return [...list].sort((a, b) => b.soldCount - a.soldCount);
  }, [storefrontProducts, searchQuery, selectedCategory]);

  const totalCartCount = cartItems.reduce((sum, item) => sum + item.quantity, 0);
  const selectedCheckoutItems = cartItems.filter((item) => item.selected);

  const showNotice = (msg: string) => {
    setCartNotice(msg);
    window.setTimeout(() => setCartNotice(''), 2400);
  };

  const handleAddToCart = (
    product: Product,
    variant: ProductVariant,
    quantity: number,
    buyNow: boolean,
  ) => {
    const key = `${product.id}__${variant.id}`;
    const minOrder = Math.max(1, product.minOrderQty || 1);
    const maxCap =
      product.maxOrderQty && product.maxOrderQty > 0
        ? Math.min(variant.stock, product.maxOrderQty)
        : variant.stock;
    const itemOriginalPrice = Number(
      variant.originalPrice ?? product.originalPrice ?? 0,
    );

    setCartItems((prev) => {
      const existingIdx = prev.findIndex((i) => i.key === key);
      if (existingIdx >= 0) {
        return prev.map((item, idx) =>
          idx === existingIdx
            ? {
                ...item,
                sku: variant.sku || item.sku || '',
                originalPrice: itemOriginalPrice,
                quantity: Math.max(
                  minOrder,
                  Math.min(maxCap, item.quantity + quantity),
                ),
                selected: true,
              }
            : buyNow
              ? { ...item, selected: false }
              : item,
        );
      }

      const nextBase = buyNow
        ? prev.map((i) => ({ ...i, selected: false }))
        : prev;

      return [
        ...nextBase,
        {
          key,
          productId: product.id,
          title: product.title,
          imageUrl:
            (Array.isArray(product.images) && product.images[0]) ||
            product.imageUrl,
          variantId: variant.id,
          variantLabel: variant.label,
          sku: variant.sku || '',
          price: variant.price,
          originalPrice: itemOriginalPrice,
          weightGrams: variant.weightGrams,
          stock: variant.stock,
          quantity: Math.max(minOrder, Math.min(maxCap, quantity)),
          selected: true,
        },
      ];
    });

    setDetailProduct(null);
    if (buyNow) {
      setCartOpen(false);
      handleNavigate('checkout');
    } else {
      showNotice(`${product.title} (${variant.label}) masuk ke keranjang.`);
    }
  };

  const handleChangeCartVariant = (
    oldKey: string,
    product: Product,
    variant: ProductVariant,
  ) => {
    const newKey = `${product.id}__${variant.id}`;
    if (newKey === oldKey) return;
    const minOrder = Math.max(1, product.minOrderQty || 1);
    const maxCap =
      product.maxOrderQty && product.maxOrderQty > 0
        ? Math.min(variant.stock, product.maxOrderQty)
        : variant.stock;
    const itemOriginalPrice = Number(
      variant.originalPrice ?? product.originalPrice ?? 0,
    );

    setCartItems((prev) => {
      const target = prev.find((i) => i.key === oldKey);
      if (!target) return prev;
      const existing = prev.find((i) => i.key === newKey);
      if (existing) {
        return prev
          .filter((i) => i.key !== oldKey)
          .map((i) =>
            i.key === newKey
              ? {
                  ...i,
                  sku: variant.sku || '',
                  originalPrice: itemOriginalPrice,
                  quantity: Math.max(
                    minOrder,
                    Math.min(maxCap, i.quantity + target.quantity),
                  ),
                  selected: true,
                }
              : i,
          );
      }
      return prev.map((i) =>
        i.key === oldKey
          ? {
              ...i,
              key: newKey,
              variantId: variant.id,
              variantLabel: variant.label,
              sku: variant.sku || '',
              price: variant.price,
              originalPrice: itemOriginalPrice,
              weightGrams: variant.weightGrams,
              stock: variant.stock,
              quantity: Math.max(minOrder, Math.min(maxCap, i.quantity)),
            }
          : i,
      );
    });
  };

  const handleNavigate = (page: ActivePage, sectionId?: string) => {
    const targetPath = getPathForPage(page);
    if (
      (initialPage === 'admin' && page !== 'admin') ||
      (initialPage !== 'admin' && page === 'admin')
    ) {
      window.location.assign(targetPath);
      return;
    }
    setActivePage(page);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    if (sectionId) {
      window.setTimeout(() => {
        if (sectionId === 'top') {
          window.scrollTo({ top: 0, behavior: 'smooth' });
        } else {
          document
            .getElementById(sectionId)
            ?.scrollIntoView({ behavior: 'smooth' });
        }
      }, 40);
    } else {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const showStoreNavbar =
    activePage === 'store' && !detailProduct && !cartOpen;
  const globalBadgeLabel =
    storeSettings.badgeLabel !== undefined
      ? storeSettings.badgeLabel.trim()
      : 'Mall | ORI';
  const globalBadgeColor = storeSettings.badgeColor?.trim() || '#d0011b';
  const globalPromoLabel = (storeSettings.promoLabel || '').trim();
  const globalStoreRating =
    typeof storeSettings.storeRating === 'number' &&
    storeSettings.storeRating > 0
      ? storeSettings.storeRating
      : 5.0;
  const globalShippingEstimate =
    storeSettings.shippingEstimate !== undefined
      ? storeSettings.shippingEstimate.trim()
      : '1-3 Hari';
  const globalLocationLabel =
    storeSettings.locationLabel !== undefined
      ? storeSettings.locationLabel.trim()
      : 'Kartasura, Solo';

  return (
    <div id="top" className="min-h-screen flex flex-col bg-white text-slate-900">
      {showStoreNavbar && (
        <Navbar
          activePage={activePage}
          cartCount={totalCartCount}
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          onNavigate={handleNavigate}
          onOpenCart={() => setCartOpen(true)}
        />
      )}

      {cartNotice && (
        <div className="fixed bottom-5 right-5 z-40 px-4 py-3 rounded-lg bg-slate-900 text-white text-xs font-medium shadow-lg">
          {cartNotice}
        </div>
      )}

      <main className="flex-1">
        {activePage === 'store' && (
          <>
            {!detailProduct && !cartOpen && (
              <div className="fixed top-16 inset-x-0 z-30 bg-white/95 backdrop-blur-sm border-b border-slate-200">
                <div className="max-w-7xl mx-auto px-3 sm:px-6 py-2.5 grid grid-cols-2 sm:flex sm:items-center gap-2.5 sm:gap-3">
                  <button
                    type="button"
                    onClick={() => setCategoryModalOpen(true)}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-900 text-white hover:bg-neutral-800 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <LayoutGrid className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">
                      {selectedCategory === 'Semua'
                        ? 'Kategori'
                        : selectedCategory}
                    </span>
                    <ChevronDown className="w-3.5 h-3.5 shrink-0 opacity-80" />
                  </button>

                  <button
                    type="button"
                    onClick={() => handleNavigate('tracking')}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold bg-slate-100 text-slate-800 hover:bg-slate-200 transition-colors whitespace-nowrap cursor-pointer"
                  >
                    <PackageSearch className="w-3.5 h-3.5 shrink-0" />
                    <span>Cek Pesanan</span>
                  </button>
                </div>
              </div>
            )}

            <section
              id="katalog"
              className="max-w-7xl mx-auto px-3 sm:px-6 pt-[130px] sm:pt-[136px] pb-6"
            >
              {filteredProducts.length === 0 ? (
                <div className="my-8 border border-slate-200 rounded-2xl p-10 sm:p-12 text-center">
                  <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto mb-3" />
                  <p className="text-base font-semibold text-slate-900">
                    Produk tidak ditemukan
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    Coba kata kunci aroma lain atau atur ulang filter kategori.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      setSelectedCategory('Semua');
                    }}
                    className="mt-5 px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:border-slate-900 cursor-pointer"
                  >
                    Tampilkan Semua Produk
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-2.5 sm:gap-4">
                  {filteredProducts.map((product) => {
                    const soldOut = product.totalStock <= 0;
                    const badgeText = globalBadgeLabel;
                    const cheapestVariant =
                      product.variants.find(
                        (v) => v.price === product.minPrice,
                      ) || product.variants[0];
                    const originalPrice = Number(
                      cheapestVariant?.originalPrice ??
                        product.originalPrice ??
                        0,
                    );
                    const hasDiscount = originalPrice > product.minPrice;
                    const discountPct = hasDiscount
                      ? Math.round(
                          ((originalPrice - product.minPrice) / originalPrice) *
                            100,
                        )
                      : 0;
                    const promoLabel = globalPromoLabel;
                    const rating = globalStoreRating;
                    const shippingEstimate = globalShippingEstimate;
                    const locationLabel = globalLocationLabel;
                    const primaryImage =
                      (Array.isArray(product.images) && product.images[0]) ||
                      product.imageUrl;

                    return (
                      <article
                        key={product.id}
                        onClick={() => setDetailProduct(product)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            setDetailProduct(product);
                          }
                        }}
                        className="group bg-white border border-slate-200 rounded-lg overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md hover:border-slate-300 cursor-pointer text-left"
                      >
                        <div className="aspect-square w-full bg-white overflow-hidden relative border-b border-slate-100">
                          <ImageWithFallback
                            src={primaryImage}
                            alt={product.title}
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
                          />
                          {soldOut && (
                            <div className="absolute inset-0 bg-black/45 flex items-center justify-center">
                              <span className="px-2.5 py-1 rounded bg-black/80 text-white text-[11px] font-semibold">
                                Stok Habis
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="p-2.5 sm:p-3 flex-1 flex flex-col gap-1.5">
                          <h3 className="text-xs sm:text-[13px] text-slate-900 font-normal leading-[1.35] line-clamp-2 min-h-[2.2rem]">
                            {badgeText && (
                              <span
                                style={{ backgroundColor: globalBadgeColor }}
                                className="inline-flex items-center text-white text-[10px] font-bold px-1.5 py-[1px] rounded-[3px] mr-1.5 align-middle leading-tight tracking-tight"
                              >
                                {badgeText.includes('|') ? (
                                  <>
                                    <span className="font-medium">
                                      {badgeText.split('|')[0].trim()}
                                    </span>
                                    <span className="mx-1 opacity-75 font-normal">
                                      |
                                    </span>
                                    <span>
                                      {badgeText
                                        .split('|')
                                        .slice(1)
                                        .join('|')
                                        .trim()}
                                    </span>
                                  </>
                                ) : (
                                  badgeText
                                )}
                              </span>
                            )}
                            <span className="align-middle">{product.title}</span>
                          </h3>

                          <div className="flex items-center justify-between gap-1 pt-0.5">
                            <div className="flex items-baseline gap-1 min-w-0 flex-wrap">
                              <span className="text-[#ee4d2d] text-sm sm:text-base font-bold tabular-nums leading-none">
                                {formatCompactIdr(product.minPrice)}
                              </span>
                              {hasDiscount && (
                                <>
                                  <span className="text-[10px] sm:text-[11px] text-slate-400 line-through tabular-nums truncate">
                                    {formatCompactIdr(originalPrice)}
                                  </span>
                                  {discountPct > 0 && (
                                    <span className="bg-[#feeeea] text-[#ee4d2d] text-[10px] font-semibold px-1 py-0.5 rounded-[3px] tabular-nums shrink-0 leading-none">
                                      -{discountPct}%
                                    </span>
                                  )}
                                </>
                              )}
                            </div>
                            {(hasDiscount || promoLabel) && (
                              <TicketCheck className="w-3.5 h-3.5 text-[#ee4d2d] shrink-0" />
                            )}
                          </div>

                          {promoLabel && (
                            <div className="inline-flex items-center gap-1 bg-[#f66024] text-white text-[10px] sm:text-[11px] font-semibold px-1.5 py-0.5 rounded-[3px] w-fit max-w-full">
                              <ThumbsUp className="w-2.5 h-2.5 shrink-0 fill-white" />
                              <span className="truncate">{promoLabel}</span>
                            </div>
                          )}

                          <div className="flex items-center gap-1.5 pt-0.5">
                            <span className="inline-flex items-center gap-0.5 px-1 py-[1px] rounded-[3px] border border-amber-300 bg-amber-50/80 text-[10px] sm:text-[11px] font-semibold text-slate-800 tabular-nums shrink-0 leading-tight">
                              <Star className="w-2.5 h-2.5 fill-amber-400 text-amber-400" />
                              <span>{rating.toFixed(1)}</span>
                            </span>
                            <span className="text-slate-200 text-xs">|</span>
                            <span className="text-[10px] sm:text-[11px] text-slate-500 tabular-nums truncate">
                              {formatSoldCount(product.soldCount)} terjual
                            </span>
                          </div>

                          <div className="mt-auto pt-1 flex items-center justify-between gap-1 text-[10px] sm:text-[11px]">
                            <div className="flex items-center gap-1 min-w-0">
                              {shippingEstimate && (
                                <>
                                  <Truck className="w-3.5 h-3.5 text-[#00bfa5] shrink-0" />
                                  <span className="text-[#00bfa5] font-medium shrink-0">
                                    {shippingEstimate}
                                  </span>
                                </>
                              )}
                              {shippingEstimate && locationLabel && (
                                <span className="text-slate-200">|</span>
                              )}
                              {locationLabel && (
                                <>
                                  <MapPin className="w-3 h-3 text-slate-400 shrink-0" />
                                  <span className="text-slate-500 truncate">
                                    {locationLabel}
                                  </span>
                                </>
                              )}
                            </div>
                            <MoreHorizontal className="w-4 h-4 text-slate-400 shrink-0" />
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </section>

            <section
              id="tentang"
              className="border-t border-slate-200 bg-slate-50/70"
            >
              <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
                <h2 className="font-display text-2xl font-semibold text-slate-900 mb-8">
                  Belanja Praktis Seperti Marketplace Favoritmu
                </h2>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-amber-700 tabular-nums">
                      01. Pilih Varian & Jumlah
                    </p>
                    <h3 className="text-base font-semibold text-slate-900">
                      Ukuran Fleksibel Mulai 10 ml
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Coba varian travel 10 ml sebelum membeli botol 50 ml, atau
                      langsung pilih Discovery Set untuk eksplorasi aroma.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-amber-700 tabular-nums">
                      02. Cek Ongkir & Pickup Cabang
                    </p>
                    <h3 className="text-base font-semibold text-slate-900">
                      Kirim Ekspedisi atau Ambil Gratis
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Tarif JNE, J&T, SiCepat, dan AnterAja dihitung berdasarkan
                      kode pos tujuan, atau ambil gratis di cabang UMS & UNS.
                    </p>
                  </div>
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-amber-700 tabular-nums">
                      03. QRIS, Transfer Bank & COD
                    </p>
                    <h3 className="text-base font-semibold text-slate-900">
                      Pembayaran Lengkap & Lacak Resi
                    </h3>
                    <p className="text-sm text-slate-600 leading-relaxed">
                      Checkout tanpa perlu buat akun pembeli, lalu pantau status
                      pengemasan hingga nomor resi lewat menu Cek Pesanan.
                    </p>
                  </div>
                </div>
              </div>
            </section>
          </>
        )}

        {activePage === 'checkout' && (
          <CheckoutView
            items={selectedCheckoutItems}
            storeSettings={storeSettings}
            appliedPromo={appliedPromo}
            appliedShippingPromo={appliedShippingPromo}
            onApplyPromo={setAppliedPromo}
            onApplyShippingPromo={setAppliedShippingPromo}
            onBack={() => handleNavigate('store')}
            onOrderCreated={({
              orderCode,
              whatsappLast4,
              gatewayRedirectUrl,
              biteshipOrderId,
              biteshipError,
            }) => {
              setCartItems((prev) => prev.filter((item) => !item.selected));
              setAppliedPromo(null);
              setAppliedShippingPromo(null);
              setTrackingTarget({
                orderCode,
                last4: whatsappLast4,
                gatewayRedirectUrl,
                biteshipOrderId,
                biteshipError,
              });
              handleNavigate('tracking');
            }}
          />
        )}

        {activePage === 'tracking' && (
          <OrderTrackingView
            initialOrderCode={trackingTarget.orderCode}
            initialLast4={trackingTarget.last4}
            gatewayRedirectUrl={trackingTarget.gatewayRedirectUrl}
            biteshipOrderId={trackingTarget.biteshipOrderId}
            biteshipError={trackingTarget.biteshipError}
            storeSettings={storeSettings}
            onBackToShop={() => handleNavigate('store', 'katalog')}
          />
        )}

        {activePage === 'admin' && (
          <AdminDashboard
            user={user}
            products={catalogProducts}
            storeSettings={storeSettings}
            onBackToShop={() => handleNavigate('store', 'top')}
          />
        )}
      </main>

      {activePage !== 'checkout' && (
        <footer className="border-t border-slate-200 bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 text-xs text-slate-500">
            <div>
              <p className="font-semibold text-slate-900">Parfum Sarjana</p>
              <p className="mt-1">
                Cabang UMS (Jl. Gatak 1 Kartasura) · Cabang UNS (Jl. Kartika
                Jebres)
              </p>
            </div>
            <div className="flex flex-wrap gap-5">
              <a href="/" className="hover:text-slate-900">
                Halaman Utama
              </a>
              <button
                type="button"
                onClick={() => handleNavigate('tracking')}
                className="hover:text-slate-900 cursor-pointer"
              >
                Cek Pesanan
              </button>
            </div>
          </div>
        </footer>
      )}

      <ProductDetailModal
        product={detailProduct}
        storeSettings={storeSettings}
        cartCount={totalCartCount}
        productCount={storefrontProducts.length}
        hasVouchers={Boolean(
          storeSettings.publicVouchers?.some((v) => v.active),
        )}
        onClose={() => setDetailProduct(null)}
        onOpenCart={() => setCartOpen(true)}
        onAddToCart={handleAddToCart}
      />

      <CartDrawer
        open={cartOpen}
        items={cartItems}
        products={storefrontProducts}
        storeSettings={storeSettings}
        appliedPromo={appliedPromo}
        appliedShippingPromo={appliedShippingPromo}
        onApplyPromo={setAppliedPromo}
        onApplyShippingPromo={setAppliedShippingPromo}
        onClose={() => setCartOpen(false)}
        onToggleItem={(key) =>
          setCartItems((prev) =>
            prev.map((item) =>
              item.key === key ? { ...item, selected: !item.selected } : item,
            ),
          )
        }
        onToggleAll={(checked) =>
          setCartItems((prev) =>
            prev.map((item) => ({ ...item, selected: checked })),
          )
        }
        onUpdateQty={(key, quantity) =>
          setCartItems((prev) =>
            prev.map((item) =>
              item.key === key ? { ...item, quantity } : item,
            ),
          )
        }
        onChangeVariant={handleChangeCartVariant}
        onRemoveItem={(key) =>
          setCartItems((prev) => prev.filter((item) => item.key !== key))
        }
        onCheckout={() => {
          setCartOpen(false);
          handleNavigate('checkout');
        }}
      />
      {categoryModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Pilih Kategori Parfum"
          onClick={() => setCategoryModalOpen(false)}
        >
          <div
            className="w-full max-w-md bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3.5 border-b border-slate-100 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">
                Pilih Kategori Parfum
              </h2>
              <button
                type="button"
                onClick={() => setCategoryModalOpen(false)}
                aria-label="Tutup"
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-3 space-y-1.5 max-h-[70vh] overflow-y-auto">
              {CATEGORIES.map((category) => {
                const active = selectedCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() => {
                      setSelectedCategory(category);
                      setCategoryModalOpen(false);
                    }}
                    className={`w-full px-3.5 py-2.5 rounded-xl text-left text-sm flex items-center justify-between transition-colors cursor-pointer ${
                      active
                        ? 'bg-slate-900 text-white font-semibold'
                        : 'bg-slate-50 text-slate-700 hover:bg-slate-100 font-medium'
                    }`}
                  >
                    <span>{category}</span>
                    {active && <Check className="w-4 h-4 shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
