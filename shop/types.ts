export const ADMIN_EMAIL = 'samdhiwani123@gmail.com';

export const CATEGORIES = [
  'Semua',
  'Eau de Parfum',
  'Extrait de Parfum',
  'Fresh & Citrus',
  'Discovery Set',
  'Bundling',
] as const;

export type SortOption = 'popular' | 'newest' | 'price_asc' | 'price_desc';

export type PaymentMethod = 'qris' | 'bank_transfer' | 'cod' | 'gateway';
export type PaymentStatus = 'unpaid' | 'paid' | 'cod_pending' | 'refunded';
export type OrderStatus =
  | 'pending_payment'
  | 'packed'
  | 'shipped'
  | 'completed'
  | 'cancelled';

export interface ProductVariant {
  id: string;
  label: string;
  tier1Value?: string;
  tier2Value?: string;
  sku?: string;
  price: number;
  originalPrice?: number;
  stock: number;
  weightGrams: number;
}

export interface Product {
  id: string;
  title: string;
  slug: string;
  category: string;
  categories?: string[];
  description: string;
  notesTop: string;
  notesMiddle: string;
  notesBase: string;
  imageUrl: string;
  images?: string[];
  variantTier1Name?: string;
  variantTier2Name?: string;
  minOrderQty?: number;
  maxOrderQty?: number;
  variants: ProductVariant[];
  minPrice: number;
  maxPrice: number;
  totalStock: number;
  soldCount: number;
  featured: boolean;
  active: boolean;
  badgeText?: string;
  originalPrice?: number;
  promoLabel?: string;
  rating?: number;
  shippingEstimate?: string;
  locationLabel?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CartItem {
  key: string;
  productId: string;
  title: string;
  imageUrl: string;
  variantId: string;
  variantLabel: string;
  sku?: string;
  price: number;
  originalPrice?: number;
  weightGrams: number;
  stock: number;
  quantity: number;
  selected: boolean;
}

export interface AreaOption {
  id: string;
  name: string;
  postal_code: number;
  province: string;
  city: string;
  district: string;
}

export interface CourierRate {
  id: string;
  courierCode: string;
  courierName: string;
  serviceCode?: string;
  serviceName: string;
  description: string;
  duration: string;
  price: number;
  type: 'pickup' | 'courier';
}

export interface OrderItemSnapshot {
  productId: string;
  title: string;
  variantId: string;
  variantLabel: string;
  sku?: string;
  price: number;
  quantity: number;
  weightGrams: number;
  imageUrl: string;
}

export interface Order {
  orderCode: string;
  customerName: string;
  customerWhatsapp: string;
  address: string;
  areaName: string;
  postalCode: string;
  notes: string;
  items: OrderItemSnapshot[];
  totalWeightGrams: number;
  subtotal: number;
  shippingCost: number;
  discount: number;
  total: number;
  promoCode: string;
  shippingCourier: string;
  shippingService: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  trackingNumber: string;
  adminNote: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OrderTracking {
  orderCode: string;
  whatsappLast4: string;
  recipientInitial: string;
  cityLabel: string;
  itemCount: number;
  subtotal: number;
  shippingCost: number;
  discount: number;
  total: number;
  shippingCourier: string;
  shippingService: string;
  paymentMethod: PaymentMethod;
  paymentStatus: PaymentStatus;
  status: OrderStatus;
  trackingNumber: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BankAccount {
  bank: string;
  accountNumber: string;
  accountHolder: string;
}

export interface Promo {
  code: string;
  type: 'fixed' | 'percent' | 'shipping';
  value: number;
  minSpend: number;
  active: boolean;
  updatedAt?: unknown;
}

export interface StoreReview {
  id: string;
  reviewerName: string;
  rating: number;
  comment: string;
  variantNote?: string;
  dateLabel: string;
}

export interface StoreSettings {
  storeName: string;
  originPostalCode: string;
  originLabel: string;
  whatsappAdmin: string;
  bankAccounts: BankAccount[];
  qrisLabel: string;
  codNote: string;
  publicVouchers?: Promo[];
  storeAvatarUrl?: string;
  badgeLabel?: string;
  badgeColor?: string;
  promoLabel?: string;
  storeRating?: number;
  shippingEstimate?: string;
  locationLabel?: string;
  reviews?: StoreReview[];
  updatedAt?: unknown;
}

export function formatIdr(amount: number): string {
  return 'Rp ' + Math.round(amount || 0).toLocaleString('id-ID');
}

export function formatCompactIdr(amount: number): string {
  return 'Rp' + Math.round(amount || 0).toLocaleString('id-ID');
}

export function formatSoldCount(count: number): string {
  const n = Math.max(0, Math.round(count || 0));
  if (n >= 1000) {
    const rb = Math.floor(n / 1000);
    return `${rb}RB+`;
  }
  return String(n);
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}
