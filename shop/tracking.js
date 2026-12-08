import {
  DEFAULT_STORE_SETTINGS,
  LAST_ORDER_STORAGE_KEY,
  esc,
  formatIdr,
  getStoredJson,
  icon,
  setStoredJson,
} from './config.js';
import {
  db,
  doc,
  getDoc,
  handleFirestoreError,
  onSnapshot,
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

let storeSettings = { ...DEFAULT_STORE_SETTINGS };
const params = new URLSearchParams(window.location.search);
const lastOrder = getStoredJson(LAST_ORDER_STORAGE_KEY, {});

let orderCodeInput = (params.get('code') || lastOrder?.orderCode || '').toUpperCase();
let last4Input = (params.get('last4') || lastOrder?.last4 || '').replace(/\D/g, '').slice(-4);
let gatewayRedirectUrl = lastOrder?.gatewayRedirectUrl || null;
let gatewayError = lastOrder?.gatewayError || null;
let biteshipOrderId = lastOrder?.biteshipOrderId || null;
let biteshipError = lastOrder?.biteshipError || null;

let tracking = null;
let loading = false;
let errorMsg = '';
let copiedText = '';

const root = document.getElementById('tracking-root');

async function lookupOrder(code, last4) {
  const cleanCode = String(code || '').trim().toUpperCase();
  const cleanLast4 = String(last4 || '').replace(/\D/g, '').slice(-4);

  if (!cleanCode || cleanLast4.length !== 4) {
    errorMsg = 'Masukkan Kode Pesanan dan 4 digit terakhir nomor WhatsApp Anda.';
    render();
    return;
  }

  loading = true;
  errorMsg = '';
  render();

  try {
    const snap = await getDoc(doc(db, 'orderTracking', cleanCode));
    if (!snap.exists()) {
      tracking = null;
      errorMsg = 'Pesanan dengan kode tersebut tidak ditemukan.';
    } else {
      const data = snap.data();
      if (data.whatsappLast4 !== cleanLast4) {
        tracking = null;
        errorMsg = '4 digit terakhir nomor WhatsApp tidak cocok.';
      } else {
        tracking = data;
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `orderTracking/${cleanCode}`);
  } finally {
    loading = false;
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

function render() {
  const activeStepIdx = tracking ? STEPS.findIndex((s) => s.key === tracking.status) : -1;
  const waMessage = tracking
    ? encodeURIComponent(
        `Halo Parfum Sarjana, saya ingin konfirmasi pesanan:\nKode: ${tracking.orderCode}\nTotal: ${formatIdr(tracking.total)}\nMetode: ${String(tracking.paymentMethod || '').toUpperCase()}`,
      )
    : '';

  root.innerHTML = `
    <div style="margin-bottom:20px">
      <a href="../" style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-weight:600;color:#334155">
        ${icon('arrowLeft', 15)}<span>Kembali ke Katalog</span>
      </a>
    </div>

    <div style="margin-bottom:28px">
      <h1 style="margin:0;font-size:26px;font-weight:600">Lacak &amp; Pembayaran Pesanan</h1>
      <p style="margin:6px 0 0;font-size:14px;color:#475569">Pantau status pengiriman atau lihat rincian pembayaran menggunakan kode pesanan Anda.</p>
    </div>

    <form id="tr-form" class="card-box" style="display:flex;flex-wrap:wrap;gap:12px;align-items:flex-end;padding:20px">
      <div style="flex:1;min-width:200px">
        <label class="label">Kode Pesanan</label>
        <input id="tr-code" type="text" class="input tabular-nums" value="${esc(orderCodeInput)}" placeholder="Contoh: PS-20261204-ABCDEF" style="text-transform:uppercase;padding:10px 12px" />
      </div>
      <div style="width:165px;flex-shrink:0">
        <label class="label">4 Digit Akhir WA</label>
        <input id="tr-last4" type="text" maxlength="4" class="input tabular-nums" value="${esc(last4Input)}" placeholder="0437" style="padding:10px 12px" />
      </div>
      <button type="submit" class="btn btn-dark" style="padding:11px 18px;font-size:13px" ${loading ? 'disabled' : ''}>
        ${icon('search', 15)}<span>${loading ? 'Mencari...' : 'Cek Status'}</span>
      </button>
    </form>

    ${errorMsg ? `<p class="alert-error" style="margin-top:14px">${esc(errorMsg)}</p>` : ''}

    ${biteshipOrderId ? `
      <div style="margin-top:16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:12px;padding:16px;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
        <div>
          <p style="margin:0;font-size:12px;font-weight:600;color:#064e3b">Test Order Masuk ke Biteship Sandbox</p>
          <p class="tabular-nums" style="margin:2px 0 0;font-size:14px;font-weight:700;color:#065f46">ID Order Biteship: ${esc(biteshipOrderId)}</p>
        </div>
        <button type="button" data-copy-text="${esc(biteshipOrderId)}" class="btn btn-outline">${copiedText === biteshipOrderId ? `${icon('check', 14)}<span>Disalin</span>` : `${icon('copy', 14)}<span>Salin ID</span>`}</button>
      </div>` : ''}

    ${biteshipError ? `<p class="alert-warn" style="margin-top:14px">Catatan Biteship: ${esc(biteshipError)}</p>` : ''}

    ${tracking ? `
      <div style="margin-top:22px;display:flex;flex-direction:column;gap:20px">
        <div class="card-box" style="padding:22px">
          <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:14px;padding-bottom:18px;border-bottom:1px solid var(--hairline)">
            <div>
              <p style="margin:0;font-size:12px;color:var(--muted)">Kode Pesanan</p>
              <p class="tabular-nums" style="margin:2px 0 0;font-size:18px;font-weight:700">${esc(tracking.orderCode)}</p>
            </div>
            <div style="text-align:right">
              <p style="margin:0;font-size:12px;color:var(--muted)">Status Saat Ini</p>
              <p style="margin:2px 0 0;font-size:14px;font-weight:600">${esc(STATUS_LABELS[tracking.status] || tracking.status)}</p>
            </div>
          </div>

          ${tracking.status !== 'cancelled' ? `
            <div class="step-grid">
              ${STEPS.map((s, idx) => `<div class="step-box tabular-nums ${activeStepIdx >= idx ? 'active' : ''}">0${idx + 1}. ${esc(s.label)}</div>`).join('')}
            </div>` : ''}

          <div class="grid-2" style="padding-top:18px;font-size:13px">
            <div>
              <p style="margin:0;font-size:12px;color:var(--muted)">Penerima &amp; Wilayah</p>
              <p style="margin:4px 0 0;font-weight:500">${esc(tracking.recipientInitial)}</p>
              <p style="margin:2px 0 0;font-size:12px;color:#475569">${esc(tracking.cityLabel)}</p>
            </div>
            <div>
              <p style="margin:0;font-size:12px;color:var(--muted)">Kurir &amp; Resi</p>
              <p style="margin:4px 0 0;font-weight:500">${esc(tracking.shippingCourier)} — ${esc(tracking.shippingService)}</p>
              <p class="tabular-nums" style="margin:2px 0 0;font-size:12px;color:#475569">
                ${tracking.trackingNumber ? `No. Resi: ${esc(tracking.trackingNumber)}` : 'No. Resi akan muncul setelah paket dikirim'}
              </p>
            </div>
          </div>

          <div style="margin-top:18px;padding-top:16px;border-top:1px solid var(--hairline);display:flex;flex-direction:column;gap:8px;font-size:13px">
            <div style="display:flex;justify-content:space-between;color:#475569">
              <span>Subtotal (${tracking.itemCount} item)</span>
              <span class="tabular-nums">${formatIdr(tracking.subtotal)}</span>
            </div>
            <div style="display:flex;justify-content:space-between;color:#475569">
              <span>Ongkos Kirim</span>
              <span class="tabular-nums">${formatIdr(tracking.shippingCost)}</span>
            </div>
            ${tracking.discount > 0 ? `<div style="display:flex;justify-content:space-between;color:#047857"><span>Diskon Voucher</span><span class="tabular-nums">-${formatIdr(tracking.discount)}</span></div>` : ''}
            <div style="display:flex;justify-content:space-between;padding-top:8px;border-top:1px solid var(--hairline);font-weight:700">
              <span>Total Pembayaran</span>
              <span class="tabular-nums" style="font-size:18px">${formatIdr(tracking.total)}</span>
            </div>
          </div>
        </div>

        ${tracking.status === 'pending_payment' ? `
          <div class="card-box" style="background:var(--bg-soft);padding:22px;display:flex;flex-direction:column;gap:14px">
            <h2 style="margin:0;font-size:16px;font-weight:600">Instruksi Pembayaran</h2>

            ${tracking.paymentMethod === 'qris' ? `
              <div class="card-box" style="display:flex;flex-wrap:wrap;align-items:center;gap:18px;padding:18px">
                <div style="width:116px;height:116px;border-radius:8px;border:1px solid var(--border);display:flex;align-items:center;justify-content:center;color:var(--ink);flex-shrink:0">
                  ${icon('qrCode', 72)}
                </div>
                <div style="flex:1;min-width:200px;font-size:13px">
                  <p style="margin:0;font-weight:600">${esc(storeSettings.qrisLabel)}</p>
                  <p style="margin:6px 0">Nominal pembayaran: <strong class="tabular-nums">${formatIdr(tracking.total)}</strong></p>
                  <p style="margin:0;font-size:12px;color:var(--muted);line-height:1.5">Setelah melakukan pembayaran QRIS atau konfirmasi, tekan tombol WhatsApp di bawah agar admin segera mengemas pesanan Anda.</p>
                </div>
              </div>` : ''}

            ${tracking.paymentMethod === 'bank_transfer' ? `
              <div style="display:flex;flex-direction:column;gap:10px">
                ${(storeSettings.bankAccounts || [])
                  .map(
                    (acc) => `
                  <div class="card-box" style="display:flex;align-items:center;justify-content:space-between;gap:12px">
                    <div>
                      <p style="margin:0;font-size:12px;font-weight:600;color:var(--muted)">Bank ${esc(acc.bank)} · a.n. ${esc(acc.accountHolder)}</p>
                      <p class="tabular-nums" style="margin:4px 0 0;font-size:16px;font-weight:700">${esc(acc.accountNumber)}</p>
                    </div>
                    <button type="button" data-copy-text="${esc(acc.accountNumber)}" class="btn btn-outline">${copiedText === acc.accountNumber ? `${icon('check', 14)}<span>Disalin</span>` : `${icon('copy', 14)}<span>Salin</span>`}</button>
                  </div>`,
                  )
                  .join('')}
              </div>` : ''}

            ${tracking.paymentMethod === 'cod' ? `
              <div class="card-box" style="font-size:13px;color:#334155;line-height:1.6">
                <p style="margin:0 0 4px;font-weight:600;color:var(--ink)">Pembayaran di Tempat (COD)</p>
                <p style="margin:0">${esc(storeSettings.codNote)}</p>
                <p class="tabular-nums" style="margin:8px 0 0;font-weight:600;color:var(--ink)">Siapkan uang pas sejumlah ${formatIdr(tracking.total)}.</p>
              </div>` : ''}

            ${tracking.paymentMethod === 'gateway' ? `
              <div class="card-box" style="font-size:13px;color:#334155">
                ${isAllowedGatewayRedirectUrl(gatewayRedirectUrl)
                  ? `<a href="${esc(gatewayRedirectUrl)}" target="_blank" rel="noreferrer" class="btn btn-dark">Lanjutkan Pembayaran Otomatis</a>`
                  : gatewayError
                    ? `<p style="margin:0;color:#b91c1c">${esc(gatewayError)} Silakan konfirmasi via WhatsApp admin.</p>`
                    : '<p style="margin:0">Pesanan tercatat. Untuk pembayaran instan saat gateway belum aktif, silakan konfirmasi melalui WhatsApp admin untuk menerima tautan pembayaran atau QRIS.</p>'}
              </div>` : ''}

            <div style="display:flex;flex-wrap:wrap;gap:10px;padding-top:4px">
              <a href="https://wa.me/${esc((storeSettings.whatsappAdmin || '').replace(/\D/g, ''))}?text=${waMessage}" target="_blank" rel="noreferrer" class="btn btn-dark" style="padding:10px 18px;font-size:13px">
                ${icon('message', 15)}<span>Konfirmasi via WhatsApp</span>
              </a>
              <a href="../" class="btn btn-outline" style="padding:10px 18px;font-size:13px">
                ${icon('package', 15)}<span>Belanja Lagi</span>
              </a>
            </div>
          </div>` : ''}
      </div>` : ''}
  `;

  root.querySelector('#tr-code').oninput = (e) => {
    orderCodeInput = e.target.value.toUpperCase();
    e.target.value = orderCodeInput;
  };
  root.querySelector('#tr-last4').oninput = (e) => {
    last4Input = e.target.value.replace(/\D/g, '').slice(0, 4);
    e.target.value = last4Input;
  };
  root.querySelector('#tr-form').onsubmit = (e) => {
    e.preventDefault();
    setStoredJson(LAST_ORDER_STORAGE_KEY, { orderCode: orderCodeInput, last4: last4Input });
    lookupOrder(orderCodeInput, last4Input);
  };
  root.querySelectorAll('[data-copy-text]').forEach((btn) => {
    btn.onclick = () => copyText(btn.getAttribute('data-copy-text') || '');
  });
}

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

render();
if (orderCodeInput && last4Input.length === 4) {
  lookupOrder(orderCodeInput, last4Input);
}
