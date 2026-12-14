import {
  CART_STORAGE_KEY,
  DEFAULT_STORE_SETTINGS,
  VOUCHER_STORAGE_KEY,
  closeAllPopupsAndNavigate,
  esc,
  formatCompactIdr,
  formatDisplayReviewCount,
  formatSoldCount,
  getBestVoucherPrice,
  getStoredJson,
  icon,
  normalizeImageUrl,
  renderBadgeHtml,
  renderImg,
  setPopupLayerOpen,
  setStoredJson,
  showToast,
} from './config.js';
import {
  auth,
  collection,
  db,
  doc,
  handleFirestoreError,
  limit,
  onAuthStateChanged,
  onSnapshot,
  OperationType,
  query,
  testConnection,
  where,
} from './firebase.js';

const urlParams = new URLSearchParams(window.location.search);
const requestedId = (urlParams.get('id') || '').trim();
const requestedSlug = (urlParams.get('slug') || '').trim();

let products = [];
let hasDbResponse = false;
let storeSettings = { ...DEFAULT_STORE_SETTINGS };
let product = null;
let selectedVariantId = '';
let detailQty = 1;
let activeImgIdx = 0;
let expandedDesc = false;
let actionPopupMode = null; // 'variant' | 'cart' | 'buy' | null
let closingActionPopup = false;
let actionCloseTimer = null;
let showReviewsModal = false;
let closingReviewsModal = false;
let reviewsCloseTimer = null;

let cartItems = Array.isArray(getStoredJson(CART_STORAGE_KEY, []))
  ? getStoredJson(CART_STORAGE_KEY, [])
  : [];

const rootEl = document.getElementById('produk-root');
const headerTitleEl = document.getElementById('pdp-header-title');
const cartBadgeEl = document.getElementById('navbar-cart-badge');

function saveCart() {
  setStoredJson(CART_STORAGE_KEY, cartItems);
  updateCartBadge();
}

function updateCartBadge() {
  const totalCount = cartItems.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
  if (totalCount > 0) {
    cartBadgeEl.textContent = totalCount > 99 ? '99+' : String(totalCount);
    cartBadgeEl.classList.remove('hidden');
  } else {
    cartBadgeEl.classList.add('hidden');
  }
}

function getGlobalCardSettings() {
  return {
    badgeLabel:
      storeSettings.badgeLabel !== undefined
        ? String(storeSettings.badgeLabel).trim()
        : 'Mall | ORI',
    badgeColor: String(storeSettings.badgeColor || '#d0011b').trim() || '#d0011b',
    promoLabel: String(storeSettings.promoLabel || '').trim(),
    rating:
      typeof storeSettings.storeRating === 'number' && storeSettings.storeRating > 0
        ? storeSettings.storeRating
        : 5.0,
    shippingEstimate:
      storeSettings.shippingEstimate !== undefined
        ? String(storeSettings.shippingEstimate).trim()
        : '1-3 Hari',
    locationLabel:
      storeSettings.locationLabel !== undefined
        ? String(storeSettings.locationLabel).trim()
        : 'Kartasura, Solo',
  };
}

function getVariantTierValues(variant) {
  if (!variant) return [];
  if (Array.isArray(variant.tierValues) && variant.tierValues.length > 0) {
    return variant.tierValues.map((s) => String(s || '').trim()).filter(Boolean);
  }
  const t1 = String(variant.tier1Value || '').trim();
  const t2 = String(variant.tier2Value || '').trim();
  if (t1 || t2) return [t1, t2].filter(Boolean);
  const trimmed = String(variant.label || '').trim();
  if (!trimmed || trimmed.toLowerCase() === 'standar') return [];
  return trimmed
    .split(/\s*(?:\/|\||·|,|\s-\s)\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function getProductTiers(prod, variants) {
  if (!prod || prod.hasVariants === false) return [];
  const rawTiers = Array.isArray(prod.variantTiers) ? prod.variantTiers : [];
  if (rawTiers.length > 0) {
    const cleaned = rawTiers
      .map((t, idx) => {
        const opts = (Array.isArray(t.options) ? t.options : [])
          .map((o) => ({
            label: String(o.label || '').trim(),
            description: String(o.description || '').trim(),
          }))
          .filter((o) => o.label);
        return {
          name:
            String(t.name || '').trim() ||
            (idx === 0
              ? String(prod.variantTier1Name || '').trim()
              : idx === 1
                ? String(prod.variantTier2Name || '').trim()
                : '') ||
            `Variasi ${idx + 1}`,
          options: opts,
        };
      })
      .filter((t) => t.options.length > 0);
    if (cleaned.length > 0) return cleaned;
  }

  const maxCols = variants.reduce(
    (max, v) => Math.max(max, getVariantTierValues(v).length),
    0,
  );
  if (maxCols === 0) return [];
  const derived = [];
  for (let idx = 0; idx < maxCols; idx += 1) {
    const seen = new Set();
    const opts = [];
    for (const v of variants) {
      const val = getVariantTierValues(v)[idx];
      if (!val) continue;
      const key = val.toLowerCase();
      if (!seen.has(key)) {
        seen.add(key);
        opts.push({ label: val, description: '' });
      }
    }
    if (opts.length > 0) {
      derived.push({
        name:
          (idx === 0
            ? String(prod.variantTier1Name || '').trim()
            : idx === 1
              ? String(prod.variantTier2Name || '').trim()
              : '') || `Variasi ${idx + 1}`,
        options: opts,
      });
    }
  }
  return derived;
}

function getProductImages(prod) {
  if (!prod) return [];
  const list = Array.isArray(prod.images)
    ? prod.images.filter(Boolean).map(normalizeImageUrl)
    : [];
  if (list.length > 0) return list;
  return prod.imageUrl ? [normalizeImageUrl(prod.imageUrl)] : [];
}

function clampQty(next, prod, variant) {
  const minQty = Math.max(1, prod.minOrderQty || 1);
  const stock = Math.max(0, variant?.stock ?? 0);
  const cap =
    prod.maxOrderQty && prod.maxOrderQty > 0
      ? Math.min(stock, prod.maxOrderQty)
      : stock;
  if (cap < minQty) return minQty;
  return Math.max(minQty, Math.min(cap, next));
}

function resolveRequestedProduct(sourceList) {
  if (!Array.isArray(sourceList) || sourceList.length === 0) return null;
  if (requestedId) {
    return (
      sourceList.find((p) => p.id === requestedId || p.slug === requestedId) || null
    );
  }
  if (requestedSlug) {
    return (
      sourceList.find((p) => p.slug === requestedSlug || p.id === requestedSlug) || null
    );
  }
  return sourceList[0] || null;
}

function syncSelectedVariant() {
  if (!product) return;
  const variants = product.variants || [];
  const exists = variants.find((v) => v.id === selectedVariantId);
  if (!exists) {
    const firstAvailable = variants.find((v) => v.stock > 0) || variants[0];
    selectedVariantId = firstAvailable?.id || '';
  }
  const activeVar = variants.find((v) => v.id === selectedVariantId) || variants[0];
  detailQty = clampQty(detailQty || 1, product, activeVar);
}

function addToCart(prod, variant, quantity, buyNow) {
  const key = `${prod.id}__${variant.id}`;
  const minOrder = Math.max(1, prod.minOrderQty || 1);
  const maxCap =
    prod.maxOrderQty && prod.maxOrderQty > 0
      ? Math.min(variant.stock, prod.maxOrderQty)
      : variant.stock;
  const itemOriginalPrice = Number(variant.originalPrice ?? prod.originalPrice ?? 0);
  const imgUrl = normalizeImageUrl(
    (Array.isArray(prod.images) && prod.images[0]) || prod.imageUrl,
  );

  const idx = cartItems.findIndex((i) => i.key === key);
  if (idx >= 0) {
    cartItems = cartItems.map((item, i) =>
      i === idx
        ? {
            ...item,
            sku: variant.sku || item.sku || '',
            originalPrice: itemOriginalPrice,
            stock: variant.stock,
            quantity: Math.max(minOrder, Math.min(maxCap, item.quantity + quantity)),
            selected: true,
          }
        : buyNow
          ? { ...item, selected: false }
          : item,
    );
  } else {
    const base = buyNow ? cartItems.map((i) => ({ ...i, selected: false })) : cartItems;
    cartItems = [
      ...base,
      {
        key,
        productId: prod.id,
        title: prod.title,
        imageUrl: imgUrl,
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
  }

  saveCart();
  actionPopupMode = null;
  if (buyNow) {
    const publicVouchers = (storeSettings.publicVouchers || []).filter((v) => v && v.active);
    const qtySaved = Math.max(minOrder, Math.min(maxCap, quantity));
    const checkSubtotal = (variant.price || 0) * qtySaved;
    const storedV = getStoredJson(VOUCHER_STORAGE_KEY, {
      appliedPromo: null,
      appliedShippingPromo: null,
    }) || { appliedPromo: null, appliedShippingPromo: null };
    let nextPromo =
      storedV.appliedPromo && checkSubtotal >= (Number(storedV.appliedPromo.minSpend) || 0)
        ? storedV.appliedPromo
        : null;
    let nextShip =
      storedV.appliedShippingPromo &&
      checkSubtotal >= (Number(storedV.appliedShippingPromo.minSpend) || 0)
        ? storedV.appliedShippingPromo
        : null;

    if (!nextPromo) {
      const bestProd = getBestVoucherPrice(variant.price, publicVouchers, qtySaved);
      if (bestProd.appliedVoucher) nextPromo = bestProd.appliedVoucher;
    }
    if (!nextShip) {
      const eligibleShip = publicVouchers
        .filter((v) => v.type === 'shipping' && checkSubtotal >= (Number(v.minSpend) || 0))
        .sort((a, b) => (Number(b.value) || 0) - (Number(a.value) || 0))[0];
      if (eligibleShip) nextShip = eligibleShip;
    }
    setStoredJson(VOUCHER_STORAGE_KEY, {
      appliedPromo: nextPromo,
      appliedShippingPromo: nextShip,
    });
    closeAllPopupsAndNavigate('../checkout/');
  } else {
    render();
    const suffix =
      prod.hasVariants === false || !variant.label || variant.label.toLowerCase() === 'standar'
        ? ''
        : ` (${variant.label})`;
    showToast(`${prod.title}${suffix} masuk ke keranjang.`);
  }
}

function renderVariantSelectorsHtml(prod, variants, activeVariant, tiers, selectedValues, isSingleMode) {
  const minOrderQty = Math.max(1, prod.minOrderQty || 1);
  const maxStock = Math.max(0, activeVariant?.stock ?? 0);
  const maxOrderQty =
    prod.maxOrderQty && prod.maxOrderQty > 0
      ? Math.min(maxStock, prod.maxOrderQty)
      : maxStock;
  const outOfStock = maxStock <= 0 || maxStock < minOrderQty;

  const tiersHtml = isSingleMode
    ? ''
    : tiers.length > 0
      ? tiers
          .map((tier, tIdx) => {
            const curVal = (selectedValues[tIdx] || '').toLowerCase();
            const activeOpt = tier.options.find((o) => o.label.toLowerCase() === curVal);
            return `
              <div>
                <span class="label">${esc(tier.name)}</span>
                <div class="variant-scroll-strip">
                  ${tier.options
                    .map((opt) => {
                      const optLow = opt.label.toLowerCase();
                      const isSel = optLow === curVal;
                      const hasMatchingStock = variants.some((v) => {
                        if ((v.stock || 0) <= 0) return false;
                        const vals = getVariantTierValues(v);
                        if ((vals[tIdx] || '').toLowerCase() !== optLow) return false;
                        for (let p = 0; p < tIdx; p += 1) {
                          const prevSel = (selectedValues[p] || '').toLowerCase();
                          if (prevSel && (vals[p] || '').toLowerCase() !== prevSel) return false;
                        }
                        return true;
                      });
                      return `<button type="button" data-tier-pick="${tIdx}" data-tier-val="${esc(opt.label)}" class="variant-option-btn ${isSel ? 'selected' : ''}" ${!hasMatchingStock ? 'disabled' : ''}>${esc(opt.label)}</button>`;
                    })
                    .join('')}
                </div>
                ${
                  activeOpt?.description
                    ? `<p style="margin:6px 0 0;font-size:11px;color:var(--muted);line-height:1.45">${esc(activeOpt.description)}</p>`
                    : ''
                }
              </div>`;
          })
          .join('')
      : variants.length > 1
        ? `
          <div>
            <span class="label">${esc((prod.variantTier1Name || '').trim() || 'Pilih Varian')}</span>
            <div class="variant-scroll-strip">
              ${variants
                .map((v) => {
                  const isSel = v.id === activeVariant?.id;
                  const dis = v.stock <= 0;
                  return `<button type="button" data-single-variant="${esc(v.id)}" class="variant-option-btn ${isSel ? 'selected' : ''}" ${dis ? 'disabled' : ''}>${esc(v.tier1Value || v.label)}</button>`;
                })
                .join('')}
            </div>
          </div>`
        : '';

  return `
    ${tiersHtml}

    <div style="${isSingleMode ? '' : 'padding-top:12px;border-top:1px solid var(--hairline);'}display:flex;align-items:center;justify-content:space-between;gap:8px">
      <div>
        <span style="font-size:13px;font-weight:500;color:var(--ink)">Jumlah</span>
        <span class="tabular-nums" style="font-size:11px;color:var(--muted);margin-left:8px">Stok: ${maxStock}</span>
        ${(minOrderQty > 1 || (prod.maxOrderQty && prod.maxOrderQty > 0)) ? `
          <p class="tabular-nums" style="margin:2px 0 0;font-size:11px;color:var(--muted)">
            Min. ${minOrderQty}${prod.maxOrderQty && prod.maxOrderQty > 0 ? ` · Maks. ${prod.maxOrderQty}` : ''}
          </p>` : ''}
      </div>
      <div class="qty-stepper">
        <button type="button" data-qty-minus aria-label="Kurangi jumlah" ${outOfStock || detailQty <= minOrderQty ? 'disabled' : ''}>${icon('minus', 14)}</button>
        <span class="tabular-nums">${outOfStock ? 0 : detailQty}</span>
        <button type="button" data-qty-plus aria-label="Tambah jumlah" ${outOfStock || detailQty >= maxOrderQty ? 'disabled' : ''}>${icon('plus', 14)}</button>
      </div>
    </div>
  `;
}

function closeActionPopup(immediate = false) {
  if (!actionPopupMode) return;
  if (immediate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    clearTimeout(actionCloseTimer);
    closingActionPopup = false;
    actionPopupMode = null;
    render();
    return;
  }
  if (closingActionPopup) return;
  closingActionPopup = true;
  const backdrop = rootEl.querySelector('#pdp-action-backdrop');
  if (backdrop) {
    backdrop.classList.remove('no-enter');
    backdrop.classList.add('closing');
  }
  clearTimeout(actionCloseTimer);
  actionCloseTimer = setTimeout(() => {
    closingActionPopup = false;
    actionPopupMode = null;
    render();
  }, 170);
}

function closeReviewsModal(immediate = false) {
  if (!showReviewsModal) return;
  if (immediate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    clearTimeout(reviewsCloseTimer);
    closingReviewsModal = false;
    showReviewsModal = false;
    render();
    return;
  }
  if (closingReviewsModal) return;
  closingReviewsModal = true;
  const backdrop = rootEl.querySelector('#pdp-reviews-backdrop');
  if (backdrop) {
    backdrop.classList.remove('no-enter');
    backdrop.classList.add('closing');
  }
  clearTimeout(reviewsCloseTimer);
  reviewsCloseTimer = setTimeout(() => {
    closingReviewsModal = false;
    showReviewsModal = false;
    render();
  }, 170);
}

function render() {
  const wasActionOpen = Boolean(rootEl.querySelector('#pdp-action-backdrop'));
  const wasReviewsOpen = Boolean(rootEl.querySelector('#pdp-reviews-backdrop'));
  if (!hasDbResponse && !product) {
    rootEl.innerHTML = `
      <div class="pdp-grid" aria-busy="true" aria-label="Memuat produk">
        <div class="pdp-media-col">
          <div class="pdp-gallery pdp-loading-gallery">
            <div class="skeleton-box" style="position:absolute;inset:0;border-radius:0"></div>
            <div class="pdp-loading-spinner"></div>
          </div>
          <div class="pdp-thumbs">
            <div class="skeleton-box" style="width:64px;height:64px"></div>
            <div class="skeleton-box" style="width:64px;height:64px"></div>
            <div class="skeleton-box" style="width:64px;height:64px"></div>
          </div>
        </div>

        <div class="pdp-info-col">
          <div class="pdp-block">
            <div class="skeleton-box" style="height:26px;width:44%"></div>
            <div class="skeleton-box" style="height:18px;width:82%;margin-top:12px"></div>
            <div class="skeleton-box" style="height:14px;width:54%;margin-top:10px"></div>
          </div>
          <div class="pdp-block">
            <div class="skeleton-box" style="height:13px;width:28%;margin-bottom:10px"></div>
            <div style="display:flex;gap:8px">
              <div class="skeleton-box" style="height:36px;width:88px"></div>
              <div class="skeleton-box" style="height:36px;width:88px"></div>
              <div class="skeleton-box" style="height:36px;width:88px"></div>
            </div>
          </div>
          <div class="pdp-block">
            <div class="skeleton-box" style="height:13px;width:36%;margin-bottom:10px"></div>
            <div class="skeleton-box" style="height:13px;width:100%;margin-bottom:8px"></div>
            <div class="skeleton-box" style="height:13px;width:90%;margin-bottom:8px"></div>
            <div class="skeleton-box" style="height:13px;width:72%"></div>
          </div>
        </div>
      </div>`;
    return;
  }

  if (!product) {
    headerTitleEl.textContent = 'Produk Tidak Ditemukan';
    document.title = 'Produk Tidak Ditemukan — Parfum Sarjana';
    rootEl.innerHTML = `
      <div class="card-box" style="margin:24px 16px;padding:48px 20px;text-align:center">
        <div style="color:#cbd5e1;margin-bottom:10px">${icon('packageSearch', 36)}</div>
        <h2 style="margin:0;font-size:16px;font-weight:600">Produk tidak ditemukan</h2>
        <p style="margin:6px 0 0;font-size:13px;color:var(--muted)">Produk mungkin sudah tidak aktif atau tautan tidak valid.</p>
        <a href="../" class="btn btn-black" style="margin-top:18px;padding:10px 20px">Kembali ke Katalog</a>
      </div>`;
    return;
  }

  headerTitleEl.textContent = product.title || 'Info Produk';
  document.title = `${product.title} — Parfum Sarjana`;

  const cfg = getGlobalCardSettings();
  const images = getProductImages(product);
  if (activeImgIdx >= images.length) activeImgIdx = 0;
  const currentImg = images[activeImgIdx] || images[0] || '';
  const variants = product.variants || [];
  const activeVariant = variants.find((v) => v.id === selectedVariantId) || variants[0];
  const tiers = getProductTiers(product, variants);
  const isSingleMode =
    product.hasVariants === false || (tiers.length === 0 && variants.length <= 1);
  const selectedValues = getVariantTierValues(activeVariant);

  const maxStock = Math.max(0, activeVariant?.stock ?? 0);
  const minOrderQty = Math.max(1, product.minOrderQty || 1);
  const outOfStock = maxStock <= 0 || maxStock < minOrderQty;
  const productOutOfStock = (product.totalStock || 0) <= 0;
  const activePrice = activeVariant?.price ?? product.minPrice;
  const publicVouchers = (storeSettings.publicVouchers || []).filter((v) => v && v.active);
  const effectiveQty = clampQty(detailQty, product, activeVariant);
  const activePricing = getBestVoucherPrice(activePrice, publicVouchers, effectiveQty);
  const displayActivePrice = activePricing.finalPrice;

  const activeOriginalPrice = Number(activeVariant?.originalPrice ?? product.originalPrice ?? 0);
  const strikeActivePrice =
    activeOriginalPrice > displayActivePrice
      ? activeOriginalPrice
      : activePricing.voucherDiscount > 0 && activePrice > displayActivePrice
        ? activePrice
        : 0;
  const hasActiveDiscount = strikeActivePrice > displayActivePrice;
  const activeDiscountPct = hasActiveDiscount
    ? Math.round(((strikeActivePrice - displayActivePrice) / strikeActivePrice) * 100)
    : 0;

  const pricedVariants =
    variants.length > 0
      ? variants.map((v) => getBestVoucherPrice(v.price, publicVouchers, 1).finalPrice)
      : [getBestVoucherPrice(product.minPrice, publicVouchers, 1).finalPrice];
  const minDisplayPrice = Math.min(...pricedVariants);

  const hasVouchers = publicVouchers.length > 0;
  const hasShippingVoucher = publicVouchers.some((v) => v.type === 'shipping');
  const reviews = storeSettings.reviews || [];
  const displayReviewCount = formatDisplayReviewCount(storeSettings, reviews.length);
  const storeAvgRating =
    typeof storeSettings.storeRating === 'number' && storeSettings.storeRating > 0
      ? storeSettings.storeRating
      : reviews.length > 0
        ? reviews.reduce((s, r) => s + Number(r.rating || 5), 0) / reviews.length
        : 5.0;
  const productCats =
    Array.isArray(product.categories) && product.categories.length > 0
      ? product.categories
      : [product.category];
  const activeProductsCount = products.filter((p) => p.active !== false).length;

  rootEl.innerHTML = `
    <div class="pdp-grid">
      <div class="pdp-media-col">
        <div class="pdp-gallery">
          <div class="img-wrap">${renderImg(currentImg, product.title)}</div>

          ${images.length > 1 ? `
            <button type="button" id="pdp-prev-img" class="pdp-arrow prev" aria-label="Foto sebelumnya">${icon('chevronLeft', 16)}</button>
            <button type="button" id="pdp-next-img" class="pdp-arrow next" aria-label="Foto berikutnya">${icon('chevronRight', 16)}</button>
            <div class="pdp-dots">
              ${images.map((_, idx) => `<button type="button" data-img-idx="${idx}" class="pdp-dot ${idx === activeImgIdx ? 'active' : ''}" aria-label="Lihat foto ${idx + 1}"></button>`).join('')}
            </div>` : ''}

          <span class="pdp-counter tabular-nums">${activeImgIdx + 1}/${Math.max(1, images.length)}</span>
        </div>

        ${images.length > 1 ? `
          <div class="pdp-thumbs">
            ${images.map((imgUrl, idx) => `
              <button type="button" data-img-idx="${idx}" class="pdp-thumb-btn ${idx === activeImgIdx ? 'active' : ''}" aria-label="Pilih foto ${idx + 1}">
                <div class="img-wrap">${renderImg(imgUrl, `${product.title} ${idx + 1}`)}</div>
              </button>`).join('')}
          </div>` : ''}
      </div>

      <div class="pdp-info-col">
        <section class="pdp-block">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;min-width:0">
              <span class="tabular-nums" style="color:var(--accent-orange);font-size:24px;font-weight:700;line-height:1">${formatCompactIdr(displayActivePrice)}</span>
              ${hasActiveDiscount ? `<span class="price-strike tabular-nums" style="font-size:13px">${formatCompactIdr(strikeActivePrice)}</span>` : ''}
              ${hasActiveDiscount && activeDiscountPct > 0 ? `<span class="discount-chip tabular-nums" style="font-size:11px;padding:2px 6px">-${activeDiscountPct}%</span>` : ''}
              ${activePricing.appliedVoucher
                ? `<span style="display:inline-flex;align-items:center;gap:4px;color:var(--accent-orange);font-size:12px;font-weight:500">${icon('ticket', 14)}<span>Setelah Voucher ${esc(activePricing.appliedVoucher.code)}</span></span>`
                : hasVouchers || hasActiveDiscount
                  ? `<span style="display:inline-flex;align-items:center;gap:4px;color:var(--accent-orange);font-size:12px;font-weight:500">${icon('ticket', 14)}<span>Dengan Voucher</span></span>`
                  : ''}
            </div>
            <span class="tabular-nums" style="font-size:12px;color:#475569;flex-shrink:0">${formatSoldCount(product.soldCount)} Terjual</span>
          </div>

          ${(hasShippingVoucher || cfg.promoLabel) ? `
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin-top:8px">
              ${hasShippingVoucher ? `<span class="free-ship-tag" style="font-size:11px;padding:2px 7px">Gratis Ongkir</span>` : ''}
              ${cfg.promoLabel ? `<div class="promo-tag" style="font-size:11px;padding:3px 8px">${icon('thumbsUp', 12)}<span>${esc(cfg.promoLabel)}</span></div>` : ''}
            </div>` : ''}

          <h2 style="margin:10px 0 0;font-size:17px;font-weight:600;color:var(--ink);line-height:1.38">
            ${cfg.badgeLabel ? renderBadgeHtml(cfg.badgeLabel, cfg.badgeColor) : ''}
            <span style="vertical-align:middle">${esc(product.title)}</span>
          </h2>
        </section>

        <section class="pdp-block" style="padding-top:2px;padding-bottom:2px">
          <div style="padding:12px 0;border-bottom:1px solid var(--hairline);display:flex;align-items:center;gap:10px;font-size:13px">
            <span style="color:var(--accent-teal);display:inline-flex">${icon('truck', 16)}</span>
            <span style="color:var(--accent-teal-dark);font-weight:500">${esc(cfg.shippingEstimate || '1-3 Hari')}</span>
            ${cfg.locationLabel ? `<span style="color:var(--muted)">· Dikirim dari ${esc(cfg.locationLabel)}</span>` : ''}
          </div>
          <div style="padding:12px 0;display:flex;align-items:center;gap:10px;font-size:13px;color:#334155">
            <span style="color:var(--accent-red);display:inline-flex">${icon('shieldCheck', 16)}</span>
            <span>100% Original · Garansi Kualitas Parfum Sarjana</span>
          </div>
        </section>

        ${!isSingleMode && (tiers.length > 0 || variants.length > 1) ? `
          <section class="pdp-block pdp-mobile-quick-variants">
            <button type="button" data-open-variant-popup style="width:100%;border:0;background:transparent;padding:0;display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;text-align:left">
              <span style="font-size:13px;font-weight:600;color:var(--ink)">${esc(tiers[0]?.name || (product.variantTier1Name || '').trim() || 'Pilih Varian')}</span>
              <span style="display:inline-flex;align-items:center;gap:4px;min-width:0;color:var(--muted);font-size:12px">
                <span class="truncate" style="max-width:190px">${esc(String(activeVariant?.label || '').replace(/\s*\/\s*/g, ', '))}</span>
                ${icon('chevronRight', 15)}
              </span>
            </button>
            <div class="variant-scroll-strip">
              ${tiers.length > 0
                ? tiers[0].options
                    .map((opt) => {
                      const optLow = opt.label.toLowerCase();
                      const isSel = optLow === (selectedValues[0] || '').toLowerCase();
                      const hasStock = variants.some((v) => {
                        if ((v.stock || 0) <= 0) return false;
                        const vals = getVariantTierValues(v);
                        return (vals[0] || '').toLowerCase() === optLow;
                      });
                      return `<button type="button" data-open-variant-popup class="variant-option-btn ${isSel ? 'selected' : ''} ${!hasStock ? 'opacity-50' : ''}" style="padding:6px 12px">${esc(opt.label)}</button>`;
                    })
                    .join('')
                : variants
                    .map((v) => {
                      const isSel = v.id === activeVariant?.id;
                      return `<button type="button" data-open-variant-popup class="variant-option-btn ${isSel ? 'selected' : ''}" style="padding:6px 12px">${esc(v.tier1Value || v.label)}</button>`;
                    })
                    .join('')}
            </div>
          </section>` : `
          <section class="pdp-block pdp-mobile-quick-variants" data-open-variant-popup style="cursor:pointer;flex-direction:row;align-items:center;justify-content:space-between;font-size:12px">
            <span style="color:var(--muted)">Varian: <strong style="color:var(--ink)">${esc(activeVariant?.label || 'Standar')}</strong></span>
            <span style="display:inline-flex;align-items:center;gap:4px;color:var(--muted)">
              <span class="tabular-nums">Stok: ${maxStock}</span>
              ${icon('chevronRight', 15)}
            </span>
          </section>`}

        <section class="pdp-block pdp-desktop-purchase">
          ${renderVariantSelectorsHtml(product, variants, activeVariant, tiers, selectedValues, isSingleMode)}
          <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px;padding-top:4px">
            <button type="button" id="pdp-desktop-cart" class="btn btn-outline" style="padding:12px;font-size:13px" ${outOfStock ? 'disabled' : ''}>
              ${icon('cart', 16)}<span>Tambah Keranjang</span>
            </button>
            <button type="button" id="pdp-desktop-buy" class="btn btn-black" style="padding:12px;font-size:13px" ${outOfStock ? 'disabled' : ''}>
              <span>${hasVouchers || hasActiveDiscount ? 'Beli Dengan Voucher' : 'Beli Sekarang'}</span>
            </button>
          </div>
        </section>

        <button type="button" id="pdp-open-reviews" class="pdp-block" style="width:100%;display:flex;align-items:center;justify-content:space-between;cursor:pointer;text-align:left">
          <div style="display:flex;align-items:center;gap:6px">
            <span class="tabular-nums" style="font-size:14px;font-weight:600;color:var(--ink)">${storeAvgRating.toFixed(1)}</span>
            <span style="color:var(--amber);display:inline-flex">${icon('star', 16, 'fill="#f59e0b"')}</span>
            <span style="font-size:14px;font-weight:500;color:var(--ink)">Penilaian Toko</span>
            <span class="tabular-nums" style="font-size:12px;color:var(--muted)">(${esc(displayReviewCount)} ulasan)</span>
          </div>
          <span style="display:inline-flex;align-items:center;gap:4px;font-size:12px;font-weight:500;color:var(--muted)">
            <span>Lihat Semua</span>${icon('chevronRight', 16)}
          </span>
        </button>

        <section class="pdp-block">
          <div style="display:flex;align-items:center;gap:12px">
            <div style="position:relative;width:48px;height:48px;border-radius:999px;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:14px;border:1px solid var(--border);flex-shrink:0">
              ${storeSettings.storeAvatarUrl
                ? `<div class="img-wrap" style="border-radius:999px">${renderImg(storeSettings.storeAvatarUrl, storeSettings.storeName || 'Parfum Sarjana')}</div>`
                : '<span>PS</span>'}
              ${cfg.badgeLabel ? `<span style="position:absolute;bottom:-4px;background:${esc(cfg.badgeColor)};color:#fff;font-size:8px;font-weight:700;padding:1px 4px;border-radius:2px;white-space:nowrap;line-height:1.1">${esc(cfg.badgeLabel)}</span>` : ''}
            </div>
            <div style="min-width:0">
              <p style="margin:0;font-size:14px;font-weight:600;color:var(--ink)">${esc(storeSettings.storeName || 'Parfum Sarjana Official')}</p>
              <p style="margin:4px 0 0;font-size:11px;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:4px;padding:2px 6px;display:inline-block">Toko Resmi · di ${esc(productCats.join(', '))}</p>
            </div>
          </div>

          <div style="display:grid;grid-template-columns:repeat(3,1fr);padding-top:12px;margin-top:12px;border-top:1px solid var(--hairline);text-align:center">
            <div>
              <p class="tabular-nums" style="margin:0;font-size:14px;font-weight:600">${storeAvgRating.toFixed(1)}</p>
              <p style="margin:0;font-size:11px;color:var(--muted)">Penilaian</p>
            </div>
            <div style="border-left:1px solid var(--hairline);border-right:1px solid var(--hairline)">
              <p class="tabular-nums" style="margin:0;font-size:14px;font-weight:600">${activeProductsCount}</p>
              <p style="margin:0;font-size:11px;color:var(--muted)">Produk</p>
            </div>
            <div>
              <p class="tabular-nums" style="margin:0;font-size:14px;font-weight:600">100%</p>
              <p style="margin:0;font-size:11px;color:var(--muted)">Respon Cepat</p>
            </div>
          </div>
        </section>

        <section class="pdp-block">
          <h3 style="margin:0 0 10px;font-size:14px;font-weight:600">Deskripsi</h3>
          ${(product.notesTop || product.notesMiddle || product.notesBase) ? `
            <div style="font-size:12px;color:#475569;background:var(--bg-soft);border:1px solid var(--hairline);border-radius:8px;padding:10px;margin-bottom:10px;display:flex;flex-direction:column;gap:4px">
              ${product.notesTop ? `<p style="margin:0"><strong>Top:</strong> ${esc(product.notesTop)}</p>` : ''}
              ${product.notesMiddle ? `<p style="margin:0"><strong>Middle:</strong> ${esc(product.notesMiddle)}</p>` : ''}
              ${product.notesBase ? `<p style="margin:0"><strong>Base:</strong> ${esc(product.notesBase)}</p>` : ''}
            </div>` : ''}

          <p style="margin:0;font-size:13px;color:#334155;line-height:1.6;white-space:pre-line;${expandedDesc ? '' : 'display:-webkit-box;-webkit-line-clamp:4;-webkit-box-orient:vertical;overflow:hidden'}">${esc(product.description || '')}</p>
          ${(product.description || '').length > 110 ? `
            <button type="button" id="pdp-toggle-desc" style="width:100%;margin-top:10px;padding-top:8px;border:0;border-top:1px solid var(--hairline);background:transparent;display:flex;align-items:center;justify-content:center;gap:4px;font-size:12px;font-weight:500;color:#475569;cursor:pointer">
              <span>${expandedDesc ? 'Tutup' : 'Selengkapnya'}</span>
              ${icon(expandedDesc ? 'chevronUp' : 'chevronDown', 14)}
            </button>` : ''}
        </section>
      </div>
    </div>

    <div class="pdp-bottom-bar">
      <button type="button" id="pdp-open-cart-popup" class="btn-cart-bar" ${productOutOfStock ? 'disabled' : ''}>
        ${icon('cart', 16)}<span>Tambah Keranjang</span>
      </button>
      <button type="button" id="pdp-open-buy-popup" class="btn-buy-bar" ${productOutOfStock ? 'disabled' : ''}>
        <span style="font-size:11px;font-weight:500">${hasVouchers || hasActiveDiscount ? 'Beli Dengan Voucher' : 'Beli Sekarang'}</span>
        <span class="tabular-nums" style="font-size:14px;font-weight:700;margin-top:2px">${formatCompactIdr(minDisplayPrice)}</span>
      </button>
    </div>

    ${actionPopupMode ? `
      <div id="pdp-action-backdrop" class="overlay z60${closingActionPopup ? ' closing' : wasActionOpen ? ' no-enter' : ''}">
        <div class="sheet" id="pdp-action-sheet">
          <div style="padding:16px;display:flex;gap:14px;align-items:flex-start;position:relative">
            <div style="width:92px;height:92px;border-radius:8px;overflow:hidden;border:1px solid var(--border);flex-shrink:0">
              <div class="img-wrap">${renderImg(images[0] || product.imageUrl, product.title)}</div>
            </div>
            <div style="flex:1;min-width:0;padding-top:8px;padding-right:28px">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="tabular-nums" style="color:var(--accent-orange);font-size:20px;font-weight:700;line-height:1">${formatCompactIdr(displayActivePrice)}</span>
                ${hasActiveDiscount ? `<span class="price-strike tabular-nums" style="font-size:12px">${formatCompactIdr(strikeActivePrice)}</span>` : ''}
                ${hasActiveDiscount && activeDiscountPct > 0 ? `<span class="discount-chip tabular-nums">-${activeDiscountPct}%</span>` : ''}
                ${(hasVouchers || hasActiveDiscount) ? `<span style="color:var(--accent-orange);display:inline-flex">${icon('ticket', 16)}</span>` : ''}
              </div>
              <p class="tabular-nums" style="margin:6px 0 0;font-size:12px;color:var(--muted)">Stok: ${maxStock}</p>
            </div>
            <button type="button" id="pdp-action-close" class="btn-icon" style="position:absolute;top:12px;right:12px" aria-label="Tutup popup varian">${icon('x', 18)}</button>
          </div>

          <div style="padding:0 16px 12px;display:flex;align-items:center;justify-content:space-between;font-size:12px;border-bottom:1px solid var(--hairline)">
            <span style="display:inline-flex;align-items:center;gap:6px;color:var(--accent-teal-dark);font-weight:500">${icon('truck', 15)}<span>${esc(cfg.shippingEstimate || '1-3 Hari')}</span></span>
            <span class="tabular-nums" style="color:var(--muted-light);font-size:11px">${activeVariant?.weightGrams ?? 150}g</span>
          </div>

          <div class="sheet-body" style="display:flex;flex-direction:column;gap:16px">
            ${renderVariantSelectorsHtml(product, variants, activeVariant, tiers, selectedValues, isSingleMode)}
          </div>

          <div style="padding:12px;border-top:1px solid var(--hairline);background:#fff">
            ${maxStock < minOrderQty ? `
              <button type="button" class="btn btn-black" style="width:100%;padding:12px;font-size:14px" disabled>
                Stok kurang dari min. pembelian (${minOrderQty})
              </button>` : actionPopupMode === 'variant' ? `
              <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">
                <button type="button" id="pdp-popup-cart" class="btn btn-outline" style="width:100%;padding:12px;font-size:13px">
                  ${icon('cart', 15)}<span>Keranjang</span>
                </button>
                <button type="button" id="pdp-popup-buy" class="btn btn-black" style="width:100%;padding:12px;font-size:13px">
                  <span>${hasVouchers || hasActiveDiscount ? 'Beli Voucher' : 'Beli Sekarang'}</span>
                </button>
              </div>` : `
              <button type="button" id="pdp-confirm-action" class="btn btn-black" style="width:100%;padding:12px;font-size:14px">
                ${actionPopupMode === 'cart' ? 'Masukkan Keranjang' : 'Beli Sekarang'}
              </button>`}
          </div>
        </div>
      </div>` : ''}

    ${showReviewsModal ? `
      <div id="pdp-reviews-backdrop" class="overlay z60${closingReviewsModal ? ' closing' : wasReviewsOpen ? ' no-enter' : ''}">
        <div class="sheet" id="pdp-reviews-sheet">
          <div class="sheet-header">
            <div style="display:flex;align-items:center;gap:8px">
              <span class="tabular-nums" style="font-size:16px;font-weight:700">${storeAvgRating.toFixed(1)}</span>
              <span style="color:var(--amber);display:inline-flex">${icon('star', 16, 'fill="#f59e0b"')}</span>
              <h3 style="margin:0;font-size:14px;font-weight:600">Penilaian Toko (${esc(displayReviewCount)})</h3>
            </div>
            <button type="button" id="pdp-reviews-close" class="btn-icon" aria-label="Tutup ulasan">${icon('x', 18)}</button>
          </div>
          <div class="sheet-body">
            ${reviews.length > 0 && displayReviewCount !== String(reviews.length)
              ? `<p style="margin:0 0 8px;font-size:12px;color:var(--muted);padding-bottom:8px;border-bottom:1px solid var(--hairline)">Menampilkan ${reviews.length} ulasan pilihan dari total ${esc(displayReviewCount)} ulasan toko.</p>`
              : ''}
            ${reviews.length === 0
              ? '<p style="font-size:14px;color:var(--muted);text-align:center;padding:36px 0">Belum ada ulasan toko yang ditampilkan.</p>'
              : reviews.map((rev, idx) => `
                <div style="padding:12px 0;${idx > 0 ? 'border-top:1px solid var(--hairline)' : ''}">
                  <div style="display:flex;justify-content:space-between;gap:8px">
                    <span style="font-size:12px;font-weight:600">${esc(rev.reviewerName)}</span>
                    <span style="font-size:11px;color:var(--muted-light)">${esc(rev.dateLabel)}</span>
                  </div>
                  <div style="display:flex;align-items:center;gap:2px;margin:4px 0">
                    ${Array.from({ length: 5 }).map((_, sIdx) => `<span style="color:${sIdx < Math.round(rev.rating) ? 'var(--amber)' : '#e2e8f0'};display:inline-flex">${icon('star', 12, sIdx < Math.round(rev.rating) ? 'fill="#f59e0b"' : '')}</span>`).join('')}
                    ${rev.variantNote ? `<span style="font-size:11px;color:var(--muted-light);margin-left:8px">Varian: ${esc(rev.variantNote)}</span>` : ''}
                  </div>
                  <p style="margin:0;font-size:13px;color:#334155;line-height:1.5">${esc(rev.comment)}</p>
                </div>`).join('')}
          </div>
        </div>
      </div>` : ''}
  `;

  bindEvents(images, variants, activeVariant, selectedValues, outOfStock);
}

function bindEvents(images, variants, activeVariant, selectedValues, outOfStock) {
  const minOrderQty = Math.max(1, product.minOrderQty || 1);

  const prevImg = rootEl.querySelector('#pdp-prev-img');
  const nextImg = rootEl.querySelector('#pdp-next-img');
  if (prevImg) {
    prevImg.onclick = () => {
      activeImgIdx = activeImgIdx === 0 ? images.length - 1 : activeImgIdx - 1;
      render();
    };
  }
  if (nextImg) {
    nextImg.onclick = () => {
      activeImgIdx = activeImgIdx === images.length - 1 ? 0 : activeImgIdx + 1;
      render();
    };
  }
  rootEl.querySelectorAll('[data-img-idx]').forEach((dot) => {
    dot.onclick = () => {
      activeImgIdx = Number(dot.getAttribute('data-img-idx')) || 0;
      render();
    };
  });

  const toggleDesc = rootEl.querySelector('#pdp-toggle-desc');
  if (toggleDesc) {
    toggleDesc.onclick = () => {
      expandedDesc = !expandedDesc;
      render();
    };
  }

  const reviewsBtn = rootEl.querySelector('#pdp-open-reviews');
  if (reviewsBtn) {
    reviewsBtn.onclick = () => {
      clearTimeout(reviewsCloseTimer);
      closingReviewsModal = false;
      showReviewsModal = true;
      render();
    };
  }

  rootEl.querySelectorAll('[data-tier-pick]').forEach((btn) => {
    btn.onclick = () => {
      const tIdx = Number(btn.getAttribute('data-tier-pick'));
      const pickedVal = String(btn.getAttribute('data-tier-val') || '').trim();
      const pickedLow = pickedVal.toLowerCase();
      const desired = [...selectedValues];
      desired[tIdx] = pickedVal;

      const matchesExact = (v, checkAllOther) => {
        const vals = getVariantTierValues(v);
        if ((vals[tIdx] || '').toLowerCase() !== pickedLow) return false;
        const limitIdx = checkAllOther ? desired.length : tIdx;
        for (let i = 0; i < limitIdx; i += 1) {
          if (i === tIdx) continue;
          const want = (desired[i] || '').toLowerCase();
          if (want && (vals[i] || '').toLowerCase() !== want) return false;
        }
        return true;
      };

      const chosen =
        variants.find((v) => matchesExact(v, true) && v.stock > 0) ||
        variants.find((v) => matchesExact(v, false) && v.stock > 0) ||
        variants.find((v) => (getVariantTierValues(v)[tIdx] || '').toLowerCase() === pickedLow && v.stock > 0) ||
        variants.find((v) => matchesExact(v, true)) ||
        variants.find((v) => (getVariantTierValues(v)[tIdx] || '').toLowerCase() === pickedLow);

      if (chosen) {
        selectedVariantId = chosen.id;
        detailQty = clampQty(minOrderQty, product, chosen);
        render();
      }
    };
  });

  rootEl.querySelectorAll('[data-single-variant]').forEach((btn) => {
    btn.onclick = () => {
      const vid = btn.getAttribute('data-single-variant');
      const chosen = variants.find((v) => v.id === vid);
      if (chosen) {
        selectedVariantId = chosen.id;
        detailQty = clampQty(minOrderQty, product, chosen);
        render();
      }
    };
  });

  rootEl.querySelectorAll('[data-qty-minus]').forEach((btn) => {
    btn.onclick = () => {
      detailQty = clampQty(detailQty - 1, product, activeVariant);
      render();
    };
  });

  rootEl.querySelectorAll('[data-qty-plus]').forEach((btn) => {
    btn.onclick = () => {
      detailQty = clampQty(detailQty + 1, product, activeVariant);
      render();
    };
  });

  const desktopCartBtn = rootEl.querySelector('#pdp-desktop-cart');
  if (desktopCartBtn) {
    desktopCartBtn.onclick = () => {
      if (!activeVariant || outOfStock) return;
      addToCart(product, activeVariant, clampQty(detailQty, product, activeVariant), false);
    };
  }

  const desktopBuyBtn = rootEl.querySelector('#pdp-desktop-buy');
  if (desktopBuyBtn) {
    desktopBuyBtn.onclick = () => {
      if (!activeVariant || outOfStock) return;
      addToCart(product, activeVariant, clampQty(detailQty, product, activeVariant), true);
    };
  }

  const openPopup = (mode) => {
    if (!activeVariant || activeVariant.stock <= 0) {
      const avail = variants.find((v) => v.stock > 0) || variants[0];
      if (avail) selectedVariantId = avail.id;
    }
    const target = variants.find((v) => v.id === selectedVariantId) || variants[0];
    detailQty = clampQty(minOrderQty, product, target);
    clearTimeout(actionCloseTimer);
    closingActionPopup = false;
    actionPopupMode = mode;
    render();
  };

  const mobileCartBtn = rootEl.querySelector('#pdp-open-cart-popup');
  const mobileBuyBtn = rootEl.querySelector('#pdp-open-buy-popup');
  if (mobileCartBtn) mobileCartBtn.onclick = () => openPopup('cart');
  if (mobileBuyBtn) mobileBuyBtn.onclick = () => openPopup('buy');
  rootEl.querySelectorAll('[data-open-variant-popup]').forEach((el) => {
    el.onclick = () => openPopup('variant');
  });

  setPopupLayerOpen('pdp-action', Boolean(actionPopupMode), () => {
    closeActionPopup();
  });
  setPopupLayerOpen('pdp-reviews', Boolean(showReviewsModal), () => {
    closeReviewsModal();
  });

  if (actionPopupMode) {
    const backdrop = rootEl.querySelector('#pdp-action-backdrop');
    backdrop.onclick = (e) => {
      if (e.target === backdrop) closeActionPopup();
    };
    rootEl.querySelector('#pdp-action-close').onclick = () => closeActionPopup();
    const confirmBtn = rootEl.querySelector('#pdp-confirm-action');
    if (confirmBtn) {
      confirmBtn.onclick = () => {
        if (!activeVariant || outOfStock) return;
        addToCart(
          product,
          activeVariant,
          clampQty(detailQty, product, activeVariant),
          actionPopupMode === 'buy',
        );
      };
    }
    const popupCartBtn = rootEl.querySelector('#pdp-popup-cart');
    if (popupCartBtn) {
      popupCartBtn.onclick = () => {
        if (!activeVariant || outOfStock) return;
        addToCart(product, activeVariant, clampQty(detailQty, product, activeVariant), false);
      };
    }
    const popupBuyBtn = rootEl.querySelector('#pdp-popup-buy');
    if (popupBuyBtn) {
      popupBuyBtn.onclick = () => {
        if (!activeVariant || outOfStock) return;
        addToCart(product, activeVariant, clampQty(detailQty, product, activeVariant), true);
      };
    }
  }

  if (showReviewsModal) {
    const revBack = rootEl.querySelector('#pdp-reviews-backdrop');
    revBack.onclick = (e) => {
      if (e.target === revBack) closeReviewsModal();
    };
    rootEl.querySelector('#pdp-reviews-close').onclick = () => closeReviewsModal();
  }
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (showReviewsModal) {
      closeReviewsModal();
    } else if (actionPopupMode) {
      closeActionPopup();
    }
  }
});

window.addEventListener('pageshow', () => {
  const latest = getStoredJson(CART_STORAGE_KEY, []);
  cartItems = Array.isArray(latest) ? latest : [];
  updateCartBadge();
});
window.addEventListener('storage', (e) => {
  if (e.key === CART_STORAGE_KEY) {
    const latest = getStoredJson(CART_STORAGE_KEY, []);
    cartItems = Array.isArray(latest) ? latest : [];
    updateCartBadge();
  }
});

// Boot Firebase listeners
updateCartBadge();
render();
testConnection();

let unsubProducts = null;
let unsubSettings = null;

onAuthStateChanged(auth, () => {
  if (unsubProducts) unsubProducts();
  if (unsubSettings) unsubSettings();

  const productsQuery = query(
    collection(db, 'products'),
    where('active', '==', true),
    limit(200),
  );
  unsubProducts = onSnapshot(
    productsQuery,
    (snap) => {
      hasDbResponse = true;
      products = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      product = resolveRequestedProduct(products);
      syncSelectedVariant();
      render();
    },
    (err) => {
      hasDbResponse = true;
      render();
      handleFirestoreError(err, OperationType.LIST, 'products');
    },
  );

  unsubSettings = onSnapshot(
    doc(db, 'storeSettings', 'main'),
    (snap) => {
      if (snap.exists()) {
        storeSettings = { ...DEFAULT_STORE_SETTINGS, ...snap.data() };
        render();
      }
    },
    () => {},
  );
});
