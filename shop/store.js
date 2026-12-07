import {
  CART_STORAGE_KEY,
  DEFAULT_STORE_SETTINGS,
  STARTER_PRODUCTS,
  esc,
  formatCompactIdr,
  formatSoldCount,
  getResolvedCategories,
  getStoredJson,
  icon,
  renderBadgeHtml,
  renderImg,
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

let products = [...STARTER_PRODUCTS];
let storeSettings = { ...DEFAULT_STORE_SETTINGS };
let searchQuery = '';
let selectedCategory = 'Semua';

const searchInput = document.getElementById('store-search-input');
const searchClearBtn = document.getElementById('store-search-clear');
const cartBadgeEl = document.getElementById('navbar-cart-badge');
const openCategoryBtn = document.getElementById('open-category-btn');
const selectedCategoryLabel = document.getElementById('selected-category-label');
const catalogContainer = document.getElementById('catalog-container');
const categoryModalEl = document.getElementById('category-modal');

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
        </a>`;
    })
    .join('')}</div>`;
}

function renderCategoryModal() {
  const allCats = ['Semua', ...getResolvedCategories(storeSettings)];
  categoryModalEl.innerHTML = `
    <div class="sheet" style="max-width:448px" id="cat-sheet">
      <div class="sheet-header">
        <h2>Pilih Kategori Parfum</h2>
        <button type="button" class="btn-icon" id="cat-close" aria-label="Tutup">${icon('x', 18)}</button>
      </div>
      <div class="sheet-body" style="display:flex;flex-direction:column;gap:6px">
        ${allCats.map((cat) => {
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

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && !categoryModalEl.classList.contains('hidden')) {
    categoryModalEl.classList.add('hidden');
  }
});

window.addEventListener('pageshow', updateCartBadge);
window.addEventListener('storage', (e) => {
  if (e.key === CART_STORAGE_KEY) updateCartBadge();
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

  const productsQuery = query(
    collection(db, 'products'),
    where('active', '==', true),
    limit(200),
  );
  unsubProducts = onSnapshot(
    productsQuery,
    (snap) => {
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      if (list.length > 0) {
        products = list;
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
        const dynamicCats = ['Semua', ...getResolvedCategories(storeSettings)];
        if (!dynamicCats.includes(selectedCategory)) {
          selectedCategory = 'Semua';
          selectedCategoryLabel.textContent = 'Kategori';
        }
        if (!categoryModalEl.classList.contains('hidden')) {
          renderCategoryModal();
        }
        renderCatalog();
      }
    },
    () => {},
  );
});
