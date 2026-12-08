import {
  CART_STORAGE_KEY,
  LAST_ORDER_STORAGE_KEY,
  computeLookupId,
  esc,
  formatIdr,
  getApiUrl,
  getStoredJson,
  icon,
  normalizeLookupEmail,
  normalizeLookupPhone,
  setStoredJson,
} from './config.js';
import {
  db,
  doc,
  getDoc,
  handleFirestoreError,
  OperationType,
  testConnection,
} from './firebase.js';

const STATUS_LABELS = {
  pending_payment: 'Menunggu Pembayaran',
  packed: 'Dikemas',
  shipped: 'Dikirim',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};

const STEPS = [
  { key: 'pending_payment', label: 'Menunggu Pembayaran' },
  { key: 'packed', label: 'Dikemas' },
  { key: 'shipped', label: 'Dikirim' },
  { key: 'completed', label: 'Selesai' },
];

const params = new URLSearchParams(window.location.search);
const lastOrder = getStoredJson(LAST_ORDER_STORAGE_KEY, {});

const urlCode = (params.get('code') || '').trim().toUpperCase();
let searchMode = urlCode
  ? 'code'
  : lastOrder?.email
    ? 'email'
    : lastOrder?.phone
      ? 'phone'
      : lastOrder?.orderCode
        ? 'code'
        : 'email';

let queryInput =
  searchMode === 'code'
    ? urlCode || String(lastOrder?.orderCode || '').toUpperCase()
    : searchMode === 'email'
      ? String(lastOrder?.email || '')
      : String(lastOrder?.phone || '');

let biteshipOrderId = lastOrder?.biteshipOrderId || null;
let biteshipError = lastOrder?.biteshipError || null;
let dokuScriptUrl = 'https://sandbox.doku.com/jokul-checkout-js/v1/jokul-checkout-1.0.0.js';

let trackingList = [];
let hasSearched = false;
let loading = false;
let payingOrderCode = '';
let payErrorByCode = {};
let errorMsg = '';
let copiedText = '';

const root = document.getElementById('tracking-root');

function updateNavbarCartBadge() {
  const badge = document.getElementById('navbar-cart-badge');
  if (!badge) return;
  const cart = getStoredJson(CART_STORAGE_KEY, []);
  const count = Array.isArray(cart)
    ? cart.reduce((sum, item) => sum + Math.max(1, Number(item.quantity) || 1), 0)
    : 0;
  if (count > 0) {
    badge.textContent = count > 99 ? '99+' : String(count);
    badge.classList.remove('hidden');
  } else {
    badge.classList.add('hidden');
  }
}

window.addEventListener('pageshow', updateNavbarCartBadge);
window.addEventListener('storage', (e) => {
  if (e.key === CART_STORAGE_KEY) updateNavbarCartBadge();
});

function isAllowedDokuPaymentUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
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

function isAllowedGatewayRedirectUrl(rawUrl) {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const h = parsed.hostname.toLowerCase();
    return (
      h === 'doku.com' ||
      h.endsWith('.doku.com') ||
      h === 'midtrans.com' ||
      h.endsWith('.midtrans.com')
    );
  } catch {
    return false;
  }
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

function getOrderTimestampMs(order) {
  const ts = order?.createdAt;
  if (ts && typeof ts.toMillis === 'function') return ts.toMillis();
  if (ts && typeof ts.seconds === 'number') return ts.seconds * 1000;
  const m = String(order?.orderCode || '').match(/^PS-(\d{4})(\d{2})(\d{2})-/);
  if (m) {
    const parsed = Date.parse(`${m[1]}-${m[2]}-${m[3]}T00:00:00Z`);
    if (!Number.isNaN(parsed)) return parsed;
  }
  return 0;
}

function formatOrderDate(order) {
  const ts = order?.createdAt;
  let ms = 0;
  if (ts && typeof ts.toMillis === 'function') ms = ts.toMillis();
  else if (ts && typeof ts.seconds === 'number') ms = ts.seconds * 1000;
  if (!ms) return '';
  try {
    return new Intl.DateTimeFormat('id-ID', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(ms));
  } catch {
    return '';
  }
}

function sortOrdersNewestFirst(list) {
  const byCode = new Map();
  for (const item of list) {
    if (item && item.orderCode && !byCode.has(item.orderCode)) {
      byCode.set(item.orderCode, item);
    }
  }
  return Array.from(byCode.values()).sort((a, b) => {
    const diff = getOrderTimestampMs(b) - getOrderTimestampMs(a);
    if (diff !== 0) return diff;
    return String(b.orderCode || '').localeCompare(String(a.orderCode || ''));
  });
}

async function lookupOrders(mode, rawValue) {
  const raw = String(rawValue || '').trim();
  errorMsg = '';

  if (mode === 'email') {
    const cleanEmail = normalizeLookupEmail(raw);
    if (!cleanEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      errorMsg = 'Masukkan alamat email yang valid.';
      render();
      return;
    }
    loading = true;
    hasSearched = true;
    render();
    try {
      const lookupId = await computeLookupId('em', cleanEmail);
      const lookupSnap = lookupId ? await getDoc(doc(db, 'orderLookups', lookupId)) : null;
      const codes =
        lookupSnap && lookupSnap.exists() && Array.isArray(lookupSnap.data()?.orderCodes)
          ? lookupSnap.data().orderCodes.filter((c) => typeof c === 'string' && c.length >= 6)
          : [];
      if (codes.length === 0) {
        trackingList = [];
        errorMsg = 'Belum ada pesanan yang ditemukan untuk email tersebut.';
      } else {
        const docs = await Promise.all(
          codes.map((c) => getDoc(doc(db, 'orderTracking', c)).catch(() => null)),
        );
        const found = docs.filter((s) => s && s.exists()).map((s) => s.data());
        trackingList = sortOrdersNewestFirst(found);
        if (trackingList.length === 0) {
          errorMsg = 'Belum ada pesanan yang ditemukan untuk email tersebut.';
        }
      }
      setStoredJson(LAST_ORDER_STORAGE_KEY, {
        ...lastOrder,
        email: cleanEmail,
      });
    } catch (err) {
      trackingList = [];
      handleFirestoreError(err, OperationType.GET, 'orderLookups/email');
      errorMsg = 'Terjadi kendala saat mengambil data pesanan. Coba lagi sebentar.';
    } finally {
      loading = false;
      render();
    }
    return;
  }

  if (mode === 'phone') {
    const cleanPhone = normalizeLookupPhone(raw);
    if (cleanPhone.length < 8) {
      errorMsg = 'Masukkan nomor HP / WhatsApp yang valid.';
      render();
      return;
    }
    loading = true;
    hasSearched = true;
    render();
    try {
      const lookupId = await computeLookupId('ph', cleanPhone);
      const lookupSnap = lookupId ? await getDoc(doc(db, 'orderLookups', lookupId)) : null;
      const codes =
        lookupSnap && lookupSnap.exists() && Array.isArray(lookupSnap.data()?.orderCodes)
          ? lookupSnap.data().orderCodes.filter((c) => typeof c === 'string' && c.length >= 6)
          : [];
      if (codes.length === 0) {
        trackingList = [];
        errorMsg = 'Belum ada pesanan yang ditemukan untuk nomor HP tersebut.';
      } else {
        const docs = await Promise.all(
          codes.map((c) => getDoc(doc(db, 'orderTracking', c)).catch(() => null)),
        );
        const found = docs.filter((s) => s && s.exists()).map((s) => s.data());
        trackingList = sortOrdersNewestFirst(found);
        if (trackingList.length === 0) {
          errorMsg = 'Belum ada pesanan yang ditemukan untuk nomor HP tersebut.';
        }
      }
      setStoredJson(LAST_ORDER_STORAGE_KEY, {
        ...lastOrder,
        phone: raw,
      });
    } catch (err) {
      trackingList = [];
      handleFirestoreError(err, OperationType.GET, 'orderLookups/phone');
      errorMsg = 'Terjadi kendala saat mengambil data pesanan. Coba lagi sebentar.';
    } finally {
      loading = false;
      render();
    }
    return;
  }

  const cleanCode = raw.toUpperCase();
  if (!cleanCode || cleanCode.length < 6 || !/^[A-Z0-9_-]+$/.test(cleanCode)) {
    errorMsg = 'Masukkan Kode Pesanan yang valid (contoh: PS-20261204-ABCDEF).';
    render();
    return;
  }

  loading = true;
  hasSearched = true;
  render();

  try {
    const snap = await getDoc(doc(db, 'orderTracking', cleanCode));
    if (!snap.exists()) {
      trackingList = [];
      errorMsg = 'Pesanan dengan kode tersebut tidak ditemukan.';
    } else {
      trackingList = [snap.data()];
    }
    setStoredJson(LAST_ORDER_STORAGE_KEY, {
      ...lastOrder,
      orderCode: cleanCode,
    });
  } catch (err) {
    trackingList = [];
    handleFirestoreError(err, OperationType.GET, `orderTracking/${cleanCode}`);
    errorMsg = 'Terjadi kendala saat mengambil data pesanan.';
  } finally {
    loading = false;
    render();
  }
}

async function handleContinuePayment(order) {
  if (!order || !order.orderCode || payingOrderCode) return;
  const code = order.orderCode;
  payingOrderCode = code;
  payErrorByCode = { ...payErrorByCode, [code]: '' };
  render();

  try {
    let targetUrl = isAllowedGatewayRedirectUrl(order.paymentUrl) ? order.paymentUrl : '';
    let scriptUrl = dokuScriptUrl;

    if (!targetUrl && lastOrder?.orderCode === code && isAllowedGatewayRedirectUrl(lastOrder?.gatewayRedirectUrl)) {
      targetUrl = lastOrder.gatewayRedirectUrl;
    }

    if (!targetUrl) {
      const callbackUrl = new URL(
        `../cek-pesanan/?code=${encodeURIComponent(code)}`,
        window.location.href,
      ).toString();
      const res = await fetch(getApiUrl('/api/payments/create'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderCode: code,
          method: 'gateway',
          amount: Math.max(1, Math.round(Number(order.total) || 0)),
          customerName: order.recipientInitial || 'Pelanggan',
          dokuMethodTypes: ['QRIS'],
          callbackUrl,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (isAllowedDokuScriptUrl(data.dokuScriptUrl)) {
        scriptUrl = data.dokuScriptUrl;
      }
      const candidate = data.paymentUrl || data.redirectUrl || '';
      if (res.ok && isAllowedGatewayRedirectUrl(candidate)) {
        targetUrl = candidate;
      } else {
        throw new Error(data.error || 'Gagal membuka halaman pembayaran.');
      }
    }

    payingOrderCode = '';
    render();

    if (isAllowedDokuPaymentUrl(targetUrl)) {
      const opened = await openDokuCheckoutPopup(targetUrl, scriptUrl);
      if (!opened) {
        window.location.assign(targetUrl);
      }
      return;
    }

    window.location.assign(targetUrl);
  } catch (err) {
    payingOrderCode = '';
    payErrorByCode = {
      ...payErrorByCode,
      [code]: err instanceof Error && err.message ? err.message : 'Gagal membuka pembayaran.',
    };
    render();
  }
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    copiedText = text;
    render();
    window.setTimeout(() => {
      copiedText = '';
      render();
    }, 1800);
  } catch {
    // Clipboard fallback ignored
  }
}

function getInputMeta(mode) {
  if (mode === 'email') {
    return {
      label: 'Email',
      type: 'email',
      placeholder: 'contoh@email.com',
      style: 'padding:10px 12px',
    };
  }
  if (mode === 'phone') {
    return {
      label: 'No. HP / WhatsApp',
      type: 'tel',
      placeholder: '0851xxxxxxxx',
      style: 'padding:10px 12px',
    };
  }
  return {
    label: 'Kode Pesanan',
    type: 'text',
    placeholder: 'Contoh: PS-20261204-ABCDEF',
    style: 'text-transform:uppercase;padding:10px 12px',
  };
}

function renderOrderCardHtml(order) {
  const activeStepIdx = STEPS.findIndex((s) => s.key === order.status);
  const dateLabel = formatOrderDate(order);
  const isUnpaid = order.status === 'pending_payment' && order.paymentStatus === 'unpaid';
  const isPaying = payingOrderCode === order.orderCode;
  const orderPayError = payErrorByCode[order.orderCode] || '';

  return `
    <div class="card-box" style="padding:22px">
      <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:14px;padding-bottom:18px;border-bottom:1px solid var(--hairline)">
        <div>
          <p style="margin:0;font-size:12px;color:var(--muted)">Kode Pesanan${dateLabel ? ` · ${esc(dateLabel)}` : ''}</p>
          <p class="tabular-nums" style="margin:2px 0 0;font-size:18px;font-weight:700">${esc(order.orderCode)}</p>
        </div>
        <div style="text-align:right">
          <p style="margin:0;font-size:12px;color:var(--muted)">Status Saat Ini</p>
          <p style="margin:2px 0 0;font-size:14px;font-weight:600;color:${order.status === 'cancelled' ? '#dc2626' : isUnpaid ? '#b45309' : 'var(--ink)'}">
            ${esc(STATUS_LABELS[order.status] || order.status)}
          </p>
        </div>
      </div>

      ${order.status !== 'cancelled' ? `
        <div class="step-grid">
          ${STEPS.map((s, idx) => `<div class="step-box tabular-nums ${activeStepIdx >= idx ? 'active' : ''}">0${idx + 1}. ${esc(s.label)}</div>`).join('')}
        </div>` : ''}

      <div class="grid-2" style="padding-top:18px;font-size:13px">
        <div>
          <p style="margin:0;font-size:12px;color:var(--muted)">Penerima &amp; Wilayah</p>
          <p style="margin:4px 0 0;font-weight:500">${esc(order.recipientInitial)}</p>
          <p style="margin:2px 0 0;font-size:12px;color:#475569">${esc(order.cityLabel)}</p>
        </div>
        <div>
          <p style="margin:0;font-size:12px;color:var(--muted)">Kurir &amp; Resi</p>
          <p style="margin:4px 0 0;font-weight:500">${esc(order.shippingCourier)} — ${esc(order.shippingService)}</p>
          <p class="tabular-nums" style="margin:2px 0 0;font-size:12px;color:#475569">
            ${order.trackingNumber ? `No. Resi: ${esc(order.trackingNumber)}` : 'No. Resi akan muncul setelah paket dikirim'}
          </p>
        </div>
      </div>

      <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--hairline);display:flex;flex-direction:column;gap:8px;font-size:13px">
        <div style="display:flex;justify-content:space-between;color:#475569">
          <span>Subtotal (${order.itemCount} item)</span>
          <span class="tabular-nums">${formatIdr(order.subtotal)}</span>
        </div>
        <div style="display:flex;justify-content:space-between;color:#475569">
          <span>Ongkos Kirim</span>
          <span class="tabular-nums">${formatIdr(order.shippingCost)}</span>
        </div>
        ${order.discount > 0 ? `<div style="display:flex;justify-content:space-between;color:#047857"><span>Diskon Voucher</span><span class="tabular-nums">-${formatIdr(order.discount)}</span></div>` : ''}
        <div style="display:flex;justify-content:space-between;padding-top:8px;border-top:1px solid var(--hairline);font-weight:700">
          <span>Total Pembayaran</span>
          <span class="tabular-nums" style="font-size:18px">${formatIdr(order.total)}</span>
        </div>
      </div>

      ${isUnpaid ? `
        <div style="margin-top:16px;padding-top:16px;border-top:1px solid var(--hairline);display:flex;flex-direction:column;gap:8px">
          ${orderPayError ? `<p class="alert-error" style="margin:0">${esc(orderPayError)}</p>` : ''}
          <button type="button" data-continue-pay="${esc(order.orderCode)}" class="btn btn-black" style="width:100%;padding:12px 18px;font-size:13px" ${isPaying ? 'disabled' : ''}>
            ${icon('creditCard', 16)}<span>${isPaying ? 'Membuka Pembayaran...' : 'Lanjutkan Pembayaran'}</span>
          </button>
        </div>` : ''}
    </div>`;
}

function render() {
  const inputMeta = getInputMeta(searchMode);
  const matchingBiteship =
    biteshipOrderId && trackingList.some((o) => o.orderCode === lastOrder?.orderCode);

  root.innerHTML = `
    <div style="margin-bottom:24px">
      <h1 style="margin:0;font-size:26px;font-weight:600">Cek Pesanan Kamu</h1>
      <p style="margin:6px 0 0;font-size:14px;color:#475569">Cek pesanan kamu dengan memasukkan email, no HP atau kode pesanan disini</p>
    </div>

    <div class="card-box" style="padding:20px;display:flex;flex-direction:column;gap:14px">
      <div class="tracking-mode-tabs" role="tablist" aria-label="Pilih cara cek pesanan">
        <button type="button" role="tab" aria-selected="${searchMode === 'email' ? 'true' : 'false'}" data-track-mode="email" class="tracking-mode-btn ${searchMode === 'email' ? 'active' : ''}">Email</button>
        <button type="button" role="tab" aria-selected="${searchMode === 'phone' ? 'true' : 'false'}" data-track-mode="phone" class="tracking-mode-btn ${searchMode === 'phone' ? 'active' : ''}">No. HP</button>
        <button type="button" role="tab" aria-selected="${searchMode === 'code' ? 'true' : 'false'}" data-track-mode="code" class="tracking-mode-btn ${searchMode === 'code' ? 'active' : ''}">Kode Pesanan</button>
      </div>

      <form id="tr-form" style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end">
        <div style="flex:1;min-width:220px">
          <label for="tr-query" class="label">${esc(inputMeta.label)}</label>
          <input id="tr-query" type="${esc(inputMeta.type)}" class="input ${searchMode !== 'email' ? 'tabular-nums' : ''}" value="${esc(queryInput)}" placeholder="${esc(inputMeta.placeholder)}" style="${inputMeta.style}" />
        </div>
        <button type="submit" class="btn btn-dark" style="padding:11px 20px;font-size:13px" ${loading ? 'disabled' : ''}>
          ${icon('search', 15)}<span>${loading ? 'Mencari...' : 'Cek Pesanan'}</span>
        </button>
      </form>
    </div>

    ${errorMsg ? `<p class="alert-error" style="margin-top:14px">${esc(errorMsg)}</p>` : ''}

    ${matchingBiteship ? `
      <div style="margin-top:16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
        <div>
          <p style="margin:0;font-size:12px;font-weight:600;color:#064e3b">Test Order Masuk ke Biteship Sandbox</p>
          <p class="tabular-nums" style="margin:2px 0 0;font-size:14px;font-weight:700;color:#065f46">ID Order Biteship: ${esc(biteshipOrderId)}</p>
        </div>
        <button type="button" data-copy-text="${esc(biteshipOrderId)}" class="btn btn-outline">${copiedText === biteshipOrderId ? `${icon('check', 14)}<span>Disalin</span>` : `${icon('copy', 14)}<span>Salin ID</span>`}</button>
      </div>` : ''}

    ${biteshipError && hasSearched && trackingList.some((o) => o.orderCode === lastOrder?.orderCode) ? `<p class="alert-warn" style="margin-top:14px">Catatan Biteship: ${esc(biteshipError)}</p>` : ''}

    ${trackingList.length > 0 ? `
      <div style="margin-top:22px;display:flex;flex-direction:column;gap:16px">
        ${trackingList.length > 1 ? `<p style="margin:0;font-size:12px;font-weight:600;color:var(--muted)">Menampilkan ${trackingList.length} pesanan (terbaru di atas)</p>` : ''}
        ${trackingList.map((order) => renderOrderCardHtml(order)).join('')}
      </div>` : ''}
  `;

  root.querySelectorAll('[data-track-mode]').forEach((btn) => {
    btn.onclick = () => {
      const nextMode = btn.getAttribute('data-track-mode') || 'email';
      if (nextMode === searchMode) return;
      searchMode = nextMode;
      errorMsg = '';
      if (nextMode === 'email') queryInput = String(lastOrder?.email || '');
      else if (nextMode === 'phone') queryInput = String(lastOrder?.phone || '');
      else queryInput = String(lastOrder?.orderCode || '').toUpperCase();
      render();
    };
  });

  const qInput = root.querySelector('#tr-query');
  if (qInput) {
    qInput.oninput = (e) => {
      if (searchMode === 'code') {
        queryInput = e.target.value.toUpperCase();
        e.target.value = queryInput;
      } else {
        queryInput = e.target.value;
      }
    };
  }

  root.querySelector('#tr-form').onsubmit = (e) => {
    e.preventDefault();
    lookupOrders(searchMode, queryInput);
  };

  root.querySelectorAll('[data-copy-text]').forEach((btn) => {
    btn.onclick = () => copyText(btn.getAttribute('data-copy-text') || '');
  });

  root.querySelectorAll('[data-continue-pay]').forEach((btn) => {
    btn.onclick = () => {
      const code = btn.getAttribute('data-continue-pay');
      const target = trackingList.find((o) => o.orderCode === code);
      if (target) handleContinuePayment(target);
    };
  });
}

testConnection();
updateNavbarCartBadge();

fetch(getApiUrl('/api/health'))
  .then((r) => r.json())
  .then((d) => {
    if (isAllowedDokuScriptUrl(d.dokuScriptUrl)) {
      dokuScriptUrl = d.dokuScriptUrl;
    }
  })
  .catch(() => {});

render();
if (queryInput.trim()) {
  lookupOrders(searchMode, queryInput);
}
