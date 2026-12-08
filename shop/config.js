export const ADMIN_EMAIL = 'samdhiwani123@gmail.com';

// Tempel URL Cloudflare Worker Anda di sini setelah deploy (tanpa "/" di akhir).
// Contoh: 'https://parfum-sarjana-api.namaanda.workers.dev'
export const WORKER_API_URL = 'https://rough-sea-1e7b.samdhiwani123.workers.dev';

export function getApiUrl(path) {
  const cleanPath = String(path || '').startsWith('/') ? String(path) : `/${path}`;
  if (typeof window !== 'undefined') {
    const host = String(window.location.hostname || '').toLowerCase();
    if (
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.endsWith('.run.app')
    ) {
      return cleanPath;
    }
  }
  const base = String(WORKER_API_URL || '').trim().replace(/\/+$/, '');
  return base ? `${base}${cleanPath}` : cleanPath;
}

export const CART_STORAGE_KEY = 'ps_shop_cart_v1';
export const ADDRESS_STORAGE_KEY = 'ps_shop_address_v1';
export const VOUCHER_STORAGE_KEY = 'ps_shop_vouchers_v1';
export const LAST_ORDER_STORAGE_KEY = 'ps_shop_last_order_v1';

export const DEFAULT_CATEGORIES = [
  'Eau de Parfum',
  'Extrait de Parfum',
  'Fresh & Citrus',
  'Discovery Set',
  'Bundling',
];

export const CATEGORIES = ['Semua', ...DEFAULT_CATEGORIES];

export function getResolvedCategories(settings) {
  const raw = Array.isArray(settings?.categories) ? settings.categories : [];
  const seen = new Set();
  const out = [];
  for (const entry of raw) {
    const clean = String(entry || '').trim().slice(0, 60);
    if (!clean || clean.toLowerCase() === 'semua') continue;
    const key = clean.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      out.push(clean);
    }
    if (out.length >= 50) break;
  }
  return out.length > 0 ? out : [...DEFAULT_CATEGORIES];
}

export const STUDIO_IMAGE_PRESETS = [
  { label: 'Amber Oud Bottle', url: '/shop/img/oud.jpg' },
  { label: 'Vanilla Campus Bottle', url: '/shop/img/vanilla.jpg' },
  { label: 'Fresh Morning Bottle', url: '/shop/img/morning.jpg' },
  { label: 'Rose Velvet Bottle', url: '/shop/img/rose.jpg' },
  { label: 'Discovery Set 4x10ml', url: '/shop/img/discovery.jpg' },
];

export const DEFAULT_STORE_SETTINGS = {
  storeName: 'Parfum Sarjana',
  originPostalCode: '57169',
  originLabel: 'Kartasura, Sukoharjo (Cabang UMS)',
  whatsappAdmin: '6285156860437',
  bankAccounts: [
    {
      bank: 'BCA',
      accountNumber: '0154829104',
      accountHolder: 'Parfum Sarjana Official',
    },
    {
      bank: 'Mandiri',
      accountNumber: '1380019283745',
      accountHolder: 'Parfum Sarjana Official',
    },
  ],
  qrisLabel: 'QRIS Parfum Sarjana — NMID ID1024319847201',
  codNote:
    'COD tersedia untuk area Solo Raya dan pengiriman kurir tertentu. Pastikan nomor WhatsApp aktif untuk konfirmasi kurir.',
  storeAvatarUrl: '',
  badgeLabel: 'Mall | ORI',
  badgeColor: '#d0011b',
  promoLabel: '',
  storeRating: 5.0,
  reviewCountLabel: '',
  shippingEstimate: '1-3 Hari',
  locationLabel: 'Kartasura, Solo',
  publicVouchers: [],
  reviews: [
    {
      id: 'rev-1',
      reviewerName: 'Nadia P.',
      rating: 5,
      comment:
        'Aroma Vanilla Campus awet seharian di kampus, packaging aman pakai bubble wrap tebal.',
      variantNote: '30 ml Bottle',
      dateLabel: '2 hari lalu',
    },
    {
      id: 'rev-2',
      reviewerName: 'Rizky A.',
      rating: 5,
      comment:
        'Noir Oud wangi elegan banget buat acara malam dan wisuda. Pengiriman dari Kartasura cepat.',
      variantNote: '50 ml Signature',
      dateLabel: '5 hari lalu',
    },
    {
      id: 'rev-3',
      reviewerName: 'Dinda M.',
      rating: 5,
      comment:
        'Sudah repeat order ketiga kalinya, admin ramah dan discovery set cocok buat coba aroma dulu.',
      variantNote: 'Box 4 x 10 ml',
      dateLabel: '1 minggu lalu',
    },
  ],
};

export const STARTER_PRODUCTS = [
  {
    id: 'sarjana-noir-oud',
    title: 'Sarjana Noir Oud',
    slug: 'sarjana-noir-oud',
    category: 'Extrait de Parfum',
    categories: ['Extrait de Parfum'],
    description:
      'Aroma kayu oud yang hangat berpadu saffron dan amber lembut. Dirancang untuk acara malam, seminar, hingga wisuda dengan ketahanan 8-12 jam.',
    notesTop: 'Bergamot, Saffron, Cardamom',
    notesMiddle: 'Agarwood (Oud), Cedarwood, Rose',
    notesBase: 'Warm Amber, Sandalwood, Musk',
    imageUrl: '/shop/img/oud.jpg',
    images: ['/shop/img/oud.jpg'],
    variantTier1Name: 'Ukuran',
    variantTier2Name: 'Kualitas',
    minOrderQty: 1,
    maxOrderQty: 0,
    variants: [
      { id: 'v-10-ori', label: '10 ml / Original', tier1Value: '10 ml', tier2Value: 'Original', sku: 'PS-OUD-10-ORI', price: 25000, originalPrice: 32000, stock: 45, weightGrams: 80 },
      { id: 'v-10-prm', label: '10 ml / Premium', tier1Value: '10 ml', tier2Value: 'Premium', sku: 'PS-OUD-10-PRM', price: 32000, originalPrice: 40000, stock: 30, weightGrams: 80 },
      { id: 'v-30-ori', label: '30 ml / Original', tier1Value: '30 ml', tier2Value: 'Original', sku: 'PS-OUD-30-ORI', price: 48000, originalPrice: 58000, stock: 32, weightGrams: 160 },
      { id: 'v-30-prm', label: '30 ml / Premium', tier1Value: '30 ml', tier2Value: 'Premium', sku: 'PS-OUD-30-PRM', price: 62000, originalPrice: 75000, stock: 22, weightGrams: 160 },
      { id: 'v-50-ori', label: '50 ml / Original', tier1Value: '50 ml', tier2Value: 'Original', sku: 'PS-OUD-50-ORI', price: 75000, originalPrice: 90000, stock: 24, weightGrams: 240 },
    ],
    minPrice: 25000,
    maxPrice: 75000,
    totalStock: 153,
    soldCount: 342,
    featured: true,
    active: true,
  },
  {
    id: 'vanilla-campus-sweet',
    title: 'Vanilla Campus',
    slug: 'vanilla-campus-sweet',
    category: 'Eau de Parfum',
    categories: ['Eau de Parfum'],
    description:
      'Perpaduan manis lembut Madagascar vanilla, roasted almond, dan white musk yang nyaman dipakai kuliah seharian tanpa terasa menyengat.',
    notesTop: 'Pear Blossom, Pink Pepper',
    notesMiddle: 'Madagascar Vanilla, Roasted Almond, Jasmine',
    notesBase: 'White Musk, Tonka Bean, Cashmere Wood',
    imageUrl: '/shop/img/vanilla.jpg',
    images: ['/shop/img/vanilla.jpg'],
    variantTier1Name: 'Ukuran',
    variantTier2Name: '',
    minOrderQty: 1,
    maxOrderQty: 0,
    variants: [
      { id: 'v-10', label: '10 ml Travel', tier1Value: '10 ml Travel', sku: 'PS-VAN-10', price: 18000, originalPrice: 24000, stock: 60, weightGrams: 80 },
      { id: 'v-30', label: '30 ml Bottle', tier1Value: '30 ml Bottle', sku: 'PS-VAN-30', price: 35000, originalPrice: 42000, stock: 40, weightGrams: 160 },
      { id: 'v-50', label: '50 ml Signature', tier1Value: '50 ml Signature', sku: 'PS-VAN-50', price: 55000, originalPrice: 65000, stock: 28, weightGrams: 240 },
    ],
    minPrice: 18000,
    maxPrice: 55000,
    totalStock: 128,
    soldCount: 518,
    featured: true,
    active: true,
  },
  {
    id: 'morning-lecture-mist',
    title: 'Morning Lecture',
    slug: 'morning-lecture-mist',
    category: 'Fresh & Citrus',
    categories: ['Fresh & Citrus'],
    description:
      'Kesegaran citrus bergamot, green tea, dan linen bersih untuk mengawali kelas pagi dengan energi segar dan rapi.',
    notesTop: 'Sicilian Lemon, Bergamot, Mint',
    notesMiddle: 'Green Tea, Neroli, White Peony',
    notesBase: 'Clean Linen, Cedar, Vetiver',
    imageUrl: '/shop/img/morning.jpg',
    images: ['/shop/img/morning.jpg'],
    variantTier1Name: 'Ukuran',
    variantTier2Name: '',
    minOrderQty: 1,
    maxOrderQty: 0,
    variants: [
      { id: 'v-10', label: '10 ml Travel', tier1Value: '10 ml Travel', sku: 'PS-MRN-10', price: 15000, originalPrice: 19000, stock: 50, weightGrams: 80 },
      { id: 'v-30', label: '30 ml Bottle', tier1Value: '30 ml Bottle', sku: 'PS-MRN-30', price: 32000, originalPrice: 39000, stock: 38, weightGrams: 160 },
      { id: 'v-50', label: '50 ml Signature', tier1Value: '50 ml Signature', sku: 'PS-MRN-50', price: 50000, originalPrice: 60000, stock: 30, weightGrams: 240 },
    ],
    minPrice: 15000,
    maxPrice: 50000,
    totalStock: 118,
    soldCount: 409,
    featured: true,
    active: true,
  },
  {
    id: 'velvet-rose-skripsi',
    title: 'Velvet Rose & Peony',
    slug: 'velvet-rose-skripsi',
    category: 'Eau de Parfum',
    categories: ['Eau de Parfum'],
    description:
      'Sentuhan floral mawar Damaskus, leci segar, dan sandalwood lembut yang feminin, tenang, dan elegan untuk aktivitas kampus maupun hangout.',
    notesTop: 'Lychee, Mandarin, Freesia',
    notesMiddle: 'Damask Rose, Peony, Magnolia',
    notesBase: 'Soft Sandalwood, Ambergris, Musk',
    imageUrl: '/shop/img/rose.jpg',
    images: ['/shop/img/rose.jpg'],
    variantTier1Name: 'Ukuran',
    variantTier2Name: '',
    minOrderQty: 1,
    maxOrderQty: 0,
    variants: [
      { id: 'v-10', label: '10 ml Travel', tier1Value: '10 ml Travel', sku: 'PS-VLV-10', price: 20000, originalPrice: 25000, stock: 36, weightGrams: 80 },
      { id: 'v-30', label: '30 ml Bottle', tier1Value: '30 ml Bottle', sku: 'PS-VLV-30', price: 38000, originalPrice: 46000, stock: 26, weightGrams: 160 },
      { id: 'v-50', label: '50 ml Signature', tier1Value: '50 ml Signature', sku: 'PS-VLV-50', price: 59000, originalPrice: 70000, stock: 19, weightGrams: 240 },
    ],
    minPrice: 20000,
    maxPrice: 59000,
    totalStock: 81,
    soldCount: 276,
    featured: true,
    active: true,
  },
  {
    id: 'discovery-set-sarjana',
    title: 'Discovery Set 4 x 10 ml',
    slug: 'discovery-set-sarjana',
    category: 'Discovery Set',
    categories: ['Discovery Set', 'Bundling'],
    description:
      'Paket eksplorasi berisi 4 varian terlaris Parfum Sarjana ukuran 10 ml dalam kotak eksklusif. Cocok untuk mencoba aroma favorit atau hadiah wisuda.',
    notesTop: '4 Signature Scents Included',
    notesMiddle: 'Noir Oud, Vanilla Campus, Morning Lecture, Velvet Rose',
    notesBase: 'Travel-Friendly Glass Atomizers',
    imageUrl: '/shop/img/discovery.jpg',
    images: ['/shop/img/discovery.jpg'],
    variantTier1Name: 'Paket',
    variantTier2Name: '',
    minOrderQty: 1,
    maxOrderQty: 0,
    variants: [
      { id: 'v-set', label: 'Box 4 x 10 ml', tier1Value: 'Box 4 x 10 ml', sku: 'PS-DSC-BOX', price: 69000, originalPrice: 85000, stock: 35, weightGrams: 280 },
      { id: 'v-gift', label: 'Gift Box + Kartu Ucapan', tier1Value: 'Gift Box + Kartu Ucapan', sku: 'PS-DSC-GFT', price: 79000, originalPrice: 95000, stock: 20, weightGrams: 320 },
    ],
    minPrice: 69000,
    maxPrice: 79000,
    totalStock: 55,
    soldCount: 194,
    featured: true,
    active: true,
  },
];

export const LOCAL_FALLBACK_AREAS = [
  { id: 'IDNP10IDNC378IDND4518', name: 'Kartasura, Sukoharjo, Jawa Tengah. 57169', postal_code: 57169, province: 'Jawa Tengah', city: 'Sukoharjo', district: 'Kartasura' },
  { id: 'IDNP10IDNC380IDND4540', name: 'Jebres, Surakarta (Solo), Jawa Tengah. 57126', postal_code: 57126, province: 'Jawa Tengah', city: 'Surakarta (Solo)', district: 'Jebres' },
  { id: 'IDNP10IDNC380IDND4539', name: 'Laweyan, Surakarta (Solo), Jawa Tengah. 57141', postal_code: 57141, province: 'Jawa Tengah', city: 'Surakarta (Solo)', district: 'Laweyan' },
  { id: 'IDNP10IDNC380IDND4538', name: 'Banjarsari, Surakarta (Solo), Jawa Tengah. 57131', postal_code: 57131, province: 'Jawa Tengah', city: 'Surakarta (Solo)', district: 'Banjarsari' },
  { id: 'IDNP34IDNC419IDND5010', name: 'Depok, Sleman, DI Yogyakarta. 55281', postal_code: 55281, province: 'DI Yogyakarta', city: 'Sleman', district: 'Depok' },
  { id: 'IDNP10IDNC373IDND4450', name: 'Tembalang, Semarang, Jawa Tengah. 50275', postal_code: 50275, province: 'Jawa Tengah', city: 'Semarang', district: 'Tembalang' },
  { id: 'IDNP6IDNC151IDND1821', name: 'Kebayoran Baru, Jakarta Selatan, DKI Jakarta. 12110', postal_code: 12110, province: 'DKI Jakarta', city: 'Jakarta Selatan', district: 'Kebayoran Baru' },
  { id: 'IDNP6IDNC152IDND1831', name: 'Beji, Depok, Jawa Barat. 16424', postal_code: 16424, province: 'Jawa Barat', city: 'Depok', district: 'Beji' },
  { id: 'IDNP9IDNC23IDND291', name: 'Coblong, Bandung, Jawa Barat. 40132', postal_code: 40132, province: 'Jawa Barat', city: 'Bandung', district: 'Coblong' },
  { id: 'IDNP11IDNC444IDND5280', name: 'Gubeng, Surabaya, Jawa Timur. 60281', postal_code: 60281, province: 'Jawa Timur', city: 'Surabaya', district: 'Gubeng' },
  { id: 'IDNP11IDNC256IDND3110', name: 'Lowokwaru, Malang, Jawa Timur. 65141', postal_code: 65141, province: 'Jawa Timur', city: 'Malang', district: 'Lowokwaru' },
  { id: 'IDNP1IDNC278IDND3390', name: 'Medan Baru, Medan, Sumatera Utara. 20153', postal_code: 20153, province: 'Sumatera Utara', city: 'Medan', district: 'Medan Baru' },
  { id: 'IDNP27IDNC254IDND3080', name: 'Tamalanrea, Makassar, Sulawesi Selatan. 90245', postal_code: 90245, province: 'Sulawesi Selatan', city: 'Makassar', district: 'Tamalanrea' },
];

export function buildFallbackRates(postalCode, weightGrams) {
  const pickup = [
    {
      id: 'pickup_ums',
      courierCode: 'pickup',
      courierName: 'Ambil di Toko',
      serviceCode: 'pickup',
      serviceName: 'Cabang UMS Kartasura',
      description: 'Jl. Gatak 1 belakang Kampus 1 UMS',
      duration: 'Siap dalam 1-2 jam',
      price: 0,
      type: 'pickup',
    },
    {
      id: 'pickup_uns',
      courierCode: 'pickup',
      courierName: 'Ambil di Toko',
      serviceCode: 'pickup',
      serviceName: 'Cabang UNS Jebres',
      description: 'Jl. Kartika belakang Kampus UNS',
      duration: 'Siap dalam 1-2 jam',
      price: 0,
      type: 'pickup',
    },
  ];
  if (!/^\d{5}$/.test(String(postalCode || ''))) {
    return pickup;
  }
  const weightKg = Math.max(1, Math.ceil((Number(weightGrams) || 250) / 1000));
  const zone = /^57/.test(postalCode)
    ? { label: 'Solo Raya', factor: 1, extraDay: 0 }
    : /^(5|6|4|1)/.test(postalCode)
      ? { label: 'Pulau Jawa', factor: 1.6, extraDay: 1 }
      : { label: 'Luar Pulau Jawa', factor: 3.1, extraDay: 3 };
  return [
    {
      id: 'est_jnt_ez',
      courierCode: 'jnt',
      courierName: 'J&T Express',
      serviceCode: 'ez',
      serviceName: 'Reguler (EZ)',
      description: `Estimasi ongkir zona ${zone.label} (${weightKg} kg)`,
      duration: `${2 + zone.extraDay}-${3 + zone.extraDay} hari`,
      price: Math.round((8000 * zone.factor * weightKg) / 500) * 500,
      type: 'courier',
    },
    {
      id: 'est_anteraja_reg',
      courierCode: 'anteraja',
      courierName: 'AnterAja',
      serviceCode: 'reg',
      serviceName: 'Reguler',
      description: `Estimasi ongkir zona ${zone.label} (${weightKg} kg)`,
      duration: `${2 + zone.extraDay}-${4 + zone.extraDay} hari`,
      price: Math.round((8500 * zone.factor * weightKg) / 500) * 500,
      type: 'courier',
    },
    {
      id: 'est_jne_reg',
      courierCode: 'jne',
      courierName: 'JNE',
      serviceCode: 'reg',
      serviceName: 'Reguler (REG)',
      description: `Estimasi ongkir zona ${zone.label} (${weightKg} kg)`,
      duration: `${2 + zone.extraDay}-${4 + zone.extraDay} hari`,
      price: Math.round((9000 * zone.factor * weightKg) / 500) * 500,
      type: 'courier',
    },
    ...pickup,
  ];
}

export function esc(value) {
  return String(value ?? '').replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
    "'": '&#39;',
  }[ch]));
}

export function formatIdr(amount) {
  return 'Rp ' + Math.round(Number(amount) || 0).toLocaleString('id-ID');
}

export function formatCompactIdr(amount) {
  return 'Rp' + Math.round(Number(amount) || 0).toLocaleString('id-ID');
}

export function formatSoldCount(count) {
  const n = Math.max(0, Math.round(Number(count) || 0));
  if (n >= 1000) {
    return `${Math.floor(n / 1000)}RB+`;
  }
  return String(n);
}

export function formatDisplayReviewCount(settings, fallbackCount = 0) {
  const raw = String(settings?.reviewCountLabel || '')
    .trim()
    .replace(/\s*ulasan$/i, '')
    .trim()
    .slice(0, 30);
  return raw || String(Math.max(0, Number(fallbackCount) || 0));
}

export function getBestVoucherPrice(basePrice, publicVouchers = [], qty = 1) {
  const unitPrice = Math.max(0, Math.round(Number(basePrice) || 0));
  const count = Math.max(1, Math.round(Number(qty) || 1));
  const totalCheck = unitPrice * count;
  const vouchers = (Array.isArray(publicVouchers) ? publicVouchers : []).filter(
    (v) => v && v.active && (v.type === 'fixed' || v.type === 'percent'),
  );
  let bestVoucher = null;
  let bestTotalDiscount = 0;

  for (const v of vouchers) {
    const minSpend = Math.max(0, Math.round(Number(v.minSpend) || 0));
    if (totalCheck < minSpend) continue;
    const val = Math.max(0, Number(v.value) || 0);
    const totalDisc =
      v.type === 'percent'
        ? Math.min(totalCheck, Math.round((totalCheck * val) / 100))
        : Math.min(totalCheck, Math.round(val));
    if (totalDisc > bestTotalDiscount) {
      bestTotalDiscount = totalDisc;
      bestVoucher = v;
    }
  }

  const unitDiscount = Math.min(unitPrice, Math.round(bestTotalDiscount / count));
  return {
    basePrice: unitPrice,
    finalPrice: Math.max(0, unitPrice - unitDiscount),
    voucherDiscount: unitDiscount,
    totalVoucherDiscount: bestTotalDiscount,
    appliedVoucher: unitDiscount > 0 ? bestVoucher : null,
  };
}

export function slugify(text) {
  return String(text || '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

export function normalizeImageUrl(src) {
  const s = String(src || '').trim();
  if (!s) return '';
  if (s.startsWith('data:') || s.startsWith('http://') || s.startsWith('https://')) {
    return s;
  }
  if (s.includes('hero_parfum_sarjana')) return '/shop/img/hero.jpg';
  if (s.includes('parfum_signature_oud')) return '/shop/img/oud.jpg';
  if (s.includes('parfum_vanilla_campus')) return '/shop/img/vanilla.jpg';
  if (s.includes('parfum_fresh_morning')) return '/shop/img/morning.jpg';
  if (s.includes('parfum_rose_velvet')) return '/shop/img/rose.jpg';
  if (s.includes('parfum_discovery_set')) return '/shop/img/discovery.jpg';
  return s;
}

export function renderImg(src, alt, className = '') {
  const safeAlt = esc(alt || 'Parfum Sarjana');
  const safeSrc = esc(normalizeImageUrl(src));
  if (!safeSrc) {
    return `<div class="img-fallback ${esc(className)}"><span>${safeAlt}</span></div>`;
  }
  return `<img src="${safeSrc}" alt="${safeAlt}" referrerpolicy="no-referrer" class="${esc(className)}" onerror="this.outerHTML='<div class=\\'img-fallback\\'><span>'+this.alt+'</span></div>'" />`;
}

export function renderBadgeHtml(badgeText, badgeColor = '#d0011b') {
  const text = String(badgeText || '').trim();
  if (!text) return '';
  const color = String(badgeColor || '#d0011b').trim() || '#d0011b';
  if (text.includes('|')) {
    const parts = text.split('|');
    const first = esc(parts[0].trim());
    const rest = esc(parts.slice(1).join('|').trim());
    return `<span class="mall-badge" style="background-color:${esc(color)}"><span style="font-weight:500">${first}</span><span style="margin:0 3px;opacity:.75;font-weight:400">|</span><span>${rest}</span></span>`;
  }
  return `<span class="mall-badge" style="background-color:${esc(color)}">${esc(text)}</span>`;
}

export function getStoredJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return parsed ?? fallback;
  } catch {
    return fallback;
  }
}

export function setStoredJson(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore storage quota errors
  }
}

export function showToast(msg, duration = 2500) {
  let el = document.getElementById('ps-toast');
  if (!el) {
    el = document.createElement('div');
    el.id = 'ps-toast';
    el.className = 'toast-banner hidden';
    document.body.appendChild(el);
  }
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = window.setTimeout(() => {
    el.classList.add('hidden');
  }, duration);
}

const ICONS = {
  search: '<circle cx="11" cy="11" r="8"/><path d="m21 21-4.3-4.3"/>',
  cart: '<circle cx="8" cy="21" r="1"/><circle cx="19" cy="21" r="1"/><path d="M2.05 2.05h2l2.66 12.42a2 2 0 0 0 2 1.58h9.78a2 2 0 0 0 1.95-1.57l1.65-7.43H5.12"/>',
  grid: '<rect width="7" height="7" x="3" y="3" rx="1"/><rect width="7" height="7" x="14" y="3" rx="1"/><rect width="7" height="7" x="14" y="14" rx="1"/><rect width="7" height="7" x="3" y="14" rx="1"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronUp: '<path d="m18 15-6-6-6 6"/>',
  chevronLeft: '<path d="m15 18-6-6 6-6"/>',
  chevronRight: '<path d="m9 18 6-6-6-6"/>',
  arrowLeft: '<path d="m12 19-7-7 7-7"/><path d="M19 12H5"/>',
  x: '<path d="M18 6 6 18"/><path d="m6 6 12 12"/>',
  check: '<path d="M20 6 9 17l-5-5"/>',
  packageSearch: '<path d="M21 10V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l2-1.14"/><path d="m7.5 4.27 9 5.15"/><polyline points="3.29 7 12 12 20.71 7"/><line x1="12" x2="12" y1="22" y2="12"/><circle cx="18.5" cy="15.5" r="2.5"/><path d="M20.27 17.27 22 19"/>',
  package: '<path d="m7.5 4.27 9 5.15"/><path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/><path d="m3.3 7 8.7 5 8.7-5"/><path d="M12 22V12"/>',
  truck: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2"/><path d="M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.624l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  mapPin: '<path d="M20 10c0 4.993-5.539 10.193-7.399 11.799a1 1 0 0 1-1.202 0C9.539 20.193 4 14.993 4 10a8 8 0 0 1 16 0"/><circle cx="12" cy="10" r="3"/>',
  star: '<polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>',
  ticket: '<path d="M2 9a3 3 0 0 1 0 6v2a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2a3 3 0 0 1 0-6V7a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2Z"/><path d="m9 12 2 2 4-4"/>',
  thumbsUp: '<path d="M7 10v12"/><path d="M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88Z"/>',
  shieldCheck: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="m9 12 2 2 4-4"/>',
  shieldAlert: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/><path d="M12 8v4"/><path d="M12 16h.01"/>',
  minus: '<path d="M5 12h14"/>',
  plus: '<path d="M5 12h14"/><path d="M12 5v14"/>',
  trash: '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2"/>',
  qrCode: '<rect width="5" height="5" x="3" y="3" rx="1"/><rect width="5" height="5" x="16" y="3" rx="1"/><rect width="5" height="5" x="3" y="16" rx="1"/><path d="M21 16h-3a2 2 0 0 0-2 2v3"/><path d="M21 21v.01"/><path d="M12 7v3a2 2 0 0 1-2 2H7"/><path d="M3 12h.01"/><path d="M12 3h.01"/><path d="M12 16v.01"/><path d="M16 12h1"/><path d="M21 12v.01"/><path d="M12 21v-1"/>',
  creditCard: '<rect width="20" height="14" x="2" y="5" rx="2"/><line x1="2" x2="22" y1="10" y2="10"/>',
  banknote: '<rect width="20" height="12" x="2" y="6" rx="2"/><circle cx="12" cy="12" r="2"/><path d="M6 12h.01M18 12h.01"/>',
  copy: '<rect width="14" height="14" x="8" y="8" rx="2" ry="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>',
  message: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z"/>',
  upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" x2="12" y1="3" y2="15"/>',
  download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" x2="12" y1="15" y2="3"/>',
  edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/>',
  imagePlus: '<path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h7"/><line x1="16" x2="22" y1="5" y2="5"/><line x1="19" x2="19" y1="2" y2="8"/><circle cx="9" cy="9" r="2"/><path d="m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21"/>',
  layers: '<path d="m12.83 2.18a2 2 0 0 0-1.66 0L2.6 6.08a1 1 0 0 0 0 1.83l8.58 3.91a2 2 0 0 0 1.66 0l8.58-3.9a1 1 0 0 0 0-1.83Z"/><path d="m22 17.65-9.17 4.16a2 2 0 0 1-1.66 0L2 17.65"/><path d="m22 12.65-9.17 4.16a2 2 0 0 1-1.66 0L2 12.65"/>',
  logOut: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" x2="9" y1="12" y2="12"/>',
  moreHorizontal: '<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>',
  move: '<path d="M5 9l-3 3 3 3"/><path d="M9 5l3-3 3 3"/><path d="M15 19l-3 3-3-3"/><path d="M19 9l3 3-3 3"/><line x1="2" x2="22" y1="12" y2="12"/><line x1="12" x2="12" y1="2" y2="22"/>',
};

export function icon(name, size = 16, extra = '') {
  const path = ICONS[name] || '';
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" ${extra}>${path}</svg>`;
}

const POPUP_STACK = [];
const NON_LOCKING_LAYERS = new Set(['store-search']);
let suppressPopCount = 0;
let pendingNavigate = null;
let lastTouchY = 0;

function hasActiveModalLayer() {
  if (POPUP_STACK.some((entry) => !NON_LOCKING_LAYERS.has(entry.key))) {
    return true;
  }
  if (typeof document !== 'undefined') {
    return Boolean(document.querySelector('.overlay:not(.hidden)'));
  }
  return false;
}

export function syncScrollLock() {
  if (typeof document === 'undefined') return;
  const locked = hasActiveModalLayer();
  document.documentElement.classList.toggle('ps-scroll-locked', locked);
  if (document.body) {
    document.body.classList.toggle('ps-scroll-locked', locked);
  }
}

let lastTouchX = 0;

function findHorizontalScrollableInOverlay(target) {
  let el = target && target.nodeType === 1 ? target : target?.parentElement || null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.classList && el.classList.contains('overlay')) {
      return null;
    }
    const style = window.getComputedStyle(el);
    if (
      (style.overflowX === 'auto' || style.overflowX === 'scroll') &&
      el.scrollWidth > el.clientWidth + 1
    ) {
      if (el.closest('.overlay:not(.hidden)')) {
        return el;
      }
      return null;
    }
    el = el.parentElement;
  }
  return null;
}

function findScrollableInOverlay(target) {
  let el = target && target.nodeType === 1 ? target : target?.parentElement || null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.classList && el.classList.contains('overlay')) {
      return null;
    }
    const style = window.getComputedStyle(el);
    if (
      (style.overflowY === 'auto' || style.overflowY === 'scroll') &&
      el.scrollHeight > el.clientHeight + 1
    ) {
      if (el.closest('.overlay:not(.hidden)')) {
        return el;
      }
      return null;
    }
    el = el.parentElement;
  }
  return null;
}

function initGlobalUiGuards() {
  if (typeof window === 'undefined' || window.__psUiGuardsReady) return;
  window.__psUiGuardsReady = true;

  // Prevent pinch-zoom and multi-touch zoom; track single-finger X/Y for scroll containment
  document.addEventListener(
    'touchstart',
    (e) => {
      if (e.touches && e.touches.length > 1) {
        e.preventDefault();
        return;
      }
      if (e.touches && e.touches.length === 1) {
        lastTouchX = e.touches[0].clientX;
        lastTouchY = e.touches[0].clientY;
      }
    },
    { passive: false },
  );

  document.addEventListener(
    'touchmove',
    (e) => {
      if (e.touches && e.touches.length > 1) {
        e.preventDefault();
        return;
      }
      if (!hasActiveModalLayer()) return;

      const currentX = e.touches && e.touches.length === 1 ? e.touches[0].clientX : lastTouchX;
      const currentY = e.touches && e.touches.length === 1 ? e.touches[0].clientY : lastTouchY;
      const deltaX = currentX - lastTouchX;
      const deltaY = currentY - lastTouchY;
      lastTouchX = currentX;
      lastTouchY = currentY;

      const horizScroller = findHorizontalScrollableInOverlay(e.target);
      if (horizScroller && Math.abs(deltaX) >= Math.abs(deltaY)) {
        return;
      }

      const scroller = findScrollableInOverlay(e.target);
      if (!scroller) {
        e.preventDefault();
        return;
      }

      const atTop = scroller.scrollTop <= 0;
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
      if ((deltaY > 0 && atTop) || (deltaY < 0 && atBottom)) {
        e.preventDefault();
      }
    },
    { passive: false },
  );

  // Prevent iOS Safari gesture zoom
  const blockGesture = (e) => e.preventDefault();
  document.addEventListener('gesturestart', blockGesture, { passive: false });
  document.addEventListener('gesturechange', blockGesture, { passive: false });
  document.addEventListener('gestureend', blockGesture, { passive: false });

  // Prevent Ctrl/Cmd + Wheel zoom AND background wheel scrolling when modal popup is open
  window.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        return;
      }
      if (!hasActiveModalLayer()) return;

      const scroller = findScrollableInOverlay(e.target);
      if (!scroller) {
        e.preventDefault();
        return;
      }

      const atTop = scroller.scrollTop <= 0;
      const atBottom = scroller.scrollTop + scroller.clientHeight >= scroller.scrollHeight - 1;
      if ((e.deltaY < 0 && atTop) || (e.deltaY > 0 && atBottom)) {
        e.preventDefault();
      }
    },
    { passive: false },
  );

  // Prevent Ctrl/Cmd + (+ / - / 0) keyboard zoom
  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && ['+', '=', '-', '_', '0'].includes(e.key)) {
      e.preventDefault();
    }
  });

  // Layered History API popup dismissal on Back button / swipe-back
  window.addEventListener('popstate', () => {
    if (pendingNavigate) {
      const targetUrl = pendingNavigate.url;
      clearTimeout(pendingNavigate.timer);
      pendingNavigate = null;
      if (suppressPopCount > 0) suppressPopCount -= 1;
      syncScrollLock();
      window.location.assign(targetUrl);
      return;
    }
    if (suppressPopCount > 0) {
      suppressPopCount -= 1;
      syncScrollLock();
      return;
    }
    if (POPUP_STACK.length > 0) {
      const top = POPUP_STACK.pop();
      if (top && typeof top.onBackClose === 'function') {
        try {
          top.onBackClose();
        } catch {
          // Ignore handler error
        }
      }
      syncScrollLock();
    }
  });
}

initGlobalUiGuards();

export function setPopupLayerOpen(key, isOpen, onBackClose) {
  if (typeof window === 'undefined' || !key) return;
  initGlobalUiGuards();
  const idx = POPUP_STACK.findIndex((entry) => entry.key === key);

  if (isOpen) {
    if (idx !== -1) {
      POPUP_STACK[idx].onBackClose = onBackClose;
    } else {
      POPUP_STACK.push({ key, onBackClose });
      try {
        window.history.pushState({ psPopupLayer: key }, '');
      } catch {
        // Ignore history restrictions
      }
    }
    syncScrollLock();
    return;
  }

  if (idx !== -1) {
    const removedCount = POPUP_STACK.splice(idx).length;
    suppressPopCount += 1;
    try {
      window.history.go(-removedCount);
    } catch {
      suppressPopCount = Math.max(0, suppressPopCount - 1);
    }
  }
  syncScrollLock();
}

export function closeAllPopupsAndNavigate(url) {
  if (typeof window === 'undefined') return;
  if (POPUP_STACK.length === 0) {
    syncScrollLock();
    window.location.assign(url);
    return;
  }
  const count = POPUP_STACK.length;
  POPUP_STACK.length = 0;
  syncScrollLock();
  suppressPopCount += 1;
  pendingNavigate = {
    url,
    timer: window.setTimeout(() => {
      if (pendingNavigate) {
        pendingNavigate = null;
        window.location.assign(url);
      }
    }, 140),
  };
  try {
    window.history.go(-count);
  } catch {
    if (pendingNavigate) {
      clearTimeout(pendingNavigate.timer);
      pendingNavigate = null;
    }
    window.location.assign(url);
  }
}

export function normalizeLookupEmail(raw) {
  return String(raw || '').trim().toLowerCase();
}

export function normalizeLookupPhone(raw) {
  let digits = String(raw || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) {
    digits = `62${digits.slice(1)}`;
  } else if (digits.startsWith('8')) {
    digits = `62${digits}`;
  }
  return digits;
}

function sha256FallbackHex(asciiStr) {
  const bytes = new TextEncoder().encode(asciiStr);
  const K = [
    0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
    0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
    0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
    0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
    0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
    0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
    0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
    0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
  ];
  const H = [
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a,
    0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ];
  const bitLen = bytes.length * 8;
  const padLen = ((bytes.length + 9 + 63) >> 6) << 6;
  const padded = new Uint8Array(padLen);
  padded.set(bytes);
  padded[bytes.length] = 0x80;
  const view = new DataView(padded.buffer);
  view.setUint32(padLen - 4, bitLen >>> 0, false);
  view.setUint32(padLen - 8, Math.floor(bitLen / 0x100000000), false);
  const w = new Uint32Array(64);
  const rotr = (n, x) => (x >>> n) | (x << (32 - n));
  for (let off = 0; off < padLen; off += 64) {
    for (let i = 0; i < 16; i += 1) w[i] = view.getUint32(off + i * 4, false);
    for (let i = 16; i < 64; i += 1) {
      const s0 = rotr(7, w[i - 15]) ^ rotr(18, w[i - 15]) ^ (w[i - 15] >>> 3);
      const s1 = rotr(17, w[i - 2]) ^ rotr(19, w[i - 2]) ^ (w[i - 2] >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i += 1) {
      const S1 = rotr(6, e) ^ rotr(11, e) ^ rotr(25, e);
      const ch = (e & f) ^ (~e & g);
      const temp1 = (h + S1 + ch + K[i] + w[i]) >>> 0;
      const S0 = rotr(2, a) ^ rotr(13, a) ^ rotr(22, a);
      const maj = (a & b) ^ (a & c) ^ (b & c);
      const temp2 = (S0 + maj) >>> 0;
      h = g;
      g = f;
      f = e;
      e = (d + temp1) >>> 0;
      d = c;
      c = b;
      b = a;
      a = (temp1 + temp2) >>> 0;
    }
    H[0] = (H[0] + a) >>> 0;
    H[1] = (H[1] + b) >>> 0;
    H[2] = (H[2] + c) >>> 0;
    H[3] = (H[3] + d) >>> 0;
    H[4] = (H[4] + e) >>> 0;
    H[5] = (H[5] + f) >>> 0;
    H[6] = (H[6] + g) >>> 0;
    H[7] = (H[7] + h) >>> 0;
  }
  return H.map((v) => v.toString(16).padStart(8, '0')).join('');
}

export async function computeLookupId(prefix, normalizedValue) {
  const cleanPrefix = String(prefix || '').replace(/[^a-zA-Z0-9]/g, '') || 'lk';
  const cleanVal = String(normalizedValue || '').trim();
  if (!cleanVal) return '';
  try {
    if (typeof crypto !== 'undefined' && crypto.subtle) {
      const data = new TextEncoder().encode(cleanVal);
      const digest = await crypto.subtle.digest('SHA-256', data);
      const bytes = new Uint8Array(digest);
      let hex = '';
      for (let i = 0; i < bytes.length; i += 1) {
        hex += bytes[i].toString(16).padStart(2, '0');
      }
      return `${cleanPrefix}_${hex}`;
    }
  } catch {
    // Fallback below
  }
  return `${cleanPrefix}_${sha256FallbackHex(cleanVal)}`;
}

