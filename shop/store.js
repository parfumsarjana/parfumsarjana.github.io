import {
  CART_STORAGE_KEY,
  CATEGORIES,
  DEFAULT_STORE_SETTINGS,
  STARTER_PRODUCTS,
  VOUCHER_STORAGE_KEY,
  esc,
  formatCompactIdr,
  formatSoldCount,
  getStoredJson,
  icon,
  normalizeImageUrl,
  renderBadgeHtml,
  renderImg,
  setStoredJson,
  showToast,
} from './config.js';
import {
  auth,
  collection,
  db,
  doc,
  handleFirestoreError,
  onAuthStateChanged,
  onSnapshot,
  OperationType,
  query,
  testConnection,
  where,
} from './firebase.js';
import { createVoucherModal } from './voucher-modal.js';

let products = [...STARTER_PRODUCTS];
let storeSettings = { ...DEFAULT_STORE_SETTINGS };
let searchQuery = '';
let selectedCategory = 'Semua';

let cartItems = Array.isArray(getStoredJson(CART_STORAGE_KEY, []))
  ? getStoredJson(CART_STORAGE_KEY, [])
  : [];

const storedVouchers = getStoredJson(VOUCHER_STORAGE_KEY, {
  appliedPromo: null,
  appliedShippingPromo: null,
});
let appliedPromo = storedVouchers?.appliedPromo || null;
let appliedShippingPromo = storedVouchers?.appliedShippingPromo || null;

// PDP Modal state
let detailProduct = null;
let selectedVariantId = '';
let detailQty = 1;
let activeImgIdx = 0;
let expandedDesc = false;
let actionPopupMode = null; // 'cart' | 'buy' | null
let showReviewsModal = false;

const searchInput = document.getElementById('store-search-input');
const searchClearBtn = document.getElementById('store-search-clear');
const cartBadgeEl = document.getElementById('navbar-cart-badge');
const openCartBtn = document.getElementById('open-cart-btn');
const openCategoryBtn = document.getElementById('open-category-btn');
const selectedCategoryLabel = document.getElementById('selected-category-label');
const catalogContainer = document.getElementById('catalog-container');
const categoryModalEl = document.getElementById('category-modal');
const pdpModalEl = document.getElementById('product-detail-modal');
const cartModalEl = document.getElementById('cart-drawer-modal');

const voucherModal = createVoucherModal({
  getSubtotal: () =>
    cartItems
      .filter((i) => i.selected)
      .reduce((sum, i) => sum + i.price * i.quantity, 0),
  getVouchers: () => storeSettings.publicVouchers || [],
  getAppliedPromo: () => appliedPromo,
  getAppliedShippingPromo: () => appliedShippingPromo,
  onSelectPromo: (promo) => {
    appliedPromo = promo;
    saveVouchers();
    renderCartModal();
  },
  onSelectShippingPromo: (promo) => {
    appliedShippingPromo = promo;
    saveVouchers();
    renderCartModal();
  },
});

function saveCart() {
  setStoredJson(CART_STORAGE_KEY, cartItems);
  updateCartBadge();
}

function saveVouchers() {
  setStoredJson(VOUCHER_STORAGE_KEY, { appliedPromo, appliedShippingPromo });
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

function getFilteredProducts() {
  const q = searchQuery.trim().toLowerCase();
  const activeList = products.filter((p) => p.active !== false);
  const filtered = activeList.filter((product) => {
    const cats =
      Array.isArray(product.categories) && product.categories.length > 0
        ? product.categories
        : [product.category];
    const matchCat = selectedCategory === 'Semua' || cats.includes(selectedCategory);
    const matchQ =
      !q ||
      (product.title || '').toLowerCase().includes(q) ||
      cats.some((c) => (c || '').toLowerCase().includes(q)) ||
      (product.variants || []).some((v) => (v.sku || '').toLowerCase().includes(q)) ||
      (product.notesTop || '').toLowerCase().includes(q) ||
      (product.notesMiddle || '').toLowerCase().includes(q) ||
      (product.notesBase || '').toLowerCase().includes(q);
    return matchCat && matchQ;
  });
  return [...filtered].sort((a, b) => (b.soldCount || 0) - (a.soldCount || 0));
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

function renderCatalog() {
  const list = getFilteredProducts();
  const cfg = getGlobalCardSettings();

  if (list.length === 0) {
    catalogContainer.innerHTML = `
      <div class="card-box" style="margin:32px 0;padding:44px 20px;text-align:center">
        <div style="color:#cbd5e1;margin-bottom:10px">${icon('cart', 34)}</div>
        <p style="margin:0;font-size:16px;font-weight:600;color:var(--ink)">Produk tidak ditemukan</p>
        <p style="margin:6px 0 0;font-size:13px;color:var(--muted)">Coba kata kunci aroma lain atau atur ulang filter kategori.</p>
        <button type="button" id="reset-filter-btn" class="btn btn-outline" style="margin-top:18px">Tampilkan Semua Produk</button>
      </div>`;
    const resetBtn = document.getElementById('reset-filter-btn');
    if (resetBtn) {
      resetBtn.onclick = () => {
        searchQuery = '';
        searchInput.value = '';
        searchClearBtn.classList.add('hidden');
        selectedCategory = 'Semua';
        selectedCategoryLabel.textContent = 'Kategori';
        renderCatalog();
      };
    }
    return;
  }

  catalogContainer.innerHTML = `<div class="catalog-grid">${list
    .map((product) => {
      const variants = product.variants || [];
      const soldOut = (product.totalStock || 0) <= 0;
      const cheapest = variants.find((v) => v.price === product.minPrice) || variants[0];
      const originalPrice = Number(cheapest?.originalPrice ?? product.originalPrice ?? 0);
      const hasDiscount = originalPrice > (product.minPrice || 0);
      const discountPct = hasDiscount
        ? Math.round(((originalPrice - product.minPrice) / originalPrice) * 100)
        : 0;
      const primaryImage =
        (Array.isArray(product.images) && product.images[0]) || product.imageUrl;

      return `
        <article class="product-card" data-product-id="${esc(product.id)}" role="button" tabindex="0">
          <div class="product-thumb">
            <div class="img-wrap">${renderImg(primaryImage, product.title)}</div>
            ${soldOut ? '<div class="sold-overlay"><span>Stok Habis</span></div>' : ''}
          </div>
          <div class="card-body">
            <h3 class="card-title">
              ${cfg.badgeLabel ? renderBadgeHtml(cfg.badgeLabel, cfg.badgeColor) : ''}
              <span style="vertical-align:middle">${esc(product.title)}</span>
            </h3>

            <div class="card-price-row">
              <div class="card-prices">
                <span class="price-now tabular-nums">${formatCompactIdr(product.minPrice)}</span>
                ${hasDiscount ? `<span class="price-strike tabular-nums">${formatCompactIdr(originalPrice)}</span>` : ''}
                ${hasDiscount && discountPct > 0 ? `<span class="discount-chip tabular-nums">-${discountPct}%</span>` : ''}
              </div>
              ${(hasDiscount || cfg.promoLabel) ? `<span style="color:var(--accent-orange);flex-shrink:0">${icon('ticket', 14)}</span>` : ''}
            </div>

            ${cfg.promoLabel ? `<div class="promo-tag">${icon('thumbsUp', 10)}<span class="truncate">${esc(cfg.promoLabel)}</span></div>` : ''}

            <div class="card-meta-row">
              <span class="rating-box tabular-nums">
                <span style="color:var(--amber);display:inline-flex">${icon('star', 10, 'fill="#f59e0b"')}</span>
                <span>${cfg.rating.toFixed(1)}</span>
              </span>
              <span style="color:#e2e8f0">|</span>
              <span class="tabular-nums truncate">${formatSoldCount(product.soldCount)} terjual</span>
            </div>

            <div class="card-footer-row">
              <div class="card-ship-loc">
                ${cfg.shippingEstimate ? `<span style="color:var(--accent-teal);display:inline-flex">${icon('truck', 13)}</span><span style="color:var(--accent-teal);font-weight:500;flex-shrink:0">${esc(cfg.shippingEstimate)}</span>` : ''}
                ${cfg.shippingEstimate && cfg.locationLabel ? '<span style="color:#e2e8f0">|</span>' : ''}
                ${cfg.locationLabel ? `<span style="color:var(--muted-light);display:inline-flex">${icon('mapPin', 12)}</span><span class="truncate">${esc(cfg.locationLabel)}</span>` : ''}
              </div>
              <span style="color:var(--muted-light);flex-shrink:0">${icon('moreHorizontal', 15)}</span>
            </div>
          </div>
        </article>`;
    })
    .join('')}</div>`;

  catalogContainer.querySelectorAll('[data-product-id]').forEach((card) => {
    const id = card.getAttribute('data-product-id');
    const openFn = () => {
      const target = products.find((p) => p.id === id);
      if (target) openProductDetail(target);
    };
    card.onclick = openFn;
    card.onkeydown = (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openFn();
      }
    };
  });
}

function renderCategoryModal() {
  categoryModalEl.innerHTML = `
    <div class="sheet" style="max-width:448px" id="cat-sheet">
      <div class="sheet-header">
        <h2>Pilih Kategori Parfum</h2>
        <button type="button" class="btn-icon" id="cat-close" aria-label="Tutup">${icon('x', 18)}</button>
      </div>
      <div class="sheet-body" style="display:flex;flex-direction:column;gap:6px">
        ${CATEGORIES.map((cat) => {
          const active = selectedCategory === cat;
          return `
            <button type="button" data-cat="${esc(cat)}" class="btn ${active ? 'btn-dark' : 'btn-soft'}" style="width:100%;justify-content:space-between;padding:11px 14px;font-size:13px">
              <span>${esc(cat)}</span>
              ${active ? icon('check', 16) : ''}
            </button>`;
        }).join('')}
      </div>
    </div>`;
  categoryModalEl.onclick = (e) => {
    if (e.target === categoryModalEl) categoryModalEl.classList.add('hidden');
  };
  categoryModalEl.querySelector('#cat-close').onclick = () =>
    categoryModalEl.classList.add('hidden');
  categoryModalEl.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.onclick = () => {
      selectedCategory = btn.getAttribute('data-cat') || 'Semua';
      selectedCategoryLabel.textContent =
        selectedCategory === 'Semua' ? 'Kategori' : selectedCategory;
      categoryModalEl.classList.add('hidden');
      renderCatalog();
    };
  });
}

function getTier1Label(variant) {
  const t1 = (variant.tier1Value || '').trim();
  if (t1) return t1;
  const trimmed = (variant.label || '').trim();
  if (!trimmed) return 'Standar';
  const parts = trimmed.split(/\s*(?:\/|\||·|,|\s-\s)\s*/);
  return (parts[0] || trimmed).trim();
}

function getTier2Label(variant) {
  const t2 = (variant.tier2Value || '').trim();
  if (t2) return t2;
  const parts = (variant.label || '').trim().split(/\s*(?:\/|\||·|,|\s-\s)\s*/);
  return parts.length > 1 ? parts.slice(1).join(' / ').trim() : '';
}

function getProductImages(product) {
  if (!product) return [];
  const list = Array.isArray(product.images)
    ? product.images.filter(Boolean).map(normalizeImageUrl)
    : [];
  if (list.length > 0) return list;
  return product.imageUrl ? [normalizeImageUrl(product.imageUrl)] : [];
}

function clampQty(next, product, variant) {
  const minQty = Math.max(1, product.minOrderQty || 1);
  const stock = Math.max(0, variant?.stock ?? 0);
  const cap =
    product.maxOrderQty && product.maxOrderQty > 0
      ? Math.min(stock, product.maxOrderQty)
      : stock;
  if (cap < minQty) return minQty;
  return Math.max(minQty, Math.min(cap, next));
}

function openProductDetail(product) {
  detailProduct = product;
  const variants = product.variants || [];
  const firstAvailable = variants.find((v) => v.stock > 0) || variants[0];
  selectedVariantId = firstAvailable?.id || '';
  detailQty = Math.max(1, product.minOrderQty || 1);
  activeImgIdx = 0;
  expandedDesc = false;
  actionPopupMode = null;
  showReviewsModal = false;
  pdpModalEl.classList.remove('hidden');
  renderProductDetail();
}

function closeProductDetail() {
  detailProduct = null;
  actionPopupMode = null;
  showReviewsModal = false;
  pdpModalEl.classList.add('hidden');
}

function addToCart(product, variant, quantity, buyNow) {
  const key = `${product.id}__${variant.id}`;
  const minOrder = Math.max(1, product.minOrderQty || 1);
  const maxCap =
    product.maxOrderQty && product.maxOrderQty > 0
      ? Math.min(variant.stock, product.maxOrderQty)
      : variant.stock;
  const itemOriginalPrice = Number(variant.originalPrice ?? product.originalPrice ?? 0);
  const imgUrl = normalizeImageUrl(
    (Array.isArray(product.images) && product.images[0]) || product.imageUrl,
  );

  const idx = cartItems.findIndex((i) => i.key === key);
  if (idx >= 0) {
    cartItems = cartItems.map((item, i) =>
      i === idx
        ? {
            ...item,
            sku: variant.sku || item.sku || '',
            originalPrice: itemOriginalPrice,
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
        productId: product.id,
        title: product.title,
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
  closeProductDetail();
  if (buyNow) {
    window.location.assign('./checkout/');
  } else {
    showToast(`${product.title} (${variant.label}) masuk ke keranjang.`);
  }
}

function renderProductDetail() {
  const product = detailProduct;
  if (!product) return;

  const cfg = getGlobalCardSettings();
  const images = getProductImages(product);
  const currentImg = images[activeImgIdx] || images[0] || '';
  const variants = product.variants || [];
  const activeVariant = variants.find((v) => v.id === selectedVariantId) || variants[0];

  const groupedTier1 = new Map();
  for (const v of variants) {
    const t1 = getTier1Label(v);
    const k = t1.toLowerCase();
    if (!groupedTier1.has(k)) {
      groupedTier1.set(k, { tierLabel: t1, minPrice: v.price, totalStock: Math.max(0, v.stock), firstVariant: v });
    } else {
      const g = groupedTier1.get(k);
      g.minPrice = Math.min(g.minPrice, v.price);
      g.totalStock += Math.max(0, v.stock);
      if (g.firstVariant.stock <= 0 && v.stock > 0) g.firstVariant = v;
    }
  }
  const firstTierVariants = Array.from(groupedTier1.values());

  const tier2Map = new Map();
  for (const v of variants) {
    const t2 = getTier2Label(v);
    if (t2 && !tier2Map.has(t2.toLowerCase())) tier2Map.set(t2.toLowerCase(), t2);
  }
  const secondTierValues = Array.from(tier2Map.values());
  const hasTwoTiers = secondTierValues.length > 0 || Boolean((product.variantTier2Name || '').trim());

  const selectedTier1 = activeVariant ? getTier1Label(activeVariant) : '';
  const selectedTier2 = activeVariant ? getTier2Label(activeVariant) : '';
  const maxStock = Math.max(0, activeVariant?.stock ?? 0);
  const minOrderQty = Math.max(1, product.minOrderQty || 1);
  const maxOrderQty =
    product.maxOrderQty && product.maxOrderQty > 0
      ? Math.min(maxStock, product.maxOrderQty)
      : maxStock;
  const outOfStock = maxStock <= 0 || maxStock < minOrderQty;
  const productOutOfStock = (product.totalStock || 0) <= 0;
  const activePrice = activeVariant?.price ?? product.minPrice;

  const cheapestVariant = variants.find((v) => v.price === product.minPrice) || variants[0];
  const headerOriginalPrice = Number(cheapestVariant?.originalPrice ?? product.originalPrice ?? 0);
  const activeOriginalPrice = Number(activeVariant?.originalPrice ?? product.originalPrice ?? 0);
  const hasActiveDiscount = activeOriginalPrice > activePrice;

  const hasVouchers = Boolean((storeSettings.publicVouchers || []).some((v) => v.active));
  const reviews = storeSettings.reviews || [];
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
  const totalCart = cartItems.reduce((s, i) => s + i.quantity, 0);

  pdpModalEl.innerHTML = `
    <div class="pdp-shell" id="pdp-box">
      <div class="pdp-scroll">
        <div class="pdp-gallery">
          <div class="img-wrap">${renderImg(currentImg, product.title)}</div>

          <button type="button" id="pdp-back-btn" class="pdp-nav-circle left" aria-label="Kembali">
            ${icon('arrowLeft', 18)}
          </button>

          <button type="button" id="pdp-cart-btn" class="pdp-nav-circle right" aria-label="Buka Keranjang" style="overflow:visible">
            ${icon('cart', 16)}
            ${totalCart > 0 ? `<span class="cart-badge tabular-nums" style="background:var(--accent-orange);color:#fff;border:0;min-width:18px;height:16px;font-size:9px;top:-4px;right:-4px">${totalCart > 99 ? '99+' : totalCart}</span>` : ''}
          </button>

          ${images.length > 1 ? `
            <button type="button" id="pdp-prev-img" class="pdp-arrow prev" aria-label="Foto sebelumnya">${icon('chevronLeft', 16)}</button>
            <button type="button" id="pdp-next-img" class="pdp-arrow next" aria-label="Foto berikutnya">${icon('chevronRight', 16)}</button>
            <div class="pdp-dots">
              ${images.map((_, idx) => `<button type="button" data-img-idx="${idx}" class="pdp-dot ${idx === activeImgIdx ? 'active' : ''}" aria-label="Lihat foto ${idx + 1}"></button>`).join('')}
            </div>` : ''}

          <span class="pdp-counter tabular-nums">${activeImgIdx + 1}/${Math.max(1, images.length)}</span>
        </div>

        <section class="pdp-block">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap;min-width:0">
              <span class="tabular-nums" style="color:var(--accent-orange);font-size:24px;font-weight:700;line-height:1">${formatCompactIdr(product.minPrice)}</span>
              ${headerOriginalPrice > product.minPrice ? `<span class="price-strike tabular-nums" style="font-size:12px">${formatCompactIdr(headerOriginalPrice)}</span>` : ''}
              ${(hasVouchers || headerOriginalPrice > product.minPrice) ? `<span style="display:inline-flex;align-items:center;gap:4px;color:var(--accent-orange);font-size:12px;font-weight:500">${icon('ticket', 14)}<span>Dengan Voucher</span></span>` : ''}
            </div>
            <span class="tabular-nums" style="font-size:12px;color:#475569;flex-shrink:0">${formatSoldCount(product.soldCount)} Terjual</span>
          </div>

          ${cfg.promoLabel ? `<div class="promo-tag" style="margin-top:8px;font-size:11px;padding:3px 8px">${icon('thumbsUp', 12)}<span>${esc(cfg.promoLabel)}</span></div>` : ''}

          <h2 style="margin:10px 0 0;font-size:16px;font-weight:500;color:var(--ink);line-height:1.38">
            ${cfg.badgeLabel ? renderBadgeHtml(cfg.badgeLabel, cfg.badgeColor) : ''}
            <span style="vertical-align:middle">${esc(product.title)}</span>
          </h2>
        </section>

        ${firstTierVariants.length > 0 ? `
          <section class="pdp-block">
            <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px">
              <span style="font-size:12px;font-weight:500;color:#334155">${firstTierVariants.length} Varian ${product.variantTier1Name ? `(${esc(product.variantTier1Name)})` : 'Tersedia'}</span>
              <span style="font-size:11px;color:var(--muted-light)">Geser kiri/kanan</span>
            </div>
            <div class="variant-scroll">
              ${firstTierVariants.map((t) => `
                <button type="button" class="variant-pill-card" data-quick-variant="${esc(t.firstVariant.id)}" ${t.totalStock <= 0 ? 'disabled' : ''}>
                  <div style="width:36px;height:36px;border-radius:4px;overflow:hidden;border:1px solid var(--hairline);flex-shrink:0">
                    <div class="img-wrap">${renderImg(images[0] || product.imageUrl, t.tierLabel)}</div>
                  </div>
                  <div style="min-width:0">
                    <div style="font-size:12px;font-weight:500;color:var(--ink);white-space:nowrap">${esc(t.tierLabel)}</div>
                    <div class="tabular-nums" style="font-size:11px;font-weight:600;color:var(--accent-orange);white-space:nowrap">${formatCompactIdr(t.minPrice)}</div>
                  </div>
                </button>`).join('')}
            </div>
          </section>` : ''}

        <section class="pdp-block" style="padding-top:0;padding-bottom:0">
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

        <button type="button" id="pdp-open-reviews" class="pdp-block" style="width:100%;border:0;display:flex;align-items:center;justify-content:space-between;cursor:pointer;text-align:left">
          <div style="display:flex;align-items:center;gap:6px">
            <span class="tabular-nums" style="font-size:14px;font-weight:600;color:var(--ink)">${storeAvgRating.toFixed(1)}</span>
            <span style="color:var(--amber);display:inline-flex">${icon('star', 16, 'fill="#f59e0b"')}</span>
            <span style="font-size:14px;font-weight:500;color:var(--ink)">Penilaian Toko</span>
            <span class="tabular-nums" style="font-size:12px;color:var(--muted)">(${reviews.length} ulasan)</span>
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
              <p class="tabular-nums" style="margin:0;font-size:14px;font-weight:600">${products.filter((p) => p.active !== false).length}</p>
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

          <p style="margin:0;font-size:13px;color:#334155;line-height:1.6;white-space:pre-line;${expandedDesc ? '' : 'display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden'}">${esc(product.description || '')}</p>
          ${(product.description || '').length > 90 ? `
            <button type="button" id="pdp-toggle-desc" style="width:100%;margin-top:10px;padding-top:8px;border:0;border-top:1px solid var(--hairline);background:transparent;display:flex;align-items:center;justify-content:center;gap:4px;font-size:12px;font-weight:500;color:#475569;cursor:pointer">
              <span>${expandedDesc ? 'Tutup' : 'Selengkapnya'}</span>
              ${icon(expandedDesc ? 'chevronUp' : 'chevronDown', 14)}
            </button>` : ''}
        </section>
      </div>

      <div class="pdp-bottom-bar">
        <button type="button" id="pdp-open-cart-popup" class="btn-cart-bar" ${productOutOfStock ? 'disabled' : ''}>
          ${icon('cart', 16)}<span>Tambah Keranjang</span>
        </button>
        <button type="button" id="pdp-open-buy-popup" class="btn-buy-bar" ${productOutOfStock ? 'disabled' : ''}>
          <span style="font-size:11px;font-weight:500">${hasVouchers || headerOriginalPrice > product.minPrice ? 'Beli Dengan Voucher' : 'Beli Sekarang'}</span>
          <span class="tabular-nums" style="font-size:14px;font-weight:700;margin-top:2px">${formatCompactIdr(product.minPrice)}</span>
        </button>
      </div>
    </div>

    ${actionPopupMode ? `
      <div id="pdp-action-backdrop" class="overlay z60">
        <div class="sheet" id="pdp-action-sheet">
          <div style="padding:16px;display:flex;gap:14px;align-items:flex-start;position:relative">
            <div style="width:92px;height:92px;border-radius:8px;overflow:hidden;border:1px solid var(--border);flex-shrink:0">
              <div class="img-wrap">${renderImg(images[0] || product.imageUrl, product.title)}</div>
            </div>
            <div style="flex:1;min-width:0;padding-top:8px;padding-right:28px">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                <span class="tabular-nums" style="color:var(--accent-orange);font-size:20px;font-weight:700;line-height:1">${formatCompactIdr(activePrice)}</span>
                ${hasActiveDiscount ? `<span class="price-strike tabular-nums" style="font-size:12px">${formatCompactIdr(activeOriginalPrice)}</span>` : ''}
                ${(hasVouchers || hasActiveDiscount) ? `<span style="color:var(--accent-orange);display:inline-flex">${icon('ticket', 16)}</span>` : ''}
              </div>
              <p class="tabular-nums" style="margin:6px 0 0;font-size:12px;color:var(--muted)">Stok: ${maxStock}${activeVariant?.sku ? ` · SKU: ${esc(activeVariant.sku)}` : ''}</p>
            </div>
            <button type="button" id="pdp-action-close" class="btn-icon" style="position:absolute;top:12px;right:12px" aria-label="Tutup popup varian">${icon('x', 18)}</button>
          </div>

          <div style="padding:0 16px 12px;display:flex;align-items:center;justify-content:space-between;font-size:12px;border-bottom:1px solid var(--hairline)">
            <span style="display:inline-flex;align-items:center;gap:6px;color:var(--accent-teal-dark);font-weight:500">${icon('truck', 15)}<span>${esc(cfg.shippingEstimate || '1-3 Hari')}</span></span>
            <span class="tabular-nums" style="color:var(--muted-light);font-size:11px">${activeVariant?.weightGrams ?? 150}g</span>
          </div>

          <div class="sheet-body" style="display:flex;flex-direction:column;gap:16px">
            ${hasTwoTiers ? `
              <div>
                <span class="label">${esc((product.variantTier1Name || '').trim() || 'Ukuran')}</span>
                <div style="display:flex;flex-wrap:wrap;gap:8px">
                  ${firstTierVariants.map((t) => {
                    const isSel = t.tierLabel.toLowerCase() === selectedTier1.toLowerCase();
                    const dis = t.totalStock <= 0;
                    return `<button type="button" data-tier1="${esc(t.tierLabel)}" class="variant-option-btn ${isSel ? 'selected' : ''}" ${dis ? 'disabled' : ''}>${esc(t.tierLabel)}</button>`;
                  }).join('')}
                </div>
              </div>
              ${secondTierValues.length > 0 ? `
                <div>
                  <span class="label">${esc((product.variantTier2Name || '').trim() || 'Kualitas')}</span>
                  <div style="display:flex;flex-wrap:wrap;gap:8px">
                    ${secondTierValues.map((t2) => {
                      const combo = variants.find(
                        (v) =>
                          getTier1Label(v).toLowerCase() === selectedTier1.toLowerCase() &&
                          getTier2Label(v).toLowerCase() === t2.toLowerCase(),
                      );
                      const dis = !combo || combo.stock <= 0;
                      const isSel = selectedTier2.toLowerCase() === t2.toLowerCase();
                      return `<button type="button" data-tier2="${esc(t2)}" class="variant-option-btn ${isSel ? 'selected' : ''}" ${dis ? 'disabled' : ''}>${esc(t2)}</button>`;
                    }).join('')}
                  </div>
                </div>` : ''}
            ` : `
              <div>
                <span class="label">${esc((product.variantTier1Name || '').trim() || 'Pilih Varian')}</span>
                <div style="display:flex;flex-wrap:wrap;gap:8px">
                  ${variants.map((v) => {
                    const isSel = v.id === activeVariant?.id;
                    const dis = v.stock <= 0;
                    return `<button type="button" data-single-variant="${esc(v.id)}" class="variant-option-btn ${isSel ? 'selected' : ''}" ${dis ? 'disabled' : ''}>${esc(v.tier1Value || v.label)}</button>`;
                  }).join('')}
                </div>
              </div>`}

            <div style="padding-top:12px;border-top:1px solid var(--hairline);display:flex;align-items:center;justify-content:space-between;gap:8px">
              <div>
                <span style="font-size:14px;color:var(--ink)">Jumlah</span>
                ${(minOrderQty > 1 || (product.maxOrderQty && product.maxOrderQty > 0)) ? `
                  <p class="tabular-nums" style="margin:2px 0 0;font-size:11px;color:var(--muted)">
                    Min. ${minOrderQty}${product.maxOrderQty && product.maxOrderQty > 0 ? ` · Maks. ${product.maxOrderQty}` : ''}
                  </p>` : ''}
              </div>
              <div class="qty-stepper">
                <button type="button" id="pdp-qty-minus" aria-label="Kurangi jumlah" ${outOfStock || detailQty <= minOrderQty ? 'disabled' : ''}>${icon('minus', 14)}</button>
                <span class="tabular-nums">${outOfStock ? 0 : detailQty}</span>
                <button type="button" id="pdp-qty-plus" aria-label="Tambah jumlah" ${outOfStock || detailQty >= maxOrderQty ? 'disabled' : ''}>${icon('plus', 14)}</button>
              </div>
            </div>
          </div>

          <div style="padding:12px;border-top:1px solid var(--hairline);background:#fff">
            <button type="button" id="pdp-confirm-action" class="btn btn-black" style="width:100%;padding:12px;font-size:14px" ${outOfStock ? 'disabled' : ''}>
              ${maxStock < minOrderQty
                ? `Stok kurang dari min. pembelian (${minOrderQty})`
                : actionPopupMode === 'cart'
                  ? 'Masukkan Keranjang'
                  : 'Beli Sekarang'}
            </button>
          </div>
        </div>
      </div>` : ''}

    ${showReviewsModal ? `
      <div id="pdp-reviews-backdrop" class="overlay z60">
        <div class="sheet" id="pdp-reviews-sheet">
          <div class="sheet-header">
            <div style="display:flex;align-items:center;gap:8px">
              <span class="tabular-nums" style="font-size:16px;font-weight:700">${storeAvgRating.toFixed(1)}</span>
              <span style="color:var(--amber);display:inline-flex">${icon('star', 16, 'fill="#f59e0b"')}</span>
              <h3 style="margin:0;font-size:14px;font-weight:600">Penilaian Toko (${reviews.length})</h3>
            </div>
            <button type="button" id="pdp-reviews-close" class="btn-icon" aria-label="Tutup ulasan">${icon('x', 18)}</button>
          </div>
          <div class="sheet-body">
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

  pdpModalEl.onclick = (e) => {
    if (e.target === pdpModalEl) closeProductDetail();
  };
  pdpModalEl.querySelector('#pdp-back-btn').onclick = closeProductDetail;
  pdpModalEl.querySelector('#pdp-cart-btn').onclick = () => {
    closeProductDetail();
    openCartModal();
  };

  const prevImg = pdpModalEl.querySelector('#pdp-prev-img');
  const nextImg = pdpModalEl.querySelector('#pdp-next-img');
  if (prevImg) {
    prevImg.onclick = () => {
      activeImgIdx = activeImgIdx === 0 ? images.length - 1 : activeImgIdx - 1;
      renderProductDetail();
    };
  }
  if (nextImg) {
    nextImg.onclick = () => {
      activeImgIdx = activeImgIdx === images.length - 1 ? 0 : activeImgIdx + 1;
      renderProductDetail();
    };
  }
  pdpModalEl.querySelectorAll('[data-img-idx]').forEach((dot) => {
    dot.onclick = () => {
      activeImgIdx = Number(dot.getAttribute('data-img-idx')) || 0;
      renderProductDetail();
    };
  });

  pdpModalEl.querySelectorAll('[data-quick-variant]').forEach((btn) => {
    btn.onclick = () => {
      selectedVariantId = btn.getAttribute('data-quick-variant') || selectedVariantId;
      const v = variants.find((item) => item.id === selectedVariantId) || activeVariant;
      detailQty = clampQty(minOrderQty, product, v);
      actionPopupMode = 'cart';
      renderProductDetail();
    };
  });

  const toggleDesc = pdpModalEl.querySelector('#pdp-toggle-desc');
  if (toggleDesc) {
    toggleDesc.onclick = () => {
      expandedDesc = !expandedDesc;
      renderProductDetail();
    };
  }

  pdpModalEl.querySelector('#pdp-open-reviews').onclick = () => {
    showReviewsModal = true;
    renderProductDetail();
  };

  const openPopup = (mode) => {
    if (!activeVariant || activeVariant.stock <= 0) {
      const avail = variants.find((v) => v.stock > 0) || variants[0];
      if (avail) selectedVariantId = avail.id;
    }
    const target = variants.find((v) => v.id === selectedVariantId) || variants[0];
    detailQty = clampQty(minOrderQty, product, target);
    actionPopupMode = mode;
    renderProductDetail();
  };
  pdpModalEl.querySelector('#pdp-open-cart-popup').onclick = () => openPopup('cart');
  pdpModalEl.querySelector('#pdp-open-buy-popup').onclick = () => openPopup('buy');

  if (actionPopupMode) {
    const backdrop = pdpModalEl.querySelector('#pdp-action-backdrop');
    backdrop.onclick = (e) => {
      if (e.target === backdrop) {
        actionPopupMode = null;
        renderProductDetail();
      }
    };
    pdpModalEl.querySelector('#pdp-action-close').onclick = () => {
      actionPopupMode = null;
      renderProductDetail();
    };

    pdpModalEl.querySelectorAll('[data-tier1]').forEach((btn) => {
      btn.onclick = () => {
        const t1Label = btn.getAttribute('data-tier1');
        const chosen =
          variants.find(
            (v) =>
              getTier1Label(v).toLowerCase() === t1Label.toLowerCase() &&
              getTier2Label(v).toLowerCase() === selectedTier2.toLowerCase() &&
              v.stock > 0,
          ) ||
          variants.find(
            (v) => getTier1Label(v).toLowerCase() === t1Label.toLowerCase() && v.stock > 0,
          ) ||
          variants.find((v) => getTier1Label(v).toLowerCase() === t1Label.toLowerCase());
        if (chosen) {
          selectedVariantId = chosen.id;
          detailQty = clampQty(minOrderQty, product, chosen);
          renderProductDetail();
        }
      };
    });

    pdpModalEl.querySelectorAll('[data-tier2]').forEach((btn) => {
      btn.onclick = () => {
        const t2Label = btn.getAttribute('data-tier2');
        const combo = variants.find(
          (v) =>
            getTier1Label(v).toLowerCase() === selectedTier1.toLowerCase() &&
            getTier2Label(v).toLowerCase() === t2Label.toLowerCase(),
        );
        if (combo && combo.stock > 0) {
          selectedVariantId = combo.id;
          detailQty = clampQty(minOrderQty, product, combo);
          renderProductDetail();
        }
      };
    });

    pdpModalEl.querySelectorAll('[data-single-variant]').forEach((btn) => {
      btn.onclick = () => {
        const vid = btn.getAttribute('data-single-variant');
        const chosen = variants.find((v) => v.id === vid);
        if (chosen) {
          selectedVariantId = chosen.id;
          detailQty = clampQty(minOrderQty, product, chosen);
          renderProductDetail();
        }
      };
    });

    pdpModalEl.querySelector('#pdp-qty-minus').onclick = () => {
      detailQty = clampQty(detailQty - 1, product, activeVariant);
      renderProductDetail();
    };
    pdpModalEl.querySelector('#pdp-qty-plus').onclick = () => {
      detailQty = clampQty(detailQty + 1, product, activeVariant);
      renderProductDetail();
    };
    pdpModalEl.querySelector('#pdp-confirm-action').onclick = () => {
      if (!activeVariant || outOfStock) return;
      addToCart(product, activeVariant, clampQty(detailQty, product, activeVariant), actionPopupMode === 'buy');
    };
  }

  if (showReviewsModal) {
    const revBack = pdpModalEl.querySelector('#pdp-reviews-backdrop');
    revBack.onclick = (e) => {
      if (e.target === revBack) {
        showReviewsModal = false;
        renderProductDetail();
      }
    };
    pdpModalEl.querySelector('#pdp-reviews-close').onclick = () => {
      showReviewsModal = false;
      renderProductDetail();
    };
  }
}

function openCartModal() {
  cartModalEl.classList.remove('hidden');
  renderCartModal();
}

function closeCartModal() {
  cartModalEl.classList.add('hidden');
}

function renderCartModal() {
  const selectedItems = cartItems.filter((i) => i.selected);
  const allSelected = cartItems.length > 0 && selectedItems.length === cartItems.length;
  const subtotal = selectedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const totalQty = selectedItems.reduce((sum, i) => sum + i.quantity, 0);
  const allQty = cartItems.reduce((sum, i) => sum + i.quantity, 0);

  let discount = 0;
  if (appliedPromo && subtotal >= appliedPromo.minSpend && subtotal > 0) {
    discount =
      appliedPromo.type === 'percent'
        ? Math.round((subtotal * appliedPromo.value) / 100)
        : Math.round(appliedPromo.value);
    discount = Math.min(subtotal, Math.max(0, discount));
  }
  const finalTotal = Math.max(0, subtotal - discount);

  cartModalEl.innerHTML = `
    <div class="cart-shell" id="cart-shell">
      <div class="sheet-header" style="height:56px">
        <div style="display:flex;align-items:center;gap:10px">
          <button type="button" id="cart-close" class="btn-icon" aria-label="Kembali">${icon('arrowLeft', 18)}</button>
          <div style="display:flex;align-items:baseline;gap:6px">
            <h2 style="margin:0;font-size:17px;font-weight:500">Keranjang Saya</h2>
            <span class="tabular-nums" style="font-size:13px;color:var(--muted)">(${allQty})</span>
          </div>
        </div>
        ${selectedItems.length > 0 ? `<button type="button" id="cart-delete-selected" style="border:0;background:transparent;font-size:12px;font-weight:500;color:var(--muted);cursor:pointer">Hapus (${selectedItems.length})</button>` : ''}
      </div>

      <div style="flex:1;overflow-y:auto;padding:8px 0">
        ${cartItems.length === 0 ? `
          <div style="height:100%;background:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:60px 24px">
            <div style="color:#cbd5e1;margin-bottom:10px">${icon('cart', 44)}</div>
            <p style="margin:0;font-size:14px;font-weight:500">Keranjang kamu masih kosong</p>
            <p style="margin:6px 0 0;font-size:12px;color:var(--muted);max-width:280px">Pilih aroma Parfum Sarjana favoritmu untuk mulai berbelanja.</p>
            <button type="button" id="cart-start-shopping" class="btn btn-black" style="margin-top:18px;padding:10px 20px">Mulai Belanja</button>
          </div>
        ` : cartItems
          .map((item) => {
            const matched = products.find((p) => p.id === item.productId);
            const variants = matched?.variants || [];
            const minQty = Math.max(1, matched?.minOrderQty || 1);
            const maxQty =
              matched?.maxOrderQty && matched.maxOrderQty > 0
                ? Math.min(item.stock, matched.maxOrderQty)
                : item.stock;
            const hasDisc = item.originalPrice && item.originalPrice > item.price;

            return `
              <div class="cart-item-row">
                <input type="checkbox" data-toggle-key="${esc(item.key)}" ${item.selected ? 'checked' : ''} aria-label="Pilih ${esc(item.title)}" style="width:18px;height:18px;accent-color:#000;cursor:pointer;flex-shrink:0" />
                <div style="width:76px;height:76px;border-radius:8px;overflow:hidden;border:1px solid var(--hairline);flex-shrink:0">
                  <div class="img-wrap">${renderImg(item.imageUrl, item.title)}</div>
                </div>
                <div style="flex:1;min-width:0">
                  <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                    <h3 class="truncate" style="margin:0;font-size:13px;font-weight:500">${esc(item.title)}</h3>
                    <button type="button" data-remove-key="${esc(item.key)}" class="btn-icon" style="padding:2px" aria-label="Hapus ${esc(item.title)}">${icon('trash', 14)}</button>
                  </div>
                  <div style="margin-top:6px;display:flex;flex-wrap:wrap;align-items:center;gap:8px">
                    ${matched && variants.length > 1 ? `
                      <select data-variant-select="${esc(item.key)}" aria-label="Pilih varian ${esc(item.title)}" class="select" style="width:auto;padding:4px 8px;font-size:12px;background:#f1f5f9;border-color:transparent">
                        ${variants.map((v) => `<option value="${esc(v.id)}" ${v.id === item.variantId ? 'selected' : ''} ${v.stock <= 0 ? 'disabled' : ''}>${esc(v.label)}</option>`).join('')}
                      </select>` : `<span style="background:#f1f5f9;color:#334155;font-size:12px;font-weight:500;padding:4px 10px;border-radius:4px">${esc(item.variantLabel)}</span>`}
                    ${item.sku ? `<span class="tabular-nums" style="font-size:10px;color:var(--muted-light)">SKU: ${esc(item.sku)}</span>` : ''}
                  </div>
                  <div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px">
                    <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:wrap">
                      <span class="tabular-nums" style="color:var(--accent-orange);font-size:14px;font-weight:700">${formatCompactIdr(item.price)}</span>
                      ${hasDisc ? `<span class="price-strike tabular-nums" style="font-size:11px">${formatCompactIdr(item.originalPrice)}</span>` : ''}
                    </div>
                    <div class="qty-stepper">
                      <button type="button" data-qty-minus="${esc(item.key)}" ${item.quantity <= minQty ? 'disabled' : ''} aria-label="Kurangi">${icon('minus', 12)}</button>
                      <span class="tabular-nums" style="font-size:12px;min-width:28px;height:24px">${item.quantity}</span>
                      <button type="button" data-qty-plus="${esc(item.key)}" ${item.quantity >= maxQty ? 'disabled' : ''} aria-label="Tambah">${icon('plus', 12)}</button>
                    </div>
                  </div>
                </div>
              </div>`;
          })
          .join('')}
      </div>

      <div style="background:#fff;border-top:1px solid var(--border);flex-shrink:0">
        <button type="button" id="cart-open-voucher" style="width:100%;padding:12px 16px;border:0;border-bottom:1px solid var(--hairline);background:#fff;display:flex;align-items:center;justify-content:space-between;cursor:pointer">
          <span style="display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:500">
            <span style="color:var(--accent-orange);display:inline-flex">${icon('ticket', 16)}</span>
            <span>Voucher</span>
          </span>
          <span style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end">
            ${appliedPromo && discount > 0 ? `<span class="tabular-nums" style="border:1px solid var(--accent-orange);color:var(--accent-orange);font-size:11px;font-weight:500;padding:2px 6px;border-radius:3px">-${formatCompactIdr(discount)}</span>` : ''}
            ${appliedShippingPromo ? `<span class="tabular-nums" style="border:1px solid var(--accent-teal);color:var(--accent-teal-dark);font-size:11px;font-weight:500;padding:2px 6px;border-radius:3px">Gratis Ongkir s.d. ${formatCompactIdr(appliedShippingPromo.value)}</span>` : ''}
            ${!appliedPromo && !appliedShippingPromo ? '<span style="font-size:12px;color:var(--muted-light)">Pilih/masukkan kode</span>' : ''}
            ${icon('chevronRight', 15)}
          </span>
        </button>

        <div style="padding:12px 16px;display:flex;align-items:center;justify-content:space-between;gap:12px">
          <label style="display:inline-flex;align-items:center;gap:8px;font-size:13px;cursor:pointer">
            <input type="checkbox" id="cart-toggle-all" ${allSelected ? 'checked' : ''} style="width:18px;height:18px;accent-color:#000;cursor:pointer" />
            <span>Semua</span>
          </label>
          <div style="display:flex;align-items:center;gap:12px">
            <span class="tabular-nums" style="font-size:17px;font-weight:700;color:var(--accent-orange)">${formatCompactIdr(finalTotal)}</span>
            <button type="button" id="cart-checkout-btn" class="btn btn-black" style="padding:10px 18px" ${selectedItems.length === 0 ? 'disabled' : ''}>Checkout (${totalQty})</button>
          </div>
        </div>
      </div>
    </div>`;

  cartModalEl.onclick = (e) => {
    if (e.target === cartModalEl) closeCartModal();
  };
  cartModalEl.querySelector('#cart-close').onclick = closeCartModal;

  const startBtn = cartModalEl.querySelector('#cart-start-shopping');
  if (startBtn) startBtn.onclick = closeCartModal;

  const delSelectedBtn = cartModalEl.querySelector('#cart-delete-selected');
  if (delSelectedBtn) {
    delSelectedBtn.onclick = () => {
      cartItems = cartItems.filter((i) => !i.selected);
      saveCart();
      renderCartModal();
    };
  }

  cartModalEl.querySelectorAll('[data-toggle-key]').forEach((chk) => {
    chk.onchange = () => {
      const k = chk.getAttribute('data-toggle-key');
      cartItems = cartItems.map((i) => (i.key === k ? { ...i, selected: !i.selected } : i));
      saveCart();
      renderCartModal();
    };
  });

  cartModalEl.querySelectorAll('[data-remove-key]').forEach((btn) => {
    btn.onclick = () => {
      const k = btn.getAttribute('data-remove-key');
      cartItems = cartItems.filter((i) => i.key !== k);
      saveCart();
      renderCartModal();
    };
  });

  cartModalEl.querySelectorAll('[data-qty-minus]').forEach((btn) => {
    btn.onclick = () => {
      const k = btn.getAttribute('data-qty-minus');
      cartItems = cartItems.map((item) => {
        if (item.key !== k) return item;
        const p = products.find((x) => x.id === item.productId);
        const minQ = Math.max(1, p?.minOrderQty || 1);
        return { ...item, quantity: Math.max(minQ, item.quantity - 1) };
      });
      saveCart();
      renderCartModal();
    };
  });

  cartModalEl.querySelectorAll('[data-qty-plus]').forEach((btn) => {
    btn.onclick = () => {
      const k = btn.getAttribute('data-qty-plus');
      cartItems = cartItems.map((item) => {
        if (item.key !== k) return item;
        const p = products.find((x) => x.id === item.productId);
        const maxQ =
          p?.maxOrderQty && p.maxOrderQty > 0
            ? Math.min(item.stock, p.maxOrderQty)
            : item.stock;
        return { ...item, quantity: Math.min(maxQ, item.quantity + 1) };
      });
      saveCart();
      renderCartModal();
    };
  });

  cartModalEl.querySelectorAll('[data-variant-select]').forEach((sel) => {
    sel.onchange = () => {
      const oldKey = sel.getAttribute('data-variant-select');
      const target = cartItems.find((i) => i.key === oldKey);
      if (!target) return;
      const prod = products.find((p) => p.id === target.productId);
      const nextVar = prod?.variants?.find((v) => v.id === sel.value);
      if (!prod || !nextVar) return;
      const newKey = `${prod.id}__${nextVar.id}`;
      if (newKey === oldKey) return;
      const minQ = Math.max(1, prod.minOrderQty || 1);
      const maxQ =
        prod.maxOrderQty && prod.maxOrderQty > 0
          ? Math.min(nextVar.stock, prod.maxOrderQty)
          : nextVar.stock;
      const origPrice = Number(nextVar.originalPrice ?? prod.originalPrice ?? 0);
      const existing = cartItems.find((i) => i.key === newKey);
      if (existing) {
        cartItems = cartItems
          .filter((i) => i.key !== oldKey)
          .map((i) =>
            i.key === newKey
              ? {
                  ...i,
                  sku: nextVar.sku || '',
                  originalPrice: origPrice,
                  quantity: Math.max(minQ, Math.min(maxQ, i.quantity + target.quantity)),
                  selected: true,
                }
              : i,
          );
      } else {
        cartItems = cartItems.map((i) =>
          i.key === oldKey
            ? {
                ...i,
                key: newKey,
                variantId: nextVar.id,
                variantLabel: nextVar.label,
                sku: nextVar.sku || '',
                price: nextVar.price,
                originalPrice: origPrice,
                weightGrams: nextVar.weightGrams,
                stock: nextVar.stock,
                quantity: Math.max(minQ, Math.min(maxQ, i.quantity)),
              }
            : i,
        );
      }
      saveCart();
      renderCartModal();
    };
  });

  cartModalEl.querySelector('#cart-toggle-all').onchange = (e) => {
    const checked = Boolean(e.target.checked);
    cartItems = cartItems.map((i) => ({ ...i, selected: checked }));
    saveCart();
    renderCartModal();
  };

  cartModalEl.querySelector('#cart-open-voucher').onclick = () => voucherModal.open();
  cartModalEl.querySelector('#cart-checkout-btn').onclick = () => {
    saveCart();
    saveVouchers();
    window.location.assign('./checkout/');
  };
}

// Event Listeners
searchInput.oninput = (e) => {
  searchQuery = e.target.value;
  if (searchQuery) searchClearBtn.classList.remove('hidden');
  else searchClearBtn.classList.add('hidden');
  renderCatalog();
};

searchClearBtn.onclick = () => {
  searchQuery = '';
  searchInput.value = '';
  searchClearBtn.classList.add('hidden');
  renderCatalog();
};

openCategoryBtn.onclick = () => {
  renderCategoryModal();
  categoryModalEl.classList.remove('hidden');
};

openCartBtn.onclick = openCartModal;

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (showReviewsModal) {
      showReviewsModal = false;
      renderProductDetail();
    } else if (actionPopupMode) {
      actionPopupMode = null;
      renderProductDetail();
    } else if (detailProduct) {
      closeProductDetail();
    } else if (!categoryModalEl.classList.contains('hidden')) {
      categoryModalEl.classList.add('hidden');
    } else if (!cartModalEl.classList.contains('hidden')) {
      closeCartModal();
    }
  }
});

// Boot Firebase listeners
updateCartBadge();
renderCatalog();
testConnection();

let unsubProducts = null;
let unsubSettings = null;

onAuthStateChanged(auth, () => {
  if (unsubProducts) unsubProducts();
  if (unsubSettings) unsubSettings();

  const productsQuery = query(collection(db, 'products'), where('active', '==', true));
  unsubProducts = onSnapshot(
    productsQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      if (list.length > 0) {
        products = list;
        if (detailProduct) {
          detailProduct = products.find((p) => p.id === detailProduct.id) || detailProduct;
          renderProductDetail();
        }
      }
      renderCatalog();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
  );

  unsubSettings = onSnapshot(
    doc(db, 'storeSettings', 'main'),
    (snap) => {
      if (snap.exists()) {
        storeSettings = { ...DEFAULT_STORE_SETTINGS, ...snap.data() };
        renderCatalog();
        if (detailProduct) renderProductDetail();
      }
    },
    () => {},
  );
});
