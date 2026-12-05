import { useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  Minus,
  Plus,
  ShoppingCart,
  Ticket,
  Trash2,
} from 'lucide-react';
import {
  formatCompactIdr,
  type CartItem,
  type Product,
  type ProductVariant,
  type Promo,
  type StoreSettings,
} from '../types';
import { ImageWithFallback } from './ImageWithFallback';
import { VoucherModal } from './VoucherModal';

interface CartDrawerProps {
  open: boolean;
  items: CartItem[];
  products: Product[];
  storeSettings: StoreSettings;
  appliedPromo: Promo | null;
  appliedShippingPromo: Promo | null;
  onApplyPromo: (promo: Promo | null) => void;
  onApplyShippingPromo: (promo: Promo | null) => void;
  onClose: () => void;
  onToggleItem: (key: string) => void;
  onToggleAll: (checked: boolean) => void;
  onUpdateQty: (key: string, quantity: number) => void;
  onChangeVariant: (oldKey: string, product: Product, variant: ProductVariant) => void;
  onRemoveItem: (key: string) => void;
  onCheckout: () => void;
}

export function CartDrawer({
  open,
  items,
  products,
  storeSettings,
  appliedPromo,
  appliedShippingPromo,
  onApplyPromo,
  onApplyShippingPromo,
  onClose,
  onToggleItem,
  onToggleAll,
  onUpdateQty,
  onChangeVariant,
  onRemoveItem,
  onCheckout,
}: CartDrawerProps) {
  const [showVoucherModal, setShowVoucherModal] = useState(false);

  if (!open) return null;

  const selectedItems = items.filter((item) => item.selected);
  const allSelected = items.length > 0 && selectedItems.length === items.length;
  const subtotal = selectedItems.reduce(
    (sum, item) => sum + item.price * item.quantity,
    0,
  );
  const totalQty = selectedItems.reduce((sum, item) => sum + item.quantity, 0);
  const allQty = items.reduce((sum, item) => sum + item.quantity, 0);

  let discount = 0;
  if (appliedPromo && subtotal >= appliedPromo.minSpend && subtotal > 0) {
    discount =
      appliedPromo.type === 'percent'
        ? Math.round((subtotal * appliedPromo.value) / 100)
        : Math.round(appliedPromo.value);
    discount = Math.min(subtotal, Math.max(0, discount));
  }
  const finalTotal = Math.max(0, subtotal - discount);

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex justify-center"
      role="dialog"
      aria-modal="true"
      aria-label="Keranjang Saya"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-[#f5f5f5] h-full flex flex-col sm:border-x sm:border-slate-200 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-white border-b border-slate-200 px-3 sm:px-5 h-14 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onClose}
              aria-label="Kembali"
              className="p-1.5 -ml-1.5 text-slate-900 hover:bg-slate-100 rounded-lg cursor-pointer"
            >
              <ArrowLeft className="w-5 h-5" />
            </button>
            <div className="flex items-baseline gap-1.5">
              <h2 className="text-lg font-medium text-slate-900">
                Keranjang Saya
              </h2>
              <span className="text-sm text-slate-500 tabular-nums">
                ({allQty})
              </span>
            </div>
          </div>

          {selectedItems.length > 0 && (
            <button
              type="button"
              onClick={() => {
                selectedItems.forEach((item) => onRemoveItem(item.key));
              }}
              className="text-xs font-medium text-slate-500 hover:text-red-600 cursor-pointer"
            >
              Hapus ({selectedItems.length})
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto py-2 space-y-2">
          {items.length === 0 ? (
            <div className="h-full bg-white flex flex-col items-center justify-center text-center px-6 py-16">
              <ShoppingCart className="w-12 h-12 text-slate-300 mb-3 stroke-[1.5]" />
              <p className="text-sm font-medium text-slate-800">
                Keranjang kamu masih kosong
              </p>
              <p className="mt-1 text-xs text-slate-500 max-w-xs">
                Pilih aroma Parfum Sarjana favoritmu untuk mulai berbelanja.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-5 px-5 py-2.5 rounded-lg bg-black text-white text-xs font-semibold hover:bg-neutral-800 cursor-pointer"
              >
                Mulai Belanja
              </button>
            </div>
          ) : (
            items.map((item) => {
              const matchedProduct = products.find(
                (p) => p.id === item.productId,
              );
              const variants = matchedProduct?.variants || [];
              const minQty = Math.max(1, matchedProduct?.minOrderQty || 1);
              const maxQty =
                matchedProduct?.maxOrderQty && matchedProduct.maxOrderQty > 0
                  ? Math.min(item.stock, matchedProduct.maxOrderQty)
                  : item.stock;
              const hasItemDiscount =
                item.originalPrice && item.originalPrice > item.price;

              return (
                <div
                  key={item.key}
                  className="bg-white px-3 sm:px-4 py-3.5 flex items-center gap-3 border-y border-slate-100"
                >
                  <input
                    type="checkbox"
                    checked={item.selected}
                    onChange={() => onToggleItem(item.key)}
                    aria-label={`Pilih ${item.title}`}
                    className="w-4 h-4 sm:w-5 sm:h-5 accent-black rounded border-slate-300 shrink-0 cursor-pointer"
                  />

                  <div className="w-20 h-20 rounded-lg overflow-hidden bg-slate-50 border border-slate-100 shrink-0">
                    <ImageWithFallback
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-full h-full object-cover"
                    />
                  </div>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-xs sm:text-sm text-slate-900 font-normal truncate">
                        {item.title}
                      </h3>
                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.key)}
                        aria-label={`Hapus ${item.title}`}
                        className="text-slate-400 hover:text-red-600 p-0.5 shrink-0 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-2">
                      {matchedProduct && variants.length > 1 ? (
                        <div className="relative inline-flex items-center">
                          <select
                            aria-label={`Pilih varian ${item.title}`}
                            value={item.variantId}
                            onChange={(e) => {
                              const nextVariant = variants.find(
                                (v) => v.id === e.target.value,
                              );
                              if (nextVariant) {
                                onChangeVariant(
                                  item.key,
                                  matchedProduct,
                                  nextVariant,
                                );
                              }
                            }}
                            className="appearance-none bg-slate-100 hover:bg-slate-200/80 text-slate-700 text-xs font-medium pl-2.5 pr-6 py-1 rounded cursor-pointer focus:outline-none"
                          >
                            {variants.map((v) => (
                              <option
                                key={v.id}
                                value={v.id}
                                disabled={v.stock <= 0}
                              >
                                {v.label}
                              </option>
                            ))}
                          </select>
                          <ChevronDown className="w-3.5 h-3.5 text-slate-500 absolute right-1.5 pointer-events-none" />
                        </div>
                      ) : (
                        <span className="inline-flex items-center gap-1 bg-slate-100 text-slate-700 text-xs font-medium px-2.5 py-1 rounded">
                          {item.variantLabel}
                        </span>
                      )}
                      {item.sku && (
                        <span className="text-[10px] text-slate-400 tabular-nums">
                          SKU: {item.sku}
                        </span>
                      )}
                    </div>

                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-baseline gap-1.5 flex-wrap">
                        <span className="text-[#ee4d2d] text-sm sm:text-base font-bold tabular-nums">
                          {formatCompactIdr(item.price)}
                        </span>
                        {hasItemDiscount && (
                          <span className="text-[11px] text-slate-400 line-through tabular-nums">
                            {formatCompactIdr(Number(item.originalPrice))}
                          </span>
                        )}
                      </div>

                      <div className="inline-flex items-center border border-slate-200 rounded overflow-hidden">
                        <button
                          type="button"
                          disabled={item.quantity <= minQty}
                          onClick={() =>
                            onUpdateQty(
                              item.key,
                              Math.max(minQty, item.quantity - 1),
                            )
                          }
                          aria-label="Kurangi"
                          className="w-7 h-6 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="min-w-[28px] px-2 h-6 bg-slate-100 inline-flex items-center justify-center text-xs font-semibold text-slate-900 tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={item.quantity >= maxQty}
                          onClick={() =>
                            onUpdateQty(
                              item.key,
                              Math.min(maxQty, item.quantity + 1),
                            )
                          }
                          aria-label="Tambah"
                          className="w-7 h-6 inline-flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
        </div>

        <div className="bg-white border-t border-slate-200 shrink-0">
          <button
            type="button"
            onClick={() => setShowVoucherModal(true)}
            className="w-full px-3 sm:px-4 py-3 border-b border-slate-100 flex items-center justify-between text-left hover:bg-slate-50/70 transition-colors cursor-pointer"
          >
            <div className="flex items-center gap-2">
              <Ticket className="w-4 h-4 text-[#ee4d2d]" />
              <span className="text-xs sm:text-sm font-medium text-slate-900">
                Voucher
              </span>
            </div>
            <div className="flex items-center gap-1.5 flex-wrap justify-end">
              {appliedPromo && discount > 0 && (
                <span className="border border-[#ee4d2d] text-[#ee4d2d] text-[11px] font-medium px-1.5 py-0.5 rounded-[3px] tabular-nums">
                  -{formatCompactIdr(discount)}
                </span>
              )}
              {appliedShippingPromo && (
                <span className="border border-[#00bfa5] text-[#009688] text-[11px] font-medium px-1.5 py-0.5 rounded-[3px] tabular-nums">
                  Gratis Ongkir s.d. {formatCompactIdr(appliedShippingPromo.value)}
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

          <div className="px-3 sm:px-4 py-3 flex items-center justify-between gap-3">
            <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={(e) => onToggleAll(e.target.checked)}
                className="w-4 h-4 sm:w-5 sm:h-5 accent-black rounded cursor-pointer"
              />
              <span>Semua</span>
            </label>

            <div className="flex items-center gap-3">
              <span className="text-base sm:text-lg font-bold text-[#ee4d2d] tabular-nums">
                {formatCompactIdr(finalTotal)}
              </span>
              <button
                type="button"
                disabled={selectedItems.length === 0}
                onClick={onCheckout}
                className="px-5 py-2.5 rounded-lg bg-black text-white text-xs sm:text-sm font-semibold hover:bg-neutral-800 transition-colors disabled:opacity-40 disabled:cursor-not-allowed whitespace-nowrap shrink-0 cursor-pointer"
              >
                Checkout ({totalQty})
              </button>
            </div>
          </div>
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
    </div>
  );
}
