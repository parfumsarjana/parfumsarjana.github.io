import {
  ADDRESS_STORAGE_KEY,
  CART_STORAGE_KEY,
  DEFAULT_STORE_SETTINGS,
  LAST_ORDER_STORAGE_KEY,
  LOCAL_FALLBACK_AREAS,
  VOUCHER_STORAGE_KEY,
  buildFallbackRates,
  closeAllPopupsAndNavigate,
  esc,
  formatCompactIdr,
  getApiUrl,
  getStoredJson,
  icon,
  renderImg,
  setPopupLayerOpen,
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

const VA_BANKS = [
  { id: 'bca_va', dokuCode: 'VIRTUAL_ACCOUNT_BCA', label: 'BCA' },
  { id: 'echannel', dokuCode: 'VIRTUAL_ACCOUNT_BANK_MANDIRI', label: 'Mandiri' },
  { id: 'bni_va', dokuCode: 'VIRTUAL_ACCOUNT_BNI', label: 'BNI' },
  { id: 'bri_va', dokuCode: 'VIRTUAL_ACCOUNT_BRI', label: 'BRI' },
  { id: 'permata_va', dokuCode: 'VIRTUAL_ACCOUNT_BANK_PERMATA', label: 'Permata' },
  { id: 'cimb_va', dokuCode: 'VIRTUAL_ACCOUNT_BANK_CIMB', label: 'CIMB Niaga' },
  { id: 'other_va', dokuCode: 'VIRTUAL_ACCOUNT_DOKU', label: 'Bank Lain' },
];

const DIRECT_PAYMENT_CHANNELS = [
  {
    id: 'qris',
    title: 'QRIS',
    subtitle: 'GoPay, OVO, DANA, ShopeePay & semua M-Banking',
    iconName: 'qrCode',
    enabledPayments: ['other_qris', 'qris'],
    dokuMethods: ['QRIS'],
  },
  {
    id: 'ovo',
    title: 'OVO',
    subtitle: 'Bayar langsung lewat aplikasi OVO',
    iconName: 'creditCard',
    enabledPayments: ['other_qris', 'qris'],
    dokuMethods: ['EMONEY_OVO'],
    dokuOnly: true,
  },
  {
    id: 'dana',
    title: 'DANA',
    subtitle: 'Bayar langsung dengan saldo DANA',
    iconName: 'creditCard',
    enabledPayments: ['other_qris', 'qris'],
    dokuMethods: ['EMONEY_DANA'],
    dokuOnly: true,
  },
  {
    id: 'shopeepay',
    title: 'ShopeePay',
    subtitle: 'Bayar langsung dengan saldo ShopeePay',
    iconName: 'creditCard',
    enabledPayments: ['shopeepay'],
    dokuMethods: ['EMONEY_SHOPEE_PAY'],
  },
  {
    id: 'gopay',
    title: 'GoPay',
    subtitle: 'Bayar langsung lewat aplikasi GoPay / Gojek',
    iconName: 'creditCard',
    enabledPayments: ['gopay'],
    dokuMethods: ['EMONEY_GOPAY'],
  },
  {
    id: 'va',
    title: 'Virtual Account Bank',
    subtitle: 'Transfer VA otomatis tanpa perlu upload bukti',
    iconName: 'banknote',
    enabledPayments: ['bca_va'],
    dokuMethods: ['VIRTUAL_ACCOUNT_BCA'],
  },
  {
    id: 'card',
    title: 'Kartu Kredit / Debit',
    subtitle: 'Visa, Mastercard, JCB, Amex',
    iconName: 'creditCard',
    enabledPayments: ['credit_card'],
    dokuMethods: ['CREDIT_CARD'],
  },
  {
    id: 'retail',
    title: 'Alfamart / Indomaret',
    subtitle: 'Bayar tunai di gerai minimarket terdekat',
    iconName: 'banknote',
    enabledPayments: ['alfamart', 'indomaret'],
    dokuMethods: ['ONLINE_TO_OFFLINE_ALFA', 'ONLINE_TO_OFFLINE_INDOMARET'],
  },
];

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
let selectedProvince = savedAddress?.selectedProvince || savedAddress?.selectedArea?.province || '';
let selectedCity = savedAddress?.selectedCity || savedAddress?.selectedArea?.city || '';
let selectedDistrict = savedAddress?.selectedDistrict || savedAddress?.selectedArea?.district || '';
let areaQuery = savedAddress?.areaQuery || '';
let selectedArea = savedAddress?.selectedArea || null;
let postalCode = savedAddress?.postalCode || '';
let address = savedAddress?.address || '';
let notes = '';

let provincesCache = [];
const regenciesCache = new Map();
const districtsCache = new Map();

let areaResults = [];
let areaSearching = false;
let areaHasSearched = false;
let rates = orderRatesWithPickupLast(buildFallbackRates(postalCode, 250));
let ratesMode = 'estimator';
let biteshipEnv = 'none';
let gatewayConfigured = false;
let paymentProvider = 'doku';
let dokuScriptUrl = 'https://sandbox.doku.com/jokul-checkout-js/v1/jokul-checkout-1.0.0.js';
let midtransClientKey = '';
let midtransSnapScriptUrl = 'https://app.sandbox.midtrans.com/snap/snap.js';
let pendingDokuCheckout = null;
let loadingRates = false;
let selectedRateId = '';
let userPickedPickup = false;
let lastRatePostal = '';
const paymentMethod = 'gateway';
let selectedPaymentChannel = 'qris';
let selectedVaBank = 'bca_va';

function getVisiblePaymentChannels() {
  return DIRECT_PAYMENT_CHANNELS.filter((ch) =>
    paymentProvider === 'midtrans' ? !ch.dokuOnly : true,
  );
}

function getSelectedEnabledPayments() {
  if (selectedPaymentChannel === 'va') {
    return [selectedVaBank || 'bca_va'];
  }
  const ch = DIRECT_PAYMENT_CHANNELS.find((c) => c.id === selectedPaymentChannel);
  return ch ? ch.enabledPayments : ['other_qris', 'qris'];
}

function getSelectedDokuMethods() {
  if (selectedPaymentChannel === 'va') {
    const bank = VA_BANKS.find((b) => b.id === selectedVaBank);
    return [bank?.dokuCode || 'VIRTUAL_ACCOUNT_BCA'];
  }
  const ch = DIRECT_PAYMENT_CHANNELS.find((c) => c.id === selectedPaymentChannel);
  return ch ? ch.dokuMethods : ['QRIS'];
}

let showAddressModal = false;
let showShippingModal = false;
let addressError = '';
let errorMsg = '';
let submitting = false;

function orderRatesWithPickupLast(list) {
  const arr = Array.isArray(list) ? list : [];
  const couriers = arr.filter((r) => r && r.type !== 'pickup');
  const pickups = arr.filter((r) => r && r.type === 'pickup');
  return [...couriers, ...pickups];
}

const root = document.getElementById('checkout-root');

function formatVariantLabel(label) {
  return String(label || '').replace(/\s*\/\s*/g, ', ');
}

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
    selectedProvince,
    selectedCity,
    selectedDistrict,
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

function pickActiveRateId(nextRates, cleanPostal, preferCourier) {
  if (!Array.isArray(nextRates) || nextRates.length === 0) return 'pickup_ums';
  const hasValidPostal = /^\d{5}$/.test(cleanPostal);
  if (!hasValidPostal) {
    return nextRates.some((r) => r.id === selectedRateId) ? selectedRateId : nextRates[0].id;
  }
  const firstCourier = nextRates.find((r) => r.type !== 'pickup');
  const current = nextRates.find((r) => r.id === selectedRateId);
  const postalChanged = cleanPostal !== lastRatePostal;
  if (
    preferCourier ||
    !current ||
    (postalChanged && !userPickedPickup) ||
    (current.type === 'pickup' && !userPickedPickup && Boolean(firstCourier))
  ) {
    if (firstCourier) return firstCourier.id;
  }
  return current ? current.id : nextRates[0].id;
}

async function refreshShippingRates(preferCourier = false) {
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
      rates = orderRatesWithPickupLast(data.rates || []);
      ratesMode = data.mode || 'estimator';
      selectedRateId = pickActiveRateId(rates, cleanPostal, preferCourier);
      lastRatePostal = cleanPostal;
      loadingRates = false;
      render();
      return;
    }
  } catch {
    // Fallback
  }

  rates = orderRatesWithPickupLast(buildFallbackRates(cleanPostal, weightGrams));
  ratesMode = 'estimator';
  selectedRateId = pickActiveRateId(rates, cleanPostal, preferCourier);
  lastRatePostal = cleanPostal;
  loadingRates = false;
  render();
}

function render() {
  if (pendingDokuCheckout) {
    root.innerHTML = `
      <div class="card-box" style="margin:24px 14px;text-align:center;padding:34px 20px;display:flex;flex-direction:column;align-items:center;gap:12px">
        <div style="width:48px;height:48px;border-radius:999px;background:#000000;color:#ffffff;display:inline-flex;align-items:center;justify-content:center">
          ${icon('creditCard', 22)}
        </div>
        <div style="font-size:16px;font-weight:700;color:var(--ink)">Selesaikan Pembayaran DOKU</div>
        <p style="margin:0;font-size:13px;color:var(--muted);max-width:360px">
          Kode Pesanan <strong class="tabular-nums" style="color:var(--ink)">${esc(pendingDokuCheckout.orderCode)}</strong> · Total
          <strong class="tabular-nums" style="color:var(--accent-orange)">${formatCompactIdr(pendingDokuCheckout.amount)}</strong>
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:10px;justify-content:center;margin-top:8px">
          <button type="button" id="co-doku-reopen" class="btn btn-black" style="padding:11px 20px;font-size:13px">Buka Pembayaran DOKU</button>
          <a href="../cek-pesanan/" class="btn btn-outline" style="padding:11px 18px;font-size:13px">Cek Status Pesanan</a>
        </div>
      </div>`;
    const reopenBtn = root.querySelector('#co-doku-reopen');
    if (reopenBtn) {
      reopenBtn.onclick = async () => {
        const opened = await openDokuCheckoutPopup(
          pendingDokuCheckout.paymentUrl,
          pendingDokuCheckout.scriptUrl,
        );
        if (!opened && isAllowedDokuPaymentUrl(pendingDokuCheckout.paymentUrl)) {
          window.location.assign(pendingDokuCheckout.paymentUrl);
        }
      };
    }
    return;
  }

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
  let vouchersPruned = false;
  if (appliedPromo && (subtotal <= 0 || subtotal < (Number(appliedPromo.minSpend) || 0))) {
    appliedPromo = null;
    vouchersPruned = true;
  }
  if (
    appliedShippingPromo &&
    (subtotal <= 0 || subtotal < (Number(appliedShippingPromo.minSpend) || 0))
  ) {
    appliedShippingPromo = null;
    vouchersPruned = true;
  }
  if (vouchersPruned) {
    setStoredJson(VOUCHER_STORAGE_KEY, { appliedPromo, appliedShippingPromo });
  }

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
  if (
    appliedPromo &&
    appliedPromo.type !== 'shipping' &&
    subtotal >= (Number(appliedPromo.minSpend) || 0)
  ) {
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
    subtotal >= (Number(appliedShippingPromo.minSpend) || 0) &&
    shippingCost > 0
  ) {
    shippingDiscount = Math.min(shippingCost, Math.max(0, Math.round(appliedShippingPromo.value)));
  }
  const hasEligibleShipVoucher = Boolean(
    appliedShippingPromo &&
      appliedShippingPromo.type === 'shipping' &&
      subtotal >= (Number(appliedShippingPromo.minSpend) || 0),
  );

  const finalShippingCost = Math.max(0, shippingCost - shippingDiscount);
  const totalDiscount = productVoucherDiscount + shippingDiscount;
  const grandTotal = Math.max(0, subtotal + shippingCost - totalDiscount);
  const totalSavings = productSavings + totalDiscount;

  const hasValidAddress =
    customerName.trim().length >= 2 &&
    customerWhatsapp.replace(/\D/g, '').length >= 8 &&
    postalCode.replace(/\D/g, '').length === 5 &&
    address.trim().length >= 5;

  const displayRegionText =
    selectedArea?.name ||
    [selectedDistrict, selectedCity, selectedProvince].filter(Boolean).join(', ') ||
    areaQuery ||
    'Solo Raya';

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
              <p style="margin:4px 0 0;font-size:13px;color:#262626">${esc(address)}</p>
              <p style="margin:2px 0 0;font-size:11px;color:var(--muted);text-transform:uppercase">${esc(displayRegionText)}, ID ${esc(postalCode)}</p>
            </div>` : `
            <div>
              <p style="margin:0;font-size:14px;font-weight:600;color:var(--accent-orange)">Isi Alamat Pengiriman</p>
              <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">Pilih provinsi, kabupaten/kota, kecamatan, kode pos &amp; alamat lengkap</p>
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
                    <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">${esc(formatVariantLabel(item.variantLabel))}</p>
                    <div style="margin-top:8px;display:flex;align-items:center;justify-content:space-between;gap:8px">
                      <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
                        <span class="tabular-nums" style="color:var(--accent-orange);font-size:14px;font-weight:600">${formatCompactIdr(item.price)}</span>
                        ${hasDisc ? `<span class="price-strike tabular-nums" style="font-size:12px">${formatCompactIdr(item.originalPrice)}</span>` : ''}
                      </div>
                      <span class="tabular-nums" style="font-size:12px;color:#525252">x${item.quantity}</span>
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
          ${hasEligibleShipVoucher ? `<span class="tabular-nums" style="border:1px solid var(--accent-teal);color:var(--accent-teal-dark);font-size:11px;font-weight:500;padding:2px 6px;border-radius:3px">Gratis Ongkir ${shippingDiscount > 0 ? `-${formatCompactIdr(shippingDiscount)}` : `s.d. ${formatCompactIdr(appliedShippingPromo.value)}`}</span>` : ''}
          ${!(appliedPromo && productVoucherDiscount > 0) && !hasEligibleShipVoucher ? '<span style="font-size:12px;color:var(--muted-light)">Pilih/masukkan kode</span>' : ''}
          ${icon('chevronRight', 16)}
        </span>
      </button>

      <section class="checkout-card" style="display:flex;flex-direction:column;gap:12px">
        <div>
          <h2 style="margin:0;font-size:14px;font-weight:600">Metode Pembayaran</h2>
          <p style="margin:2px 0 0;font-size:11px;color:var(--muted)">Pilih langsung kanal pembayaran — langsung menuju pembayaran tanpa menu tambahan</p>
        </div>
        <div class="pay-channel-list" role="radiogroup" aria-label="Pilih metode pembayaran">
          ${getVisiblePaymentChannels()
            .map((ch) => {
              const active = selectedPaymentChannel === ch.id;
              const bankName =
                ch.id === 'va'
                  ? VA_BANKS.find((b) => b.id === selectedVaBank)?.label || 'BCA'
                  : '';
              return `
                <div style="display:flex;flex-direction:column;gap:6px">
                  <button type="button" role="radio" aria-checked="${active ? 'true' : 'false'}" data-pay-channel="${esc(ch.id)}" class="pay-channel-btn ${active ? 'active' : ''}">
                    <div style="display:flex;align-items:center;gap:10px;min-width:0">
                      <span style="width:32px;height:32px;border-radius:8px;background:${active ? '#000000' : '#f4f4f5'};color:${active ? '#ffffff' : '#334155'};display:inline-flex;align-items:center;justify-content:center;flex-shrink:0">
                        ${icon(ch.iconName, 16)}
                      </span>
                      <div style="min-width:0">
                        <div style="font-size:13px;font-weight:600;color:var(--ink)">${esc(ch.title)}${ch.id === 'va' && active ? ` (${esc(bankName)})` : ''}</div>
                        <div style="font-size:11px;color:var(--muted);margin-top:1px">${esc(ch.subtitle)}</div>
                      </div>
                    </div>
                    <span class="pay-channel-radio">${active ? icon('check', 11) : ''}</span>
                  </button>
                  ${ch.id === 'va' && active ? `
                    <div class="va-bank-grid">
                      ${VA_BANKS.map((bank) => {
                        const bankSel = selectedVaBank === bank.id;
                        return `<button type="button" data-va-bank="${esc(bank.id)}" class="va-bank-chip ${bankSel ? 'active' : ''}">${esc(bank.label)}</button>`;
                      }).join('')}
                    </div>` : ''}
                </div>`;
            })
            .join('')}
        </div>
      </section>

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
  root.querySelectorAll('[data-pay-channel]').forEach((btn) => {
    btn.onclick = () => {
      selectedPaymentChannel = btn.getAttribute('data-pay-channel') || 'qris';
      render();
    };
  });
  root.querySelectorAll('[data-va-bank]').forEach((btn) => {
    btn.onclick = () => {
      selectedPaymentChannel = 'va';
      selectedVaBank = btn.getAttribute('data-va-bank') || 'bca_va';
      render();
    };
  });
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
      <form id="co-addr-form" class="sheet" style="max-width:540px">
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

          <div id="co-area-wrap" style="position:relative">
            <label class="label">Cari Wilayah / Kecamatan / Kode Pos</label>
            <input id="co-area" type="text" class="input" value="${esc(areaQuery)}" placeholder="Ketik kecamatan / kabupaten / kode pos (mis. Kartasura)" autocomplete="off" />
            <div id="co-area-dropdown" class="${areaResults.length > 0 || areaSearching ? '' : 'hidden'}" style="position:absolute;left:0;right:0;top:100%;z-index:25;margin-top:4px;background:#fff;border:1px solid var(--border);border-radius:8px;box-shadow:var(--shadow-md);max-height:210px;overflow-y:auto"></div>
            <p id="co-area-hint" style="margin:4px 0 0;font-size:11px;color:var(--muted)">
              Ketik nama kecamatan/kode pos atau pilih Provinsi, Kabupaten/Kota, dan Kecamatan di bawah ini
            </p>
          </div>

          <div class="grid-2" style="gap:12px">
            <div>
              <label class="label">Provinsi</label>
              <select id="co-province" class="select">
                <option value="">${selectedProvince ? esc(selectedProvince) : 'Memuat provinsi...'}</option>
              </select>
            </div>
            <div>
              <label class="label">Kabupaten / Kota</label>
              <select id="co-city" class="select">
                <option value="">${selectedCity ? esc(selectedCity) : 'Pilih provinsi dulu'}</option>
              </select>
            </div>
          </div>

          <div class="grid-2" style="gap:12px">
            <div>
              <label class="label">Kecamatan</label>
              <select id="co-district" class="select">
                <option value="">${selectedDistrict ? esc(selectedDistrict) : 'Pilih kabupaten/kota dulu'}</option>
              </select>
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
            <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">Total berat ${totalWeightGrams}g · ${ratesMode === 'biteship' ? 'Tarif Ekspedisi Resmi' : 'Estimasi Ongkir'}</p>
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



let areaDebounce = null;
const WILAYAH_API = 'https://www.emsifa.com/api-wilayah-indonesia/api';

function normalizeRegionName(name) {
  return String(name || '')
    .toLowerCase()
    .replace(/^(provinsi|kab\.?|kabupaten|kota|kec\.?|kecamatan)\s+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

async function fetchJsonSafe(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error('HTTP ' + res.status);
  return res.json();
}

async function loadProvinces() {
  if (provincesCache.length > 0) return provincesCache;
  try {
    provincesCache = await fetchJsonSafe(`${WILAYAH_API}/provinces.json`);
  } catch {
    provincesCache = [];
  }
  return provincesCache;
}

async function loadRegencies(provinceId) {
  if (!provinceId) return [];
  if (regenciesCache.has(provinceId)) return regenciesCache.get(provinceId);
  try {
    const list = await fetchJsonSafe(`${WILAYAH_API}/regencies/${encodeURIComponent(provinceId)}.json`);
    regenciesCache.set(provinceId, list);
    return list;
  } catch {
    return [];
  }
}

async function loadDistricts(regencyId) {
  if (!regencyId) return [];
  if (districtsCache.has(regencyId)) return districtsCache.get(regencyId);
  try {
    const list = await fetchJsonSafe(`${WILAYAH_API}/districts/${encodeURIComponent(regencyId)}.json`);
    districtsCache.set(regencyId, list);
    return list;
  } catch {
    return [];
  }
}

async function searchAreasRemote(q) {
  const lower = String(q || '').trim().toLowerCase();
  const localMatches = LOCAL_FALLBACK_AREAS.filter(
    (a) =>
      a.name.toLowerCase().includes(lower) ||
      String(a.postal_code).includes(lower) ||
      (a.city || '').toLowerCase().includes(lower) ||
      (a.district || '').toLowerCase().includes(lower),
  );
  try {
    const res = await fetch(getApiUrl(`/api/shipping/areas?q=${encodeURIComponent(q)}`));
    if (res.ok) {
      const data = await res.json();
      const remoteAreas = Array.isArray(data.areas) ? data.areas : [];
      return { areas: remoteAreas.length > 0 ? remoteAreas : localMatches };
    }
  } catch {
    // Fallback
  }
  return { areas: localMatches };
}

function renderAreaDropdownInPlace() {
  const dd = root.querySelector('#co-area-dropdown');
  if (!dd) {
    setPopupLayerOpen('co-area-dd', false);
    return;
  }
  const syncDropdownBackLayer = (visible) => {
    setPopupLayerOpen('co-area-dd', visible, () => {
      areaSearching = false;
      areaHasSearched = false;
      areaResults = [];
      renderAreaDropdownInPlace();
    });
  };
  if (areaSearching) {
    dd.innerHTML = '<div style="padding:10px 12px;font-size:12px;color:var(--muted)">Mencari wilayah...</div>';
    dd.classList.remove('hidden');
    syncDropdownBackLayer(true);
    return;
  }
  if (!areaResults || areaResults.length === 0) {
    if (areaHasSearched && areaQuery.trim().length >= 2 && !selectedArea) {
      dd.innerHTML = '<div style="padding:10px 12px;font-size:12px;color:var(--muted)">Wilayah tidak ditemukan. Pilih Provinsi/Kabupaten/Kecamatan di bawah ini.</div>';
      dd.classList.remove('hidden');
      syncDropdownBackLayer(true);
      return;
    }
    dd.innerHTML = '';
    dd.classList.add('hidden');
    syncDropdownBackLayer(false);
    return;
  }
  dd.innerHTML = areaResults
    .map(
      (a) => `
    <button type="button" data-area-id="${esc(a.id)}" style="width:100%;border:0;border-bottom:1px solid var(--hairline);background:#fff;text-align:left;padding:9px 12px;cursor:pointer">
      <div style="font-size:12px;font-weight:600;color:var(--ink)">${esc(a.name)}</div>
      <div style="font-size:11px;color:var(--muted);margin-top:2px">
        ${[a.district, a.city, a.province].filter(Boolean).map(esc).join(' · ')}${a.postal_code ? ` · Kode Pos ${esc(a.postal_code)}` : ''}
      </div>
    </button>`,
    )
    .join('');
  dd.classList.remove('hidden');
  syncDropdownBackLayer(true);

  dd.querySelectorAll('[data-area-id]').forEach((btn) => {
    btn.onmousedown = (e) => {
      e.preventDefault();
    };
    btn.onclick = () => {
      const id = btn.getAttribute('data-area-id');
      const found = areaResults.find((a) => a.id === id);
      if (!found) return;
      selectedArea = found;
      areaQuery = found.name;
      if (found.province) selectedProvince = found.province;
      if (found.city) selectedCity = found.city;
      if (found.district) selectedDistrict = found.district;
      if (found.postal_code) postalCode = String(found.postal_code);
      areaResults = [];
      areaHasSearched = false;

      const areaEl = root.querySelector('#co-area');
      const postalEl = root.querySelector('#co-postal');
      if (areaEl) areaEl.value = areaQuery;
      if (postalEl && found.postal_code) postalEl.value = postalCode;
      renderAreaDropdownInPlace();
      syncRegionSelects();
    };
  });
}

async function syncRegionSelects() {
  const provSel = root.querySelector('#co-province');
  const citySel = root.querySelector('#co-city');
  const distSel = root.querySelector('#co-district');
  if (!provSel || !citySel || !distSel) return;

  const provinces = await loadProvinces();
  if (!root.querySelector('#co-province')) return;
  if (provinces.length === 0) {
    provSel.innerHTML = `<option value="${esc(selectedProvince)}">${esc(selectedProvince || 'Ketik wilayah di atas')}</option>`;
    citySel.innerHTML = `<option value="${esc(selectedCity)}">${esc(selectedCity || 'Ketik wilayah di atas')}</option>`;
    distSel.innerHTML = `<option value="${esc(selectedDistrict)}">${esc(selectedDistrict || 'Ketik wilayah di atas')}</option>`;
    return;
  }

  const normProv = normalizeRegionName(selectedProvince);
  const matchedProv =
    provinces.find((p) => normalizeRegionName(p.name) === normProv) ||
    provinces.find((p) => normProv && normalizeRegionName(p.name).includes(normProv));

  provSel.innerHTML = [
    '<option value="">Pilih Provinsi</option>',
    ...provinces.map(
      (p) =>
        `<option value="${esc(p.id)}" data-name="${esc(p.name)}" ${matchedProv?.id === p.id ? 'selected' : ''}>${esc(p.name)}</option>`,
    ),
  ].join('');

  if (!matchedProv) {
    citySel.innerHTML = `<option value="">${selectedCity ? esc(selectedCity) : 'Pilih provinsi dulu'}</option>`;
    distSel.innerHTML = `<option value="">${selectedDistrict ? esc(selectedDistrict) : 'Pilih kabupaten/kota dulu'}</option>`;
    return;
  }

  selectedProvince = matchedProv.name;
  const regencies = await loadRegencies(matchedProv.id);
  if (!root.querySelector('#co-city')) return;

  const normCity = normalizeRegionName(selectedCity);
  const matchedCity =
    regencies.find((c) => normalizeRegionName(c.name) === normCity) ||
    regencies.find((c) => normCity && normalizeRegionName(c.name).includes(normCity));

  citySel.innerHTML = [
    '<option value="">Pilih Kabupaten / Kota</option>',
    ...regencies.map(
      (c) =>
        `<option value="${esc(c.id)}" data-name="${esc(c.name)}" ${matchedCity?.id === c.id ? 'selected' : ''}>${esc(c.name)}</option>`,
    ),
  ].join('');

  if (!matchedCity) {
    distSel.innerHTML = `<option value="">${selectedDistrict ? esc(selectedDistrict) : 'Pilih kabupaten/kota dulu'}</option>`;
    return;
  }

  selectedCity = matchedCity.name;
  const districts = await loadDistricts(matchedCity.id);
  if (!root.querySelector('#co-district')) return;

  const normDist = normalizeRegionName(selectedDistrict);
  const matchedDist =
    districts.find((d) => normalizeRegionName(d.name) === normDist) ||
    districts.find((d) => normDist && normalizeRegionName(d.name).includes(normDist));

  distSel.innerHTML = [
    '<option value="">Pilih Kecamatan</option>',
    ...districts.map(
      (d) =>
        `<option value="${esc(d.id)}" data-name="${esc(d.name)}" ${matchedDist?.id === d.id ? 'selected' : ''}>${esc(d.name)}</option>`,
    ),
  ].join('');
}

function bindModalEvents() {
  setPopupLayerOpen('co-addr', showAddressModal, () => {
    showAddressModal = false;
    areaSearching = false;
    areaHasSearched = false;
    areaResults = [];
    setPopupLayerOpen('co-area-dd', false);
    render();
  });
  setPopupLayerOpen('co-ship', showShippingModal, () => {
    showShippingModal = false;
    render();
  });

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
    const areaWrap = root.querySelector('#co-area-wrap');
    renderAreaDropdownInPlace();
    syncRegionSelects();

    ov.addEventListener('click', (e) => {
      if (areaWrap && !areaWrap.contains(e.target)) {
        const dd = root.querySelector('#co-area-dropdown');
        if (dd) dd.classList.add('hidden');
        setPopupLayerOpen('co-area-dd', false);
      }
    });

    areaInput.onfocus = () => {
      if (areaResults.length > 0) {
        renderAreaDropdownInPlace();
      }
    };

    areaInput.oninput = (e) => {
      areaQuery = e.target.value;
      selectedArea = null;
      clearTimeout(areaDebounce);
      const q = areaQuery.trim();
      if (q.length < 2) {
        areaSearching = false;
        areaHasSearched = false;
        areaResults = [];
        renderAreaDropdownInPlace();
        return;
      }
      areaSearching = true;
      areaHasSearched = false;
      renderAreaDropdownInPlace();
      areaDebounce = window.setTimeout(async () => {
        const result = await searchAreasRemote(q);
        areaSearching = false;
        areaHasSearched = true;
        areaResults = result.areas || [];
        renderAreaDropdownInPlace();
      }, 220);
    };

    const provSel = root.querySelector('#co-province');
    const citySel = root.querySelector('#co-city');
    const distSel = root.querySelector('#co-district');

    provSel.onchange = async () => {
      const opt = provSel.options[provSel.selectedIndex];
      selectedProvince = opt?.getAttribute('data-name') || '';
      selectedCity = '';
      selectedDistrict = '';
      selectedArea = null;
      await syncRegionSelects();
    };

    citySel.onchange = async () => {
      const opt = citySel.options[citySel.selectedIndex];
      selectedCity = opt?.getAttribute('data-name') || '';
      selectedDistrict = '';
      selectedArea = null;
      await syncRegionSelects();
    };

    distSel.onchange = async () => {
      const opt = distSel.options[distSel.selectedIndex];
      selectedDistrict = opt?.getAttribute('data-name') || '';
      if (!selectedDistrict) return;
      const cleanCity = selectedCity.replace(/^(KAB\.|KABUPATEN|KOTA)\s+/i, '').trim();
      const queryLabel = [selectedDistrict, cleanCity, selectedProvince].filter(Boolean).join(', ');
      areaQuery = queryLabel;
      const areaEl = root.querySelector('#co-area');
      if (areaEl) areaEl.value = queryLabel;

      const lookup = await searchAreasRemote(`${selectedDistrict} ${cleanCity}`.trim());
      const normDist = normalizeRegionName(selectedDistrict);
      const match =
        (lookup.areas || []).find((a) => normalizeRegionName(a.district) === normDist) ||
        (lookup.areas || [])[0] ||
        null;
      if (match) {
        selectedArea = match;
        if (match.name) {
          areaQuery = match.name;
          if (areaEl) areaEl.value = match.name;
        }
        if (match.postal_code) {
          postalCode = String(match.postal_code);
          const postalEl = root.querySelector('#co-postal');
          if (postalEl) postalEl.value = postalCode;
        }
      }
    };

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
      if (!areaQuery.trim() && (selectedDistrict || selectedCity || selectedProvince)) {
        areaQuery = [selectedDistrict, selectedCity, selectedProvince].filter(Boolean).join(', ');
      }
      persistAddress();
      userPickedPickup = false;
      showAddressModal = false;
      errorMsg = '';
      refreshShippingRates(true);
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
        const nextId = btn.getAttribute('data-rate-id') || selectedRateId;
        const picked = rates.find((r) => r.id === nextId);
        selectedRateId = nextId;
        userPickedPickup = picked?.type === 'pickup';
        showShippingModal = false;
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
    let gatewayProvider = paymentProvider;
    let dokuPaymentUrl = null;
    let resolvedDokuScriptUrl = dokuScriptUrl;
    let snapToken = null;
    let resolvedClientKey = midtransClientKey;
    let resolvedSnapUrl = midtransSnapScriptUrl;
    let gatewayError = null;
    try {
      const callbackUrl = new URL(
        `../cek-pesanan/?code=${encodeURIComponent(orderCode)}&last4=${encodeURIComponent(whatsappLast4)}`,
        window.location.href,
      ).toString();
      const payRes = await fetch(getApiUrl('/api/payments/create'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode,
          method: paymentMethod,
          amount: grandTotal,
          customerName: cleanName,
          customerWhatsapp: cleanWa,
          enabledPayments: getSelectedEnabledPayments(),
          dokuMethodTypes: getSelectedDokuMethods(),
          callbackUrl,
        }),
      });
      const payData = await payRes.json().catch(() => ({}));
      if (payRes.ok) {
        if (payData.provider) gatewayProvider = String(payData.provider);
        gatewayRedirectUrl = payData.redirectUrl || payData.paymentUrl || null;
        if (isAllowedDokuPaymentUrl(payData.paymentUrl)) {
          dokuPaymentUrl = payData.paymentUrl;
        }
        if (isAllowedDokuScriptUrl(payData.dokuScriptUrl)) {
          resolvedDokuScriptUrl = payData.dokuScriptUrl;
        }
        snapToken = payData.snapToken || null;
        if (payData.clientKey) resolvedClientKey = payData.clientKey;
        if (payData.snapScriptUrl) resolvedSnapUrl = payData.snapScriptUrl;
      } else {
        gatewayError = payData.error || 'Gagal membuat transaksi pembayaran.';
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
    items = [];
    setStoredJson(CART_STORAGE_KEY, allCartItems);
    setStoredJson(VOUCHER_STORAGE_KEY, { appliedPromo: null, appliedShippingPromo: null });
    setStoredJson(LAST_ORDER_STORAGE_KEY, {
      orderCode,
      last4: whatsappLast4,
      gatewayRedirectUrl,
      gatewayError,
      biteshipOrderId,
      biteshipError,
    });

    if (paymentMethod === 'gateway' && gatewayProvider === 'doku' && dokuPaymentUrl) {
      pendingDokuCheckout = {
        orderCode,
        amount: grandTotal,
        paymentUrl: dokuPaymentUrl,
        scriptUrl: resolvedDokuScriptUrl,
      };
      submitting = false;
      render();
      const opened = await openDokuCheckoutPopup(dokuPaymentUrl, resolvedDokuScriptUrl);
      if (!opened) {
        window.location.assign(dokuPaymentUrl);
      }
      return;
    }

    if (paymentMethod === 'gateway' && snapToken && resolvedClientKey) {
      const opened = await openMidtransSnapPopup(snapToken, resolvedSnapUrl, resolvedClientKey);
      if (opened) return;
    }

    closeAllPopupsAndNavigate('../cek-pesanan/');
  } catch (err) {
    submitting = false;
    render();
    handleFirestoreError(err, OperationType.WRITE, `orders/${orderCode}`);
  }
}

function isAllowedDokuPaymentUrl(url) {
  if (typeof url !== 'string') return false;
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'doku.com' || parsed.hostname.endsWith('.doku.com'))
    );
  } catch {
    return false;
  }
}

function isAllowedDokuScriptUrl(url) {
  return (
    url === 'https://sandbox.doku.com/jokul-checkout-js/v1/jokul-checkout-1.0.0.js' ||
    url === 'https://jokul.doku.com/jokul-checkout-js/v1/jokul-checkout-1.0.0.js'
  );
}

function loadDokuCheckoutScript(scriptUrl) {
  return new Promise((resolve) => {
    if (typeof window.loadJokulCheckout === 'function') {
      resolve(true);
      return;
    }
    const safeUrl = isAllowedDokuScriptUrl(scriptUrl)
      ? scriptUrl
      : 'https://sandbox.doku.com/jokul-checkout-js/v1/jokul-checkout-1.0.0.js';
    const existing = document.getElementById('doku-checkout-script');
    if (existing) {
      existing.addEventListener('load', () =>
        resolve(typeof window.loadJokulCheckout === 'function'),
      );
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const script = document.createElement('script');
    script.id = 'doku-checkout-script';
    script.src = safeUrl;
    script.onload = () => resolve(typeof window.loadJokulCheckout === 'function');
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

async function openDokuCheckoutPopup(paymentUrl, scriptUrl) {
  if (!isAllowedDokuPaymentUrl(paymentUrl)) return false;
  const ready = await loadDokuCheckoutScript(scriptUrl);
  if (!ready || typeof window.loadJokulCheckout !== 'function') {
    return false;
  }
  try {
    window.loadJokulCheckout(paymentUrl);
    return true;
  } catch {
    return false;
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
  const goTracking = () => closeAllPopupsAndNavigate('../cek-pesanan/');
  try {
    window.snap.pay(snapToken, {
      onSuccess: goTracking,
      onPending: goTracking,
      onError: goTracking,
      onClose: goTracking,
    });
    return true;
  } catch {
    return false;
  }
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
    if (d.paymentProvider === 'doku' || d.paymentProvider === 'midtrans') {
      paymentProvider = d.paymentProvider;
      if (paymentProvider === 'midtrans' && (selectedPaymentChannel === 'ovo' || selectedPaymentChannel === 'dana')) {
        selectedPaymentChannel = 'qris';
      }
    }
    if (isAllowedDokuScriptUrl(d.dokuScriptUrl)) dokuScriptUrl = d.dokuScriptUrl;
    if (d.biteshipEnv) biteshipEnv = d.biteshipEnv;
    if (d.midtransClientKey) midtransClientKey = String(d.midtransClientKey);
    if (isAllowedSnapScriptUrl(d.snapScriptUrl)) midtransSnapScriptUrl = d.snapScriptUrl;
    render();
  })
  .catch(() => {});

refreshShippingRates();
render();
