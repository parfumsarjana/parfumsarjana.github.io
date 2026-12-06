import {
  ADDRESS_STORAGE_KEY,
  CART_STORAGE_KEY,
  DEFAULT_STORE_SETTINGS,
  LAST_ORDER_STORAGE_KEY,
  LOCAL_FALLBACK_AREAS,
  VOUCHER_STORAGE_KEY,
  buildFallbackRates,
  esc,
  formatCompactIdr,
  getApiUrl,
  getStoredJson,
  icon,
  renderImg,
  setStoredJson,
} from './config.js';
import {
  collection,
  db,
  doc,
  handleFirestoreError,
  onSnapshot,
  OperationType,
  serverTimestamp,
  testConnection,
  writeBatch,
} from './firebase.js';
import { createVoucherModal } from './voucher-modal.js';

const PAYMENT_LABEL_MAP = {
  qris: 'QRIS',
  bank_transfer: 'Transfer Bank',
  cod: 'COD (Bayar di Tempat)',
  gateway: 'Payment Gateway',
};

let storeSettings = { ...DEFAULT_STORE_SETTINGS };
let allCartItems = Array.isArray(getStoredJson(CART_STORAGE_KEY, []))
  ? getStoredJson(CART_STORAGE_KEY, [])
  : [];
let items = allCartItems.filter((i) => i.selected);

const storedVouchers = getStoredJson(VOUCHER_STORAGE_KEY, {
  appliedPromo: null,
  appliedShippingPromo: null,
});
let appliedPromo = storedVouchers?.appliedPromo || null;
let appliedShippingPromo = storedVouchers?.appliedShippingPromo || null;

const savedAddress = getStoredJson(ADDRESS_STORAGE_KEY, {});
let customerName = savedAddress?.customerName || '';
let customerWhatsapp = savedAddress?.customerWhatsapp || '';
let areaQuery = savedAddress?.areaQuery || '';
let selectedArea = savedAddress?.selectedArea || null;
let postalCode = savedAddress?.postalCode || '';
let address = savedAddress?.address || '';
let notes = '';

let areaResults = [];
let areaMode = 'estimator';
let rates = buildFallbackRates(postalCode, 250);
let ratesMode = 'estimator';
let biteshipEnv = 'none';
let gatewayConfigured = false;
let midtransClientKey = '';
let midtransSnapScriptUrl = 'https://app.sandbox.midtrans.com/snap/snap.js';
let loadingRates = false;
let selectedRateId = 'pickup_ums';
let paymentMethod = 'qris';

let showAddressModal = false;
let showShippingModal = false;
let showPaymentModal = false;
let addressError = '';
let errorMsg = '';
let submitting = false;

const root = document.getElementById('checkout-root');

const voucherModal = createVoucherModal({
  getSubtotal: () => items.reduce((s, i) => s + i.price * i.quantity, 0),
  getVouchers: () => storeSettings.publicVouchers || [],
  getAppliedPromo: () => appliedPromo,
  getAppliedShippingPromo: () => appliedShippingPromo,
  onSelectPromo: (p) => {
    appliedPromo = p;
    setStoredJson(VOUCHER_STORAGE_KEY, { appliedPromo, appliedShippingPromo });
    render();
  },
  onSelectShippingPromo: (p) => {
    appliedShippingPromo = p;
    setStoredJson(VOUCHER_STORAGE_KEY, { appliedPromo, appliedShippingPromo });
    render();
  },
});

function persistAddress() {
  setStoredJson(ADDRESS_STORAGE_KEY, {
    customerName,
    customerWhatsapp,
    areaQuery,
    selectedArea,
    postalCode,
    address,
  });
}

function generateOrderCode() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i += 1) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `PS-${y}${m}${d}-${suffix}`;
}

async function refreshShippingRates() {
  const cleanPostal = String(postalCode || '').replace(/\D/g, '').slice(0, 5);
  const weightGrams = Math.max(
    100,
    items.reduce((sum, i) => sum + (Number(i.weightGrams) || 150) * i.quantity, 0),
  );
  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);

  loadingRates = true;
  render();

  try {
    const res = await fetch(getApiUrl('/api/shipping/rates'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        originPostalCode: storeSettings.originPostalCode || '57169',
        destinationPostalCode: cleanPostal,
        destinationAreaId: selectedArea?.id,
        weightGrams,
        subtotal,
      }),
    });
    if (res.ok) {
      const data = await res.json();
      rates = data.rates || [];
      ratesMode = data.mode || 'estimator';
      if (!rates.some((r) => r.id === selectedRateId)) {
        selectedRateId = rates[0]?.id || 'pickup_ums';
      }
      loadingRates = false;
      render();
      return;
    }
  } catch {
    // Static GitHub Pages fallback
  }

  rates = buildFallbackRates(cleanPostal, weightGrams);
  ratesMode = 'estimator';
  if (!rates.some((r) => r.id === selectedRateId)) {
    selectedRateId = rates[0]?.id || 'pickup_ums';
  }
  loadingRates = false;
  render();
}

function render() {
  if (items.length === 0) {
    root.innerHTML = `
      <div class="card-box" style="margin:24px 14px;text-align:center;padding:42px 20px">
        <p style="margin:0;font-size:15px;font-weight:600">Tidak ada produk yang dipilih untuk checkout</p>
        <p style="margin:6px 0 0;font-size:13px;color:var(--muted)">Tambahkan parfum ke keranjang terlebih dahulu sebelum checkout.</p>
        <a href="../" class="btn btn-black" style="margin-top:16px">Kembali ke Katalog</a>
      </div>`;
    return;
  }

  const subtotal = items.reduce((s, i) => s + i.price * i.quantity, 0);
  const rawOriginalSubtotal = items.reduce((s, i) => {
    const orig = i.originalPrice && i.originalPrice > i.price ? i.originalPrice : i.price;
    return s + orig * i.quantity;
  }, 0);
  const productSavings = Math.max(0, rawOriginalSubtotal - subtotal);
  const totalWeightGrams = Math.max(
    100,
    items.reduce((sum, i) => sum + (Number(i.weightGrams) || 150) * i.quantity, 0),
  );

  const selectedRate = rates.find((r) => r.id === selectedRateId) || rates[0] || null;
  const shippingCost = selectedRate ? selectedRate.price : 0;

  let productVoucherDiscount = 0;
  if (appliedPromo && appliedPromo.type !== 'shipping' && subtotal >= appliedPromo.minSpend) {
    productVoucherDiscount =
      appliedPromo.type === 'percent'
        ? Math.round((subtotal * appliedPromo.value) / 100)
        : Math.round(appliedPromo.value);
    productVoucherDiscount = Math.min(subtotal, Math.max(0, productVoucherDiscount));
  }

  let shippingDiscount = 0;
  if (
    appliedShippingPromo &&
    appliedShippingPromo.type === 'shipping' &&
    subtotal >= appliedShippingPromo.minSpend &&
    shippingCost > 0
  ) {
    shippingDiscount = Math.min(shippingCost, Math.max(0, Math.round(appliedShippingPromo.value)));
  }

  const finalShippingCost = Math.max(0, shippingCost - shippingDiscount);
  const totalDiscount = productVoucherDiscount + shippingDiscount;
  const grandTotal = Math.max(0, subtotal + shippingCost - totalDiscount);
  const totalSavings = productSavings + totalDiscount;

  const hasValidAddress =
    customerName.trim().length >= 2 &&
    customerWhatsapp.replace(/\D/g, '').length >= 8 &&
    postalCode.replace(/\D/g, '').length === 5 &&
    address.trim().length >= 5;

  root.innerHTML = `
    <div style="display:flex;flex-direction:column;gap:10px">
      <button type="button" id="co-open-address" class="checkout-card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer">
        <div style="display:flex;align-items:flex-start;gap:10px;min-width:0">
          <span style="color:var(--accent-orange);margin-top:2px;flex-shrink:0">${icon('mapPin', 16)}</span>
          ${hasValidAddress ? `
            <div style="min-width:0">
              <p style="margin:0;font-size:14px;line-height:1.4">
                <strong>${esc(customerName)}</strong>
                <span class="tabular-nums" style="color:var(--muted);font-size:12px"> (${esc(customerWhatsapp)})</span>
              </p>
              <p style="margin:4px 0 0;font-size:13px;color:#334155">${esc(address)}</p>
              <p style="margin:2px 0 0;font-size:11px;color:var(--muted);text-transform:uppercase">${esc(selectedArea?.name || areaQuery || 'Solo Raya')}, ID ${esc(postalCode)}</p>
            </div>` : `
            <div>
              <p style="margin:0;font-size:14px;font-weight:600;color:var(--accent-orange)">Isi Alamat Pengiriman</p>
              <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">Masukkan nama penerima, WhatsApp, kecamatan/kode pos, dan alamat</p>
            </div>`}
        </div>
        <span style="color:var(--muted-light);flex-shrink:0">${icon('chevronRight', 16)}</span>
      </button>

      <section class="checkout-card" style="padding:0">
        <div style="padding:16px;display:flex;flex-direction:column;gap:14px">
          ${items
            .map((item) => {
              const hasDisc = item.originalPrice && item.originalPrice > item.price;
              return `
                <div style="display:flex;gap:12px;align-items:flex-start">
                  <div style="width:64px;height:64px;border-radius:6px;overflow:hidden;border:1px solid var(--hairline);flex-shrink:0">
                    <div class="img-wrap">${renderImg(item.imageUrl, item.title)}</div>
                  </div>
                  <div style="flex:1;min-width:0">
                    <p class="truncate" style="margin:0;font-size:13px">${esc(item.title)}</p>
                    <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">${esc(item.variantLabel)}</p>
                    <div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                        <span class="tabular-nums" style="color:var(--accent-orange);font-size:14px;font-weight:600">${formatCompactIdr(item.price)}</span>
                        <span style="color:var(--accent-orange);display:inline-flex">${icon('ticket', 14)}</span>
                        ${hasDisc ? `<span class="price-strike tabular-nums" style="font-size:12px">${formatCompactIdr(item.originalPrice)}</span>` : ''}
                      </div>
                      <span class="tabular-nums" style="font-size:12px;color:#475569">x${item.quantity}</span>
                    </div>
                  </div>
                </div>`;
            })
            .join('')}
        </div>

        <div style="padding:12px 16px;border-top:1px solid var(--hairline);display:flex;align-items:center;justify-content:space-between;gap:12px">
          <label for="co-seller-note" style="font-size:13px;color:var(--ink);flex-shrink:0">Pesan untuk Penjual</label>
          <div style="flex:1;display:flex;align-items:center;justify-content:flex-end;gap:4px;min-width:0">
            <input id="co-seller-note" type="text" value="${esc(notes)}" placeholder="Tinggalkan pesan" style="width:100%;border:0;text-align:right;font-size:13px;color:#334155;background:transparent;outline:none" />
            <span style="color:var(--muted-light);flex-shrink:0">${icon('chevronRight', 15)}</span>
          </div>
        </div>
      </section>

      <section class="checkout-card" style="display:flex;flex-direction:column;gap:12px">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:12px">
          <h2 style="margin:0;font-size:14px;font-weight:500">Opsi Pengiriman</h2>
          <button type="button" id="co-open-shipping-link" style="border:0;background:transparent;display:inline-flex;align-items:center;gap:3px;font-size:12px;color:var(--muted);cursor:pointer">
            <span>Lihat Semua</span>${icon('chevronRight', 14)}
          </button>
        </div>

        <button type="button" id="co-open-shipping-box" class="shipping-selected-box">
          <span class="shipping-corner-check">${icon('check', 11)}</span>
          ${loadingRates ? '<p style="margin:0;padding-left:14px;font-size:12px;color:var(--muted)">Menghitung tarif pengiriman...</p>'
            : selectedRate ? `
              <div style="padding-left:12px">
                <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
                  <span style="display:inline-flex;align-items:center;gap:6px;font-size:13px;font-weight:600;color:var(--accent-teal-dark)">
                    <span style="color:var(--accent-teal);display:inline-flex">${icon('truck', 15)}</span>
                    <span>${esc(selectedRate.duration)}</span>
                  </span>
                  <span class="tabular-nums" style="display:inline-flex;align-items:center;gap:6px">
                    ${shippingDiscount > 0 ? `<span class="price-strike" style="font-size:12px">${formatCompactIdr(shippingCost)}</span>` : ''}
                    <strong style="font-size:13px;color:var(--ink)">${finalShippingCost === 0 ? 'Rp0' : formatCompactIdr(finalShippingCost)}</strong>
                    ${shippingDiscount > 0 ? `<span style="color:var(--accent-teal);display:inline-flex">${icon('ticket', 15)}</span>` : ''}
                  </span>
                </div>
                <p style="margin:4px 0 0;font-size:12px;color:#334155">${esc(selectedRate.courierName)} — ${esc(selectedRate.serviceName)}</p>
              </div>`
            : '<p style="margin:0;padding-left:14px;font-size:12px;color:var(--muted)">Pilih opsi pengiriman</p>'}
        </button>
      </section>

      <button type="button" id="co-open-voucher" class="checkout-card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer">
        <span style="display:inline-flex;align-items:center;gap:8px;font-size:14px">
          <span style="color:var(--accent-orange);display:inline-flex">${icon('ticket', 16)}</span>
          <span>Voucher</span>
        </span>
        <span style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;justify-content:flex-end">
          ${appliedPromo && productVoucherDiscount > 0 ? `<span class="tabular-nums" style="border:1px solid var(--accent-orange);color:var(--accent-orange);font-size:11px;font-weight:500;padding:2px 6px;border-radius:3px">-${formatCompactIdr(productVoucherDiscount)}</span>` : ''}
          ${appliedShippingPromo ? `<span class="tabular-nums" style="border:1px solid var(--accent-teal);color:var(--accent-teal-dark);font-size:11px;font-weight:500;padding:2px 6px;border-radius:3px">Gratis Ongkir ${shippingDiscount > 0 ? `-${formatCompactIdr(shippingDiscount)}` : `s.d. ${formatCompactIdr(appliedShippingPromo.value)}`}</span>` : ''}
          ${!appliedPromo && !appliedShippingPromo ? '<span style="font-size:12px;color:var(--muted-light)">Pilih/masukkan kode</span>' : ''}
          ${icon('chevronRight', 16)}
        </span>
      </button>

      <button type="button" id="co-open-payment" class="checkout-card" style="display:flex;align-items:center;justify-content:space-between;gap:12px;cursor:pointer">
        <span style="font-size:14px">Metode Pembayaran</span>
        <span style="display:flex;align-items:center;gap:6px">
          <strong style="font-size:13px;font-weight:500;color:#334155">${esc(PAYMENT_LABEL_MAP[paymentMethod] || 'QRIS')}</strong>
          <span style="font-size:12px;color:var(--muted-light)">· Lihat Semua</span>
          ${icon('chevronRight', 16)}
        </span>
      </button>

      <section class="checkout-card" style="display:flex;flex-direction:column;gap:8px;font-size:13px">
        <h2 style="margin:0 0 6px;font-size:14px;font-weight:600">Rincian Pembayaran</h2>
        <div style="display:flex;justify-content:space-between;color:#475569">
          <span>Subtotal Pesanan</span>
          <span class="tabular-nums" style="color:var(--ink)">${formatCompactIdr(rawOriginalSubtotal)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;color:#475569">
          <span>Subtotal Pengiriman</span>
          <span class="tabular-nums" style="color:var(--ink)">${formatCompactIdr(shippingCost)}</span>
        </div>
        ${productSavings > 0 ? `<div style="display:flex;justify-content:space-between;color:#475569"><span>Diskon Produk</span><span class="tabular-nums" style="color:var(--accent-orange)">-${formatCompactIdr(productSavings)}</span></div>` : ''}
        ${shippingDiscount > 0 ? `<div style="display:flex;justify-content:space-between;color:#475569"><span>Total Diskon Pengiriman</span><span class="tabular-nums" style="color:var(--accent-orange)">-${formatCompactIdr(shippingDiscount)}</span></div>` : ''}
        ${productVoucherDiscount > 0 ? `<div style="display:flex;justify-content:space-between;color:#475569"><span>Voucher Diskon</span><span class="tabular-nums" style="color:var(--accent-orange)">-${formatCompactIdr(productVoucherDiscount)}</span></div>` : ''}
        <div style="padding-top:10px;margin-top:4px;border-top:1px solid var(--hairline);display:flex;justify-content:space-between;align-items:baseline">
          <strong style="font-size:14px">Total Pembayaran</strong>
          <strong class="tabular-nums" style="font-size:16px">${formatCompactIdr(grandTotal)}</strong>
        </div>
      </section>

      ${errorMsg ? `<p class="alert-error" style="margin:0 12px">${esc(errorMsg)}</p>` : ''}
    </div>

    <div class="sticky-checkout-footer">
      <div class="container-narrow" style="padding:10px 16px;display:flex;align-items:center;justify-content:flex-end;gap:16px">
        <div style="text-align:right">
          <p style="margin:0;font-size:13px;color:#334155">
            Total <strong class="tabular-nums" style="font-size:17px;color:var(--accent-orange)">${formatCompactIdr(grandTotal)}</strong>
          </p>
          ${totalSavings > 0 ? `<p class="tabular-nums" style="margin:0;font-size:11px;font-weight:500;color:var(--accent-orange)">Hemat ${formatCompactIdr(totalSavings)}</p>` : ''}
        </div>
        <button type="button" id="co-submit-btn" class="btn btn-black" style="padding:12px 22px;font-size:14px" ${submitting || items.length === 0 ? 'disabled' : ''}>
          ${submitting ? 'Memproses...' : 'Buat Pesanan'}
        </button>
      </div>
    </div>

    ${showAddressModal ? renderAddressModalHtml() : ''}
    ${showShippingModal ? renderShippingModalHtml(totalWeightGrams) : ''}
    ${showPaymentModal ? renderPaymentModalHtml() : ''}
  `;

  root.querySelector('#co-open-address').onclick = () => {
    addressError = '';
    showAddressModal = true;
    render();
  };
  root.querySelector('#co-seller-note').oninput = (e) => {
    notes = e.target.value;
  };
  root.querySelector('#co-open-shipping-link').onclick = () => {
    showShippingModal = true;
    render();
  };
  root.querySelector('#co-open-shipping-box').onclick = () => {
    showShippingModal = true;
    render();
  };
  root.querySelector('#co-open-voucher').onclick = () => voucherModal.open();
  root.querySelector('#co-open-payment').onclick = () => {
    showPaymentModal = true;
    render();
  };
  root.querySelector('#co-submit-btn').onclick = () =>
    submitOrder({
      subtotal,
      shippingCost,
      totalDiscount,
      productVoucherDiscount,
      shippingDiscount,
      grandTotal,
      totalWeightGrams,
      selectedRate,
    });

  bindModalEvents();
}

function renderAddressModalHtml() {
  return `
    <div id="co-addr-overlay" class="overlay">
      <form id="co-addr-form" class="sheet" style="max-width:512px">
        <div class="sheet-header">
          <h3>Alamat Pengiriman</h3>
          <button type="button" id="co-addr-close" class="btn-icon" aria-label="Tutup">${icon('x', 18)}</button>
        </div>
        <div class="sheet-body" style="display:flex;flex-direction:column;gap:14px">
          ${addressError ? `<p class="alert-error" style="margin:0">${esc(addressError)}</p>` : ''}
          <div class="grid-2" style="gap:12px">
            <div>
              <label class="label">Nama Penerima</label>
              <input id="co-name" type="text" required class="input" value="${esc(customerName)}" placeholder="Nama lengkap" />
            </div>
            <div>
              <label class="label">Nomor WhatsApp</label>
              <input id="co-wa" type="tel" required class="input tabular-nums" value="${esc(customerWhatsapp)}" placeholder="0851xxxxxxxx" />
            </div>
          </div>

          <div style="display:grid;grid-template-columns:2fr 1fr;gap:12px">
            <div style="position:relative">
              <label class="label">Kecamatan / Kota Tujuan</label>
              <input id="co-area" type="text" class="input" value="${esc(areaQuery)}" placeholder="Ketik kecamatan (mis. Kartasura)" />
              <div id="co-area-dropdown" class="${areaResults.length > 0 ? '' : 'hidden'}" style="position:absolute;left:0;right:0;top:100%;z-index:20;margin-top:4px;background:#fff;border:1px solid var(--border);border-radius:8px;box-shadow:var(--shadow-md);max-height:190px;overflow-y:auto">
                ${areaResults
                  .map(
                    (a) => `
                  <button type="button" data-area-id="${esc(a.id)}" style="width:100%;border:0;border-bottom:1px solid var(--hairline);background:#fff;text-align:left;padding:8px 12px;cursor:pointer">
                    <div style="font-size:12px;font-weight:500">${esc(a.name)}</div>
                    <div style="font-size:11px;color:var(--muted)">Kode Pos ${esc(a.postal_code)}</div>
                  </button>`,
                  )
                  .join('')}
              </div>
              <p style="margin:4px 0 0;font-size:11px;color:var(--muted-light)">
                ${areaMode === 'biteship' ? 'Pencarian wilayah Biteship aktif' : 'Pilih kecamatan atau isi kode pos tujuan'}
              </p>
            </div>

            <div>
              <label class="label">Kode Pos (5 digit)</label>
              <input id="co-postal" type="text" required maxlength="5" class="input tabular-nums" value="${esc(postalCode)}" placeholder="57165" />
            </div>
          </div>

          <div>
            <label class="label">Alamat Lengkap</label>
            <textarea id="co-address" rows="2" required class="textarea" placeholder="Nama jalan, nomor rumah/kos, RT/RW, patokan">${esc(address)}</textarea>
          </div>

          <button type="submit" class="btn btn-black" style="width:100%;padding:12px;font-size:14px">Simpan Alamat</button>
        </div>
      </form>
    </div>`;
}

function renderShippingModalHtml(totalWeightGrams) {
  return `
    <div id="co-ship-overlay" class="overlay">
      <div class="sheet" style="max-width:512px">
        <div class="sheet-header">
          <div>
            <h3 style="margin:0;font-size:16px">Pilih Opsi Pengiriman</h3>
            <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">Total berat ${totalWeightGrams}g · ${ratesMode === 'biteship' ? 'Tarif Biteship' : 'Estimasi Ongkir'}</p>
          </div>
          <button type="button" id="co-ship-close" class="btn-icon" aria-label="Tutup">${icon('x', 18)}</button>
        </div>
        <div class="sheet-body" style="display:flex;flex-direction:column;gap:8px">
          ${rates
            .map((rate) => {
              const sel = rate.id === selectedRateId;
              return `
                <button type="button" data-rate-id="${esc(rate.id)}" class="card-box" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;cursor:pointer;border-color:${sel ? 'var(--accent-teal)' : 'var(--border)'};background:${sel ? '#f2fbf9' : '#fff'};padding:14px">
                  <div style="min-width:0">
                    <div style="font-size:14px;font-weight:600">${esc(rate.courierName)} — ${esc(rate.serviceName)}</div>
                    <div style="font-size:12px;color:var(--muted);margin-top:2px">${esc(rate.description)} · Estimasi ${esc(rate.duration)}</div>
                  </div>
                  <div style="display:flex;align-items:center;gap:8px;flex-shrink:0">
                    <span class="tabular-nums" style="font-size:14px;font-weight:700;color:var(--accent-orange)">${rate.price === 0 ? 'Rp0' : formatCompactIdr(rate.price)}</span>
                    ${sel ? `<span style="color:var(--accent-teal)">${icon('check', 16)}</span>` : ''}
                  </div>
                </button>`;
            })
            .join('')}
        </div>
      </div>
    </div>`;
}

function renderPaymentModalHtml() {
  const options = [
    {
      id: 'qris',
      title: 'QRIS',
      desc: 'Scan QR dari GoPay, OVO, Dana, ShopeePay, atau m-Banking',
      iconName: 'qrCode',
    },
    {
      id: 'bank_transfer',
      title: 'Transfer Bank',
      desc: 'Transfer ke rekening resmi BCA atau Mandiri',
      iconName: 'creditCard',
    },
    {
      id: 'cod',
      title: 'COD (Bayar di Tempat)',
      desc: 'Bayar tunai saat paket diterima atau diambil di cabang',
      iconName: 'banknote',
    },
    ...(gatewayConfigured
      ? [
          {
            id: 'gateway',
            title: 'Payment Gateway',
            desc: 'Pembayaran otomatis terverifikasi (Midtrans)',
            iconName: 'check',
          },
        ]
      : []),
  ];

  return `
    <div id="co-pay-overlay" class="overlay">
      <div class="sheet" style="max-width:512px">
        <div class="sheet-header">
          <h3>Pilih Metode Pembayaran</h3>
          <button type="button" id="co-pay-close" class="btn-icon" aria-label="Tutup">${icon('x', 18)}</button>
        </div>
        <div class="sheet-body" style="display:flex;flex-direction:column;gap:8px">
          ${options
            .map((opt) => {
              const active = paymentMethod === opt.id;
              return `
                <button type="button" data-pay-id="${esc(opt.id)}" class="card-box" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;cursor:pointer;border-color:${active ? '#000' : 'var(--border)'};background:${active ? 'var(--bg-soft)' : '#fff'};padding:14px">
                  <div style="display:flex;align-items:flex-start;gap:12px;min-width:0">
                    <span style="margin-top:2px;flex-shrink:0">${icon(opt.iconName, 18)}</span>
                    <div>
                      <div style="font-size:14px;font-weight:600">${esc(opt.title)}</div>
                      <div style="font-size:12px;color:var(--muted);margin-top:2px">${esc(opt.desc)}</div>
                    </div>
                  </div>
                  ${active ? icon('check', 16) : ''}
                </button>`;
            })
            .join('')}
        </div>
      </div>
    </div>`;
}

let areaDebounce = null;

function bindModalEvents() {
  if (showAddressModal) {
    const ov = root.querySelector('#co-addr-overlay');
    ov.onclick = (e) => {
      if (e.target === ov) {
        showAddressModal = false;
        render();
      }
    };
    root.querySelector('#co-addr-close').onclick = () => {
      showAddressModal = false;
      render();
    };
    root.querySelector('#co-name').oninput = (e) => (customerName = e.target.value);
    root.querySelector('#co-wa').oninput = (e) => (customerWhatsapp = e.target.value);
    root.querySelector('#co-address').oninput = (e) => (address = e.target.value);
    root.querySelector('#co-postal').oninput = (e) => {
      postalCode = e.target.value.replace(/\D/g, '').slice(0, 5);
      e.target.value = postalCode;
    };

    const areaInput = root.querySelector('#co-area');
    const areaDropdown = root.querySelector('#co-area-dropdown');
    areaInput.oninput = (e) => {
      areaQuery = e.target.value;
      selectedArea = null;
      clearTimeout(areaDebounce);
      const q = areaQuery.trim();
      if (q.length < 2) {
        areaResults = [];
        areaDropdown.classList.add('hidden');
        return;
      }
      areaDebounce = window.setTimeout(async () => {
        const lower = q.toLowerCase();
        const localMatches = LOCAL_FALLBACK_AREAS.filter(
          (a) =>
            a.name.toLowerCase().includes(lower) ||
            String(a.postal_code).includes(lower),
        );
        try {
          const res = await fetch(getApiUrl(`/api/shipping/areas?q=${encodeURIComponent(q)}`));
          if (res.ok) {
            const data = await res.json();
            areaMode = data.mode || 'estimator';
            areaResults = data.areas || localMatches;
          } else {
            areaMode = 'estimator';
            areaResults = localMatches;
          }
        } catch {
          areaMode = 'estimator';
          areaResults = localMatches;
        }
        render();
        const reInput = root.querySelector('#co-area');
        if (reInput) {
          reInput.focus();
          reInput.setSelectionRange(reInput.value.length, reInput.value.length);
        }
      }, 260);
    };

    root.querySelectorAll('[data-area-id]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-area-id');
        const found = areaResults.find((a) => a.id === id);
        if (found) {
          selectedArea = found;
          areaQuery = found.name;
          if (found.postal_code) postalCode = String(found.postal_code);
          areaResults = [];
          render();
        }
      };
    });

    root.querySelector('#co-addr-form').onsubmit = (e) => {
      e.preventDefault();
      addressError = '';
      if (customerName.trim().length < 2) {
        addressError = 'Mohon isi nama lengkap penerima.';
        render();
        return;
      }
      if (customerWhatsapp.replace(/\D/g, '').length < 8) {
        addressError = 'Mohon isi nomor WhatsApp aktif yang valid.';
        render();
        return;
      }
      if (postalCode.replace(/\D/g, '').length !== 5) {
        addressError = 'Mohon pilih kecamatan atau isi 5 digit kode pos.';
        render();
        return;
      }
      if (address.trim().length < 5) {
        addressError = 'Mohon isi alamat lengkap pengiriman.';
        render();
        return;
      }
      persistAddress();
      showAddressModal = false;
      errorMsg = '';
      refreshShippingRates();
    };
  }

  if (showShippingModal) {
    const ov = root.querySelector('#co-ship-overlay');
    ov.onclick = (e) => {
      if (e.target === ov) {
        showShippingModal = false;
        render();
      }
    };
    root.querySelector('#co-ship-close').onclick = () => {
      showShippingModal = false;
      render();
    };
    root.querySelectorAll('[data-rate-id]').forEach((btn) => {
      btn.onclick = () => {
        selectedRateId = btn.getAttribute('data-rate-id') || selectedRateId;
        showShippingModal = false;
        render();
      };
    });
  }

  if (showPaymentModal) {
    const ov = root.querySelector('#co-pay-overlay');
    ov.onclick = (e) => {
      if (e.target === ov) {
        showPaymentModal = false;
        render();
      }
    };
    root.querySelector('#co-pay-close').onclick = () => {
      showPaymentModal = false;
      render();
    };
    root.querySelectorAll('[data-pay-id]').forEach((btn) => {
      btn.onclick = () => {
        paymentMethod = btn.getAttribute('data-pay-id') || 'qris';
        showPaymentModal = false;
        render();
      };
    });
  }
}

async function submitOrder({
  subtotal,
  shippingCost,
  totalDiscount,
  productVoucherDiscount,
  shippingDiscount,
  grandTotal,
  totalWeightGrams,
  selectedRate,
}) {
  errorMsg = '';
  const cleanName = customerName.trim();
  const cleanWa = customerWhatsapp.replace(/\s+/g, '').trim();
  const waDigits = cleanWa.replace(/\D/g, '');
  const cleanAddress = address.trim();
  const cleanPostal = postalCode.replace(/\D/g, '').slice(0, 5);
  const areaLabel = selectedArea?.name || areaQuery.trim() || 'Solo Raya';

  if (
    cleanName.length < 2 ||
    waDigits.length < 8 ||
    cleanPostal.length !== 5 ||
    cleanAddress.length < 5
  ) {
    addressError = 'Lengkapi data alamat & nomor WhatsApp terlebih dahulu.';
    showAddressModal = true;
    render();
    return;
  }
  if (!selectedRate) {
    errorMsg = 'Mohon pilih metode pengiriman.';
    render();
    return;
  }

  persistAddress();
  submitting = true;
  render();

  const orderCode = generateOrderCode();
  const whatsappLast4 = waDigits.slice(-4).padStart(4, '0');
  const recipientInitial =
    cleanName
      .split(/\s+/)
      .map((part, idx) => (idx === 0 ? part : `${(part[0] || '').toUpperCase()}.`))
      .join(' ')
      .slice(0, 60) || 'Pembeli';

  const paymentStatus = paymentMethod === 'cod' ? 'cod_pending' : 'unpaid';
  const combinedPromoCode = [
    productVoucherDiscount > 0 ? appliedPromo?.code : '',
    shippingDiscount > 0 ? appliedShippingPromo?.code : '',
  ]
    .filter(Boolean)
    .join(',')
    .slice(0, 40);

  try {
    const batch = writeBatch(db);
    const orderRef = doc(collection(db, 'orders'), orderCode);
    const trackingRef = doc(collection(db, 'orderTracking'), orderCode);

    batch.set(orderRef, {
      orderCode,
      customerName: cleanName.slice(0, 100),
      customerWhatsapp: cleanWa.slice(0, 24),
      address: cleanAddress.slice(0, 400),
      areaName: areaLabel.slice(0, 160),
      postalCode: cleanPostal,
      notes: notes.trim().slice(0, 300),
      items: items.map((item) => ({
        productId: item.productId,
        title: item.title,
        variantId: item.variantId,
        variantLabel: item.variantLabel,
        sku: item.sku || '',
        price: item.price,
        quantity: item.quantity,
        weightGrams: item.weightGrams,
        imageUrl: item.imageUrl,
      })),
      totalWeightGrams,
      subtotal,
      shippingCost,
      discount: totalDiscount,
      total: grandTotal,
      promoCode: combinedPromoCode,
      shippingCourier: selectedRate.courierName.slice(0, 80),
      shippingService: selectedRate.serviceName.slice(0, 100),
      paymentMethod,
      paymentStatus,
      status: 'pending_payment',
      trackingNumber: '',
      adminNote: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(trackingRef, {
      orderCode,
      whatsappLast4,
      recipientInitial,
      cityLabel: areaLabel.slice(0, 160),
      itemCount: items.reduce((sum, i) => sum + i.quantity, 0),
      subtotal,
      shippingCost,
      discount: totalDiscount,
      total: grandTotal,
      shippingCourier: selectedRate.courierName.slice(0, 80),
      shippingService: selectedRate.serviceName.slice(0, 100),
      paymentMethod,
      paymentStatus,
      status: 'pending_payment',
      trackingNumber: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    let gatewayRedirectUrl = null;
    let snapToken = null;
    let resolvedClientKey = midtransClientKey;
    let resolvedSnapUrl = midtransSnapScriptUrl;
    try {
      const payRes = await fetch(getApiUrl('/api/payments/create'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode,
          method: paymentMethod,
          amount: grandTotal,
          customerName: cleanName,
          customerWhatsapp: cleanWa,
        }),
      });
      if (payRes.ok) {
        const payData = await payRes.json();
        gatewayRedirectUrl = payData.redirectUrl || null;
        snapToken = payData.snapToken || null;
        if (payData.clientKey) resolvedClientKey = payData.clientKey;
        if (payData.snapScriptUrl) resolvedSnapUrl = payData.snapScriptUrl;
      }
    } catch {
      // Static GitHub Pages uses manual payment confirmation when Worker URL not set
    }

    let biteshipOrderId = null;
    let biteshipError = null;
    if (biteshipEnv === 'test' && selectedRate.type === 'courier') {
      try {
        const bRes = await fetch(getApiUrl('/api/shipping/orders'), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            orderCode,
            originContactName: storeSettings.storeName,
            originContactPhone: storeSettings.whatsappAdmin,
            originAddress: storeSettings.originLabel,
            originPostalCode: storeSettings.originPostalCode,
            destinationContactName: cleanName,
            destinationContactPhone: cleanWa,
            destinationAddress: `${cleanAddress}, ${areaLabel}`,
            destinationPostalCode: cleanPostal,
            destinationNote: notes.trim(),
            courierCompany: selectedRate.courierCode,
            courierType: selectedRate.serviceCode,
            courierName: selectedRate.courierName,
            serviceName: selectedRate.serviceName,
            codAmount: paymentMethod === 'cod' ? grandTotal : 0,
            items: items.map((it) => ({
              name: it.title,
              description: it.variantLabel,
              value: it.price,
              quantity: it.quantity,
              weight: it.weightGrams,
            })),
          }),
        });
        const bData = await bRes.json().catch(() => ({}));
        if (bRes.ok && bData.biteshipOrderId) {
          biteshipOrderId = bData.biteshipOrderId;
        } else {
          biteshipError = bData.error || 'Gagal mengirim test order ke Biteship.';
        }
      } catch {
        biteshipError = 'Gagal menghubungi API Biteship.';
      }
    }

    // Remove checked-out items and vouchers
    allCartItems = allCartItems.filter((item) => !item.selected);
    setStoredJson(CART_STORAGE_KEY, allCartItems);
    setStoredJson(VOUCHER_STORAGE_KEY, { appliedPromo: null, appliedShippingPromo: null });
    setStoredJson(LAST_ORDER_STORAGE_KEY, {
      orderCode,
      last4: whatsappLast4,
      gatewayRedirectUrl,
      biteshipOrderId,
      biteshipError,
    });

    if (paymentMethod === 'gateway' && snapToken && resolvedClientKey) {
      const opened = await openMidtransSnapPopup(snapToken, resolvedSnapUrl, resolvedClientKey);
      if (opened) return;
    }

    window.location.assign('../cek-pesanan/');
  } catch (err) {
    submitting = false;
    render();
    handleFirestoreError(err, OperationType.WRITE, `orders/${orderCode}`);
  }
}

function isAllowedSnapScriptUrl(url) {
  return (
    url === 'https://app.sandbox.midtrans.com/snap/snap.js' ||
    url === 'https://app.midtrans.com/snap/snap.js'
  );
}

function loadMidtransSnapScript(scriptUrl, clientKey) {
  return new Promise((resolve) => {
    if (window.snap && typeof window.snap.pay === 'function') {
      resolve(true);
      return;
    }
    const safeUrl = isAllowedSnapScriptUrl(scriptUrl)
      ? scriptUrl
      : 'https://app.sandbox.midtrans.com/snap/snap.js';
    const existing = document.getElementById('midtrans-snap-script');
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.snap)));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.id = 'midtrans-snap-script';
    script.src = safeUrl;
    script.setAttribute('data-client-key', clientKey);
    script.onload = () => resolve(Boolean(window.snap));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

async function openMidtransSnapPopup(snapToken, scriptUrl, clientKey) {
  const ready = await loadMidtransSnapScript(scriptUrl, clientKey);
  if (!ready || !window.snap || typeof window.snap.pay !== 'function') {
    return false;
  }
  const goTracking = () => window.location.assign('../cek-pesanan/');
  window.snap.pay(snapToken, {
    onSuccess: goTracking,
    onPending: goTracking,
    onError: goTracking,
    onClose: goTracking,
  });
  return true;
}

// Init
testConnection();
onSnapshot(
  doc(db, 'storeSettings', 'main'),
  (snap) => {
    if (snap.exists()) {
      storeSettings = { ...DEFAULT_STORE_SETTINGS, ...snap.data() };
      render();
    }
  },
  () => {},
);

fetch(getApiUrl('/api/health'))
  .then((r) => r.json())
  .then((d) => {
    gatewayConfigured = Boolean(d.paymentGatewayConfigured);
    if (d.biteshipEnv) biteshipEnv = d.biteshipEnv;
    if (d.midtransClientKey) midtransClientKey = String(d.midtransClientKey);
    if (isAllowedSnapScriptUrl(d.snapScriptUrl)) midtransSnapScriptUrl = d.snapScriptUrl;
    render();
  })
  .catch(() => {});

refreshShippingRates();
render();
