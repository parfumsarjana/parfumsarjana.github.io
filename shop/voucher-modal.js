import { esc, formatCompactIdr, formatIdr, icon, setPopupLayerOpen } from './config.js';
import { db, doc, getDoc, handleFirestoreError, OperationType } from './firebase.js';

export function createVoucherModal({
  getSubtotal,
  getVouchers,
  getAppliedPromo,
  getAppliedShippingPromo,
  onSelectPromo,
  onSelectShippingPromo,
}) {
  let root = document.getElementById('ps-voucher-modal');
  if (!root) {
    root = document.createElement('div');
    root.id = 'ps-voucher-modal';
    root.className = 'overlay z60 hidden';
    root.setAttribute('role', 'dialog');
    root.setAttribute('aria-modal', 'true');
    root.setAttribute('aria-label', 'Pilih Voucher');
    document.body.appendChild(root);
  }

  let codeInput = '';
  let message = '';
  let checking = false;
  let closeTimer = null;

  const close = () => {
    if (root.classList.contains('hidden')) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      clearTimeout(closeTimer);
      root.classList.remove('closing', 'no-enter');
      root.classList.add('hidden');
      setPopupLayerOpen('voucher-modal', false);
      return;
    }
    if (root.classList.contains('closing')) return;
    root.classList.remove('no-enter');
    root.classList.add('closing');
    clearTimeout(closeTimer);
    closeTimer = setTimeout(() => {
      root.classList.remove('closing', 'no-enter');
      root.classList.add('hidden');
      setPopupLayerOpen('voucher-modal', false);
    }, 170);
  };

  const render = () => {
    if (!root.classList.contains('hidden') && root.firstElementChild) {
      root.classList.add('no-enter');
    }
    const subtotal = Number(getSubtotal() || 0);
    const vouchers = (getVouchers() || []).filter((v) => v.active);
    const shippingVouchers = vouchers.filter((v) => v.type === 'shipping');
    const productVouchers = vouchers.filter((v) => v.type !== 'shipping');
    const appliedPromo = getAppliedPromo();
    const appliedShippingPromo = getAppliedShippingPromo();

    root.innerHTML = `
      <div class="sheet muted-bg" style="max-width:512px" id="vm-box">
        <div class="sheet-header">
          <h3>Pilih Voucher Toko</h3>
          <button type="button" class="btn-icon" id="vm-close" aria-label="Tutup">${icon('x', 18)}</button>
        </div>

        <form id="vm-form" style="background:#fff;padding:12px 16px;border-bottom:1px solid var(--border)">
          <div style="display:flex;gap:8px">
            <input id="vm-code" type="text" class="input" value="${esc(codeInput)}" placeholder="Masukkan kode voucher" style="text-transform:uppercase;flex:1" />
            <button type="submit" class="btn btn-black" ${checking || !codeInput.trim() ? 'disabled' : ''}>
              ${checking ? 'Cek...' : 'Pakai'}
            </button>
          </div>
          ${message ? `<p style="margin:6px 0 0;font-size:12px;color:#475569">${esc(message)}</p>` : ''}
        </form>

        <div class="sheet-body" style="display:flex;flex-direction:column;gap:16px">
          <div>
            <p style="margin:0 0 8px;font-size:11px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:.05em">Voucher Gratis Ongkir</p>
            ${shippingVouchers.length === 0
              ? '<div class="card-box" style="font-size:12px;color:var(--muted)">Belum ada voucher gratis ongkir tersedia saat ini.</div>'
              : `<div style="display:flex;flex-direction:column;gap:8px">${shippingVouchers.map((v) => {
                  const minSpend = Number(v.minSpend) || 0;
                  const eligible = subtotal > 0 && subtotal >= minSpend;
                  const selected = eligible && appliedShippingPromo?.code === v.code;
                  return `
                    <button type="button" data-ship-code="${esc(v.code)}" ${!eligible ? 'disabled' : ''} class="card-box" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;cursor:${!eligible ? 'not-allowed' : 'pointer'};opacity:${!eligible ? '0.55' : '1'};border-color:${selected ? 'var(--accent-teal)' : 'var(--border)'};background:${selected ? '#f2fbf9' : '#fff'};padding:12px">
                      <div style="display:flex;align-items:center;gap:12px;min-width:0">
                        <div style="width:46px;height:46px;border-radius:8px;background:var(--accent-teal);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;flex-shrink:0">
                          ${icon('truck', 16)}
                          <span style="font-size:9px;font-weight:700;margin-top:2px">ONGKIR</span>
                        </div>
                        <div style="min-width:0">
                          <div style="font-size:13px;font-weight:600;color:var(--ink)">Gratis Ongkir s.d. ${formatCompactIdr(v.value)}</div>
                          <div style="font-size:11px;color:var(--muted);margin-top:2px" class="tabular-nums">Min. belanja ${formatCompactIdr(v.minSpend)} · <strong style="color:#334155">${esc(v.code)}</strong></div>
                          ${!eligible ? `<div style="font-size:11px;color:var(--accent-orange);margin-top:2px" class="tabular-nums">Tambah belanja ${formatCompactIdr(v.minSpend - subtotal)} lagi</div>` : ''}
                        </div>
                      </div>
                      <span style="width:20px;height:20px;border-radius:999px;border:1px solid ${selected ? 'var(--accent-teal)' : '#cbd5e1'};background:${selected ? 'var(--accent-teal)' : '#fff'};color:#fff;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0">
                        ${selected ? icon('check', 12) : ''}
                      </span>
                    </button>`;
                }).join('')}</div>`}
          </div>

          <div>
            <p style="margin:0 0 8px;font-size:11px;font-weight:600;color:#475569;text-transform:uppercase;letter-spacing:.05em">Voucher Diskon Produk</p>
            ${productVouchers.length === 0
              ? '<div class="card-box" style="font-size:12px;color:var(--muted)">Belum ada voucher diskon produk tersedia saat ini.</div>'
              : `<div style="display:flex;flex-direction:column;gap:8px">${productVouchers.map((v) => {
                  const minSpend = Number(v.minSpend) || 0;
                  const eligible = subtotal > 0 && subtotal >= minSpend;
                  const selected = eligible && appliedPromo?.code === v.code;
                  return `
                    <button type="button" data-prod-code="${esc(v.code)}" ${!eligible ? 'disabled' : ''} class="card-box" style="width:100%;display:flex;align-items:center;justify-content:space-between;gap:12px;text-align:left;cursor:${!eligible ? 'not-allowed' : 'pointer'};opacity:${!eligible ? '0.55' : '1'};border-color:${selected ? 'var(--accent-orange)' : 'var(--border)'};background:${selected ? '#fff5f2' : '#fff'};padding:12px">
                      <div style="display:flex;align-items:center;gap:12px;min-width:0">
                        <div style="width:46px;height:46px;border-radius:8px;background:var(--accent-orange);color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;flex-shrink:0">
                          ${icon('ticket', 16)}
                          <span style="font-size:9px;font-weight:700;margin-top:2px">PROMO</span>
                        </div>
                        <div style="min-width:0">
                          <div style="font-size:13px;font-weight:600;color:var(--ink)" class="tabular-nums">${v.type === 'percent' ? `Diskon ${v.value}%` : `Potongan ${formatCompactIdr(v.value)}`}</div>
                          <div style="font-size:11px;color:var(--muted);margin-top:2px" class="tabular-nums">Min. belanja ${formatCompactIdr(v.minSpend)} · <strong style="color:#334155">${esc(v.code)}</strong></div>
                          ${!eligible ? `<div style="font-size:11px;color:var(--accent-orange);margin-top:2px" class="tabular-nums">Tambah belanja ${formatCompactIdr(v.minSpend - subtotal)} lagi</div>` : ''}
                        </div>
                      </div>
                      <span style="width:20px;height:20px;border-radius:999px;border:1px solid ${selected ? 'var(--accent-orange)' : '#cbd5e1'};background:${selected ? 'var(--accent-orange)' : '#fff'};color:#fff;display:inline-flex;align-items:center;justify-content:center;flex-shrink:0">
                        ${selected ? icon('check', 12) : ''}
                      </span>
                    </button>`;
                }).join('')}</div>`}
          </div>
        </div>

        <div style="background:#fff;padding:12px 16px;border-top:1px solid var(--border)">
          <button type="button" id="vm-done" class="btn btn-black" style="width:100%;padding:11px">Selesai</button>
        </div>
      </div>`;

    root.onclick = (e) => {
      if (e.target === root) close();
    };
    root.querySelector('#vm-close').onclick = close;
    root.querySelector('#vm-done').onclick = close;

    const codeEl = root.querySelector('#vm-code');
    codeEl.oninput = (e) => {
      codeInput = e.target.value.toUpperCase();
      e.target.value = codeInput;
      const submitBtn = root.querySelector('#vm-form button[type="submit"]');
      submitBtn.disabled = checking || !codeInput.trim();
    };

    root.querySelector('#vm-form').onsubmit = async (e) => {
      e.preventDefault();
      const code = codeInput.trim().toUpperCase();
      message = '';
      if (!code) return;
      if (!/^[A-Z0-9_-]{2,40}$/.test(code)) {
        message = 'Format kode voucher tidak valid.';
        render();
        return;
      }
      checking = true;
      render();
      try {
        const snap = await getDoc(doc(db, 'promos', code));
        if (!snap.exists()) {
          message = 'Kode voucher tidak ditemukan.';
        } else {
          const promo = snap.data();
          if (!promo.active) {
            message = 'Voucher ini sudah tidak aktif.';
          } else if (subtotal > 0 && subtotal < promo.minSpend) {
            message = `Minimal belanja ${formatIdr(promo.minSpend)} untuk voucher ini.`;
          } else {
            if (promo.type === 'shipping') {
              onSelectShippingPromo(promo);
            } else {
              onSelectPromo(promo);
            }
            codeInput = '';
            message = `Voucher ${promo.code} berhasil diterapkan.`;
          }
        }
      } catch (err) {
        handleFirestoreError(err, OperationType.GET, `promos/${code}`);
      } finally {
        checking = false;
        render();
      }
    };

    root.querySelectorAll('[data-ship-code]').forEach((btn) => {
      btn.onclick = () => {
        const code = btn.getAttribute('data-ship-code');
        const found = shippingVouchers.find((v) => v.code === code) || null;
        onSelectShippingPromo(appliedShippingPromo?.code === code ? null : found);
        render();
      };
    });

    root.querySelectorAll('[data-prod-code]').forEach((btn) => {
      btn.onclick = () => {
        const code = btn.getAttribute('data-prod-code');
        const found = productVouchers.find((v) => v.code === code) || null;
        onSelectPromo(appliedPromo?.code === code ? null : found);
        render();
      };
    });
  };

  return {
    open() {
      clearTimeout(closeTimer);
      message = '';
      root.classList.remove('hidden', 'closing', 'no-enter');
      root.innerHTML = '';
      setPopupLayerOpen('voucher-modal', true, close);
      render();
    },
    close,
  };
}
