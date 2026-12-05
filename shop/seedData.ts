import heroImg from './assets/images/hero_parfum_sarjana_1796392572429.jpg';
import oudImg from './assets/images/parfum_signature_oud_1796392572547.jpg';
import vanillaImg from './assets/images/parfum_vanilla_campus_1796392579180.jpg';
import morningImg from './assets/images/parfum_fresh_morning_1796392572950.jpg';
import roseImg from './assets/images/parfum_rose_velvet_1796392572591.jpg';
import discoveryImg from './assets/images/parfum_discovery_set_1796392573770.jpg';
import type { Product, StoreSettings } from './types';

export const HERO_IMAGE_URL = heroImg;

export const STUDIO_IMAGE_PRESETS = [
  { label: 'Amber Oud Bottle', url: oudImg },
  { label: 'Vanilla Campus Bottle', url: vanillaImg },
  { label: 'Fresh Morning Bottle', url: morningImg },
  { label: 'Rose Velvet Bottle', url: roseImg },
  { label: 'Discovery Set 4x10ml', url: discoveryImg },
];

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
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
  shippingEstimate: '1-3 Hari',
  locationLabel: 'Kartasura, Solo',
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

export const STARTER_PRODUCTS: Product[] = [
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
    imageUrl: oudImg,
    images: [oudImg],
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
    imageUrl: vanillaImg,
    images: [vanillaImg],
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
    imageUrl: morningImg,
    images: [morningImg],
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
    imageUrl: roseImg,
    images: [roseImg],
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
    imageUrl: discoveryImg,
    images: [discoveryImg],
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
