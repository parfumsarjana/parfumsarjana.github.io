import { useState } from 'react';
import { Check, Tag, Truck, X } from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import { formatCompactIdr, formatIdr, type Promo } from '../types';

interface VoucherModalProps {
  open: boolean;
  subtotal: number;
  vouchers: Promo[];
  appliedPromo: Promo | null;
  appliedShippingPromo: Promo | null;
  onSelectPromo: (promo: Promo | null) => void;
  onSelectShippingPromo: (promo: Promo | null) => void;
  onClose: () => void;
}

export function VoucherModal({
  open,
  subtotal,
  vouchers,
  appliedPromo,
  appliedShippingPromo,
  onSelectPromo,
  onSelectShippingPromo,
  onClose,
}: VoucherModalProps) {
  const [codeInput, setCodeInput] = useState('');
  const [message, setMessage] = useState('');
  const [checking, setChecking] = useState(false);

  if (!open) return null;

  const activeVouchers = vouchers.filter((v) => v.active);
  const shippingVouchers = activeVouchers.filter((v) => v.type === 'shipping');
  const productVouchers = activeVouchers.filter((v) => v.type !== 'shipping');

  const handleManualCheck = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = codeInput.trim().toUpperCase();
    setMessage('');
    if (!code) return;
    if (!/^[A-Z0-9_-]{2,40}$/.test(code)) {
      setMessage('Format kode voucher tidak valid.');
      return;
    }
    setChecking(true);
    try {
      const snap = await getDoc(doc(db, 'promos', code));
      if (!snap.exists()) {
        setMessage('Kode voucher tidak ditemukan.');
        return;
      }
      const promo = snap.data() as Promo;
      if (!promo.active) {
        setMessage('Voucher ini sudah tidak aktif.');
        return;
      }
      if (subtotal > 0 && subtotal < promo.minSpend) {
        setMessage(
          `Minimal belanja ${formatIdr(promo.minSpend)} untuk voucher ini.`,
        );
        return;
      }
      if (promo.type === 'shipping') {
        onSelectShippingPromo(promo);
      } else {
        onSelectPromo(promo);
      }
      setCodeInput('');
      setMessage(`Voucher ${promo.code} berhasil diterapkan.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `promos/${code}`);
    } finally {
      setChecking(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Pilih Voucher"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-lg bg-[#f5f5f5] rounded-t-2xl sm:rounded-2xl max-h-[85vh] flex flex-col overflow-hidden"
      >
        <div className="bg-white px-4 py-3.5 border-b border-slate-200 flex items-center justify-between shrink-0">
          <h3 className="text-base font-semibold text-slate-900">
            Pilih Voucher Toko
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Tutup"
            className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form
          onSubmit={handleManualCheck}
          className="bg-white px-4 py-3 border-b border-slate-200 space-y-2 shrink-0"
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
              placeholder="Masukkan kode voucher"
              className="flex-1 px-3 py-2 text-xs sm:text-sm rounded-lg border border-slate-200 uppercase focus:border-black focus:outline-none"
            />
            <button
              type="submit"
              disabled={checking || !codeInput.trim()}
              className="px-4 py-2 rounded-lg bg-black text-white text-xs font-semibold hover:bg-neutral-800 disabled:opacity-40 cursor-pointer"
            >
              {checking ? 'Cek...' : 'Pakai'}
            </button>
          </div>
          {message && (
            <p className="text-xs text-slate-600">{message}</p>
          )}
        </form>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div>
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2">
              Voucher Gratis Ongkir
            </p>
            {shippingVouchers.length === 0 ? (
              <p className="bg-white rounded-xl border border-slate-200 p-4 text-xs text-slate-500">
                Belum ada voucher gratis ongkir tersedia saat ini.
              </p>
            ) : (
              <div className="space-y-2">
                {shippingVouchers.map((voucher) => {
                  const eligible = subtotal >= voucher.minSpend;
                  const selected = appliedShippingPromo?.code === voucher.code;
                  return (
                    <button
                      key={voucher.code}
                      type="button"
                      disabled={!eligible && !selected}
                      onClick={() =>
                        onSelectShippingPromo(selected ? null : voucher)
                      }
                      className={`w-full bg-white rounded-xl border p-3 flex items-center justify-between gap-3 text-left transition-colors ${
                        selected
                          ? 'border-[#00bfa5] bg-[#f2fbf9]'
                          : 'border-slate-200 hover:border-slate-300'
                      } ${!eligible && !selected ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-lg bg-[#00bfa5] text-white flex flex-col items-center justify-center shrink-0">
                          <Truck className="w-4 h-4" />
                          <span className="text-[9px] font-bold uppercase mt-0.5">
                            Ongkir
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">
                            Gratis Ongkir s.d. {formatCompactIdr(voucher.value)}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            Min. belanja {formatCompactIdr(voucher.minSpend)} ·{' '}
                            <span className="font-medium text-slate-700">
                              {voucher.code}
                            </span>
                          </p>
                          {!eligible && (
                            <p className="text-[11px] text-[#ee4d2d] mt-0.5 tabular-nums">
                              Tambah belanja{' '}
                              {formatCompactIdr(voucher.minSpend - subtotal)}{' '}
                              lagi
                            </p>
                          )}
                        </div>
                      </div>

                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#00bfa5] border-[#00bfa5] text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <p className="text-xs font-semibold text-slate-600 uppercase tracking-wider mb-2">
              Voucher Diskon Produk
            </p>
            {productVouchers.length === 0 ? (
              <p className="bg-white rounded-xl border border-slate-200 p-4 text-xs text-slate-500">
                Belum ada voucher diskon produk tersedia saat ini.
              </p>
            ) : (
              <div className="space-y-2">
                {productVouchers.map((voucher) => {
                  const eligible = subtotal >= voucher.minSpend;
                  const selected = appliedPromo?.code === voucher.code;
                  return (
                    <button
                      key={voucher.code}
                      type="button"
                      disabled={!eligible && !selected}
                      onClick={() => onSelectPromo(selected ? null : voucher)}
                      className={`w-full bg-white rounded-xl border p-3 flex items-center justify-between gap-3 text-left transition-colors ${
                        selected
                          ? 'border-[#ee4d2d] bg-[#fff5f2]'
                          : 'border-slate-200 hover:border-slate-300'
                      } ${!eligible && !selected ? 'opacity-55 cursor-not-allowed' : 'cursor-pointer'}`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-12 h-12 rounded-lg bg-[#ee4d2d] text-white flex flex-col items-center justify-center shrink-0">
                          <Tag className="w-4 h-4" />
                          <span className="text-[9px] font-bold uppercase mt-0.5">
                            Promo
                          </span>
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900 tabular-nums">
                            {voucher.type === 'percent'
                              ? `Diskon ${voucher.value}%`
                              : `Potongan ${formatCompactIdr(voucher.value)}`}
                          </p>
                          <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                            Min. belanja {formatCompactIdr(voucher.minSpend)} ·{' '}
                            <span className="font-medium text-slate-700">
                              {voucher.code}
                            </span>
                          </p>
                          {!eligible && (
                            <p className="text-[11px] text-[#ee4d2d] mt-0.5 tabular-nums">
                              Tambah belanja{' '}
                              {formatCompactIdr(voucher.minSpend - subtotal)}{' '}
                              lagi
                            </p>
                          )}
                        </div>
                      </div>

                      <div
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[#ee4d2d] border-[#ee4d2d] text-white'
                            : 'border-slate-300 bg-white'
                        }`}
                      >
                        {selected && <Check className="w-3 h-3 stroke-[3]" />}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="bg-white border-t border-slate-200 p-3 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-lg bg-black text-white text-sm font-semibold hover:bg-neutral-800 cursor-pointer"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
