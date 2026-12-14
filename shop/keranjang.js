import {
  CART_STORAGE_KEY,
  DEFAULT_STORE_SETTINGS,
  VOUCHER_STORAGE_KEY,
  esc,
  formatCompactIdr,
  getBestVoucherPrice,
  getStoredJson,
  icon,
  normalizeImageUrl,
  renderImg,
  setPopupLayerOpen,
  setStoredJson,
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
import { createVoucherModal } from './voucher-modal.js';

let products = [];
let storeSettings = { ...DEFAULT_STORE_SETTINGS };
let cartItems = Array.isArray(getStoredJson(CART_STORAGE_KEY, []))
  ? getStoredJson(CART_STORAGE_KEY, [])
  : [];

const storedVouchers = getStoredJson(VOUCHER_STORAGE_KEY, {
  appliedPromo: null,
  appliedShippingPromo: null,
});
let appliedPromo = storedVouchers?.appliedPromo || null;
let appliedShippingPromo = storedVouchers?.appliedShippingPromo || null;

// Variant picker popup state when editing an item in cart
let variantEditState = null; // { itemKey, productId, variantId, qty }
let closingVariantEdit = false;
let variantCloseTimer = null;

const rootEl = document.getElementById('keranjang-root');
const headerCountEl = document.getElementById('cart-header-count');
const deleteSelectedBtn = document.getElementById('cart-delete-selected');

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
    render();
  },
  onSelectShippingPromo: (promo) => {
    appliedShippingPromo = promo;
    saveVouchers();
    render();
  },
});

function formatVariantLabel(label) {
  return String(label || '').replace(/\s*\/\s*/g, ', ');
}

function saveCart() {
  setStoredJson(CART_STORAGE_KEY, cartItems);
}

function saveVouchers() {
  setStoredJson(VOUCHER_STORAGE_KEY, { appliedPromo, appliedShippingPromo });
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

function clampVariantQty(next, prod, variant) {
  const minQty = Math.max(1, prod?.minOrderQty || 1);
  const stock = Math.max(0, variant?.stock ?? 0);
  const cap =
    prod?.maxOrderQty && prod.maxOrderQty > 0
      ? Math.min(stock, prod.maxOrderQty)
      : stock;
  if (cap < minQty) return minQty;
  return Math.max(minQty, Math.min(cap, next));
}

function commitVariantEdit() {
  if (!variantEditState) return;
  const oldKey = variantEditState.itemKey;
  const target = cartItems.find((i) => i.key === oldKey);
  const prod = products.find((p) => p.id === variantEditState.productId);
  const nextVar = prod?.variants?.find((v) => v.id === variantEditState.variantId);
  if (!target || !prod || !nextVar || (nextVar.stock || 0) <= 0) {
    variantEditState = null;
    render();
    return;
  }

  const nextQty = clampVariantQty(variantEditState.qty, prod, nextVar);
  const newKey = `${prod.id}__${nextVar.id}`;
  const minQ = Math.max(1, prod.minOrderQty || 1);
  const maxQ =
    prod.maxOrderQty && prod.maxOrderQty > 0
      ? Math.min(nextVar.stock, prod.maxOrderQty)
      : nextVar.stock;
  const origPrice = Number(nextVar.originalPrice ?? prod.originalPrice ?? 0);

  if (newKey === oldKey) {
    cartItems = cartItems.map((i) =>
      i.key === oldKey
        ? {
            ...i,
            price: nextVar.price,
            originalPrice: origPrice,
            stock: nextVar.stock,
            weightGrams: nextVar.weightGrams,
            quantity: nextQty,
          }
        : i,
    );
  } else {
    const existing = cartItems.find((i) => i.key === newKey);
    if (existing) {
      cartItems = cartItems
        .filter((i) => i.key !== oldKey)
        .map((i) =>
          i.key === newKey
            ? {
                ...i,
                sku: nextVar.sku || '',
                price: nextVar.price,
                originalPrice: origPrice,
                stock: nextVar.stock,
                weightGrams: nextVar.weightGrams,
                quantity: Math.max(minQ, Math.min(maxQ, i.quantity + nextQty)),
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
              quantity: nextQty,
            }
          : i,
      );
    }
  }

  closeVariantPopup(false, () => {
    saveCart();
  });
}

function closeVariantPopup(immediate = false, afterClose) {
  if (!variantEditState) {
    if (afterClose) afterClose();
    return;
  }
  if (immediate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
    clearTimeout(variantCloseTimer);
    closingVariantEdit = false;
    variantEditState = null;
    if (afterClose) afterClose();
    render();
    return;
  }
  if (closingVariantEdit) return;
  closingVariantEdit = true;
  const backdrop = rootEl.querySelector('#cart-var-backdrop');
  if (backdrop) {
    backdrop.classList.remove('no-enter');
    backdrop.classList.add('closing');
  }
  clearTimeout(variantCloseTimer);
  variantCloseTimer = setTimeout(() => {
    closingVariantEdit = false;
    variantEditState = null;
    if (afterClose) afterClose();
    render();
  }, 170);
}

function renderVariantEditPopupHtml(wasVarOpen = false) {
  if (!variantEditState) return '';
  const prod = products.find((p) => p.id === variantEditState.productId);
  const item = cartItems.find((i) => i.key === variantEditState.itemKey);
  if (!prod || !item) return '';

  const variants = prod.variants || [];
  const activeVariant =
    variants.find((v) => v.id === variantEditState.variantId) || variants[0];
  if (!activeVariant) return '';

  const tiers = getProductTiers(prod, variants);
  const selectedValues = getVariantTierValues(activeVariant);
  const isSingleMode =
    prod.hasVariants === false || (tiers.length === 0 && variants.length <= 1);

  const minOrderQty = Math.max(1, prod.minOrderQty || 1);
  const maxStock = Math.max(0, activeVariant.stock ?? 0);
  const maxOrderQty =
    prod.maxOrderQty && prod.maxOrderQty > 0
      ? Math.min(maxStock, prod.maxOrderQty)
      : maxStock;
  const outOfStock = maxStock <= 0 || maxStock < minOrderQty;
  const curQty = clampVariantQty(variantEditState.qty, prod, activeVariant);

  const publicVouchers = (storeSettings.publicVouchers || []).filter((v) => v && v.active);
  const activePrice = activeVariant.price ?? prod.minPrice ?? item.price;
  const activePricing = getBestVoucherPrice(activePrice, publicVouchers, curQty);
  const displayPrice = activePricing.finalPrice;
  const rawOrig = Number(activeVariant.originalPrice ?? prod.originalPrice ?? 0);
  const strikePrice =
    rawOrig > displayPrice
      ? rawOrig
      : activePricing.voucherDiscount > 0 && activePrice > displayPrice
        ? activePrice
        : 0;
  const hasDisc = strikePrice > displayPrice;
  const discPct = hasDisc ? Math.round(((strikePrice - displayPrice) / strikePrice) * 100) : 0;
  const hasVouchers = publicVouchers.length > 0;
  const thumbUrl = normalizeImageUrl(
    (Array.isArray(prod.images) && prod.images[0]) || prod.imageUrl || item.imageUrl,
  );
  const shipEst =
    storeSettings.shippingEstimate !== undefined
      ? String(storeSettings.shippingEstimate).trim()
      : '1-3 Hari';

  return `
    <div id="cart-var-backdrop" class="overlay z60${closingVariantEdit ? ' closing' : wasVarOpen ? ' no-enter' : ''}">
      <div class="sheet" id="cart-var-sheet">
        <div style="padding:16px;display:flex;gap:14px;align-items:flex-start;position:relative">
          <div style="width:92px;height:92px;border-radius:8px;overflow:hidden;border:1px solid var(--border);flex-shrink:0">
            <div class="img-wrap">${renderImg(thumbUrl, prod.title)}</div>
          </div>
          <div style="flex:1;min-width:0;padding-top:8px;padding-right:28px">
            <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
              <span class="tabular-nums" style="color:var(--accent-orange);font-size:20px;font-weight:700;line-height:1">${formatCompactIdr(displayPrice)}</span>
              ${hasDisc ? `<span class="price-strike tabular-nums" style="font-size:12px">${formatCompactIdr(strikePrice)}</span>` : ''}
              ${hasDisc && discPct > 0 ? `<span class="discount-chip tabular-nums">-${discPct}%</span>` : ''}
              ${(hasVouchers || hasDisc) ? `<span style="color:var(--accent-orange);display:inline-flex">${icon('ticket', 16)}</span>` : ''}
            </div>
            <p class="tabular-nums" style="margin:6px 0 0;font-size:12px;color:var(--muted)">Stok: ${maxStock}</p>
          </div>
          <button type="button" id="cart-var-close" class="btn-icon" style="position:absolute;top:12px;right:12px" aria-label="Tutup popup varian">${icon('x', 18)}</button>
        </div>

        <div style="padding:0 16px 12px;display:flex;align-items:center;justify-content:space-between;font-size:12px;border-bottom:1px solid var(--hairline)">
          <span style="display:inline-flex;align-items:center;gap:6px;color:var(--accent-teal-dark);font-weight:500">${icon('truck', 15)}<span>${esc(shipEst || '1-3 Hari')}</span></span>
          <span class="tabular-nums" style="color:var(--muted-light);font-size:11px">${activeVariant.weightGrams ?? 150}g</span>
        </div>

        <div class="sheet-body" style="display:flex;flex-direction:column;gap:16px">
          ${!isSingleMode
            ? tiers.length > 0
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
                              return `<button type="button" data-cv-tier-pick="${tIdx}" data-cv-tier-val="${esc(opt.label)}" class="variant-option-btn ${isSel ? 'selected' : ''}" ${!hasMatchingStock ? 'disabled' : ''}>${esc(opt.label)}</button>`;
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
                          const isSel = v.id === activeVariant.id;
                          const dis = (v.stock || 0) <= 0;
                          return `<button type="button" data-cv-single-var="${esc(v.id)}" class="variant-option-btn ${isSel ? 'selected' : ''}" ${dis ? 'disabled' : ''}>${esc(v.tier1Value || v.label)}</button>`;
                        })
                        .join('')}
                    </div>
                  </div>`
                : ''
            : ''}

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
              <button type="button" id="cv-qty-minus" aria-label="Kurangi jumlah" ${outOfStock || curQty <= minOrderQty ? 'disabled' : ''}>${icon('minus', 14)}</button>
              <span class="tabular-nums">${outOfStock ? 0 : curQty}</span>
              <button type="button" id="cv-qty-plus" aria-label="Tambah jumlah" ${outOfStock || curQty >= maxOrderQty ? 'disabled' : ''}>${icon('plus', 14)}</button>
            </div>
          </div>
        </div>

        <div style="padding:12px;border-top:1px solid var(--hairline);background:#fff">
          <button type="button" id="cart-var-confirm" class="btn btn-black" style="width:100%;padding:12px;font-size:14px" ${outOfStock ? 'disabled' : ''}>
            ${maxStock < minOrderQty ? `Stok kurang dari min. pembelian (${minOrderQty})` : 'Konfirmasi'}
          </button>
        </div>
      </div>
    </div>`;
}

function render() {
  const wasVarOpen = Boolean(rootEl.querySelector('#cart-var-backdrop'));
  const selectedItems = cartItems.filter((i) => i.selected);
  const allSelected = cartItems.length > 0 && selectedItems.length === cartItems.length;
  const subtotal = selectedItems.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const totalQty = selectedItems.reduce((sum, i) => sum + i.quantity, 0);
  const allQty = cartItems.reduce((sum, i) => sum + i.quantity, 0);

  let vouchersMutated = false;
  if (appliedPromo && (subtotal <= 0 || subtotal < (Number(appliedPromo.minSpend) || 0))) {
    appliedPromo = null;
    vouchersMutated = true;
  }
  if (
    appliedShippingPromo &&
    (subtotal <= 0 || subtotal < (Number(appliedShippingPromo.minSpend) || 0))
  ) {
    appliedShippingPromo = null;
    vouchersMutated = true;
  }
  if (vouchersMutated) {
    saveVouchers();
  }

  headerCountEl.textContent = `(${allQty})`;
  if (selectedItems.length > 0) {
    deleteSelectedBtn.textContent = `Hapus (${selectedItems.length})`;
    deleteSelectedBtn.classList.remove('hidden');
  } else {
    deleteSelectedBtn.classList.add('hidden');
  }

  let discount = 0;
  if (appliedPromo && subtotal >= (Number(appliedPromo.minSpend) || 0) && subtotal > 0) {
    discount =
      appliedPromo.type === 'percent'
        ? Math.round((subtotal * appliedPromo.value) / 100)
        : Math.round(appliedPromo.value);
    discount = Math.min(subtotal, Math.max(0, discount));
  }
  const finalTotal = Math.max(0, subtotal - discount);

  if (cartItems.length === 0) {
    variantEditState = null;
    setPopupLayerOpen('cart-variant', false);
    rootEl.innerHTML = `
      <div class="card-box" style="margin:12px 14px;text-align:center;padding:56px 24px">
        <div style="color:#cbd5e1;margin-bottom:10px">${icon('cart', 44)}</div>
        <p style="margin:0;font-size:15px;font-weight:600;color:var(--ink)">Keranjang kamu masih kosong</p>
        <p style="margin:6px auto 0;font-size:13px;color:var(--muted);max-width:300px">Pilih aroma Parfum Sarjana favoritmu untuk mulai berbelanja.</p>
        <div style="margin-top:20px;display:flex;justify-content:center;gap:10px;flex-wrap:wrap">
          <a href="../" class="btn btn-black" style="padding:10px 22px;font-size:13px">Mulai Belanja</a>
          <a href="../cek-pesanan/" class="btn btn-outline" style="padding:10px 18px;font-size:13px">Cek Pesanan</a>
        </div>
      </div>`;
    return;
  }

  rootEl.innerHTML = `
    <div>
      ${cartItems
        .map((item) => {
          const matched = products.find((p) => p.id === item.productId);
          const variants = matched?.variants || [];
          const minQty = Math.max(1, matched?.minOrderQty || 1);
          const maxQty =
            matched?.maxOrderQty && matched.maxOrderQty > 0
              ? Math.min(item.stock, matched.maxOrderQty)
              : item.stock;
          const hasDisc = item.originalPrice && item.originalPrice > item.price;
          const productUrl = `../produk/?id=${encodeURIComponent(item.productId)}`;

          return `
            <div class="cart-item-row">
              <input type="checkbox" data-toggle-key="${esc(item.key)}" ${item.selected ? 'checked' : ''} aria-label="Pilih ${esc(item.title)}" style="width:18px;height:18px;accent-color:#000;cursor:pointer;flex-shrink:0" />
              <a href="${productUrl}" style="width:78px;height:78px;border-radius:8px;overflow:hidden;border:1px solid var(--hairline);flex-shrink:0;display:block">
                <div class="img-wrap">${renderImg(item.imageUrl, item.title)}</div>
              </a>
              <div style="flex:1;min-width:0">
                <div style="display:flex;align-items:flex-start;justify-content:space-between;gap:8px">
                  <a href="${productUrl}" class="truncate" style="margin:0;font-size:14px;font-weight:500;color:var(--ink);display:block">${esc(item.title)}</a>
                  <button type="button" data-remove-key="${esc(item.key)}" class="btn-icon" style="padding:2px" aria-label="Hapus ${esc(item.title)}">${icon('trash', 15)}</button>
                </div>
                <div style="margin-top:6px;display:flex;flex-wrap:wrap;align-items:center;gap:8px">
                  ${matched?.hasVariants === false
                    ? ''
                    : matched && variants.length > 1
                      ? `
                    <button type="button" data-open-variant="${esc(item.key)}" class="cart-variant-trigger" aria-label="Ubah varian ${esc(item.title)}">
                      <span class="truncate">${esc(formatVariantLabel(item.variantLabel))}</span>
                      ${icon('chevronDown', 13)}
                    </button>`
                      : item.variantLabel && item.variantLabel.toLowerCase() !== 'standar'
                        ? `<span style="background:#f4f4f5;color:#262626;font-size:12px;font-weight:500;padding:4px 10px;border-radius:4px">${esc(formatVariantLabel(item.variantLabel))}</span>`
                        : ''}
                </div>
                <div style="margin-top:10px;display:flex;align-items:center;justify-content:space-between;gap:8px">
                  <div style="display:flex;align-items:baseline;gap:6px;flex-wrap:nowrap;min-width:0;flex:1;overflow:hidden">
                    <span class="tabular-nums" style="color:var(--accent-orange);font-size:15px;font-weight:700;flex-shrink:0;white-space:nowrap">${formatCompactIdr(item.price)}</span>
                    ${hasDisc ? `<span class="price-strike tabular-nums" style="font-size:11px;flex-shrink:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${formatCompactIdr(item.originalPrice)}</span>` : ''}
                  </div>
                  <div class="qty-stepper" style="flex-shrink:0">
                    <button type="button" data-qty-minus="${esc(item.key)}" ${item.quantity <= minQty ? 'disabled' : ''} aria-label="Kurangi">${icon('minus', 12)}</button>
                    <span class="tabular-nums" style="font-size:12px;min-width:28px;height:26px">${item.quantity}</span>
                    <button type="button" data-qty-plus="${esc(item.key)}" ${item.quantity >= maxQty ? 'disabled' : ''} aria-label="Tambah">${icon('plus', 12)}</button>
                  </div>
                </div>
              </div>
            </div>`;
        })
        .join('')}
    </div>

    <div class="cart-sticky-footer">
      <div class="cart-sticky-footer-inner">
        <button type="button" id="cart-open-voucher" style="width:100%;padding:11px 16px;border:0;border-bottom:1px solid var(--hairline);background:#fff;display:flex;align-items:center;justify-content:space-between;cursor:pointer">
          <span style="display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:500">
            <span style="color:var(--accent-orange);display:inline-flex">${icon('ticket', 16)}</span>
            <span>Voucher Toko</span>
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
            <div style="text-align:right">
              <span style="font-size:11px;color:var(--muted);display:block;line-height:1">Total Belanja</span>
              <span class="tabular-nums" style="font-size:17px;font-weight:700;color:var(--accent-orange)">${formatCompactIdr(finalTotal)}</span>
            </div>
            <button type="button" id="cart-checkout-btn" class="btn btn-black" style="padding:11px 20px;font-size:13px" ${selectedItems.length === 0 ? 'disabled' : ''}>Checkout (${totalQty})</button>
          </div>
        </div>
      </div>
    </div>

    ${renderVariantEditPopupHtml(wasVarOpen)}
  `;

  rootEl.querySelectorAll('[data-toggle-key]').forEach((chk) => {
    chk.onchange = () => {
      const k = chk.getAttribute('data-toggle-key');
      cartItems = cartItems.map((i) => (i.key === k ? { ...i, selected: !i.selected } : i));
      saveCart();
      render();
    };
  });

  rootEl.querySelectorAll('[data-remove-key]').forEach((btn) => {
    btn.onclick = () => {
      const k = btn.getAttribute('data-remove-key');
      cartItems = cartItems.filter((i) => i.key !== k);
      saveCart();
      render();
    };
  });

  rootEl.querySelectorAll('[data-qty-minus]').forEach((btn) => {
    btn.onclick = () => {
      const k = btn.getAttribute('data-qty-minus');
      cartItems = cartItems.map((item) => {
        if (item.key !== k) return item;
        const p = products.find((x) => x.id === item.productId);
        const minQ = Math.max(1, p?.minOrderQty || 1);
        return { ...item, quantity: Math.max(minQ, item.quantity - 1) };
      });
      saveCart();
      render();
    };
  });

  rootEl.querySelectorAll('[data-qty-plus]').forEach((btn) => {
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
      render();
    };
  });

  rootEl.querySelectorAll('[data-open-variant]').forEach((btn) => {
    btn.onclick = () => {
      const k = btn.getAttribute('data-open-variant');
      const target = cartItems.find((i) => i.key === k);
      if (!target) return;
      clearTimeout(variantCloseTimer);
      closingVariantEdit = false;
      variantEditState = {
        itemKey: target.key,
        productId: target.productId,
        variantId: target.variantId,
        qty: target.quantity,
      };
      render();
    };
  });

  rootEl.querySelector('#cart-toggle-all').onchange = (e) => {
    const checked = Boolean(e.target.checked);
    cartItems = cartItems.map((i) => ({ ...i, selected: checked }));
    saveCart();
    render();
  };

  rootEl.querySelector('#cart-open-voucher').onclick = () => voucherModal.open();
  rootEl.querySelector('#cart-checkout-btn').onclick = () => {
    saveCart();
    saveVouchers();
    window.location.assign('../checkout/');
  };

  setPopupLayerOpen('cart-variant', Boolean(variantEditState), () => {
    closeVariantPopup();
  });

  if (variantEditState) {
    const prod = products.find((p) => p.id === variantEditState.productId);
    const variants = prod?.variants || [];
    const activeVariant =
      variants.find((v) => v.id === variantEditState.variantId) || variants[0];
    const selectedValues = getVariantTierValues(activeVariant);

    const backdrop = rootEl.querySelector('#cart-var-backdrop');
    if (backdrop) {
      backdrop.onclick = (e) => {
        if (e.target === backdrop) closeVariantPopup();
      };
    }
    const closeBtn = rootEl.querySelector('#cart-var-close');
    if (closeBtn) {
      closeBtn.onclick = () => closeVariantPopup();
    }

    rootEl.querySelectorAll('[data-cv-tier-pick]').forEach((btn) => {
      btn.onclick = () => {
        const tIdx = Number(btn.getAttribute('data-cv-tier-pick'));
        const pickedVal = String(btn.getAttribute('data-cv-tier-val') || '').trim();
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

        if (chosen && variantEditState) {
          variantEditState = {
            ...variantEditState,
            variantId: chosen.id,
            qty: clampVariantQty(variantEditState.qty, prod, chosen),
          };
          render();
        }
      };
    });

    rootEl.querySelectorAll('[data-cv-single-var]').forEach((btn) => {
      btn.onclick = () => {
        const vid = btn.getAttribute('data-cv-single-var');
        const chosen = variants.find((v) => v.id === vid);
        if (chosen && variantEditState) {
          variantEditState = {
            ...variantEditState,
            variantId: chosen.id,
            qty: clampVariantQty(variantEditState.qty, prod, chosen),
          };
          render();
        }
      };
    });

    const minusBtn = rootEl.querySelector('#cv-qty-minus');
    if (minusBtn && activeVariant) {
      minusBtn.onclick = () => {
        variantEditState = {
          ...variantEditState,
          qty: clampVariantQty(variantEditState.qty - 1, prod, activeVariant),
        };
        render();
      };
    }
    const plusBtn = rootEl.querySelector('#cv-qty-plus');
    if (plusBtn && activeVariant) {
      plusBtn.onclick = () => {
        variantEditState = {
          ...variantEditState,
          qty: clampVariantQty(variantEditState.qty + 1, prod, activeVariant),
        };
        render();
      };
    }
    const confirmBtn = rootEl.querySelector('#cart-var-confirm');
    if (confirmBtn) {
      confirmBtn.onclick = commitVariantEdit;
    }
  }
}

deleteSelectedBtn.onclick = () => {
  cartItems = cartItems.filter((i) => !i.selected);
  saveCart();
  render();
};

window.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && variantEditState) {
    closeVariantPopup();
  }
});

// Boot Firebase listeners for live stock/variant sync and public vouchers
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
      const list = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
      if (list.length > 0) {
        products = list;
        render();
      }
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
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
