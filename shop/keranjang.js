import {
  CART_STORAGE_KEY,
  DEFAULT_STORE_SETTINGS,
  VOUCHER_STORAGE_KEY,
  esc,
  formatCompactIdr,
  getStoredJson,
  icon,
  renderImg,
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

function render() {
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
                    <select data-variant-select="${esc(item.key)}" aria-label="Pilih varian ${esc(item.title)}" class="select" style="width:auto;padding:4px 8px;font-size:12px;background:#f4f4f5;border-color:transparent">
                      ${variants.map((v) => `<option value="${esc(v.id)}" ${v.id === item.variantId ? 'selected' : ''} ${v.stock <= 0 ? 'disabled' : ''}>${esc(formatVariantLabel(v.label))}</option>`).join('')}
                    </select>`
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

  rootEl.querySelectorAll('[data-variant-select]').forEach((sel) => {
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
}

deleteSelectedBtn.onclick = () => {
  cartItems = cartItems.filter((i) => !i.selected);
  saveCart();
  render();
};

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
