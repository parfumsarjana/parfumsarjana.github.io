import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Banknote,
  Check,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  MapPin,
  QrCode,
  Search,
  TicketCheck,
  Truck,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  serverTimestamp,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../firebase';
import {
  formatCompactIdr,
  type AreaOption,
  type CartItem,
  type CourierRate,
  type PaymentMethod,
  type Promo,
  type StoreSettings,
} from '../types';
import { ImageWithFallback } from './ImageWithFallback';
import { VoucherModal } from './VoucherModal';

const ADDRESS_STORAGE_KEY = 'ps_shop_address_v1';

interface CheckoutViewProps {
  items: CartItem[];
  storeSettings: StoreSettings;
  appliedPromo: Promo | null;
  appliedShippingPromo: Promo | null;
  onApplyPromo: (promo: Promo | null) => void;
  onApplyShippingPromo: (promo: Promo | null) => void;
  onBack: () => void;
  onOrderCreated: (result: {
    orderCode: string;
    whatsappLast4: string;
    gatewayRedirectUrl?: string | null;
    biteshipOrderId?: string | null;
    biteshipError?: string | null;
  }) => void;
}

function generateOrderCode(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 6; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)];
  }
  return `PS-${y}${m}${d}-${suffix}`;
}

const PAYMENT_LABEL_MAP: Record<PaymentMethod, string> = {
  qris: 'QRIS',
  bank_transfer: 'Transfer Bank',
  cod: 'COD (Bayar di Tempat)',
  gateway: 'Payment Gateway',
};

export function CheckoutView({
  items,
  storeSettings,
  appliedPromo,
  appliedShippingPromo,
  onApplyPromo,
  onApplyShippingPromo,
  onBack,
  onOrderCreated,
}: CheckoutViewProps) {
  const [customerName, setCustomerName] = useState('');
  const [customerWhatsapp, setCustomerWhatsapp] = useState('');
  const [areaQuery, setAreaQuery] = useState('');
  const [areaResults, setAreaResults] = useState<AreaOption[]>([]);
  const [areaMode, setAreaMode] = useState<'biteship' | 'estimator'>('estimator');
  const [selectedArea, setSelectedArea] = useState<AreaOption | null>(null);
  const [postalCode, setPostalCode] = useState('');
  const [address, setAddress] = useState('');
  const [notes, setNotes] = useState('');

  const [rates, setRates] = useState<CourierRate[]>([]);
  const [ratesMode, setRatesMode] = useState<'biteship' | 'estimator'>('estimator');
  const [biteshipEnv, setBiteshipEnv] = useState<'test' | 'live' | 'custom' | 'none'>('none');
  const [loadingRates, setLoadingRates] = useState(false);
  const [selectedRateId, setSelectedRateId] = useState<string>('pickup_ums');

  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>('qris');
  const [gatewayConfigured, setGatewayConfigured] = useState(false);

  const [showAddressModal, setShowAddressModal] = useState(false);
  const [showShippingModal, setShowShippingModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false);
  const [showVoucherModal, setShowVoucherModal] = useState(false);
  const [addressError, setAddressError] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    try {
      const saved = localStorage.getItem(ADDRESS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.customerName) setCustomerName(parsed.customerName);
        if (parsed.customerWhatsapp) setCustomerWhatsapp(parsed.customerWhatsapp);
        if (parsed.areaQuery) setAreaQuery(parsed.areaQuery);
        if (parsed.selectedArea) setSelectedArea(parsed.selectedArea);
        if (parsed.postalCode) setPostalCode(parsed.postalCode);
        if (parsed.address) setAddress(parsed.address);
      }
    } catch {
      // Ignore storage errors
    }
  }, []);

  const persistAddress = () => {
    try {
      localStorage.setItem(
        ADDRESS_STORAGE_KEY,
        JSON.stringify({
          customerName,
          customerWhatsapp,
          areaQuery,
          selectedArea,
          postalCode,
          address,
        }),
      );
    } catch {
      // Ignore storage errors
    }
  };

  const subtotal = items.reduce((sum, i) => sum + i.price * i.quantity, 0);
  const rawOriginalSubtotal = items.reduce((sum, i) => {
    const unitOriginal =
      i.originalPrice && i.originalPrice > i.price ? i.originalPrice : i.price;
    return sum + unitOriginal * i.quantity;
  }, 0);
  const productSavings = Math.max(0, rawOriginalSubtotal - subtotal);

  const totalWeightGrams = Math.max(
    100,
    items.reduce((sum, i) => sum + i.weightGrams * i.quantity, 0),
  );

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        setGatewayConfigured(Boolean(d.paymentGatewayConfigured));
        if (d.biteshipEnv) setBiteshipEnv(d.biteshipEnv);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    const q = areaQuery.trim();
    if (q.length < 2 || (selectedArea && q === selectedArea.name)) {
      setAreaResults([]);
      return;
    }
    const timer = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/shipping/areas?q=${encodeURIComponent(q)}`,
        );
        if (res.ok) {
          const data = await res.json();
          setAreaMode(data.mode || 'estimator');
          setAreaResults(data.areas || []);
        }
      } catch {
        setAreaResults([]);
      }
    }, 280);
    return () => window.clearTimeout(timer);
  }, [areaQuery, selectedArea]);

  useEffect(() => {
    const cleanPostal = postalCode.replace(/\D/g, '').slice(0, 5);
    const loadRates = async () => {
      setLoadingRates(true);
      try {
        const res = await fetch('/api/shipping/rates', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            originPostalCode: storeSettings.originPostalCode || '57169',
            destinationPostalCode: cleanPostal,
            destinationAreaId: selectedArea?.id,
            weightGrams: totalWeightGrams,
            subtotal,
          }),
        });
        if (res.ok) {
          const data = await res.json();
          const nextRates: CourierRate[] = data.rates || [];
          setRates(nextRates);
          setRatesMode(data.mode || 'estimator');
          if (!nextRates.some((r) => r.id === selectedRateId)) {
            setSelectedRateId(nextRates[0]?.id || 'pickup_ums');
          }
        }
      } catch {
        // Keep current rates on transient network error
      } finally {
        setLoadingRates(false);
      }
    };
    loadRates();
  }, [
    postalCode,
    selectedArea,
    totalWeightGrams,
    subtotal,
    storeSettings.originPostalCode,
    selectedRateId,
  ]);

  const selectedRate =
    rates.find((r) => r.id === selectedRateId) || rates[0] || null;
  const shippingCost = selectedRate ? selectedRate.price : 0;

  let productVoucherDiscount = 0;
  if (
    appliedPromo &&
    appliedPromo.type !== 'shipping' &&
    subtotal >= appliedPromo.minSpend
  ) {
    productVoucherDiscount =
      appliedPromo.type === 'percent'
        ? Math.round((subtotal * appliedPromo.value) / 100)
        : Math.round(appliedPromo.value);
    productVoucherDiscount = Math.min(
      subtotal,
      Math.max(0, productVoucherDiscount),
    );
  }

  let shippingDiscount = 0;
  if (
    appliedShippingPromo &&
    appliedShippingPromo.type === 'shipping' &&
    subtotal >= appliedShippingPromo.minSpend &&
    shippingCost > 0
  ) {
    shippingDiscount = Math.min(
      shippingCost,
      Math.max(0, Math.round(appliedShippingPromo.value)),
    );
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

  const handleSaveAddress = (e: React.FormEvent) => {
    e.preventDefault();
    setAddressError('');
    if (customerName.trim().length < 2) {
      setAddressError('Mohon isi nama lengkap penerima.');
      return;
    }
    if (customerWhatsapp.replace(/\D/g, '').length < 8) {
      setAddressError('Mohon isi nomor WhatsApp aktif yang valid.');
      return;
    }
    if (postalCode.replace(/\D/g, '').length !== 5) {
      setAddressError('Mohon pilih kecamatan atau isi 5 digit kode pos.');
      return;
    }
    if (address.trim().length < 5) {
      setAddressError('Mohon isi alamat lengkap pengiriman.');
      return;
    }
    persistAddress();
    setShowAddressModal(false);
    setErrorMsg('');
  };

  const handleSubmitOrder = async () => {
    setErrorMsg('');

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
      setAddressError('Lengkapi data alamat & nomor WhatsApp terlebih dahulu.');
      setShowAddressModal(true);
      return;
    }
    if (!selectedRate) {
      setErrorMsg('Mohon pilih metode pengiriman.');
      return;
    }
    if (items.length === 0) {
      setErrorMsg('Tidak ada produk yang dipilih.');
      return;
    }

    persistAddress();
    setSubmitting(true);
    const orderCode = generateOrderCode();
    const whatsappLast4 = waDigits.slice(-4).padStart(4, '0');
    const recipientInitial =
      cleanName
        .split(/\s+/)
        .map((part, idx) =>
          idx === 0 ? part : `${part[0]?.toUpperCase() || ''}.`,
        )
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

      let gatewayRedirectUrl: string | null = null;
      try {
        const payRes = await fetch('/api/payments/create', {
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
        }
      } catch {
        // Proceed cleanly to manual payment confirmation screen
      }

      let biteshipOrderId: string | null = null;
      let biteshipError: string | null = null;
      if (biteshipEnv === 'test' && selectedRate.type === 'courier') {
        try {
          const bRes = await fetch('/api/shipping/orders', {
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
            biteshipError =
              bData.error || 'Gagal mengirim test order ke Biteship.';
          }
        } catch {
          biteshipError = 'Gagal menghubungi API Biteship.';
        }
      }

      onOrderCreated({
        orderCode,
        whatsappLast4,
        gatewayRedirectUrl,
        biteshipOrderId,
        biteshipError,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `orders/${orderCode}`);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f5f5f5] flex flex-col">
      <header className="sticky top-0 z-30 bg-white border-b border-slate-200">
        <div className="max-w-2xl mx-auto px-3 sm:px-4 h-14 flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            aria-label="Kembali"
            className="p-1.5 -ml-1.5 text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-lg font-medium text-slate-900">Checkout</h1>
        </div>
      </header>

      <div className="max-w-2xl w-full mx-auto px-0 sm:px-4 py-2.5 space-y-2.5 flex-1 pb-24">
        <button
          type="button"
          onClick={() => {
            setAddressError('');
            setShowAddressModal(true);
          }}
          className="w-full bg-white sm:rounded-xl p-4 border-y sm:border border-slate-200 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <div className="flex items-start gap-2.5 min-w-0">
            <MapPin className="w-4 h-4 text-[#ee4d2d] shrink-0 mt-0.5" />
            {hasValidAddress ? (
              <div className="min-w-0">
                <p className="text-sm text-slate-900 leading-snug">
                  <span className="font-semibold">{customerName}</span>{' '}
                  <span className="text-slate-500 text-xs sm:text-sm tabular-nums">
                    ({customerWhatsapp})
                  </span>
                </p>
                <p className="text-xs sm:text-sm text-slate-700 mt-1 leading-relaxed">
                  {address}
                </p>
                <p className="text-xs text-slate-500 uppercase mt-0.5">
                  {selectedArea?.name || areaQuery || 'Solo Raya'}, ID {postalCode}
                </p>
              </div>
            ) : (
              <div>
                <p className="text-sm font-semibold text-[#ee4d2d]">
                  Isi Alamat Pengiriman
                </p>
                <p className="text-xs text-slate-500 mt-0.5">
                  Masukkan nama penerima, WhatsApp, kecamatan/kode pos, dan alamat
                </p>
              </div>
            )}
          </div>
          <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
        </button>

        <section className="bg-white sm:rounded-xl border-y sm:border border-slate-200 divide-y divide-slate-100">
          <div className="p-4 space-y-3.5">
            {items.map((item) => {
              const hasItemDiscount =
                item.originalPrice && item.originalPrice > item.price;
              return (
                <div key={item.key} className="flex gap-3 items-start">
                  <div className="w-16 h-16 rounded-md overflow-hidden bg-slate-50 border border-slate-100 shrink-0">
                    <ImageWithFallback
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-xs sm:text-sm text-slate-900 line-clamp-1">
                      {item.title}
                    </p>
                    <p className="text-xs text-slate-500 mt-0.5">
                      {item.variantLabel}
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[#ee4d2d] text-sm font-semibold tabular-nums">
                          {formatCompactIdr(item.price)}
                        </span>
                        <TicketCheck className="w-3.5 h-3.5 text-[#ee4d2d] shrink-0" />
                        {hasItemDiscount && (
                          <span className="text-xs text-slate-400 line-through tabular-nums">
                            {formatCompactIdr(Number(item.originalPrice))}
                          </span>
                        )}
                      </div>
                      <span className="text-xs text-slate-600 tabular-nums">
                        x{item.quantity}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="px-4 py-3 flex items-center justify-between gap-3">
            <label
              htmlFor="checkout-seller-note"
              className="text-xs sm:text-sm text-slate-800 shrink-0"
            >
              Pesan untuk Penjual
            </label>
            <div className="flex-1 flex items-center justify-end gap-1 min-w-0">
              <input
                id="checkout-seller-note"
                type="text"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Tinggalkan pesan"
                className="w-full text-right text-xs sm:text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none bg-transparent"
              />
              <ChevronRight className="w-4 h-4 text-slate-400 shrink-0" />
            </div>
          </div>
        </section>

        <section className="bg-white sm:rounded-xl p-4 border-y sm:border border-slate-200 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-sm font-medium text-slate-900">
              Opsi Pengiriman
            </h2>
            <button
              type="button"
              onClick={() => setShowShippingModal(true)}
              className="inline-flex items-center gap-0.5 text-xs text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <span>Lihat Semua</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setShowShippingModal(true)}
            className="w-full rounded-lg border border-[#00bfa5]/45 bg-[#f2fbf9] p-3 relative overflow-hidden text-left hover:border-[#00bfa5] transition-colors cursor-pointer"
          >
            <span className="absolute top-0 left-0 w-5 h-5 bg-[#00bfa5] text-white flex items-center justify-center rounded-br-lg">
              <Check className="w-3 h-3 stroke-[3]" />
            </span>

            {loadingRates ? (
              <p className="pl-4 text-xs text-slate-500">
                Menghitung tarif pengiriman...
              </p>
            ) : selectedRate ? (
              <div className="pl-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#009688]">
                    <Truck className="w-4 h-4 text-[#00bfa5] shrink-0" />
                    <span>{selectedRate.duration}</span>
                  </div>
                  <div className="flex items-center gap-1.5 tabular-nums">
                    {shippingDiscount > 0 && (
                      <span className="text-xs text-slate-400 line-through">
                        {formatCompactIdr(shippingCost)}
                      </span>
                    )}
                    <span className="text-xs sm:text-sm font-semibold text-slate-900">
                      {finalShippingCost === 0
                        ? 'Rp0'
                        : formatCompactIdr(finalShippingCost)}
                    </span>
                    {shippingDiscount > 0 && (
                      <TicketCheck className="w-4 h-4 text-[#00bfa5]" />
                    )}
                  </div>
                </div>
                <p className="text-xs text-slate-700 mt-1">
                  {selectedRate.courierName} — {selectedRate.serviceName}
                </p>
              </div>
            ) : (
              <p className="pl-4 text-xs text-slate-500">
                Pilih opsi pengiriman
              </p>
            )}
          </button>
        </section>

        <button
          type="button"
          onClick={() => setShowVoucherModal(true)}
          className="w-full bg-white sm:rounded-xl px-4 py-3.5 border-y sm:border border-slate-200 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <div className="flex items-center gap-2">
            <TicketCheck className="w-4 h-4 text-[#ee4d2d]" />
            <span className="text-sm text-slate-900">Voucher</span>
          </div>
          <div className="flex items-center gap-1.5 flex-wrap justify-end">
            {appliedPromo && productVoucherDiscount > 0 && (
              <span className="border border-[#ee4d2d] text-[#ee4d2d] text-[11px] font-medium px-1.5 py-0.5 rounded-[3px] tabular-nums">
                -{formatCompactIdr(productVoucherDiscount)}
              </span>
            )}
            {appliedShippingPromo && (
              <span className="border border-[#00bfa5] text-[#009688] text-[11px] font-medium px-1.5 py-0.5 rounded-[3px] tabular-nums">
                Gratis Ongkir{' '}
                {shippingDiscount > 0
                  ? `-${formatCompactIdr(shippingDiscount)}`
                  : `s.d. ${formatCompactIdr(appliedShippingPromo.value)}`}
              </span>
            )}
            {!appliedPromo && !appliedShippingPromo && (
              <span className="text-xs text-slate-400">
                Pilih/masukkan kode
              </span>
            )}
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setShowPaymentModal(true)}
          className="w-full bg-white sm:rounded-xl px-4 py-3.5 border-y sm:border border-slate-200 flex items-center justify-between gap-3 text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
        >
          <span className="text-sm text-slate-900">Metode Pembayaran</span>
          <div className="flex items-center gap-1.5">
            <span className="text-xs sm:text-sm font-medium text-slate-700">
              {PAYMENT_LABEL_MAP[paymentMethod]}
            </span>
            <span className="text-xs text-slate-400 hidden sm:inline">
              · Lihat Semua
            </span>
            <ChevronRight className="w-4 h-4 text-slate-400" />
          </div>
        </button>

        <section className="bg-white sm:rounded-xl p-4 border-y sm:border border-slate-200 space-y-2">
          <h2 className="text-sm font-semibold text-slate-900 mb-2">
            Rincian Pembayaran
          </h2>

          <div className="flex justify-between text-xs sm:text-sm text-slate-600">
            <span>Subtotal Pesanan</span>
            <span className="tabular-nums text-slate-900">
              {formatCompactIdr(rawOriginalSubtotal)}
            </span>
          </div>

          <div className="flex justify-between text-xs sm:text-sm text-slate-600">
            <span>Subtotal Pengiriman</span>
            <span className="tabular-nums text-slate-900">
              {formatCompactIdr(shippingCost)}
            </span>
          </div>

          {productSavings > 0 && (
            <div className="flex justify-between text-xs sm:text-sm text-slate-600">
              <span>Diskon Produk</span>
              <span className="tabular-nums text-[#ee4d2d]">
                -{formatCompactIdr(productSavings)}
              </span>
            </div>
          )}

          {shippingDiscount > 0 && (
            <div className="flex justify-between text-xs sm:text-sm text-slate-600">
              <span>Total Diskon Pengiriman</span>
              <span className="tabular-nums text-[#ee4d2d]">
                -{formatCompactIdr(shippingDiscount)}
              </span>
            </div>
          )}

          {productVoucherDiscount > 0 && (
            <div className="flex justify-between text-xs sm:text-sm text-slate-600">
              <span>Voucher Diskon</span>
              <span className="tabular-nums text-[#ee4d2d]">
                -{formatCompactIdr(productVoucherDiscount)}
              </span>
            </div>
          )}

          <div className="pt-2.5 mt-1 border-t border-slate-100 flex justify-between items-baseline">
            <span className="text-sm font-semibold text-slate-900">
              Total Pembayaran
            </span>
            <span className="text-base font-bold text-slate-900 tabular-nums">
              {formatCompactIdr(grandTotal)}
            </span>
          </div>
        </section>

        {errorMsg && (
          <p className="mx-3 sm:mx-0 text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-lg px-3.5 py-2.5">
            {errorMsg}
          </p>
        )}
      </div>

      <div className="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200">
        <div className="max-w-2xl mx-auto px-4 py-2.5 flex items-center justify-end gap-4">
          <div className="text-right">
            <p className="text-xs sm:text-sm text-slate-700">
              Total{' '}
              <span className="text-base sm:text-lg font-bold text-[#ee4d2d] tabular-nums">
                {formatCompactIdr(grandTotal)}
              </span>
            </p>
            {totalSavings > 0 && (
              <p className="text-[11px] text-[#ee4d2d] font-medium tabular-nums">
                Hemat {formatCompactIdr(totalSavings)}
              </p>
            )}
          </div>

          <button
            type="button"
            disabled={submitting || items.length === 0}
            onClick={handleSubmitOrder}
            className="px-6 py-3 rounded-lg bg-black text-white text-sm font-semibold hover:bg-neutral-800 transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
          >
            {submitting ? 'Memproses...' : 'Buat Pesanan'}
          </button>
        </div>
      </div>

      <VoucherModal
        open={showVoucherModal}
        subtotal={subtotal}
        vouchers={storeSettings.publicVouchers || []}
        appliedPromo={appliedPromo}
        appliedShippingPromo={appliedShippingPromo}
        onSelectPromo={onApplyPromo}
        onSelectShippingPromo={onApplyShippingPromo}
        onClose={() => setShowVoucherModal(false)}
      />

      {showAddressModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowAddressModal(false)}
        >
          <form
            onSubmit={handleSaveAddress}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-t-2xl sm:rounded-2xl max-h-[90vh] overflow-y-auto p-5 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-900">
                Alamat Pengiriman
              </h3>
              <button
                type="button"
                onClick={() => setShowAddressModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {addressError && (
              <p className="text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {addressError}
              </p>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Penerima
                </label>
                <input
                  type="text"
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Nama lengkap"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:border-black focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nomor WhatsApp
                </label>
                <input
                  type="tel"
                  required
                  value={customerWhatsapp}
                  onChange={(e) => setCustomerWhatsapp(e.target.value)}
                  placeholder="0851xxxxxxxx"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:border-black focus:outline-none tabular-nums"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="sm:col-span-2 relative">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kecamatan / Kota Tujuan
                </label>
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={areaQuery}
                    onChange={(e) => {
                      setAreaQuery(e.target.value);
                      setSelectedArea(null);
                    }}
                    placeholder="Ketik kecamatan (mis. Kartasura)"
                    className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border border-slate-200 focus:border-black focus:outline-none"
                  />
                </div>
                {areaResults.length > 0 && (
                  <div className="absolute z-20 mt-1 w-full bg-white border border-slate-200 rounded-lg shadow-lg max-h-48 overflow-y-auto divide-y divide-slate-100">
                    {areaResults.map((area) => (
                      <button
                        key={area.id}
                        type="button"
                        onClick={() => {
                          setSelectedArea(area);
                          setAreaQuery(area.name);
                          if (area.postal_code) {
                            setPostalCode(String(area.postal_code));
                          }
                          setAreaResults([]);
                        }}
                        className="w-full text-left px-3 py-2 text-xs hover:bg-slate-50 cursor-pointer"
                      >
                        <p className="font-medium text-slate-900">{area.name}</p>
                        <p className="text-slate-500">
                          Kode Pos {area.postal_code}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
                <p className="mt-1 text-[11px] text-slate-400">
                  {areaMode === 'biteship'
                    ? 'Pencarian wilayah Biteship aktif'
                    : 'Pilih kecamatan atau isi kode pos tujuan'}
                </p>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kode Pos (5 digit)
                </label>
                <input
                  type="text"
                  required
                  maxLength={5}
                  value={postalCode}
                  onChange={(e) =>
                    setPostalCode(e.target.value.replace(/\D/g, '').slice(0, 5))
                  }
                  placeholder="57165"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:border-black focus:outline-none tabular-nums"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Alamat Lengkap
              </label>
              <textarea
                rows={2}
                required
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="Nama jalan, nomor rumah/kos, RT/RW, patokan"
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 focus:border-black focus:outline-none"
              />
            </div>

            <button
              type="submit"
              className="w-full py-3 rounded-lg bg-black text-white text-sm font-semibold hover:bg-neutral-800 cursor-pointer"
            >
              Simpan Alamat
            </button>
          </form>
        </div>
      )}

      {showShippingModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowShippingModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-t-2xl sm:rounded-2xl max-h-[85vh] overflow-y-auto p-5 space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <div>
                <h3 className="text-base font-semibold text-slate-900">
                  Pilih Opsi Pengiriman
                </h3>
                <p className="text-xs text-slate-500">
                  Total berat {totalWeightGrams}g ·{' '}
                  {ratesMode === 'biteship' ? 'Tarif Biteship' : 'Estimasi Ongkir'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowShippingModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {rates.map((rate) => {
                const selected = rate.id === selectedRateId;
                return (
                  <button
                    key={rate.id}
                    type="button"
                    onClick={() => {
                      setSelectedRateId(rate.id);
                      setShowShippingModal(false);
                    }}
                    className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      selected
                        ? 'border-[#00bfa5] bg-[#f2fbf9]'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">
                        {rate.courierName} — {rate.serviceName}
                      </p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {rate.description} · Estimasi {rate.duration}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="text-sm font-bold text-[#ee4d2d] tabular-nums">
                        {rate.price === 0 ? 'Rp0' : formatCompactIdr(rate.price)}
                      </span>
                      {selected && <Check className="w-4 h-4 text-[#00bfa5]" />}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {showPaymentModal && (
        <div
          className="fixed inset-0 z-50 bg-black/45 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowPaymentModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg bg-white rounded-t-2xl sm:rounded-2xl max-h-[85vh] overflow-y-auto p-5 space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <h3 className="text-base font-semibold text-slate-900">
                Pilih Metode Pembayaran
              </h3>
              <button
                type="button"
                onClick={() => setShowPaymentModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-2">
              {[
                {
                  id: 'qris' as PaymentMethod,
                  title: 'QRIS',
                  desc: 'Scan QR dari GoPay, OVO, Dana, ShopeePay, atau m-Banking',
                  icon: QrCode,
                },
                {
                  id: 'bank_transfer' as PaymentMethod,
                  title: 'Transfer Bank',
                  desc: 'Transfer ke rekening resmi BCA atau Mandiri',
                  icon: CreditCard,
                },
                {
                  id: 'cod' as PaymentMethod,
                  title: 'COD (Bayar di Tempat)',
                  desc: 'Bayar tunai saat paket diterima atau diambil di cabang',
                  icon: Banknote,
                },
                {
                  id: 'gateway' as PaymentMethod,
                  title: 'Payment Gateway',
                  desc: gatewayConfigured
                    ? 'Pembayaran otomatis terverifikasi (Midtrans)'
                    : 'Siap disambung ke Midtrans / Xendit via server key',
                  icon: CheckCircle2,
                },
              ].map((option) => {
                const Icon = option.icon;
                const active = paymentMethod === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(option.id);
                      setShowPaymentModal(false);
                    }}
                    className={`w-full flex items-center justify-between gap-3 p-3.5 rounded-xl border text-left transition-colors cursor-pointer ${
                      active
                        ? 'border-black bg-slate-50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <Icon className="w-5 h-5 text-slate-800 shrink-0 mt-0.5" />
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {option.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {option.desc}
                        </p>
                      </div>
                    </div>
                    {active && <Check className="w-4 h-4 text-black shrink-0" />}
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
