import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Minus,
  Plus,
  ShieldCheck,
  ShoppingCart,
  Star,
  ThumbsUp,
  TicketCheck,
  Truck,
  X,
} from 'lucide-react';
import {
  formatCompactIdr,
  formatSoldCount,
  type Product,
  type ProductVariant,
  type StoreSettings,
} from '../types';
import { ImageWithFallback } from './ImageWithFallback';

interface ProductDetailModalProps {
  product: Product | null;
  storeSettings: StoreSettings;
  cartCount: number;
  productCount: number;
  hasVouchers: boolean;
  onClose: () => void;
  onOpenCart: () => void;
  onAddToCart: (
    product: Product,
    variant: ProductVariant,
    quantity: number,
    buyNow: boolean,
  ) => void;
}

interface FirstTierVariantItem {
  tierLabel: string;
  minPrice: number;
  totalStock: number;
  firstVariant: ProductVariant;
}

function getFirstTierLabel(variant: ProductVariant): string {
  const t1 = (variant.tier1Value || '').trim();
  if (t1) return t1;
  const trimmed = variant.label.trim();
  if (!trimmed) return 'Standar';
  const parts = trimmed.split(/\s*(?:\/|\||·|,|\s-\s)\s*/);
  return (parts[0] || trimmed).trim();
}

function getSecondTierLabel(variant: ProductVariant): string {
  const t2 = (variant.tier2Value || '').trim();
  if (t2) return t2;
  const parts = variant.label.trim().split(/\s*(?:\/|\||·|,|\s-\s)\s*/);
  return parts.length > 1 ? parts.slice(1).join(' / ').trim() : '';
}

export function ProductDetailModal({
  product,
  storeSettings,
  cartCount,
  productCount,
  hasVouchers,
  onClose,
  onOpenCart,
  onAddToCart,
}: ProductDetailModalProps) {
  const [selectedVariantId, setSelectedVariantId] = useState<string>('');
  const [quantity, setQuantity] = useState<number>(1);
  const [activeImgIdx, setActiveImgIdx] = useState<number>(0);
  const [expandedDesc, setExpandedDesc] = useState(false);
  const [actionPopupMode, setActionPopupMode] = useState<'cart' | 'buy' | null>(
    null,
  );
  const [showReviewsModal, setShowReviewsModal] = useState(false);

  const productImages = useMemo(() => {
    if (!product) return [];
    const list =
      Array.isArray(product.images) && product.images.length > 0
        ? product.images.filter(Boolean)
        : [];
    if (list.length > 0) return list;
    return product.imageUrl ? [product.imageUrl] : [];
  }, [product]);

  useEffect(() => {
    if (product && product.variants.length > 0) {
      const firstAvailable =
        product.variants.find((v) => v.stock > 0) || product.variants[0];
      const minQty = Math.max(1, product.minOrderQty || 1);
      setSelectedVariantId(firstAvailable.id);
      setQuantity(minQty);
      setActiveImgIdx(0);
      setExpandedDesc(false);
      setActionPopupMode(null);
      setShowReviewsModal(false);
    }
  }, [product]);

  useEffect(() => {
    if (!product) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (actionPopupMode) {
          setActionPopupMode(null);
        } else if (showReviewsModal) {
          setShowReviewsModal(false);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [product, actionPopupMode, showReviewsModal, onClose]);

  const firstTierVariants = useMemo<FirstTierVariantItem[]>(() => {
    if (!product || product.variants.length === 0) return [];
    const grouped = new Map<string, FirstTierVariantItem>();
    for (const v of product.variants) {
      const tierLabel = getFirstTierLabel(v);
      const key = tierLabel.toLowerCase();
      const existing = grouped.get(key);
      if (!existing) {
        grouped.set(key, {
          tierLabel,
          minPrice: v.price,
          totalStock: Math.max(0, v.stock),
          firstVariant: v,
        });
      } else {
        existing.minPrice = Math.min(existing.minPrice, v.price);
        existing.totalStock += Math.max(0, v.stock);
        if (existing.firstVariant.stock <= 0 && v.stock > 0) {
          existing.firstVariant = v;
        }
      }
    }
    return Array.from(grouped.values());
  }, [product]);

  const secondTierValues = useMemo<string[]>(() => {
    if (!product) return [];
    const seen = new Map<string, string>();
    for (const v of product.variants) {
      const t2 = getSecondTierLabel(v);
      if (t2 && !seen.has(t2.toLowerCase())) {
        seen.set(t2.toLowerCase(), t2);
      }
    }
    return Array.from(seen.values());
  }, [product]);

  if (!product) return null;

  const activeVariant =
    product.variants.find((v) => v.id === selectedVariantId) ||
    product.variants[0];

  const hasTwoTiers =
    secondTierValues.length > 0 || Boolean(product.variantTier2Name?.trim());
  const selectedTier1 = activeVariant ? getFirstTierLabel(activeVariant) : '';
  const selectedTier2 = activeVariant ? getSecondTierLabel(activeVariant) : '';

  const maxStock = Math.max(0, activeVariant?.stock ?? 0);
  const minOrderQty = Math.max(1, product.minOrderQty || 1);
  const maxOrderQty =
    product.maxOrderQty && product.maxOrderQty > 0
      ? Math.min(maxStock, product.maxOrderQty)
      : maxStock;
  const outOfStock = maxStock <= 0 || maxStock < minOrderQty;
  const productOutOfStock = product.totalStock <= 0;
  const activePrice = activeVariant?.price ?? product.minPrice;

  const cheapestVariant =
    product.variants.find((v) => v.price === product.minPrice) ||
    product.variants[0];
  const headerOriginalPrice = Number(
    cheapestVariant?.originalPrice ?? product.originalPrice ?? 0,
  );
  const activeVariantOriginalPrice = Number(
    activeVariant?.originalPrice ?? product.originalPrice ?? 0,
  );
  const hasActiveDiscount = activeVariantOriginalPrice > activePrice;

  const badgeText =
    storeSettings.badgeLabel !== undefined
      ? storeSettings.badgeLabel.trim()
      : 'Mall | ORI';
  const badgeColor = storeSettings.badgeColor?.trim() || '#d0011b';
  const promoLabel = (storeSettings.promoLabel || '').trim();

  const storeReviews = storeSettings.reviews || [];
  const storeAvgRating =
    typeof storeSettings.storeRating === 'number' &&
    storeSettings.storeRating > 0
      ? storeSettings.storeRating
      : storeReviews.length > 0
        ? storeReviews.reduce((sum, r) => sum + Number(r.rating || 5), 0) /
          storeReviews.length
        : 5.0;

  const productCategories =
    Array.isArray(product.categories) && product.categories.length > 0
      ? product.categories
      : [product.category];

  const shippingEstimate =
    storeSettings.shippingEstimate !== undefined
      ? storeSettings.shippingEstimate.trim()
      : '1-3 Hari';
  const locationLabel =
    storeSettings.locationLabel !== undefined
      ? storeSettings.locationLabel.trim()
      : 'Kartasura, Solo';

  const clampQty = (next: number, cap = maxOrderQty) => {
    if (cap < minOrderQty) return minOrderQty;
    return Math.max(minOrderQty, Math.min(cap, next));
  };

  const handleStep = (delta: number) => {
    if (outOfStock) return;
    setQuantity((prev) => clampQty(prev + delta));
  };

  const openActionPopup = (mode: 'cart' | 'buy', variantId?: string) => {
    let targetVariant = activeVariant;
    if (variantId) {
      targetVariant =
        product.variants.find((v) => v.id === variantId) || activeVariant;
      setSelectedVariantId(variantId);
    } else if (!activeVariant || activeVariant.stock <= 0) {
      const firstAvailable =
        product.variants.find((v) => v.stock > 0) || product.variants[0];
      if (firstAvailable) {
        targetVariant = firstAvailable;
        setSelectedVariantId(firstAvailable.id);
      }
    }
    const targetCap =
      product.maxOrderQty && product.maxOrderQty > 0
        ? Math.min(targetVariant?.stock ?? 0, product.maxOrderQty)
        : targetVariant?.stock ?? 0;
    setQuantity(clampQty(minOrderQty, targetCap));
    setActionPopupMode(mode);
  };

  const handleSelectTier1 = (tier1Label: string) => {
    const exactBoth = product.variants.find(
      (v) =>
        getFirstTierLabel(v).toLowerCase() === tier1Label.toLowerCase() &&
        getSecondTierLabel(v).toLowerCase() === selectedTier2.toLowerCase() &&
        v.stock > 0,
    );
    const firstInStock = product.variants.find(
      (v) =>
        getFirstTierLabel(v).toLowerCase() === tier1Label.toLowerCase() &&
        v.stock > 0,
    );
    const fallback = product.variants.find(
      (v) => getFirstTierLabel(v).toLowerCase() === tier1Label.toLowerCase(),
    );
    const chosen = exactBoth || firstInStock || fallback;
    if (chosen) {
      setSelectedVariantId(chosen.id);
      const nextCap =
        product.maxOrderQty && product.maxOrderQty > 0
          ? Math.min(chosen.stock, product.maxOrderQty)
          : chosen.stock;
      setQuantity(clampQty(minOrderQty, nextCap));
    }
  };

  const handleSelectTier2 = (tier2Label: string) => {
    const exactBoth = product.variants.find(
      (v) =>
        getFirstTierLabel(v).toLowerCase() === selectedTier1.toLowerCase() &&
        getSecondTierLabel(v).toLowerCase() === tier2Label.toLowerCase(),
    );
    if (exactBoth && exactBoth.stock > 0) {
      setSelectedVariantId(exactBoth.id);
      const nextCap =
        product.maxOrderQty && product.maxOrderQty > 0
          ? Math.min(exactBoth.stock, product.maxOrderQty)
          : exactBoth.stock;
      setQuantity(clampQty(minOrderQty, nextCap));
    }
  };

  const handleConfirmPopup = () => {
    if (!activeVariant || outOfStock || !actionPopupMode) return;
    const isBuy = actionPopupMode === 'buy';
    setActionPopupMode(null);
    onAddToCart(product, activeVariant, clampQty(quantity), isBuy);
  };

  const cartBadge = cartCount > 99 ? '99+' : String(cartCount);
  const currentImg = productImages[activeImgIdx] || productImages[0] || '';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={product.title}
      onClick={onClose}
    >
      <div
        className="relative w-full h-full sm:h-[92vh] max-w-xl bg-[#f5f5f5] sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex-1 overflow-y-auto space-y-2 pb-4">
          <div className="relative aspect-square w-full bg-white overflow-hidden">
            <ImageWithFallback
              src={currentImg}
              alt={product.title}
              className="w-full h-full object-cover"
            />

            <button
              type="button"
              onClick={onClose}
              aria-label="Kembali"
              className="absolute top-3 left-3 w-9 h-9 rounded-full bg-black/35 backdrop-blur-sm text-white flex items-center justify-center hover:bg-black/55 transition-colors cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCart();
              }}
              aria-label="Buka Keranjang"
              className="absolute top-3 right-3 w-9 h-9 rounded-full bg-black/35 backdrop-blur-sm text-white flex items-center justify-center hover:bg-black/55 transition-colors cursor-pointer"
            >
              <ShoppingCart className="w-4 h-4" />
              {cartCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-[18px] h-[16px] px-1 rounded-full bg-[#ee4d2d] text-white text-[9px] font-bold tabular-nums flex items-center justify-center leading-none">
                  {cartBadge}
                </span>
              )}
            </button>

            {productImages.length > 1 && (
              <>
                <button
                  type="button"
                  onClick={() =>
                    setActiveImgIdx((prev) =>
                      prev === 0 ? productImages.length - 1 : prev - 1,
                    )
                  }
                  aria-label="Foto sebelumnya"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/30 text-white flex items-center justify-center hover:bg-black/50 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setActiveImgIdx((prev) =>
                      prev === productImages.length - 1 ? 0 : prev + 1,
                    )
                  }
                  aria-label="Foto berikutnya"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/30 text-white flex items-center justify-center hover:bg-black/50 cursor-pointer"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
                <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-1.5">
                  {productImages.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveImgIdx(idx)}
                      aria-label={`Lihat foto ${idx + 1}`}
                      className={`h-1.5 rounded-full transition-all cursor-pointer ${
                        idx === activeImgIdx
                          ? 'w-4 bg-white'
                          : 'w-1.5 bg-white/60'
                      }`}
                    />
                  ))}
                </div>
              </>
            )}

            <span className="absolute bottom-3 right-3 px-2.5 py-0.5 rounded-full bg-black/45 text-white text-[11px] font-medium tabular-nums">
              {activeImgIdx + 1}/{Math.max(1, productImages.length)}
            </span>
          </div>

          <section className="bg-white px-4 py-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-baseline gap-2 flex-wrap min-w-0">
                <span className="text-[#ee4d2d] text-2xl font-bold tabular-nums leading-none">
                  {formatCompactIdr(product.minPrice)}
                </span>
                {headerOriginalPrice > product.minPrice && (
                  <span className="text-xs text-slate-400 line-through tabular-nums">
                    {formatCompactIdr(headerOriginalPrice)}
                  </span>
                )}
                {(hasVouchers || headerOriginalPrice > product.minPrice) && (
                  <span className="inline-flex items-center gap-1 text-[#ee4d2d] text-xs font-medium">
                    <TicketCheck className="w-3.5 h-3.5 shrink-0" />
                    <span>Dengan Voucher</span>
                  </span>
                )}
              </div>
              <span className="text-xs text-slate-600 tabular-nums shrink-0">
                {formatSoldCount(product.soldCount)} Terjual
              </span>
            </div>

            {promoLabel && (
              <div className="inline-flex items-center gap-1 bg-[#f66024] text-white text-[11px] font-semibold px-2 py-0.5 rounded-[3px]">
                <ThumbsUp className="w-3 h-3 fill-white shrink-0" />
                <span>{promoLabel}</span>
              </div>
            )}

            <h2 className="text-base font-medium text-slate-900 leading-snug">
              {badgeText && (
                <span
                  style={{ backgroundColor: badgeColor }}
                  className="inline-flex items-center text-white text-[10px] font-bold px-1.5 py-[1px] rounded-[3px] mr-1.5 align-middle leading-tight"
                >
                  {badgeText.includes('|') ? (
                    <>
                      <span className="font-medium">
                        {badgeText.split('|')[0].trim()}
                      </span>
                      <span className="mx-1 opacity-75 font-normal">|</span>
                      <span>
                        {badgeText.split('|').slice(1).join('|').trim()}
                      </span>
                    </>
                  ) : (
                    badgeText
                  )}
                </span>
              )}
              <span className="align-middle">{product.title}</span>
            </h2>
          </section>

          {firstTierVariants.length > 0 && (
            <section className="bg-white px-4 py-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-slate-700">
                  {firstTierVariants.length} Varian{' '}
                  {product.variantTier1Name
                    ? `(${product.variantTier1Name})`
                    : 'Tersedia'}
                </span>
                <span className="text-[11px] text-slate-400">
                  Geser kiri/kanan
                </span>
              </div>
              <div className="flex items-stretch gap-2 overflow-x-auto pb-1 snap-x">
                {firstTierVariants.map((tier) => {
                  const disabled = tier.totalStock <= 0;
                  return (
                    <button
                      key={tier.tierLabel}
                      type="button"
                      disabled={disabled}
                      onClick={() => openActionPopup('cart', tier.firstVariant.id)}
                      className={`snap-start shrink-0 flex items-center gap-2 pr-3 pl-1.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:border-slate-400 transition-colors text-left cursor-pointer ${
                        disabled ? 'opacity-45 cursor-not-allowed' : ''
                      }`}
                    >
                      <div className="w-9 h-9 rounded overflow-hidden bg-white border border-slate-100 shrink-0">
                        <ImageWithFallback
                          src={productImages[0] || product.imageUrl}
                          alt={tier.tierLabel}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-slate-800 whitespace-nowrap">
                          {tier.tierLabel}
                        </p>
                        <p className="text-[11px] font-semibold text-[#ee4d2d] tabular-nums whitespace-nowrap">
                          {formatCompactIdr(tier.minPrice)}
                        </p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </section>
          )}

          <section className="bg-white divide-y divide-slate-100">
            <div className="px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm">
              <Truck className="w-4 h-4 text-[#00bfa5] shrink-0" />
              <span className="text-[#009688] font-medium">
                {shippingEstimate || '1-3 Hari'}
              </span>
              {locationLabel && (
                <span className="text-slate-500">· Dikirim dari {locationLabel}</span>
              )}
            </div>
            <div className="px-4 py-3 flex items-center gap-2.5 text-xs sm:text-sm text-slate-700">
              <ShieldCheck className="w-4 h-4 text-[#d0011b] shrink-0" />
              <span>100% Original · Garansi Kualitas Parfum Sarjana</span>
            </div>
          </section>

          <button
            type="button"
            onClick={() => setShowReviewsModal(true)}
            className="w-full bg-white px-4 py-3.5 flex items-center justify-between hover:bg-slate-50 transition-colors text-left cursor-pointer"
          >
            <div className="flex items-center gap-1.5">
              <span className="text-sm font-semibold text-slate-900 tabular-nums">
                {storeAvgRating.toFixed(1)}
              </span>
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <span className="text-sm font-medium text-slate-900">
                Penilaian Toko
              </span>
              <span className="text-xs text-slate-500 tabular-nums">
                ({storeReviews.length} ulasan)
              </span>
            </div>
            <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
              <span>Lihat Semua</span>
              <ChevronRight className="w-4 h-4" />
            </span>
          </button>

          <section className="bg-white px-4 py-3.5">
            <div className="flex items-center gap-3">
              <div className="relative w-12 h-12 rounded-full bg-black text-white flex items-center justify-center font-bold text-sm shrink-0 border border-slate-200">
                {storeSettings.storeAvatarUrl ? (
                  <ImageWithFallback
                    src={storeSettings.storeAvatarUrl}
                    alt={storeSettings.storeName || 'Parfum Sarjana'}
                    className="w-full h-full object-cover rounded-full"
                  />
                ) : (
                  <span>PS</span>
                )}
                {badgeText && (
                  <span
                    style={{ backgroundColor: badgeColor }}
                    className="absolute -bottom-1 inset-x-0 mx-auto w-fit text-white text-[8px] font-bold px-1 py-[1px] rounded-[2px] whitespace-nowrap leading-none"
                  >
                    {badgeText}
                  </span>
                )}
              </div>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-slate-900">
                  {storeSettings.storeName || 'Parfum Sarjana Official'}
                </p>
                <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-1.5 py-0.5 inline-block mt-1">
                  Toko Resmi · di {productCategories.join(', ')}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-3 pt-3 mt-3 border-t border-slate-100 text-center">
              <div>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {storeAvgRating.toFixed(1)}
                </p>
                <p className="text-[11px] text-slate-500">Penilaian</p>
              </div>
              <div className="border-x border-slate-100">
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  {productCount}
                </p>
                <p className="text-[11px] text-slate-500">Produk</p>
              </div>
              <div>
                <p className="text-sm font-semibold text-slate-900 tabular-nums">
                  100%
                </p>
                <p className="text-[11px] text-slate-500">Respon Cepat</p>
              </div>
            </div>
          </section>

          <section className="bg-white px-4 py-3.5 space-y-2.5">
            <h3 className="text-sm font-semibold text-slate-900">Deskripsi</h3>

            {(product.notesTop || product.notesMiddle || product.notesBase) && (
              <div className="text-xs text-slate-600 space-y-1 bg-slate-50 rounded-lg p-2.5 border border-slate-100">
                {product.notesTop && (
                  <p>
                    <span className="font-semibold text-slate-800">Top:</span>{' '}
                    {product.notesTop}
                  </p>
                )}
                {product.notesMiddle && (
                  <p>
                    <span className="font-semibold text-slate-800">Middle:</span>{' '}
                    {product.notesMiddle}
                  </p>
                )}
                {product.notesBase && (
                  <p>
                    <span className="font-semibold text-slate-800">Base:</span>{' '}
                    {product.notesBase}
                  </p>
                )}
              </div>
            )}

            <p
              className={`text-xs sm:text-sm text-slate-700 leading-relaxed whitespace-pre-line ${
                expandedDesc ? '' : 'line-clamp-3'
              }`}
            >
              {product.description}
            </p>

            {product.description && product.description.length > 90 && (
              <button
                type="button"
                onClick={() => setExpandedDesc((prev) => !prev)}
                className="w-full pt-2 border-t border-slate-100 flex items-center justify-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <span>{expandedDesc ? 'Tutup' : 'Selengkapnya'}</span>
                {expandedDesc ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </section>
        </div>

        <div className="bg-white border-t border-slate-200 grid grid-cols-2 shrink-0">
          <button
            type="button"
            disabled={productOutOfStock}
            onClick={() => openActionPopup('cart')}
            className="py-3 px-3 flex items-center justify-center gap-2 bg-white text-slate-900 text-xs sm:text-sm font-medium hover:bg-slate-50 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <ShoppingCart className="w-4 h-4 shrink-0" />
            <span>Tambah Keranjang</span>
          </button>

          <button
            type="button"
            disabled={productOutOfStock}
            onClick={() => openActionPopup('buy')}
            className="py-2 px-3 flex flex-col items-center justify-center bg-black text-white hover:bg-neutral-800 transition-colors disabled:opacity-40 cursor-pointer"
          >
            <span className="text-[11px] font-medium leading-tight">
              {hasVouchers || headerOriginalPrice > product.minPrice
                ? 'Beli Dengan Voucher'
                : 'Beli Sekarang'}
            </span>
            <span className="text-sm font-bold tabular-nums leading-tight mt-0.5">
              {formatCompactIdr(product.minPrice)}
            </span>
          </button>
        </div>

        {actionPopupMode && (
          <div
            className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setActionPopupMode(null)}
          >
            <div
              className="w-full max-w-xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="p-4 flex gap-3.5 items-start relative">
                <div className="w-24 h-24 rounded-lg overflow-hidden border border-slate-200 bg-white shrink-0">
                  <ImageWithFallback
                    src={productImages[0] || product.imageUrl}
                    alt={product.title}
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="flex-1 min-w-0 pt-2 pr-7 space-y-1.5">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="text-[#ee4d2d] text-xl font-bold tabular-nums leading-none">
                      {formatCompactIdr(activePrice)}
                    </span>
                    {hasActiveDiscount && (
                      <span className="text-xs text-slate-400 line-through tabular-nums">
                        {formatCompactIdr(activeVariantOriginalPrice)}
                      </span>
                    )}
                    {(hasVouchers || hasActiveDiscount) && (
                      <TicketCheck className="w-4 h-4 text-[#ee4d2d] shrink-0" />
                    )}
                  </div>

                  <p className="text-xs text-slate-500 tabular-nums">
                    Stok: {maxStock}
                    {activeVariant?.sku ? ` · SKU: ${activeVariant.sku}` : ''}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setActionPopupMode(null)}
                  aria-label="Tutup popup varian"
                  className="absolute top-3.5 right-3.5 p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="px-4 pb-3 flex items-center justify-between gap-2 text-xs border-b border-slate-100">
                <div className="flex items-center gap-2">
                  <Truck className="w-4 h-4 text-[#00bfa5] shrink-0" />
                  <span className="text-[#009688] font-medium">
                    {shippingEstimate || '1-3 Hari'}
                  </span>
                </div>
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {activeVariant?.weightGrams ?? 150}g
                </span>
              </div>

              <div className="p-4 space-y-4 overflow-y-auto">
                {hasTwoTiers ? (
                  <>
                    <div className="space-y-2">
                      <span className="block text-xs font-medium text-slate-700">
                        {product.variantTier1Name?.trim() || 'Ukuran'}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {firstTierVariants.map((tier) => {
                          const isSelected =
                            tier.tierLabel.toLowerCase() ===
                            selectedTier1.toLowerCase();
                          const disabled = tier.totalStock <= 0;
                          return (
                            <button
                              key={tier.tierLabel}
                              type="button"
                              disabled={disabled}
                              onClick={() => handleSelectTier1(tier.tierLabel)}
                              className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                                isSelected
                                  ? 'border-black bg-slate-100 text-slate-900 font-semibold'
                                  : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400'
                              } ${disabled ? 'opacity-40 cursor-not-allowed line-through' : ''}`}
                            >
                              {tier.tierLabel}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {secondTierValues.length > 0 && (
                      <div className="space-y-2">
                        <span className="block text-xs font-medium text-slate-700">
                          {product.variantTier2Name?.trim() || 'Kualitas'}
                        </span>
                        <div className="flex flex-wrap gap-2">
                          {secondTierValues.map((tier2Label) => {
                            const matchedCombo = product.variants.find(
                              (v) =>
                                getFirstTierLabel(v).toLowerCase() ===
                                  selectedTier1.toLowerCase() &&
                                getSecondTierLabel(v).toLowerCase() ===
                                  tier2Label.toLowerCase(),
                            );
                            const disabled =
                              !matchedCombo || matchedCombo.stock <= 0;
                            const isSelected =
                              selectedTier2.toLowerCase() ===
                              tier2Label.toLowerCase();
                            return (
                              <button
                                key={tier2Label}
                                type="button"
                                disabled={disabled}
                                onClick={() => handleSelectTier2(tier2Label)}
                                className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                                  isSelected
                                    ? 'border-black bg-slate-100 text-slate-900 font-semibold'
                                    : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400'
                                } ${disabled ? 'opacity-40 cursor-not-allowed line-through' : ''}`}
                              >
                                {tier2Label}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="space-y-2">
                    <span className="block text-xs font-medium text-slate-700">
                      {product.variantTier1Name?.trim() || 'Pilih Varian'}
                    </span>
                    <div className="flex flex-wrap gap-2">
                      {product.variants.map((variant) => {
                        const isSelected = variant.id === activeVariant?.id;
                        const disabled = variant.stock <= 0;
                        return (
                          <button
                            key={variant.id}
                            type="button"
                            disabled={disabled}
                            onClick={() => {
                              setSelectedVariantId(variant.id);
                              const nextCap =
                                product.maxOrderQty && product.maxOrderQty > 0
                                  ? Math.min(variant.stock, product.maxOrderQty)
                                  : variant.stock;
                              setQuantity(clampQty(minOrderQty, nextCap));
                            }}
                            className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                              isSelected
                                ? 'border-black bg-slate-100 text-slate-900 font-semibold'
                                : 'border-slate-200 bg-slate-50 text-slate-700 hover:border-slate-400'
                            } ${disabled ? 'opacity-40 cursor-not-allowed line-through' : ''}`}
                          >
                            {variant.tier1Value || variant.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div>
                    <span className="text-sm text-slate-800">Jumlah</span>
                    {(minOrderQty > 1 ||
                      (product.maxOrderQty && product.maxOrderQty > 0)) && (
                      <p className="text-[11px] text-slate-500 tabular-nums">
                        Min. {minOrderQty}
                        {product.maxOrderQty && product.maxOrderQty > 0
                          ? ` · Maks. ${product.maxOrderQty}`
                          : ''}
                      </p>
                    )}
                  </div>
                  <div className="inline-flex items-center border border-slate-200 rounded">
                    <button
                      type="button"
                      disabled={outOfStock || quantity <= minOrderQty}
                      onClick={() => handleStep(-1)}
                      aria-label="Kurangi jumlah"
                      className="w-8 h-8 inline-flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <Minus className="w-3.5 h-3.5" />
                    </button>
                    <span className="w-10 text-center text-sm font-medium text-slate-900 tabular-nums border-x border-slate-200 h-8 inline-flex items-center justify-center">
                      {outOfStock ? 0 : quantity}
                    </span>
                    <button
                      type="button"
                      disabled={outOfStock || quantity >= maxOrderQty}
                      onClick={() => handleStep(1)}
                      aria-label="Tambah jumlah"
                      className="w-8 h-8 inline-flex items-center justify-center text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-3 border-t border-slate-100 bg-white">
                <button
                  type="button"
                  disabled={outOfStock}
                  onClick={handleConfirmPopup}
                  className="w-full py-3 rounded-md bg-black hover:bg-neutral-800 text-white text-sm font-semibold transition-colors disabled:opacity-45 cursor-pointer"
                >
                  {maxStock < minOrderQty
                    ? `Stok kurang dari min. pembelian (${minOrderQty})`
                    : actionPopupMode === 'cart'
                      ? 'Masukkan Keranjang'
                      : 'Beli Sekarang'}
                </button>
              </div>
            </div>
          </div>
        )}

        {showReviewsModal && (
          <div
            className="fixed inset-0 z-[60] bg-black/50 flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={() => setShowReviewsModal(false)}
          >
            <div
              className="w-full max-w-xl bg-white rounded-t-2xl sm:rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-4 py-3.5 border-b border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-slate-900 tabular-nums">
                    {storeAvgRating.toFixed(1)}
                  </span>
                  <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                  <h3 className="text-sm font-semibold text-slate-900">
                    Penilaian Toko ({storeReviews.length})
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setShowReviewsModal(false)}
                  aria-label="Tutup ulasan"
                  className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-slate-100 p-4">
                {storeReviews.length === 0 ? (
                  <p className="text-sm text-slate-500 text-center py-10">
                    Belum ada ulasan toko yang ditampilkan.
                  </p>
                ) : (
                  storeReviews.map((rev) => (
                    <div key={rev.id} className="py-3.5 first:pt-0 last:pb-0 space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-slate-900">
                          {rev.reviewerName}
                        </p>
                        <span className="text-[11px] text-slate-400">
                          {rev.dateLabel}
                        </span>
                      </div>
                      <div className="flex items-center gap-0.5">
                        {Array.from({ length: 5 }).map((_, idx) => (
                          <Star
                            key={idx}
                            className={`w-3 h-3 ${
                              idx < Math.round(rev.rating)
                                ? 'fill-amber-400 text-amber-400'
                                : 'text-slate-200'
                            }`}
                          />
                        ))}
                        {rev.variantNote && (
                          <span className="text-[11px] text-slate-400 ml-2">
                            Varian: {rev.variantNote}
                          </span>
                        )}
                      </div>
                      <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">
                        {rev.comment}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
