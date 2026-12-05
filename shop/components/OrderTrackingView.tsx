import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Check,
  Copy,
  MessageCircle,
  Package,
  QrCode,
  Search,
} from 'lucide-react';
import { doc, getDoc } from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  formatIdr,
  type OrderStatus,
  type OrderTracking,
  type StoreSettings,
} from '../types';

interface OrderTrackingViewProps {
  initialOrderCode: string;
  initialLast4: string;
  gatewayRedirectUrl?: string | null;
  biteshipOrderId?: string | null;
  biteshipError?: string | null;
  storeSettings: StoreSettings;
  onBackToShop: () => void;
}

const STATUS_LABELS: Record<OrderStatus, string> = {
  pending_payment: 'Menunggu Pembayaran',
  packed: 'Dikemas',
  shipped: 'Dikirim',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
};

const STEPS: { key: OrderStatus; label: string }[] = [
  { key: 'pending_payment', label: 'Menunggu Pembayaran' },
  { key: 'packed', label: 'Dikemas' },
  { key: 'shipped', label: 'Dikirim' },
  { key: 'completed', label: 'Selesai' },
];

export function OrderTrackingView({
  initialOrderCode,
  initialLast4,
  gatewayRedirectUrl,
  biteshipOrderId,
  biteshipError,
  storeSettings,
  onBackToShop,
}: OrderTrackingViewProps) {
  const [orderCodeInput, setOrderCodeInput] = useState(initialOrderCode);
  const [last4Input, setLast4Input] = useState(initialLast4);
  const [tracking, setTracking] = useState<OrderTracking | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [copiedAccount, setCopiedAccount] = useState('');

  const lookupOrder = async (code: string, last4: string) => {
    const cleanCode = code.trim().toUpperCase();
    const cleanLast4 = last4.replace(/\D/g, '').slice(-4);

    if (!cleanCode || cleanLast4.length !== 4) {
      setErrorMsg(
        'Masukkan Kode Pesanan dan 4 digit terakhir nomor WhatsApp Anda.',
      );
      return;
    }

    setLoading(true);
    setErrorMsg('');
    try {
      const snap = await getDoc(doc(db, 'orderTracking', cleanCode));
      if (!snap.exists()) {
        setTracking(null);
        setErrorMsg('Pesanan dengan kode tersebut tidak ditemukan.');
        return;
      }
      const data = snap.data() as OrderTracking;
      if (data.whatsappLast4 !== cleanLast4) {
        setTracking(null);
        setErrorMsg('4 digit terakhir nomor WhatsApp tidak cocok.');
        return;
      }
      setTracking(data);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `orderTracking/${cleanCode}`);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (initialOrderCode && initialLast4) {
      setOrderCodeInput(initialOrderCode);
      setLast4Input(initialLast4);
      lookupOrder(initialOrderCode, initialLast4);
    }
  }, [initialOrderCode, initialLast4]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedAccount(text);
      window.setTimeout(() => setCopiedAccount(''), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  const activeStepIdx = tracking
    ? STEPS.findIndex((s) => s.key === tracking.status)
    : -1;

  const waMessage = tracking
    ? encodeURIComponent(
        `Halo Parfum Sarjana, saya ingin konfirmasi pesanan:\nKode: ${tracking.orderCode}\nTotal: ${formatIdr(tracking.total)}\nMetode: ${tracking.paymentMethod.toUpperCase()}`,
      )
    : '';

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 sm:py-10">
      <div className="mb-5">
        <button
          type="button"
          onClick={onBackToShop}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Katalog</span>
        </button>
      </div>
      <div className="mb-8">
        <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900">
          Lacak & Pembayaran Pesanan
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Pantau status pengiriman atau lihat rincian pembayaran menggunakan
          kode pesanan Anda.
        </p>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          lookupOrder(orderCodeInput, last4Input);
        }}
        className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-end"
      >
        <div className="flex-1">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            Kode Pesanan
          </label>
          <input
            type="text"
            value={orderCodeInput}
            onChange={(e) => setOrderCodeInput(e.target.value.toUpperCase())}
            placeholder="Contoh: PS-20261204-ABCDEF"
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 focus:border-slate-900 focus:outline-none uppercase tabular-nums"
          />
        </div>
        <div className="sm:w-44">
          <label className="block text-xs font-medium text-slate-700 mb-1.5">
            4 Digit Akhir WA
          </label>
          <input
            type="text"
            maxLength={4}
            value={last4Input}
            onChange={(e) =>
              setLast4Input(e.target.value.replace(/\D/g, '').slice(0, 4))
            }
            placeholder="0437"
            className="w-full px-3.5 py-2.5 text-sm rounded-lg border border-slate-200 focus:border-slate-900 focus:outline-none tabular-nums"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Search className="w-4 h-4" />
          <span>{loading ? 'Mencari...' : 'Cek Status'}</span>
        </button>
      </form>

      {errorMsg && (
        <p className="mt-4 text-sm text-red-700 bg-red-50 border border-red-200 rounded-lg px-4 py-3">
          {errorMsg}
        </p>
      )}

      {biteshipOrderId && (
        <div className="mt-4 bg-emerald-50 border border-emerald-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-semibold text-emerald-900">
              Test Order Masuk ke Biteship Sandbox
            </p>
            <p className="text-sm font-bold text-emerald-800 tabular-nums mt-0.5">
              ID Order Biteship: {biteshipOrderId}
            </p>
          </div>
          <button
            type="button"
            onClick={() => handleCopy(biteshipOrderId)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-emerald-300 text-xs font-semibold text-emerald-800 hover:bg-emerald-100 cursor-pointer"
          >
            {copiedAccount === biteshipOrderId ? (
              <>
                <Check className="w-3.5 h-3.5" />
                <span>Disalin</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Salin ID</span>
              </>
            )}
          </button>
        </div>
      )}

      {biteshipError && (
        <p className="mt-4 text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-4 py-3">
          Catatan Biteship: {biteshipError}
        </p>
      )}

      {tracking && (
        <div className="mt-6 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex flex-wrap items-start justify-between gap-4 pb-5 border-b border-slate-100">
              <div>
                <p className="text-xs text-slate-500">Kode Pesanan</p>
                <p className="text-lg font-bold text-slate-900 tabular-nums mt-0.5">
                  {tracking.orderCode}
                </p>
              </div>
              <div className="text-left sm:text-right">
                <p className="text-xs text-slate-500">Status Saat Ini</p>
                <p className="text-sm font-semibold text-slate-900 mt-0.5">
                  {STATUS_LABELS[tracking.status]}
                </p>
              </div>
            </div>

            {tracking.status !== 'cancelled' && (
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 py-5 border-b border-slate-100">
                {STEPS.map((step, idx) => {
                  const passed = activeStepIdx >= idx;
                  return (
                    <div
                      key={step.key}
                      className={`p-3 rounded-lg border text-xs ${
                        passed
                          ? 'border-slate-900 bg-slate-900 text-white'
                          : 'border-slate-200 bg-slate-50 text-slate-500'
                      }`}
                    >
                      <p className="font-semibold tabular-nums">
                        0{idx + 1}. {step.label}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-5 text-sm">
              <div>
                <p className="text-xs text-slate-500">Penerima & Wilayah</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {tracking.recipientInitial}
                </p>
                <p className="text-xs text-slate-600 mt-0.5">
                  {tracking.cityLabel}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Kurir & Resi</p>
                <p className="font-medium text-slate-900 mt-0.5">
                  {tracking.shippingCourier} — {tracking.shippingService}
                </p>
                <p className="text-xs text-slate-600 mt-0.5 tabular-nums">
                  {tracking.trackingNumber
                    ? `No. Resi: ${tracking.trackingNumber}`
                    : 'No. Resi akan muncul setelah paket dikirim'}
                </p>
              </div>
            </div>

            <div className="mt-5 pt-5 border-t border-slate-100 space-y-2 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal ({tracking.itemCount} item)</span>
                <span className="tabular-nums">{formatIdr(tracking.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Ongkos Kirim</span>
                <span className="tabular-nums">
                  {formatIdr(tracking.shippingCost)}
                </span>
              </div>
              {tracking.discount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Diskon Voucher</span>
                  <span className="tabular-nums">
                    -{formatIdr(tracking.discount)}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-slate-100 font-bold text-slate-900">
                <span>Total Pembayaran</span>
                <span className="text-lg tabular-nums">
                  {formatIdr(tracking.total)}
                </span>
              </div>
            </div>
          </div>

          {tracking.status === 'pending_payment' && (
            <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-base font-semibold text-slate-900">
                Instruksi Pembayaran
              </h2>

              {tracking.paymentMethod === 'qris' && (
                <div className="bg-white border border-slate-200 rounded-lg p-5 flex flex-col sm:flex-row items-center gap-5">
                  <div className="w-32 h-32 rounded-lg border border-slate-200 bg-white flex flex-col items-center justify-center text-slate-800 shrink-0">
                    <QrCode className="w-20 h-20 stroke-[1.25]" />
                  </div>
                  <div className="text-sm space-y-1.5">
                    <p className="font-semibold text-slate-900">
                      {storeSettings.qrisLabel}
                    </p>
                    <p className="text-slate-600">
                      Nominal pembayaran:{' '}
                      <strong className="text-slate-900 tabular-nums">
                        {formatIdr(tracking.total)}
                      </strong>
                    </p>
                    <p className="text-xs text-slate-500 leading-relaxed">
                      Setelah melakukan pembayaran QRIS atau konfirmasi, tekan
                      tombol WhatsApp di bawah agar admin segera mengemas
                      pesanan Anda.
                    </p>
                  </div>
                </div>
              )}

              {tracking.paymentMethod === 'bank_transfer' && (
                <div className="space-y-2.5">
                  {storeSettings.bankAccounts.map((acc) => (
                    <div
                      key={acc.accountNumber}
                      className="bg-white border border-slate-200 rounded-lg p-4 flex items-center justify-between gap-4"
                    >
                      <div>
                        <p className="text-xs font-semibold text-slate-500">
                          Bank {acc.bank} · a.n. {acc.accountHolder}
                        </p>
                        <p className="text-base font-bold text-slate-900 tabular-nums mt-0.5">
                          {acc.accountNumber}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleCopy(acc.accountNumber)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:border-slate-900 cursor-pointer"
                      >
                        {copiedAccount === acc.accountNumber ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-emerald-600" />
                            <span>Disalin</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Salin</span>
                          </>
                        )}
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {tracking.paymentMethod === 'cod' && (
                <div className="bg-white border border-slate-200 rounded-lg p-4 text-sm text-slate-700 leading-relaxed">
                  <p className="font-semibold text-slate-900 mb-1">
                    Pembayaran di Tempat (COD)
                  </p>
                  <p>{storeSettings.codNote}</p>
                  <p className="mt-2 font-medium text-slate-900 tabular-nums">
                    Siapkan uang pas sejumlah {formatIdr(tracking.total)}.
                  </p>
                </div>
              )}

              {tracking.paymentMethod === 'gateway' && (
                <div className="bg-white border border-slate-200 rounded-lg p-4 text-sm text-slate-700">
                  {gatewayRedirectUrl ? (
                    <a
                      href={gatewayRedirectUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white font-semibold"
                    >
                      Lanjutkan Pembayaran Otomatis
                    </a>
                  ) : (
                    <p>
                      Pesanan tercatat. Untuk pembayaran instan saat gateway
                      belum aktif, silakan konfirmasi melalui WhatsApp admin
                      untuk menerima tautan pembayaran atau QRIS.
                    </p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap gap-3 pt-2">
                <a
                  href={`https://wa.me/${storeSettings.whatsappAdmin.replace(/\D/g, '')}?text=${waMessage}`}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>Konfirmasi via WhatsApp</span>
                </a>
                <button
                  type="button"
                  onClick={onBackToShop}
                  className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-800 text-sm font-medium hover:border-slate-900 transition-colors cursor-pointer"
                >
                  <Package className="w-4 h-4" />
                  <span>Belanja Lagi</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
