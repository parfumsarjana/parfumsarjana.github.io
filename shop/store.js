import {
  CART_STORAGE_KEY,
  DEFAULT_STORE_SETTINGS,
  VOUCHER_STORAGE_KEY,
  esc,
  formatCompactIdr,
  formatSoldCount,
  getBestVoucherPrice,
  getResolvedCategories,
  getStoredJson,
  icon,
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

let products = [];
let hasLoadedProducts = false;
let hasLoadedSettings = false;
let storeSettings = { ...DEFAULT_STORE_SETTINGS };
let searchQuery = '';
let selectedCategory = 'Semua';
let isSearchOpen = false;

const storeNavbarEl = document.getElementById('store-navbar');
const searchToggleBtn = document.getElementById('store-search-toggle');
const searchInput = document.getElementById('store-search-input');
const searchClearBtn = document.getElementById('store-search-clear');
const cartBadgeEl = document.getElementById('navbar-cart-badge');
const categoryBarEl = document.getElementById('store-category-bar');
const catalogContainer = document.getElementById('catalog-container');
const openVoucherBtn = document.getElementById('open-store-voucher-btn');
const storeVoucherSubEl = document.getElementById('store-voucher-sub');
const storeVoucherModalEl = document.getElementById('store-voucher-modal');

function updateCartBadge() {
  const raw = getStoredJson(CART_STORAGE_KEY, []);
  const items = Array.isArray(raw) ? raw : [];
  const totalCount = items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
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
  if (!hasLoadedProducts) {
    catalogContainer.innerHTML = `<div class="catalog-grid" aria-busy="true" aria-label="Memuat produk">${Array.from({ length: 4 }, () => `
      <div class="product-card" style="pointer-events:none">
        <div class="product-thumb">
          <div class="skeleton-box" style="width:100%;height:100%;border-radius:0"></div>
        </div>
        <div class="card-body" style="gap:8px">
          <div class="skeleton-box" style="height:14px;width:90%"></div>
          <div class="skeleton-box" style="height:14px;width:65%"></div>
          <div class="skeleton-box" style="height:18px;width:48%;margin-top:4px"></div>
          <div class="skeleton-box" style="height:11px;width:72%;margin-top:6px"></div>
        </div>
      </div>`).join('')}</div>`;
    return;
  }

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
        renderCategoryBar();
        renderCatalog();
      };
    }
    return;
  }

  const publicVouchers = (storeSettings.publicVouchers || []).filter((v) => v && v.active);
  const hasShippingVoucher = publicVouchers.some((v) => v.type === 'shipping');
  const hasProductVoucher = publicVouchers.some((v) => v.type === 'fixed' || v.type === 'percent');

  catalogContainer.innerHTML = `<div class="catalog-grid">${list
    .map((product) => {
      const variants = product.variants || [];
      const soldOut = (product.totalStock || 0) <= 0;
      const pricedVariants =
        variants.length > 0
          ? variants.map((v) => ({ variant: v, ...getBestVoucherPrice(v.price, publicVouchers, 1) }))
          : [{ variant: null, ...getBestVoucherPrice(product.minPrice, publicVouchers, 1) }];
      pricedVariants.sort((a, b) => a.finalPrice - b.finalPrice || a.basePrice - b.basePrice);
      const bestEntry = pricedVariants[0];
      const displayPrice = bestEntry.finalPrice;
      const rawOriginalPrice = Number(bestEntry.variant?.originalPrice ?? product.originalPrice ?? 0);
      const strikePrice =
        rawOriginalPrice > displayPrice
          ? rawOriginalPrice
          : bestEntry.voucherDiscount > 0 && bestEntry.basePrice > displayPrice
            ? bestEntry.basePrice
            : 0;
      const hasDiscount = strikePrice > displayPrice;
      const discountPct = hasDiscount
        ? Math.round(((strikePrice - displayPrice) / strikePrice) * 100)
        : 0;
      const primaryImage =
        (Array.isArray(product.images) && product.images[0]) || product.imageUrl;
      const productHref = `./produk/?id=${encodeURIComponent(product.id)}`;

      return `
        <a class="product-card" href="${productHref}">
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
                <span class="price-now tabular-nums">${formatCompactIdr(displayPrice)}</span>
                ${hasDiscount ? `<span class="price-strike tabular-nums">${formatCompactIdr(strikePrice)}</span>` : ''}
                ${hasDiscount && discountPct > 0 ? `<span class="discount-chip tabular-nums">-${discountPct}%</span>` : ''}
              </div>
              ${!hasDiscount && (hasProductVoucher || cfg.promoLabel) ? `<span style="color:var(--accent-orange);flex-shrink:0;display:inline-flex">${icon('ticket', 14)}</span>` : ''}
            </div>

            <div class="card-bottom">
              ${(hasShippingVoucher || cfg.promoLabel) ? `
                <div class="card-badges-row">
                  ${hasShippingVoucher ? `<span class="free-ship-tag">Gratis Ongkir</span>` : ''}
                  ${cfg.promoLabel ? `<div class="promo-tag">${icon('thumbsUp', 9)}<span class="truncate">${esc(cfg.promoLabel)}</span></div>` : ''}
                </div>` : ''}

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
          </div>
        </a>`;
    })
    .join('')}</div>`;
}

function renderCategoryBar() {
  if (!categoryBarEl) return;
  if (!hasLoadedSettings) {
    categoryBarEl.innerHTML = Array.from({ length: 4 }, (_, i) => {
      const w = i === 0 ? 64 : i === 1 ? 108 : i === 2 ? 96 : 86;
      return `<div class="skeleton-box" style="height:31px;width:${w}px;border-radius:999px;flex-shrink:0"></div>`;
    }).join('');
    return;
  }
  const allCats = ['Semua', ...getResolvedCategories(storeSettings)];
  categoryBarEl.innerHTML = allCats
    .map((cat) => {
      const active = selectedCategory === cat;
      return `<button type="button" role="tab" aria-selected="${active ? 'true' : 'false'}" data-cat="${esc(cat)}" class="category-tab-btn ${active ? 'active' : ''}">${esc(cat)}</button>`;
    })
    .join('');

  categoryBarEl.querySelectorAll('[data-cat]').forEach((btn) => {
    btn.onclick = () => {
      selectedCategory = btn.getAttribute('data-cat') || 'Semua';
      renderCategoryBar();
      renderCatalog();
    };
  });
}

function updateVoucherBadge() {
  if (!storeVoucherSubEl) return;
  const activeCount = (storeSettings.publicVouchers || []).filter((v) => v && v.active).length;
  storeVoucherSubEl.textContent =
    activeCount > 0 ? `Tersedia ${activeCount} Voucher` : 'Gratis Ongkir & Diskon';
}

function getCartSubtotal() {
  const raw = getStoredJson(CART_STORAGE_KEY, []);
  const items = Array.isArray(raw) ? raw : [];
  return items
    .filter((i) => i.selected !== false)
    .reduce((sum, i) => sum + (Number(i.price) || 0) * (Number(i.quantity) || 0), 0);
}

function renderStoreVoucherModal() {
  if (!storeVoucherModalEl) return;
  const cartSubtotal = getCartSubtotal();
  const vouchers = (storeSettings.publicVouchers || []).filter((v) => v && v.active);
  const shippingVouchers = vouchers.filter((v) => v.type === 'shipping');
  const discountVouchers = vouchers.filter((v) => v.type !== 'shipping');
  const saved = getStoredJson(VOUCHER_STORAGE_KEY, {
    appliedPromo: null,
    appliedShippingPromo: null,
  }) || { appliedPromo: null, appliedShippingPromo: null };

  const renderVoucherCard = (v) => {
    const isShip = v.type === 'shipping';
    const minSpend = Number(v.minSpend) || 0;
    const eligible = cartSubtotal > 0 && cartSubtotal >= minSpend;
    const isApplied =
      eligible &&
      (isShip
        ? saved.appliedShippingPromo?.code === v.code
        : saved.appliedPromo?.code === v.code);
    const accent = isShip ? 'var(--accent-teal)' : 'var(--accent-orange)';
    const bgTint = isApplied ? (isShip ? '#f2fbf9' : '#fff5f2') : '#ffffff';
    const title = isShip
      ? `Gratis Ongkir s.d. ${formatCompactIdr(v.value)}`
      : v.type === 'percent'
        ? `Diskon ${v.value}%`
        : `Potongan Harga ${formatCompactIdr(v.value)}`;

    return `
      <div class="card-box" style="padding:12px;border-color:${isApplied ? accent : 'var(--border)'};background:${bgTint};display:flex;align-items:center;justify-content:space-between;gap:10px">
        <div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1">
          <div style="width:46px;height:46px;border-radius:8px;background:${accent};color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;flex-shrink:0">
            ${icon(isShip ? 'truck' : 'ticket', 16)}
            <span style="font-size:9px;font-weight:700;margin-top:2px">${isShip ? 'ONGKIR' : 'DISKON'}</span>
          </div>
          <div style="min-width:0">
            <div style="font-size:13px;font-weight:600;color:var(--ink)" class="tabular-nums">${esc(title)}</div>
            <div style="font-size:11px;color:var(--muted);margin-top:2px" class="tabular-nums">Min. belanja ${formatCompactIdr(minSpend)}</div>
            <div style="display:inline-flex;align-items:center;gap:6px;margin-top:4px">
              <span style="font-size:11px;font-weight:700;color:#000000;background:#f4f4f5;padding:2px 7px;border-radius:4px;letter-spacing:.03em">${esc(v.code)}</span>
              <button type="button" data-copy-voucher="${esc(v.code)}" class="btn-icon" style="padding:2px 4px;color:var(--muted)" aria-label="Salin kode ${esc(v.code)}" title="Salin kode">${icon('copy', 12)}</button>
            </div>
          </div>
        </div>
        <button type="button" data-claim-voucher="${esc(v.code)}" class="btn ${isApplied ? 'btn-soft' : 'btn-dark'}" style="flex-shrink:0;padding:7px 12px;font-size:11px;${isApplied ? `border-color:${accent};color:${accent}` : ''}">
          ${isApplied ? `${icon('check', 12)} Dipasang` : 'Pakai'}
        </button>
      </div>`;
  };

  storeVoucherModalEl.innerHTML = `
    <div class="sheet muted-bg" style="max-width:480px">
      <div class="sheet-header">
        <div>
          <h3>Voucher Toko Tersedia</h3>
          <p style="margin:2px 0 0;font-size:11px;color:var(--muted)">Semua voucher gratis ongkir &amp; potongan harga yang aktif saat ini</p>
        </div>
        <button type="button" class="btn-icon" id="sv-close" aria-label="Tutup">${icon('x', 18)}</button>
      </div>

      <div class="sheet-body" style="display:flex;flex-direction:column;gap:16px">
        ${vouchers.length === 0
          ? `<div class="card-box" style="text-align:center;padding:28px 16px;color:var(--muted);font-size:13px">
               <div style="color:#cbd5e1;margin-bottom:8px">${icon('ticket', 30)}</div>
               <p style="margin:0;font-weight:600;color:var(--ink)">Belum ada voucher aktif</p>
               <p style="margin:4px 0 0;font-size:12px">Nantikan promo gratis ongkir dan potongan harga berikutnya.</p>
             </div>`
          : `
            <div>
              <p style="margin:0 0 8px;font-size:11px;font-weight:600;color:#525252;text-transform:uppercase;letter-spacing:.05em">Voucher Gratis Ongkir (${shippingVouchers.length})</p>
              ${shippingVouchers.length === 0
                ? '<div class="card-box" style="font-size:12px;color:var(--muted)">Tidak ada voucher gratis ongkir aktif saat ini.</div>'
                : `<div style="display:flex;flex-direction:column;gap:8px">${shippingVouchers.map(renderVoucherCard).join('')}</div>`}
            </div>
            <div>
              <p style="margin:0 0 8px;font-size:11px;font-weight:600;color:#525252;text-transform:uppercase;letter-spacing:.05em">Voucher Potongan Harga (${discountVouchers.length})</p>
              ${discountVouchers.length === 0
                ? '<div class="card-box" style="font-size:12px;color:var(--muted)">Tidak ada voucher potongan harga aktif saat ini.</div>'
                : `<div style="display:flex;flex-direction:column;gap:8px">${discountVouchers.map(renderVoucherCard).join('')}</div>`}
            </div>
          `}
      </div>
    </div>`;

  storeVoucherModalEl.onclick = (e) => {
    if (e.target === storeVoucherModalEl) closeStoreVoucherModal();
  };
  storeVoucherModalEl.querySelector('#sv-close').onclick = closeStoreVoucherModal;

  storeVoucherModalEl.querySelectorAll('[data-copy-voucher]').forEach((btn) => {
    btn.onclick = async () => {
      const code = btn.getAttribute('data-copy-voucher') || '';
      try {
        await navigator.clipboard.writeText(code);
        showToast(`Kode voucher ${code} disalin.`);
      } catch {
        showToast(`Kode voucher: ${code}`);
      }
    };
  });

  storeVoucherModalEl.querySelectorAll('[data-claim-voucher]').forEach((btn) => {
    btn.onclick = () => {
      const code = btn.getAttribute('data-claim-voucher') || '';
      const target = vouchers.find((v) => v.code === code);
      if (!target) return;
      const minSpend = Number(target.minSpend) || 0;
      const subtotalNow = getCartSubtotal();
      if (subtotalNow <= 0 || subtotalNow < minSpend) {
        showToast(`Min. belanja ${formatCompactIdr(minSpend)} belum tercapai untuk voucher ${target.code}.`);
        return;
      }
      const cur = getStoredJson(VOUCHER_STORAGE_KEY, {
        appliedPromo: null,
        appliedShippingPromo: null,
      }) || { appliedPromo: null, appliedShippingPromo: null };
      if (target.type === 'shipping') {
        const already = cur.appliedShippingPromo?.code === target.code;
        cur.appliedShippingPromo = already ? null : target;
        showToast(already ? `Voucher ${target.code} dilepas.` : `Voucher ${target.code} diterapkan!`);
      } else {
        const already = cur.appliedPromo?.code === target.code;
        cur.appliedPromo = already ? null : target;
        showToast(already ? `Voucher ${target.code} dilepas.` : `Voucher ${target.code} diterapkan!`);
      }
      setStoredJson(VOUCHER_STORAGE_KEY, cur);
      renderStoreVoucherModal();
    };
  });
}

const SEARCH_OPEN_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6 6 18"/><path d="m6 6 12 12"/></svg>';
const SEARCH_CLOSED_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/></svg>';

function openSearchBar() {
  if (isSearchOpen) return;
  isSearchOpen = true;
  if (storeNavbarEl) storeNavbarEl.classList.add('search-open');
  if (searchToggleBtn) {
    searchToggleBtn.innerHTML = SEARCH_OPEN_SVG;
    searchToggleBtn.setAttribute('aria-label', 'Tutup pencarian');
    searchToggleBtn.setAttribute('aria-expanded', 'true');
  }
  setPopupLayerOpen('store-search', true, closeSearchBar);
  window.setTimeout(() => {
    searchInput.focus();
  }, 60);
}

function closeSearchBar() {
  if (!isSearchOpen) return;
  isSearchOpen = false;
  if (storeNavbarEl) storeNavbarEl.classList.remove('search-open');
  if (searchToggleBtn) {
    searchToggleBtn.innerHTML = SEARCH_CLOSED_SVG;
    searchToggleBtn.setAttribute('aria-label', 'Cari produk');
    searchToggleBtn.setAttribute('aria-expanded', 'false');
  }
  setPopupLayerOpen('store-search', false);
  searchInput.blur();
  if (searchQuery) {
    searchQuery = '';
    searchInput.value = '';
    searchClearBtn.classList.add('hidden');
    renderCatalog();
  }
}

if (searchToggleBtn) {
  searchToggleBtn.onclick = () => {
    if (isSearchOpen) closeSearchBar();
    else openSearchBar();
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
  searchInput.focus();
};

function closeStoreVoucherModal() {
  if (!storeVoucherModalEl) return;
  storeVoucherModalEl.classList.add('hidden');
  setPopupLayerOpen('store-voucher', false);
}

if (openVoucherBtn) {
  openVoucherBtn.onclick = () => {
    const isHidden = storeVoucherModalEl.classList.contains('hidden');
    if (isHidden) {
      renderStoreVoucherModal();
      storeVoucherModalEl.classList.remove('hidden');
      setPopupLayerOpen('store-voucher', true, closeStoreVoucherModal);
    } else {
      closeStoreVoucherModal();
    }
  };
}

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (storeVoucherModalEl && !storeVoucherModalEl.classList.contains('hidden')) {
      closeStoreVoucherModal();
    } else if (isSearchOpen) {
      closeSearchBar();
    }
  }
});

window.addEventListener('pageshow', updateCartBadge);
window.addEventListener('storage', (e) => {
  if (e.key === CART_STORAGE_KEY) updateCartBadge();
});

// Boot Firebase listeners
updateCartBadge();
updateVoucherBadge();
renderCategoryBar();
renderCatalog();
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
      hasLoadedProducts = true;
      products = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      renderCatalog();
    },
    (err) => {
      hasLoadedProducts = true;
      renderCatalog();
      handleFirestoreError(err, OperationType.LIST, 'products');
    },
  );

  unsubSettings = onSnapshot(
    doc(db, 'storeSettings', 'main'),
    (snap) => {
      hasLoadedSettings = true;
      if (snap.exists()) {
        storeSettings = { ...DEFAULT_STORE_SETTINGS, ...snap.data() };
        const dynamicCats = ['Semua', ...getResolvedCategories(storeSettings)];
        if (!dynamicCats.includes(selectedCategory)) {
          selectedCategory = 'Semua';
        }
      }
      renderCategoryBar();
      if (storeVoucherModalEl && !storeVoucherModalEl.classList.contains('hidden')) {
        renderStoreVoucherModal();
      }
      updateVoucherBadge();
      renderCatalog();
    },
    () => {
      hasLoadedSettings = true;
      renderCategoryBar();
    },
  );
});
