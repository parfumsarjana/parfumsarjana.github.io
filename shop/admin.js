import {
  ADMIN_EMAIL,
  CATEGORIES,
  DEFAULT_STORE_SETTINGS,
  STARTER_PRODUCTS,
  STUDIO_IMAGE_PRESETS,
  esc,
  formatIdr,
  getApiUrl,
  icon,
  normalizeImageUrl,
  renderBadgeHtml,
  renderImg,
  showToast,
  slugify,
} from './config.js';
import {
  auth,
  collection,
  db,
  deleteDoc,
  doc,
  handleFirestoreError,
  onAuthStateChanged,
  onSnapshot,
  OperationType,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  signInWithGoogle,
  signOutAccount,
  testConnection,
  writeBatch,
} from './firebase.js';

const ORDER_STATUS_OPTIONS = [
  { value: 'pending_payment', label: 'Menunggu Pembayaran' },
  { value: 'packed', label: 'Dikemas' },
  { value: 'shipped', label: 'Dikirim' },
  { value: 'completed', label: 'Selesai' },
  { value: 'cancelled', label: 'Dibatalkan' },
];

const PAYMENT_STATUS_OPTIONS = [
  { value: 'unpaid', label: 'Belum Dibayar' },
  { value: 'paid', label: 'Lunas' },
  { value: 'cod_pending', label: 'Bayar COD' },
  { value: 'refunded', label: 'Refund' },
];

const root = document.getElementById('admin-root');

let authReady = false;
let currentUser = null;
let authError = '';
let activeTab = 'products'; // 'products' | 'orders' | 'settings'
let statusFilter = 'all';

let products = [];
let orders = [];
let promos = [];
let storeSettings = { ...DEFAULT_STORE_SETTINGS };

let unsubProducts = null;
let unsubOrders = null;
let unsubPromos = null;

let biteshipHealth = {
  available: false,
  biteshipEnv: 'none',
  lastBiteshipError: null,
};
let biteshipBusyOrder = null;

// Product Form Modal state
let showProductForm = false;
let editingProduct = null;
let pTitle = '';
let pSlug = '';
let pCategories = [CATEGORIES[1]];
let pDescription = '';
let pNotesTop = '';
let pNotesMiddle = '';
let pNotesBase = '';
let pImages = [STUDIO_IMAGE_PRESETS[0].url];
let pTier1Name = 'Ukuran';
let pTier2Name = '';
let pTier1OptionsText = '10 ml, 30 ml';
let pTier2OptionsText = '';
let pMinOrderQty = '1';
let pMaxOrderQty = '0';
let pVariants = [];
let savingProduct = false;

// Import Modal state
let showImportModal = false;
let importPreview = [];
let importSourceName = '';
let importError = '';
let importingProducts = false;

// Orders draft edits
const orderEdits = {};

// Store Settings Form draft
let settingsForm = {
  storeName: DEFAULT_STORE_SETTINGS.storeName,
  originPostalCode: DEFAULT_STORE_SETTINGS.originPostalCode,
  originLabel: DEFAULT_STORE_SETTINGS.originLabel,
  whatsappAdmin: DEFAULT_STORE_SETTINGS.whatsappAdmin,
  bankName: DEFAULT_STORE_SETTINGS.bankAccounts[0]?.bank || 'BCA',
  bankNumber: DEFAULT_STORE_SETTINGS.bankAccounts[0]?.accountNumber || '',
  bankHolder: DEFAULT_STORE_SETTINGS.bankAccounts[0]?.accountHolder || 'Parfum Sarjana Official',
  qrisLabel: DEFAULT_STORE_SETTINGS.qrisLabel,
  codNote: DEFAULT_STORE_SETTINGS.codNote,
  storeAvatarUrl: DEFAULT_STORE_SETTINGS.storeAvatarUrl || '',
  badgeLabel: DEFAULT_STORE_SETTINGS.badgeLabel ?? 'Mall | ORI',
  badgeColor: DEFAULT_STORE_SETTINGS.badgeColor || '#d0011b',
  promoLabel: DEFAULT_STORE_SETTINGS.promoLabel || '',
  storeRating: String(DEFAULT_STORE_SETTINGS.storeRating ?? 5.0),
  shippingEstimate: DEFAULT_STORE_SETTINGS.shippingEstimate ?? '1-3 Hari',
  locationLabel: DEFAULT_STORE_SETTINGS.locationLabel ?? 'Kartasura, Solo',
};
let sReviews = [...(DEFAULT_STORE_SETTINGS.reviews || [])];

// Review form draft
let editingReviewId = null;
let rName = '';
let rRating = '5';
let rVariantNote = '';
let rDateLabel = 'Hari ini';
let rComment = '';

// Promo form draft
let newPromoCode = '';
let newPromoType = 'shipping';
let newPromoValue = '15000';
let newPromoMinSpend = '50000';

function isAdminUser(user) {
  return (
    Boolean(user?.emailVerified) &&
    String(user?.email || '').toLowerCase() === ADMIN_EMAIL.toLowerCase()
  );
}

function hydrateSettingsFromDoc(data) {
  storeSettings = { ...DEFAULT_STORE_SETTINGS, ...data };
  const firstBank = Array.isArray(storeSettings.bankAccounts) && storeSettings.bankAccounts[0]
    ? storeSettings.bankAccounts[0]
    : { bank: 'BCA', accountNumber: '0154829104', accountHolder: 'Parfum Sarjana Official' };
  settingsForm = {
    storeName: storeSettings.storeName || DEFAULT_STORE_SETTINGS.storeName,
    originPostalCode: storeSettings.originPostalCode || '57169',
    originLabel: storeSettings.originLabel || 'Kartasura, Sukoharjo (Cabang UMS)',
    whatsappAdmin: storeSettings.whatsappAdmin || '6285156860437',
    bankName: firstBank.bank || 'BCA',
    bankNumber: firstBank.accountNumber || '',
    bankHolder: firstBank.accountHolder || 'Parfum Sarjana Official',
    qrisLabel: storeSettings.qrisLabel || '',
    codNote: storeSettings.codNote || '',
    storeAvatarUrl: storeSettings.storeAvatarUrl || '',
    badgeLabel: storeSettings.badgeLabel !== undefined ? storeSettings.badgeLabel : 'Mall | ORI',
    badgeColor: storeSettings.badgeColor || '#d0011b',
    promoLabel: storeSettings.promoLabel || '',
    storeRating: String(storeSettings.storeRating ?? 5.0),
    shippingEstimate: storeSettings.shippingEstimate !== undefined ? storeSettings.shippingEstimate : '1-3 Hari',
    locationLabel: storeSettings.locationLabel !== undefined ? storeSettings.locationLabel : 'Kartasura, Solo',
  };
  sReviews = Array.isArray(storeSettings.reviews) ? [...storeSettings.reviews] : [];
}

function compressImageToDataUrl(file, maxDim = 500, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca file gambar.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, width, height);
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function compressAvatarToDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Gagal membaca foto profil.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Format gambar tidak didukung.'));
      img.onload = () => {
        const size = 200;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('Canvas tidak tersedia.'));
          return;
        }
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        resolve(canvas.toDataURL('image/jpeg', 0.82));
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  });
}

function escapeCsvCell(val) {
  const str = String(val ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseCsvRows(text) {
  const rows = [];
  let row = [];
  let current = '';
  let inQuotes = false;
  const normalized = String(text || '').replace(/^\uFEFF/, '');

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];
    const next = normalized[i + 1];
    if (inQuotes) {
      if (ch === '"' && next === '"') {
        current += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        current += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(current);
      current = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && next === '\n') i += 1;
      row.push(current);
      if (row.some((cell) => cell.trim() !== '')) {
        rows.push(row);
      }
      row = [];
      current = '';
    } else {
      current += ch;
    }
  }
  if (current.length > 0 || row.length > 0) {
    row.push(current);
    if (row.some((cell) => cell.trim() !== '')) {
      rows.push(row);
    }
  }
  return rows;
}

function triggerDownload(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function stopAdminListeners() {
  if (unsubProducts) {
    unsubProducts();
    unsubProducts = null;
  }
  if (unsubOrders) {
    unsubOrders();
    unsubOrders = null;
  }
  if (unsubPromos) {
    unsubPromos();
    unsubPromos = null;
  }
}

function startAdminListeners() {
  stopAdminListeners();

  unsubProducts = onSnapshot(
    collection(db, 'products'),
    (snap) => {
      products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      render();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
  );

  unsubOrders = onSnapshot(
    query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
    (snap) => {
      orders = snap.docs.map((d) => d.data());
      render();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
  );

  unsubPromos = onSnapshot(
    collection(db, 'promos'),
    (snap) => {
      promos = snap.docs.map((d) => d.data());
      render();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'promos'),
  );
}

function checkBackendHealth() {
  fetch(getApiUrl('/api/health'))
    .then((r) => (r.ok ? r.json() : Promise.reject(new Error('HTTP ' + r.status))))
    .then((d) => {
      biteshipHealth = {
        available: true,
        biteshipEnv: d.biteshipEnv || 'none',
        lastBiteshipError: d.lastBiteshipError || null,
      };
      render();
    })
    .catch(() => {
      biteshipHealth = { available: false, biteshipEnv: 'none', lastBiteshipError: null };
    });
}

function openAddProduct() {
  editingProduct = null;
  pTitle = '';
  pSlug = '';
  pCategories = [CATEGORIES[1]];
  pDescription = '';
  pNotesTop = '';
  pNotesMiddle = '';
  pNotesBase = '';
  pImages = [STUDIO_IMAGE_PRESETS[0].url];
  pTier1Name = 'Ukuran';
  pTier2Name = '';
  pTier1OptionsText = '10 ml, 30 ml';
  pTier2OptionsText = '';
  pMinOrderQty = '1';
  pMaxOrderQty = '0';
  pVariants = [
    {
      id: 'v-10',
      label: '10 ml',
      tier1Value: '10 ml',
      tier2Value: '',
      sku: 'PS-NEW-10',
      price: 20000,
      originalPrice: 0,
      stock: 30,
      weightGrams: 80,
    },
    {
      id: 'v-30',
      label: '30 ml',
      tier1Value: '30 ml',
      tier2Value: '',
      sku: 'PS-NEW-30',
      price: 42000,
      originalPrice: 0,
      stock: 25,
      weightGrams: 160,
    },
  ];
  showProductForm = true;
  render();
}

function openEditProduct(product) {
  editingProduct = product;
  pTitle = product.title || '';
  pSlug = product.slug || '';
  pCategories =
    Array.isArray(product.categories) && product.categories.length > 0
      ? [...product.categories]
      : [product.category || CATEGORIES[1]];
  pDescription = product.description || '';
  pNotesTop = product.notesTop || '';
  pNotesMiddle = product.notesMiddle || '';
  pNotesBase = product.notesBase || '';

  const rawGallery =
    Array.isArray(product.images) && product.images.length > 0
      ? product.images.filter(Boolean).slice(0, 6)
      : product.imageUrl
        ? [product.imageUrl]
        : [STUDIO_IMAGE_PRESETS[0].url];
  pImages = rawGallery.map(normalizeImageUrl);

  pTier1Name = product.variantTier1Name || 'Ukuran';
  const rawVariants = Array.isArray(product.variants) ? product.variants : [];
  const hasTier2 = rawVariants.some((v) => Boolean((v.tier2Value || '').trim()));
  pTier2Name = product.variantTier2Name || (hasTier2 ? 'Kualitas' : '');

  pVariants =
    rawVariants.length > 0
      ? rawVariants.map((v, idx) => ({
          ...v,
          tier1Value: (v.tier1Value || '').trim() || v.label || `Varian ${idx + 1}`,
          tier2Value: (v.tier2Value || '').trim() || '',
          sku: v.sku || '',
          originalPrice: Number(v.originalPrice ?? product.originalPrice ?? 0),
        }))
      : [
          {
            id: 'v-1',
            label: '30 ml',
            tier1Value: '30 ml',
            tier2Value: '',
            sku: '',
            price: 35000,
            originalPrice: 0,
            stock: 10,
            weightGrams: 150,
          },
        ];

  const t1List = Array.from(new Set(pVariants.map((v) => v.tier1Value || '').filter(Boolean)));
  const t2List = Array.from(new Set(pVariants.map((v) => v.tier2Value || '').filter(Boolean)));
  pTier1OptionsText = t1List.join(', ');
  pTier2OptionsText = t2List.join(', ');
  pMinOrderQty = String(Math.max(1, product.minOrderQty || 1));
  pMaxOrderQty = String(Math.max(0, product.maxOrderQty || 0));
  showProductForm = true;
  render();
}

function generateTieredVariants() {
  const t1Options = pTier1OptionsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const t2Options = pTier2OptionsText
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  if (t1Options.length === 0) {
    showToast('Isi minimal satu opsi variasi tingkat 1.');
    return;
  }

  const baseSku = (slugify(pSlug || pTitle || 'PS') || 'PS').toUpperCase().slice(0, 12);
  const nextList = [];

  for (const t1 of t1Options) {
    if (t2Options.length > 0) {
      for (const t2 of t2Options) {
        if (nextList.length >= 30) break;
        const matched = pVariants.find(
          (v) =>
            (v.tier1Value || '').toLowerCase() === t1.toLowerCase() &&
            (v.tier2Value || '').toLowerCase() === t2.toLowerCase(),
        );
        const autoSku = `${baseSku}-${slugify(t1).toUpperCase().slice(0, 6)}-${slugify(t2).toUpperCase().slice(0, 4)}`;
        nextList.push(
          matched
            ? { ...matched, tier1Value: t1, tier2Value: t2, label: `${t1} / ${t2}` }
            : {
                id: `v-${slugify(t1)}-${slugify(t2)}-${nextList.length + 1}`,
                label: `${t1} / ${t2}`,
                tier1Value: t1,
                tier2Value: t2,
                sku: autoSku.slice(0, 40),
                price: pVariants[0]?.price || 35000,
                originalPrice: 0,
                stock: 20,
                weightGrams: 150,
              },
        );
      }
    } else {
      if (nextList.length >= 30) break;
      const matched = pVariants.find(
        (v) =>
          (v.tier1Value || v.label || '').toLowerCase() === t1.toLowerCase() && !v.tier2Value,
      );
      const autoSku = `${baseSku}-${slugify(t1).toUpperCase().slice(0, 8)}`;
      nextList.push(
        matched
          ? { ...matched, tier1Value: t1, tier2Value: '', label: t1 }
          : {
              id: `v-${slugify(t1)}-${nextList.length + 1}`,
              label: t1,
              tier1Value: t1,
              tier2Value: '',
              sku: autoSku.slice(0, 40),
              price: pVariants[0]?.price || 35000,
              originalPrice: 0,
              stock: 20,
              weightGrams: 150,
            },
      );
    }
  }

  pVariants = nextList;
  showToast(`${nextList.length} kombinasi varian diperbarui.`);
  render();
}

async function seedStarterProducts() {
  try {
    const batch = writeBatch(db);
    for (const item of STARTER_PRODUCTS) {
      const itemCategories =
        Array.isArray(item.categories) && item.categories.length > 0
          ? item.categories
          : [item.category];
      const gallery =
        Array.isArray(item.images) && item.images.length > 0
          ? item.images.slice(0, 6)
          : [item.imageUrl];
      batch.set(doc(db, 'products', item.id), {
        title: item.title,
        slug: item.slug,
        category: itemCategories[0],
        categories: itemCategories,
        description: item.description,
        notesTop: item.notesTop,
        notesMiddle: item.notesMiddle,
        notesBase: item.notesBase,
        imageUrl: gallery[0],
        images: gallery,
        variantTier1Name: item.variantTier1Name || 'Ukuran',
        variantTier2Name: item.variantTier2Name || '',
        minOrderQty: Math.max(1, item.minOrderQty || 1),
        maxOrderQty: Math.max(0, item.maxOrderQty || 0),
        variants: item.variants,
        minPrice: item.minPrice,
        maxPrice: item.maxPrice,
        totalStock: item.totalStock,
        soldCount: item.soldCount,
        featured: true,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(doc(db, 'storeSettings', 'main'), {
      storeName: storeSettings.storeName,
      originPostalCode: storeSettings.originPostalCode,
      originLabel: storeSettings.originLabel,
      whatsappAdmin: storeSettings.whatsappAdmin,
      bankAccounts: storeSettings.bankAccounts,
      qrisLabel: storeSettings.qrisLabel,
      codNote: storeSettings.codNote,
      storeAvatarUrl: storeSettings.storeAvatarUrl || '',
      badgeLabel: storeSettings.badgeLabel !== undefined ? storeSettings.badgeLabel : 'Mall | ORI',
      badgeColor: storeSettings.badgeColor || '#d0011b',
      promoLabel: storeSettings.promoLabel || '',
      storeRating: storeSettings.storeRating ?? 5.0,
      shippingEstimate:
        storeSettings.shippingEstimate !== undefined ? storeSettings.shippingEstimate : '1-3 Hari',
      locationLabel:
        storeSettings.locationLabel !== undefined ? storeSettings.locationLabel : 'Kartasura, Solo',
      reviews: storeSettings.reviews || [],
      publicVouchers: (storeSettings.publicVouchers || []).map((v) => ({
        code: v.code,
        type: v.type,
        value: v.value,
        minSpend: v.minSpend,
        active: Boolean(v.active),
      })),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    showToast('5 produk awal & pengaturan toko berhasil disimpan ke Firebase.');
  } catch (err) {
    showToast('Gagal menyimpan katalog awal ke Firebase.');
    handleFirestoreError(err, OperationType.WRITE, 'products');
  }
}

async function saveProductForm(e) {
  e.preventDefault();
  const title = pTitle.trim().slice(0, 120);
  const cleanSlug = slugify(pSlug || title).slice(0, 140);
  if (!title || !cleanSlug || pVariants.length === 0) {
    showToast('Lengkapi nama produk dan minimal 1 varian.');
    return;
  }

  const cleanCategories = (pCategories.length > 0 ? pCategories : [CATEGORIES[1]])
    .map((c) => c.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 10);

  const gallery = (pImages.length > 0 ? pImages : [STUDIO_IMAGE_PRESETS[0].url])
    .map((img) => img.trim().slice(0, 250000))
    .filter(Boolean)
    .slice(0, 6);

  const tier1Name = pTier1Name.trim().slice(0, 40) || 'Ukuran';
  const tier2Name = pTier2Name.trim().slice(0, 40);

  const cleanVariants = pVariants.slice(0, 30).map((v, idx) => {
    const t1 = (v.tier1Value || v.label || `Varian ${idx + 1}`).trim().slice(0, 40);
    const t2 = (v.tier2Value || '').trim().slice(0, 40);
    const combinedLabel = t2 ? `${t1} / ${t2}` : t1;
    return {
      id: v.id || `v-${idx + 1}`,
      label: combinedLabel.slice(0, 60),
      tier1Value: t1,
      tier2Value: t2,
      sku: (v.sku || '').trim().slice(0, 40),
      price: Math.max(0, Math.round(Number(v.price) || 0)),
      originalPrice: Math.max(0, Math.round(Number(v.originalPrice) || 0)),
      stock: Math.max(0, Math.round(Number(v.stock) || 0)),
      weightGrams: Math.max(10, Math.round(Number(v.weightGrams) || 150)),
    };
  });

  const minOrderQty = Math.min(1000, Math.max(1, Math.round(Number(pMinOrderQty) || 1)));
  const rawMaxQty = Math.min(10000, Math.max(0, Math.round(Number(pMaxOrderQty) || 0)));
  const maxOrderQty = rawMaxQty > 0 && rawMaxQty < minOrderQty ? minOrderQty : rawMaxQty;

  const prices = cleanVariants.map((v) => v.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const totalStock = cleanVariants.reduce((sum, v) => sum + v.stock, 0);
  const docId = editingProduct ? editingProduct.id : cleanSlug;

  savingProduct = true;
  render();
  try {
    await setDoc(
      doc(db, 'products', docId),
      {
        title,
        slug: cleanSlug,
        category: cleanCategories[0],
        categories: cleanCategories,
        description: pDescription.trim().slice(0, 2000),
        notesTop: pNotesTop.trim().slice(0, 200),
        notesMiddle: pNotesMiddle.trim().slice(0, 200),
        notesBase: pNotesBase.trim().slice(0, 200),
        imageUrl: gallery[0],
        images: gallery,
        variantTier1Name: tier1Name,
        variantTier2Name: tier2Name,
        minOrderQty,
        maxOrderQty,
        variants: cleanVariants,
        minPrice,
        maxPrice,
        totalStock,
        soldCount: editingProduct ? Number(editingProduct.soldCount || 0) : 0,
        featured: true,
        active: true,
        createdAt: editingProduct?.createdAt || serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: Boolean(editingProduct) },
    );
    showProductForm = false;
    showToast(editingProduct ? 'Produk diperbarui.' : 'Produk baru ditambahkan.');
  } catch (err) {
    showToast('Gagal menyimpan produk.');
    handleFirestoreError(err, OperationType.WRITE, `products/${docId}`);
  } finally {
    savingProduct = false;
    render();
  }
}

function exportJson() {
  const payload = products.map((p) => {
    const cats = Array.isArray(p.categories) && p.categories.length > 0 ? p.categories : [p.category];
    const gallery = Array.isArray(p.images) && p.images.length > 0 ? p.images : [p.imageUrl];
    return {
      id: p.id,
      title: p.title,
      slug: p.slug,
      categories: cats,
      description: p.description,
      notesTop: p.notesTop,
      notesMiddle: p.notesMiddle,
      notesBase: p.notesBase,
      images: gallery,
      variantTier1Name: p.variantTier1Name || 'Ukuran',
      variantTier2Name: p.variantTier2Name || '',
      minOrderQty: Math.max(1, p.minOrderQty || 1),
      maxOrderQty: Math.max(0, p.maxOrderQty || 0),
      soldCount: p.soldCount || 0,
      variants: (p.variants || []).map((v) => ({
        id: v.id,
        sku: v.sku || '',
        tier1Value: v.tier1Value || v.label,
        tier2Value: v.tier2Value || '',
        label: v.label,
        price: v.price,
        originalPrice: Number(v.originalPrice ?? p.originalPrice ?? 0),
        stock: v.stock,
        weightGrams: v.weightGrams,
      })),
    };
  });
  triggerDownload(
    `katalog-parfum-sarjana-${new Date().toISOString().slice(0, 10)}.json`,
    JSON.stringify(payload, null, 2),
    'application/json;charset=utf-8',
  );
  showToast(`${payload.length} produk diexport ke JSON.`);
}

function exportCsv() {
  const headers = [
    'product_id',
    'title',
    'slug',
    'categories',
    'description',
    'notes_top',
    'notes_middle',
    'notes_base',
    'tier1_name',
    'tier2_name',
    'min_order_qty',
    'max_order_qty',
    'sold_count',
    'image_urls',
    'variant_id',
    'variant_sku',
    'variant_tier1',
    'variant_tier2',
    'variant_price',
    'variant_original_price',
    'variant_stock',
    'variant_weight_grams',
  ];
  const lines = [headers.join(',')];
  for (const p of products) {
    const cats =
      Array.isArray(p.categories) && p.categories.length > 0 ? p.categories.join('|') : p.category;
    const gallery = (Array.isArray(p.images) && p.images.length > 0 ? p.images : [p.imageUrl])
      .filter((img) => img && !String(img).startsWith('data:'))
      .join('|');
    for (const v of p.variants || []) {
      lines.push(
        [
          p.id,
          p.title,
          p.slug,
          cats,
          p.description,
          p.notesTop,
          p.notesMiddle,
          p.notesBase,
          p.variantTier1Name || 'Ukuran',
          p.variantTier2Name || '',
          Math.max(1, p.minOrderQty || 1),
          Math.max(0, p.maxOrderQty || 0),
          p.soldCount || 0,
          gallery,
          v.id,
          v.sku || '',
          v.tier1Value || v.label,
          v.tier2Value || '',
          v.price,
          Number(v.originalPrice ?? p.originalPrice ?? 0),
          v.stock,
          v.weightGrams,
        ]
          .map(escapeCsvCell)
          .join(','),
      );
    }
  }
  triggerDownload(
    `katalog-parfum-sarjana-${new Date().toISOString().slice(0, 10)}.csv`,
    '\uFEFF' + lines.join('\n'),
    'text/csv;charset=utf-8',
  );
  showToast(`${products.length} produk diexport ke CSV.`);
}

function downloadCsvTemplate() {
  const sample = [
    'product_id,title,slug,categories,description,notes_top,notes_middle,notes_base,tier1_name,tier2_name,min_order_qty,max_order_qty,sold_count,image_urls,variant_id,variant_sku,variant_tier1,variant_tier2,variant_price,variant_original_price,variant_stock,variant_weight_grams',
    'contoh-amber-royal,Contoh Amber Royal,contoh-amber-royal,"Extrait de Parfum|Eau de Parfum","Parfum hangat elegan untuk acara malam.","Bergamot, Saffron","Agarwood, Rose","Amber, Musk",Ukuran,Kualitas,1,5,0,,v-10-ori,PS-AMB-10-ORI,10 ml,Original,25000,32000,30,80',
    'contoh-amber-royal,Contoh Amber Royal,contoh-amber-royal,"Extrait de Parfum|Eau de Parfum","Parfum hangat elegan untuk acara malam.","Bergamot, Saffron","Agarwood, Rose","Amber, Musk",Ukuran,Kualitas,1,5,0,,v-30-prm,PS-AMB-30-PRM,30 ml,Premium,59000,72000,20,160',
  ].join('\n');
  triggerDownload('template-import-produk.csv', '\uFEFF' + sample, 'text/csv;charset=utf-8');
}

async function handleImportFile(file) {
  if (!file) return;
  importError = '';
  importSourceName = file.name;

  try {
    const text = await file.text();
    if (file.name.toLowerCase().endsWith('.json') || text.trim().startsWith('[')) {
      const rawList = JSON.parse(text);
      if (!Array.isArray(rawList)) {
        throw new Error('File JSON harus berupa array daftar produk.');
      }
      const parsed = rawList
        .map((raw, idx) => {
          const title = String(raw.title || '').trim().slice(0, 120);
          const cleanSlug =
            slugify(String(raw.slug || title || `produk-${idx + 1}`)).slice(0, 140) ||
            `produk-${idx + 1}`;
          const rawCats = Array.isArray(raw.categories)
            ? raw.categories.map((c) => String(c).trim()).filter(Boolean)
            : String(raw.category || CATEGORIES[1])
                .split('|')
                .map((c) => c.trim())
                .filter(Boolean);
          const categories = (rawCats.length > 0 ? rawCats : [CATEGORIES[1]]).slice(0, 10);
          const rawImgs = Array.isArray(raw.images)
            ? raw.images.map((i) => String(i).trim()).filter(Boolean)
            : raw.imageUrl
              ? [String(raw.imageUrl).trim()]
              : [];
          const gallery = (rawImgs.length > 0 ? rawImgs : [STUDIO_IMAGE_PRESETS[0].url])
            .map((img) => img.slice(0, 250000))
            .slice(0, 6);
          const rawVariants = Array.isArray(raw.variants) ? raw.variants : [];
          const variants = (
            rawVariants.length > 0
              ? rawVariants
              : [{ label: '30 ml', price: 35000, stock: 10, weightGrams: 150 }]
          )
            .slice(0, 30)
            .map((rv, vIdx) => {
              const t1 = String(rv.tier1Value || rv.label || `Varian ${vIdx + 1}`)
                .trim()
                .slice(0, 40);
              const t2 = String(rv.tier2Value || '').trim().slice(0, 40);
              return {
                id: String(rv.id || `v-${vIdx + 1}`),
                label: t2 ? `${t1} / ${t2}` : t1,
                tier1Value: t1,
                tier2Value: t2,
                sku: String(rv.sku || '').trim().slice(0, 40),
                price: Math.max(0, Math.round(Number(rv.price) || 0)),
                originalPrice: Math.max(0, Math.round(Number(rv.originalPrice) || 0)),
                stock: Math.max(0, Math.round(Number(rv.stock) || 0)),
                weightGrams: Math.max(10, Math.round(Number(rv.weightGrams) || 150)),
              };
            });
          const minOrderQty = Math.min(1000, Math.max(1, Math.round(Number(raw.minOrderQty) || 1)));
          const rawMax = Math.min(10000, Math.max(0, Math.round(Number(raw.maxOrderQty) || 0)));
          const maxOrderQty = rawMax > 0 && rawMax < minOrderQty ? minOrderQty : rawMax;
          const prices = variants.map((v) => v.price);
          const id = slugify(String(raw.id || cleanSlug)).slice(0, 128) || cleanSlug;
          return {
            id,
            title,
            slug: cleanSlug,
            category: categories[0],
            categories,
            description: String(raw.description || '').slice(0, 2000),
            notesTop: String(raw.notesTop || '').slice(0, 200),
            notesMiddle: String(raw.notesMiddle || '').slice(0, 200),
            notesBase: String(raw.notesBase || '').slice(0, 200),
            imageUrl: gallery[0],
            images: gallery,
            variantTier1Name: String(raw.variantTier1Name || 'Ukuran').slice(0, 40),
            variantTier2Name: String(raw.variantTier2Name || '').slice(0, 40),
            minOrderQty,
            maxOrderQty,
            variants,
            minPrice: Math.min(...prices),
            maxPrice: Math.max(...prices),
            totalStock: variants.reduce((s, v) => s + v.stock, 0),
            soldCount: Math.max(0, Math.round(Number(raw.soldCount) || 0)),
            featured: true,
            active: true,
          };
        })
        .filter((p) => p.title.length > 0);

      if (parsed.length === 0) {
        throw new Error('Tidak ada produk valid di dalam file JSON.');
      }
      importPreview = parsed;
      render();
      return;
    }

    const rows = parseCsvRows(text);
    if (rows.length < 2) {
      throw new Error('File CSV kosong atau hanya berisi header.');
    }
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const col = (name) => header.indexOf(name);
    if (col('title') < 0) {
      throw new Error('Kolom "title" wajib ada pada header CSV.');
    }

    const grouped = new Map();
    rows.slice(1).forEach((cells, rIdx) => {
      const get = (name) => {
        const i = col(name);
        return i >= 0 ? (cells[i] || '').trim() : '';
      };
      const title = get('title').slice(0, 120);
      if (!title) return;
      const cleanSlug = slugify(get('slug') || title).slice(0, 140) || `produk-${rIdx + 1}`;
      const docId = slugify(get('product_id') || cleanSlug).slice(0, 128) || cleanSlug;
      const t1 = (get('variant_tier1') || get('variant_label') || '30 ml').slice(0, 40);
      const t2 = get('variant_tier2').slice(0, 40);

      const variant = {
        id: get('variant_id') || `v-${rIdx + 1}`,
        label: t2 ? `${t1} / ${t2}` : t1,
        tier1Value: t1,
        tier2Value: t2,
        sku: get('variant_sku').slice(0, 40),
        price: Math.max(0, Math.round(Number(get('variant_price')) || 0)),
        originalPrice: Math.max(0, Math.round(Number(get('variant_original_price')) || 0)),
        stock: Math.max(0, Math.round(Number(get('variant_stock')) || 0)),
        weightGrams: Math.max(10, Math.round(Number(get('variant_weight_grams')) || 150)),
      };

      const existing = grouped.get(docId);
      if (existing) {
        if (existing.variants.length < 30) {
          existing.variants.push(variant);
        }
        const prices = existing.variants.map((v) => v.price);
        existing.minPrice = Math.min(...prices);
        existing.maxPrice = Math.max(...prices);
        existing.totalStock = existing.variants.reduce((s, v) => s + v.stock, 0);
        return;
      }

      const rawCats = get('categories')
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean);
      const categories = (rawCats.length > 0 ? rawCats : [CATEGORIES[1]]).slice(0, 10);
      const rawImgs = get('image_urls')
        .split('|')
        .map((u) => u.trim())
        .filter(Boolean);
      const gallery = (rawImgs.length > 0 ? rawImgs : [STUDIO_IMAGE_PRESETS[0].url])
        .map((u) => u.slice(0, 250000))
        .slice(0, 6);
      const minOrderQty = Math.min(1000, Math.max(1, Math.round(Number(get('min_order_qty')) || 1)));
      const rawMax = Math.min(10000, Math.max(0, Math.round(Number(get('max_order_qty')) || 0)));
      const maxOrderQty = rawMax > 0 && rawMax < minOrderQty ? minOrderQty : rawMax;

      grouped.set(docId, {
        id: docId,
        title,
        slug: cleanSlug,
        category: categories[0],
        categories,
        description: get('description').slice(0, 2000),
        notesTop: get('notes_top').slice(0, 200),
        notesMiddle: get('notes_middle').slice(0, 200),
        notesBase: get('notes_base').slice(0, 200),
        imageUrl: gallery[0],
        images: gallery,
        variantTier1Name: (get('tier1_name') || 'Ukuran').slice(0, 40),
        variantTier2Name: get('tier2_name').slice(0, 40),
        minOrderQty,
        maxOrderQty,
        variants: [variant],
        minPrice: variant.price,
        maxPrice: variant.price,
        totalStock: variant.stock,
        soldCount: Math.max(0, Math.round(Number(get('sold_count')) || 0)),
        featured: true,
        active: true,
      });
    });

    const parsed = Array.from(grouped.values());
    if (parsed.length === 0) {
      throw new Error('Tidak ada baris produk yang valid dalam file CSV.');
    }
    importPreview = parsed;
  } catch (err) {
    importPreview = [];
    importError = err instanceof Error ? err.message : 'Gagal membaca file import.';
  }
  render();
}

async function confirmImportProducts() {
  if (importPreview.length === 0) return;
  importingProducts = true;
  render();
  try {
    const existingById = new Map(products.map((p) => [p.id, p]));
    const count = importPreview.length;
    for (let i = 0; i < count; i += 250) {
      const chunk = importPreview.slice(i, i + 250);
      const batch = writeBatch(db);
      for (const item of chunk) {
        const existing = existingById.get(item.id);
        batch.set(
          doc(db, 'products', item.id),
          {
            title: item.title,
            slug: item.slug,
            category: item.category,
            categories: item.categories || [item.category],
            description: item.description,
            notesTop: item.notesTop,
            notesMiddle: item.notesMiddle,
            notesBase: item.notesBase,
            imageUrl: item.imageUrl,
            images: item.images || [item.imageUrl],
            variantTier1Name: item.variantTier1Name || 'Ukuran',
            variantTier2Name: item.variantTier2Name || '',
            minOrderQty: Math.max(1, item.minOrderQty || 1),
            maxOrderQty: Math.max(0, item.maxOrderQty || 0),
            variants: item.variants,
            minPrice: item.minPrice,
            maxPrice: item.maxPrice,
            totalStock: item.totalStock,
            soldCount: existing ? existing.soldCount : item.soldCount,
            featured: true,
            active: true,
            createdAt: existing?.createdAt || serverTimestamp(),
            updatedAt: serverTimestamp(),
          },
          { merge: Boolean(existing) },
        );
      }
      await batch.commit();
    }
    showImportModal = false;
    importPreview = [];
    importSourceName = '';
    showToast(`${count} produk berhasil diimport ke Firebase.`);
  } catch (err) {
    showToast('Gagal mengimport produk.');
    handleFirestoreError(err, OperationType.WRITE, 'products/import');
  } finally {
    importingProducts = false;
    render();
  }
}

async function syncStoreSettingsDoc(nextPromos = promos, nextReviews = sReviews) {
  const cleanVouchers = nextPromos
    .filter((p) => p.active)
    .slice(0, 30)
    .map((p) => ({
      code: p.code,
      type: p.type,
      value: Math.max(1, Math.round(Number(p.value) || 0)),
      minSpend: Math.max(0, Math.round(Number(p.minSpend) || 0)),
      active: true,
    }));

  const cleanReviews = nextReviews.slice(0, 100).map((r) => ({
    id: r.id,
    reviewerName: (r.reviewerName || '').trim().slice(0, 60) || 'Pembeli',
    rating: Math.min(5, Math.max(1, Number(r.rating) || 5)),
    comment: (r.comment || '').trim().slice(0, 500),
    variantNote: (r.variantNote || '').trim().slice(0, 80),
    dateLabel: (r.dateLabel || '').trim().slice(0, 40) || 'Hari ini',
  }));

  await setDoc(doc(db, 'storeSettings', 'main'), {
    storeName:
      settingsForm.storeName.trim().slice(0, 80) ||
      storeSettings.storeName ||
      'Parfum Sarjana',
    originPostalCode:
      settingsForm.originPostalCode.replace(/\D/g, '').slice(0, 5) ||
      storeSettings.originPostalCode ||
      '57169',
    originLabel:
      settingsForm.originLabel.trim().slice(0, 140) ||
      storeSettings.originLabel ||
      'Kartasura, Sukoharjo',
    whatsappAdmin:
      settingsForm.whatsappAdmin.trim().slice(0, 24) ||
      storeSettings.whatsappAdmin ||
      '6285156860437',
    bankAccounts: [
      {
        bank: settingsForm.bankName.trim() || 'BCA',
        accountNumber: settingsForm.bankNumber.trim() || '0154829104',
        accountHolder: settingsForm.bankHolder.trim() || 'Parfum Sarjana Official',
      },
    ],
    qrisLabel: settingsForm.qrisLabel.trim().slice(0, 120),
    codNote: settingsForm.codNote.trim().slice(0, 300),
    storeAvatarUrl: settingsForm.storeAvatarUrl.trim().slice(0, 200000),
    badgeLabel: settingsForm.badgeLabel.trim().slice(0, 30),
    badgeColor: settingsForm.badgeColor.trim().slice(0, 20) || '#d0011b',
    promoLabel: settingsForm.promoLabel.trim().slice(0, 40),
    storeRating: Math.min(5, Math.max(0, Number(Number(settingsForm.storeRating || 5).toFixed(1)))),
    shippingEstimate: settingsForm.shippingEstimate.trim().slice(0, 30),
    locationLabel: settingsForm.locationLabel.trim().slice(0, 40),
    reviews: cleanReviews,
    publicVouchers: cleanVouchers,
    updatedAt: serverTimestamp(),
  });
}

function getOrderDraft(order) {
  if (!orderEdits[order.orderCode]) {
    orderEdits[order.orderCode] = {
      status: order.status,
      paymentStatus: order.paymentStatus,
      trackingNumber: order.trackingNumber || '',
      adminNote: order.adminNote || '',
    };
  }
  return orderEdits[order.orderCode];
}

function extractBiteshipId(adminNote) {
  const match = String(adminNote || '').match(/Biteship ID:\s*([a-zA-Z0-9_-]+)/i);
  return match ? match[1] : '';
}

async function updateOrder(order) {
  const draft = getOrderDraft(order);
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.orderCode), {
      status: draft.status,
      paymentStatus: draft.paymentStatus,
      trackingNumber: String(draft.trackingNumber || '').trim().slice(0, 64),
      adminNote: String(draft.adminNote || '').trim().slice(0, 300),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'orderTracking', order.orderCode), {
      status: draft.status,
      paymentStatus: draft.paymentStatus,
      trackingNumber: String(draft.trackingNumber || '').trim().slice(0, 64),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    showToast(`Pesanan ${order.orderCode} diperbarui.`);
  } catch (err) {
    showToast(`Gagal memperbarui pesanan ${order.orderCode}.`);
    handleFirestoreError(err, OperationType.UPDATE, `orders/${order.orderCode}`);
  }
}

async function dispatchBiteship(order) {
  biteshipBusyOrder = order.orderCode;
  render();
  try {
    const res = await fetch(getApiUrl('/api/shipping/orders'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderCode: order.orderCode,
        originContactName: storeSettings.storeName,
        originContactPhone: storeSettings.whatsappAdmin,
        originAddress: storeSettings.originLabel,
        originPostalCode: storeSettings.originPostalCode,
        destinationContactName: order.customerName,
        destinationContactPhone: order.customerWhatsapp,
        destinationAddress: `${order.address}, ${order.areaName}`,
        destinationPostalCode: order.postalCode,
        destinationNote: order.notes,
        courierName: order.shippingCourier,
        serviceName: order.shippingService,
        codAmount: order.paymentMethod === 'cod' ? order.total : 0,
        items: (order.items || []).map((it) => ({
          name: it.title,
          description: it.variantLabel,
          value: it.price,
          quantity: it.quantity,
          weight: it.weightGrams,
        })),
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || !data.biteshipOrderId) {
      showToast(`Gagal ke Biteship: ${data.error || 'Error server'}`);
      return;
    }

    const nextTracking = String(data.waybillId || order.trackingNumber || '').slice(0, 64);
    const nextNote = `Biteship ID: ${data.biteshipOrderId}`.slice(0, 300);
    const nextStatus = order.status === 'pending_payment' ? 'packed' : order.status;

    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.orderCode), {
      status: nextStatus,
      trackingNumber: nextTracking,
      adminNote: nextNote,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'orderTracking', order.orderCode), {
      status: nextStatus,
      trackingNumber: nextTracking,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();

    orderEdits[order.orderCode] = {
      status: nextStatus,
      paymentStatus: order.paymentStatus,
      trackingNumber: nextTracking,
      adminNote: nextNote,
    };
    showToast(`Order masuk Biteship! ID: ${data.biteshipOrderId}`);
  } catch {
    showToast('Gagal menghubungi endpoint Biteship.');
  } finally {
    biteshipBusyOrder = null;
    render();
  }
}

async function syncBiteship(order, biteshipId) {
  biteshipBusyOrder = order.orderCode;
  render();
  try {
    const res = await fetch(getApiUrl(`/api/shipping/orders/${encodeURIComponent(biteshipId)}`));
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(`Gagal cek Biteship: ${data.error || 'Error'}`);
      return;
    }
    const nextTracking = String(data.waybillId || order.trackingNumber || '').slice(0, 64);
    let nextStatus = order.status;
    if (data.status === 'delivered') nextStatus = 'completed';
    else if (data.status === 'cancelled') nextStatus = 'cancelled';
    else if (data.waybillId && order.status === 'packed') nextStatus = 'shipped';

    if (nextTracking !== order.trackingNumber || nextStatus !== order.status) {
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', order.orderCode), {
        status: nextStatus,
        trackingNumber: nextTracking,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'orderTracking', order.orderCode), {
        status: nextStatus,
        trackingNumber: nextTracking,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      orderEdits[order.orderCode] = {
        ...getOrderDraft(order),
        status: nextStatus,
        trackingNumber: nextTracking,
      };
    }
    showToast(`Status Biteship: ${data.status || 'aktif'}${data.waybillId ? ` · Resi ${data.waybillId}` : ''}`);
  } catch {
    showToast('Gagal sinkronisasi Biteship.');
  } finally {
    biteshipBusyOrder = null;
    render();
  }
}

async function cancelBiteship(order, biteshipId) {
  biteshipBusyOrder = order.orderCode;
  render();
  try {
    const res = await fetch(getApiUrl(`/api/shipping/orders/${encodeURIComponent(biteshipId)}/cancel`), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        reasonCode: 'change_courier',
        reason: 'Dibatalkan melalui admin toko',
      }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      showToast(`Gagal batalkan di Biteship: ${data.error || 'Error'}`);
      return;
    }

    const batch = writeBatch(db);
    batch.update(doc(db, 'orders', order.orderCode), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'orderTracking', order.orderCode), {
      status: 'cancelled',
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    orderEdits[order.orderCode] = {
      ...getOrderDraft(order),
      status: 'cancelled',
    };
    showToast(`Order Biteship ${biteshipId} dibatalkan.`);
  } catch {
    showToast('Gagal membatalkan order Biteship.');
  } finally {
    biteshipBusyOrder = null;
    render();
  }
}

function renderProductsTabHtml() {
  return `
    <div style="margin-top:24px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:20px">
        <p style="margin:0;font-size:13px;color:#475569">
          Kelola katalog parfum, variasi bertingkat, kode SKU, harga coret per varian, stok, dan import/export produk.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button type="button" id="btn-export-json" class="btn btn-outline">${icon('download', 14)}<span>Export JSON</span></button>
          <button type="button" id="btn-export-csv" class="btn btn-outline">${icon('download', 14)}<span>Export CSV</span></button>
          <button type="button" id="btn-open-import" class="btn btn-outline">${icon('upload', 14)}<span>Import Produk</span></button>
          <button type="button" id="btn-seed-starter" class="btn btn-outline">${icon('upload', 14)}<span>Reset Katalog Awal</span></button>
          <button type="button" id="btn-add-product" class="btn btn-dark">${icon('plus', 14)}<span>Tambah Produk</span></button>
        </div>
      </div>

      <div class="table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th>Produk</th>
              <th>Kategori</th>
              <th>Harga</th>
              <th>Stok Total</th>
              <th>Batas Beli</th>
              <th style="text-align:right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${
              products.length === 0
                ? '<tr><td colspan="6" style="text-align:center;color:var(--muted);padding:32px">Belum ada produk di Firebase. Klik "Reset Katalog Awal" atau "Tambah Produk".</td></tr>'
                : products
                    .map((product) => {
                      const imgSrc =
                        (Array.isArray(product.images) && product.images[0]) || product.imageUrl;
                      const cats =
                        Array.isArray(product.categories) && product.categories.length > 0
                          ? product.categories
                          : [product.category];
                      const imgCount = Array.isArray(product.images) ? product.images.length : 1;
                      const minPrice = Number(product.minPrice || 0);
                      const maxPrice = Number(product.maxPrice || 0);
                      const priceLabel =
                        minPrice === maxPrice
                          ? formatIdr(minPrice)
                          : `${formatIdr(minPrice)} - ${formatIdr(maxPrice)}`;
                      const minOrder = Math.max(1, product.minOrderQty || 1);
                      const maxOrderLabel =
                        product.maxOrderQty && product.maxOrderQty > 0
                          ? `Maks ${product.maxOrderQty}`
                          : 'Tanpa Maks';

                      return `
                        <tr>
                          <td>
                            <div style="display:flex;align-items:center;gap:12px">
                              <div style="width:48px;height:36px;border-radius:6px;overflow:hidden;border:1px solid var(--border);flex-shrink:0">
                                <div class="img-wrap">${renderImg(imgSrc, product.title)}</div>
                              </div>
                              <div>
                                <div style="font-weight:600;color:var(--ink)">${esc(product.title)}</div>
                                <div style="font-size:11px;color:var(--muted)">
                                  ${(product.variants || []).length} varian ·
                                  ${imgCount > 1 ? `${imgCount} foto · ` : ''}
                                  Terjual <span class="tabular-nums">${Number(product.soldCount || 0)}</span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td style="color:#475569">${esc(cats.join(', '))}</td>
                          <td class="tabular-nums" style="font-weight:500">${esc(priceLabel)}</td>
                          <td class="tabular-nums">${Number(product.totalStock || 0)}</td>
                          <td class="tabular-nums" style="font-size:12px;color:#475569">Min ${minOrder} · ${esc(maxOrderLabel)}</td>
                          <td style="text-align:right;white-space:nowrap">
                            <button type="button" data-edit-product="${esc(product.id)}" class="btn btn-outline" style="padding:6px 10px;margin-right:6px">${icon('edit', 13)}<span>Edit</span></button>
                            <button type="button" data-delete-product="${esc(product.id)}" class="btn btn-danger-outline" style="padding:6px 10px">${icon('trash', 13)}<span>Hapus</span></button>
                          </td>
                        </tr>`;
                    })
                    .join('')
            }
          </tbody>
        </table>
      </div>
    </div>`;
}

function renderOrdersTabHtml() {
  const filteredOrders =
    statusFilter === 'all' ? orders : orders.filter((o) => o.status === statusFilter);

  const biteshipBadgeHtml = !biteshipHealth.available
    ? `<span style="color:#475569">Mode Statis (GitHub Pages) — kelola status &amp; nomor resi secara manual</span>`
    : biteshipHealth.biteshipEnv === 'test'
      ? `<span style="color:#b45309">Mode Testing (Sandbox)</span>`
      : biteshipHealth.biteshipEnv === 'live'
        ? `<span style="color:#047857">Mode Live</span>`
        : `<span style="color:#dc2626">API Key Belum Terpasang</span>`;

  return `
    <div style="margin-top:24px;display:flex;flex-direction:column;gap:16px">
      <div class="card-box" style="background:var(--bg-soft);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
        <div style="display:flex;align-items:flex-start;gap:10px;font-size:12px">
          <span style="margin-top:2px;color:#334155">${icon('truck', 16)}</span>
          <div>
            <p style="margin:0;font-weight:600">Status Pengiriman API: ${biteshipBadgeHtml}</p>
            ${
              biteshipHealth.lastBiteshipError
                ? `<p style="margin:4px 0 0;color:#dc2626">Respons terakhir Biteship: ${esc(biteshipHealth.lastBiteshipError)}</p>`
                : ''
            }
          </div>
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;gap:8px">
        <button type="button" data-order-filter="all" class="btn ${statusFilter === 'all' ? 'btn-dark' : 'btn-outline'}">Semua (${orders.length})</button>
        ${ORDER_STATUS_OPTIONS.map(
          (opt) => `
          <button type="button" data-order-filter="${esc(opt.value)}" class="btn ${statusFilter === opt.value ? 'btn-dark' : 'btn-outline'}">${esc(opt.label)}</button>`,
        ).join('')}
      </div>

      ${
        filteredOrders.length === 0
          ? `<div class="card-box" style="padding:40px;text-align:center;font-size:13px;color:var(--muted)">Belum ada pesanan pada filter status ini.</div>`
          : filteredOrders
              .map((order) => {
                const draft = getOrderDraft(order);
                const bId = extractBiteshipId(order.adminNote);
                const busy = biteshipBusyOrder === order.orderCode;
                const isCourier = !String(order.shippingCourier || '')
                  .toLowerCase()
                  .includes('ambil');

                return `
                  <div class="card-box" style="display:flex;flex-direction:column;gap:14px">
                    <div style="display:flex;flex-wrap:wrap;justify-content:space-between;gap:12px;padding-bottom:12px;border-bottom:1px solid var(--hairline)">
                      <div>
                        <p class="tabular-nums" style="margin:0;font-size:14px;font-weight:700">${esc(order.orderCode)}</p>
                        <p style="margin:4px 0 0;font-size:12px;color:#475569">${esc(order.customerName)} · ${esc(order.customerWhatsapp)}</p>
                        <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">${esc(order.address)}, ${esc(order.areaName)} (${esc(order.postalCode)})</p>
                        ${order.notes ? `<p style="margin:4px 0 0;font-size:11px;color:#b45309">Catatan: ${esc(order.notes)}</p>` : ''}
                      </div>
                      <div style="text-align:right">
                        <p class="tabular-nums" style="margin:0;font-size:16px;font-weight:700">${formatIdr(order.total)}</p>
                        <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">${esc(String(order.paymentMethod || '').toUpperCase())} · ${esc(order.shippingCourier)} (${esc(order.shippingService)})</p>
                      </div>
                    </div>

                    <div style="font-size:12px;color:#334155;display:flex;flex-direction:column;gap:4px">
                      ${(order.items || [])
                        .map(
                          (item) => `
                        <p style="margin:0">
                          ${esc(item.title)} (${esc(item.variantLabel)}) x${Number(item.quantity || 1)} —
                          <span class="tabular-nums" style="font-weight:600">${formatIdr(Number(item.price || 0) * Number(item.quantity || 1))}</span>
                        </p>`,
                        )
                        .join('')}
                    </div>

                    <div class="grid-4" style="padding-top:12px;border-top:1px solid var(--hairline);align-items:end">
                      <div>
                        <label class="label" style="font-size:11px">Status Pesanan</label>
                        <select class="select" data-ord-status="${esc(order.orderCode)}">
                          ${ORDER_STATUS_OPTIONS.map(
                            (opt) => `<option value="${esc(opt.value)}" ${draft.status === opt.value ? 'selected' : ''}>${esc(opt.label)}</option>`,
                          ).join('')}
                        </select>
                      </div>
                      <div>
                        <label class="label" style="font-size:11px">Status Pembayaran</label>
                        <select class="select" data-ord-pay="${esc(order.orderCode)}">
                          ${PAYMENT_STATUS_OPTIONS.map(
                            (opt) => `<option value="${esc(opt.value)}" ${draft.paymentStatus === opt.value ? 'selected' : ''}>${esc(opt.label)}</option>`,
                          ).join('')}
                        </select>
                      </div>
                      <div>
                        <label class="label" style="font-size:11px">Nomor Resi</label>
                        <input type="text" class="input tabular-nums" data-ord-resi="${esc(order.orderCode)}" value="${esc(draft.trackingNumber)}" placeholder="Masukkan no. resi" />
                      </div>
                      <div>
                        <button type="button" data-ord-save="${esc(order.orderCode)}" class="btn btn-dark" style="width:100%;padding:9px 12px">Simpan Update</button>
                      </div>
                    </div>

                    ${
                      isCourier && biteshipHealth.available && biteshipHealth.biteshipEnv !== 'none'
                        ? `
                      <div style="padding-top:12px;border-top:1px solid var(--hairline);display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
                        ${
                          !bId
                            ? `
                          <span style="font-size:12px;color:var(--muted)">Belum dikirim ke sistem Biteship</span>
                          <button type="button" data-biteship-send="${esc(order.orderCode)}" class="btn btn-teal" ${busy ? 'disabled' : ''}>
                            ${icon('truck', 14)}<span>${busy ? 'Mengirim...' : 'Kirim ke Biteship'}</span>
                          </button>`
                            : `
                          <div style="display:flex;align-items:center;gap:8px;font-size:12px">
                            <span class="tabular-nums" style="font-weight:600">Biteship ID: ${esc(bId)}</span>
                            <button type="button" data-copy-bid="${esc(bId)}" class="btn btn-outline" style="padding:3px 8px;font-size:11px">${icon('copy', 12)}<span>Salin</span></button>
                          </div>
                          <div style="display:flex;flex-wrap:wrap;gap:8px">
                            <button type="button" data-biteship-sync="${esc(order.orderCode)}" data-bid="${esc(bId)}" class="btn btn-outline" ${busy ? 'disabled' : ''}>Cek Status Biteship</button>
                            <button type="button" data-biteship-cancel="${esc(order.orderCode)}" data-bid="${esc(bId)}" class="btn btn-danger-outline" ${busy ? 'disabled' : ''}>Batalkan di Biteship</button>
                          </div>`
                        }
                      </div>`
                        : ''
                    }
                  </div>`;
              })
              .join('')
      }
    </div>`;
}

function renderSettingsTabHtml() {
  const swatches = ['#d0011b', '#111827', '#ee4d2d', '#059669', '#b45309'];
  return `
    <div class="grid-2" style="margin-top:24px;align-items:start;gap:24px">
      <form id="settings-form" class="card-box" style="display:flex;flex-direction:column;gap:14px">
        <h2 style="margin:0;font-size:16px;font-weight:600">Pengaturan Pengiriman &amp; Pembayaran</h2>

        <div class="grid-2" style="gap:12px">
          <div>
            <label class="label">Nama Toko</label>
            <input type="text" id="set-store-name" class="input" value="${esc(settingsForm.storeName)}" />
          </div>
          <div>
            <label class="label">Kode Pos Asal Pengiriman</label>
            <input type="text" id="set-origin-postal" maxlength="5" class="input tabular-nums" value="${esc(settingsForm.originPostalCode)}" />
          </div>
        </div>

        <div>
          <label class="label">Lokasi Asal Toko</label>
          <input type="text" id="set-origin-label" class="input" value="${esc(settingsForm.originLabel)}" />
        </div>

        <div>
          <label class="label">Nomor WhatsApp Admin (format 628...)</label>
          <input type="text" id="set-whatsapp" class="input tabular-nums" value="${esc(settingsForm.whatsappAdmin)}" />
        </div>

        <div class="grid-3" style="gap:10px">
          <div>
            <label class="label">Nama Bank</label>
            <input type="text" id="set-bank-name" class="input" value="${esc(settingsForm.bankName)}" />
          </div>
          <div>
            <label class="label">No. Rekening</label>
            <input type="text" id="set-bank-number" class="input tabular-nums" value="${esc(settingsForm.bankNumber)}" />
          </div>
          <div>
            <label class="label">Atas Nama</label>
            <input type="text" id="set-bank-holder" class="input" value="${esc(settingsForm.bankHolder)}" />
          </div>
        </div>

        <div>
          <label class="label">Label QRIS Merchant</label>
          <input type="text" id="set-qris-label" class="input" value="${esc(settingsForm.qrisLabel)}" />
        </div>

        <div>
          <label class="label">Ketentuan COD</label>
          <textarea id="set-cod-note" rows="2" class="textarea">${esc(settingsForm.codNote)}</textarea>
        </div>

        <div style="padding-top:12px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:10px">
          <p style="margin:0;font-size:12px;font-weight:600">Foto Profil Toko (tampil di Info Produk)</p>
          <div style="display:flex;align-items:center;gap:12px">
            <div style="width:48px;height:48px;border-radius:999px;background:#000;color:#fff;display:flex;align-items:center;justify-content:center;font-size:12px;font-weight:700;overflow:hidden;border:1px solid var(--border);flex-shrink:0">
              ${
                settingsForm.storeAvatarUrl
                  ? `<div class="img-wrap">${renderImg(settingsForm.storeAvatarUrl, 'Foto Profil Toko')}</div>`
                  : '<span>PS</span>'
              }
            </div>
            <div style="flex:1;min-width:0;display:flex;flex-direction:column;gap:8px">
              <input type="text" id="set-avatar-url" class="input" style="font-size:12px;padding:6px 10px" value="${settingsForm.storeAvatarUrl.startsWith('data:') ? '' : esc(settingsForm.storeAvatarUrl)}" placeholder="Tempel URL foto atau unggah gambar di bawah" />
              <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
                <label class="btn btn-outline" style="padding:6px 10px;cursor:pointer">
                  ${icon('upload', 13)}<span>Unggah Foto</span>
                  <input type="file" id="set-avatar-file" accept="image/*" class="hidden" />
                </label>
                ${
                  settingsForm.storeAvatarUrl
                    ? `<button type="button" id="set-avatar-remove" class="btn btn-danger-outline" style="padding:6px 10px">Hapus Foto</button>`
                    : ''
                }
              </div>
            </div>
          </div>
        </div>

        <div style="padding-top:12px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <p style="margin:0;font-size:12px;font-weight:600">Tampilan Kartu Marketplace &amp; Badge Toko</p>
            <span id="set-badge-preview">${renderBadgeHtml(settingsForm.badgeLabel, settingsForm.badgeColor)}</span>
          </div>

          <div class="grid-2" style="gap:10px">
            <div>
              <label class="label">Badge Kartu (Pengganti Mall | ORI)</label>
              <input type="text" id="set-badge-label" maxlength="30" class="input" value="${esc(settingsForm.badgeLabel)}" placeholder="Mall | ORI (kosongkan untuk sembunyi)" />
            </div>
            <div>
              <label class="label">Warna Badge Kartu</label>
              <div style="display:flex;align-items:center;gap:8px">
                <input type="color" id="set-badge-color-picker" value="${esc(settingsForm.badgeColor || '#d0011b')}" style="width:40px;height:36px;border:1px solid var(--border);border-radius:6px;padding:2px;background:#fff;cursor:pointer" />
                <input type="text" id="set-badge-color-text" maxlength="20" class="input tabular-nums" value="${esc(settingsForm.badgeColor)}" />
              </div>
              <div style="display:flex;gap:6px;margin-top:6px">
                ${swatches
                  .map(
                    (clr) =>
                      `<button type="button" data-color-swatch="${esc(clr)}" aria-label="Pilih warna ${esc(clr)}" style="width:20px;height:20px;border-radius:999px;border:1px solid #cbd5e1;background:${esc(clr)};cursor:pointer"></button>`,
                  )
                  .join('')}
              </div>
            </div>
          </div>

          <div class="grid-2" style="gap:10px">
            <div>
              <label class="label">Label Promo Oranye (Semua Produk)</label>
              <input type="text" id="set-promo-label" maxlength="40" class="input" value="${esc(settingsForm.promoLabel)}" placeholder="Opsional (mis. Promo Terbatas)" />
            </div>
            <div>
              <label class="label">Rating Toko (0 - 5.0)</label>
              <input type="number" id="set-store-rating" min="0" max="5" step="0.1" class="input tabular-nums" value="${esc(settingsForm.storeRating)}" />
            </div>
          </div>

          <div class="grid-2" style="gap:10px">
            <div>
              <label class="label">Estimasi Pengiriman</label>
              <input type="text" id="set-ship-est" maxlength="30" class="input" value="${esc(settingsForm.shippingEstimate)}" placeholder="1-3 Hari" />
            </div>
            <div>
              <label class="label">Lokasi Pengiriman Kartu</label>
              <input type="text" id="set-loc-label" maxlength="40" class="input" value="${esc(settingsForm.locationLabel)}" placeholder="Kartasura, Solo" />
            </div>
          </div>
        </div>

        <div>
          <button type="submit" class="btn btn-dark" style="padding:10px 18px;font-size:13px">Simpan Pengaturan</button>
        </div>
      </form>

      <div style="display:flex;flex-direction:column;gap:24px">
        <div class="card-box" style="display:flex;flex-direction:column;gap:14px">
          <h2 style="margin:0;font-size:16px;font-weight:600">Kode Voucher / Promo</h2>
          <form id="promo-create-form" class="grid-2" style="gap:10px;align-items:end">
            <div>
              <label class="label">Kode</label>
              <input type="text" id="promo-code-in" required class="input" style="text-transform:uppercase" value="${esc(newPromoCode)}" placeholder="GRATISONGKIR" />
            </div>
            <div>
              <label class="label">Tipe Voucher</label>
              <select id="promo-type-in" class="select">
                <option value="shipping" ${newPromoType === 'shipping' ? 'selected' : ''}>Gratis Ongkir (Maks. Rp)</option>
                <option value="fixed" ${newPromoType === 'fixed' ? 'selected' : ''}>Potongan Produk (Rp)</option>
                <option value="percent" ${newPromoType === 'percent' ? 'selected' : ''}>Diskon Produk (%)</option>
              </select>
            </div>
            <div>
              <label class="label" id="promo-value-label">${
                newPromoType === 'shipping'
                  ? 'Maks. Potongan (Rp)'
                  : newPromoType === 'percent'
                    ? 'Diskon (%)'
                    : 'Potongan (Rp)'
              }</label>
              <input type="number" id="promo-val-in" min="1" class="input tabular-nums" value="${esc(newPromoValue)}" />
            </div>
            <div>
              <label class="label">Min. Belanja (Rp)</label>
              <input type="number" id="promo-min-in" min="0" class="input tabular-nums" value="${esc(newPromoMinSpend)}" />
            </div>
            <div style="grid-column:1 / -1">
              <button type="submit" class="btn btn-dark">Tambah Voucher</button>
            </div>
          </form>

          <div style="border-top:1px solid var(--hairline)">
            ${
              promos.length === 0
                ? '<p style="margin:12px 0 0;font-size:12px;color:var(--muted)">Belum ada kode voucher aktif.</p>'
                : promos
                    .map(
                      (promo) => `
                  <div style="padding:10px 0;border-bottom:1px solid var(--hairline);display:flex;align-items:center;justify-content:space-between;gap:12px">
                    <div>
                      <p style="margin:0;font-size:13px;font-weight:600">${esc(promo.code)}</p>
                      <p class="tabular-nums" style="margin:2px 0 0;font-size:12px;color:var(--muted)">
                        ${
                          promo.type === 'shipping'
                            ? `Gratis Ongkir maks. ${formatIdr(promo.value)}`
                            : promo.type === 'percent'
                              ? `Diskon Produk ${promo.value}%`
                              : `Potongan Produk ${formatIdr(promo.value)}`
                        } · Min. ${formatIdr(promo.minSpend)}
                      </p>
                    </div>
                    <button type="button" data-delete-promo="${esc(promo.code)}" style="border:0;background:transparent;color:#dc2626;font-size:12px;font-weight:500;cursor:pointer">Hapus</button>
                  </div>`,
                    )
                    .join('')
            }
          </div>
        </div>

        <div class="card-box" style="display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div>
              <h2 style="margin:0;font-size:16px;font-weight:600">Kelola Penilaian &amp; Ulasan Toko</h2>
              <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">Tampil saat pembeli menekan Penilaian Toko di halaman Info Produk.</p>
            </div>
            <span class="tabular-nums" style="font-size:12px;font-weight:500;color:var(--muted)">${sReviews.length} ulasan</span>
          </div>

          <form id="review-form" class="card-box" style="background:var(--bg-soft);display:flex;flex-direction:column;gap:10px">
            <div class="grid-2" style="gap:10px">
              <div>
                <label class="label">Nama Pembeli</label>
                <input type="text" id="rev-name" required maxlength="60" class="input" value="${esc(rName)}" placeholder="Contoh: Nadia Pratama" />
              </div>
              <div class="grid-2" style="gap:8px">
                <div>
                  <label class="label">Rating (1-5)</label>
                  <select id="rev-rating" class="select">
                    ${[5, 4, 3, 2, 1]
                      .map((n) => `<option value="${n}" ${String(n) === String(rRating) ? 'selected' : ''}>${n} Bintang</option>`)
                      .join('')}
                  </select>
                </div>
                <div>
                  <label class="label">Tanggal / Label</label>
                  <input type="text" id="rev-date" maxlength="40" class="input" value="${esc(rDateLabel)}" placeholder="Hari ini" />
                </div>
              </div>
            </div>

            <div>
              <label class="label">Produk / Varian Dibeli (opsional)</label>
              <input type="text" id="rev-variant" maxlength="80" class="input" value="${esc(rVariantNote)}" placeholder="Contoh: Vanilla Sky 30 ml" />
            </div>

            <div>
              <label class="label">Isi Ulasan</label>
              <textarea id="rev-comment" rows="2" required maxlength="500" class="textarea" placeholder="Tulis ulasan pelanggan...">${esc(rComment)}</textarea>
            </div>

            <div style="display:flex;flex-wrap:wrap;gap:8px">
              <button type="submit" class="btn btn-dark">${editingReviewId ? 'Simpan Perubahan Ulasan' : 'Tambah Ulasan'}</button>
              ${editingReviewId ? `<button type="button" id="rev-cancel-edit" class="btn btn-outline">Batal Edit</button>` : ''}
            </div>
          </form>

          <div>
            ${
              sReviews.length === 0
                ? '<p style="margin:0;font-size:12px;color:var(--muted);padding:12px 0">Belum ada ulasan toko.</p>'
                : sReviews
                    .map(
                      (rev) => `
                  <div style="padding:12px 0;border-bottom:1px solid var(--hairline);display:flex;flex-wrap:wrap;justify-content:space-between;gap:10px">
                    <div style="flex:1;min-width:200px">
                      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                        <span style="font-size:13px;font-weight:600">${esc(rev.reviewerName)}</span>
                        <span style="display:inline-flex;align-items:center;gap:3px;font-size:12px;font-weight:600;color:#d97706">${icon('star', 12, 'fill="#f59e0b"')} ${Number(rev.rating || 5)}</span>
                        <span style="font-size:11px;color:var(--muted-light)">${esc(rev.dateLabel)}</span>
                      </div>
                      ${rev.variantNote ? `<p style="margin:2px 0 0;font-size:11px;color:var(--muted)">Varian: ${esc(rev.variantNote)}</p>` : ''}
                      <p style="margin:4px 0 0;font-size:12px;color:#334155">${esc(rev.comment)}</p>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px">
                      <button type="button" data-edit-rev="${esc(rev.id)}" class="btn btn-outline" style="padding:5px 10px">${icon('edit', 12)}<span>Edit</span></button>
                      <button type="button" data-del-rev="${esc(rev.id)}" class="btn btn-danger-outline" style="padding:5px 10px">${icon('trash', 12)}<span>Hapus</span></button>
                    </div>
                  </div>`,
                    )
                    .join('')
            }
          </div>
        </div>
      </div>
    </div>`;
}

function renderProductFormModalHtml() {
  if (!showProductForm) return '';
  const showTier2Col = pTier2Name.trim() !== '' || pVariants.some((v) => Boolean(v.tier2Value));

  return `
    <div id="prod-modal-overlay" class="overlay center">
      <form id="prod-form" class="sheet wide" style="max-width:780px">
        <div class="sheet-header">
          <h2>${editingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}</h2>
          <button type="button" id="prod-modal-close" class="btn-icon" aria-label="Tutup">${icon('x', 18)}</button>
        </div>

        <div class="sheet-body" style="display:flex;flex-direction:column;gap:16px">
          <div>
            <label class="label">Nama Produk</label>
            <input type="text" id="pf-title" required class="input" value="${esc(pTitle)}" placeholder="Contoh: Sarjana Noir Oud" />
          </div>

          <div>
            <label class="label">Kategori Produk (bisa pilih lebih dari satu)</label>
            <div style="display:flex;flex-wrap:wrap;gap:8px">
              ${CATEGORIES.filter((c) => c !== 'Semua')
                .map((cat) => {
                  const selected = pCategories.includes(cat);
                  return `<button type="button" data-pf-cat="${esc(cat)}" class="btn ${selected ? 'btn-dark' : 'btn-outline'}" style="padding:6px 12px">${selected ? `✓ ${esc(cat)}` : esc(cat)}</button>`;
                })
                .join('')}
            </div>
          </div>

          <div style="padding-top:12px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:10px">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
              <div>
                <p style="margin:0;font-size:12px;font-weight:600">Foto Produk (Maksimal 6 Foto)</p>
                <p style="margin:2px 0 0;font-size:11px;color:var(--muted)">Foto pertama menjadi sampul utama di katalog. Unggah satu atau beberapa gambar sekaligus.</p>
              </div>
              <label class="btn btn-dark" style="cursor:pointer">
                ${icon('imagePlus', 14)}<span>Unggah Foto (${pImages.length}/6)</span>
                <input type="file" id="pf-images-input" accept="image/*" multiple class="hidden" />
              </label>
            </div>

            <div class="photo-grid">
              ${pImages
                .map(
                  (imgUrl, idx) => `
                <div class="photo-tile ${idx === 0 ? 'main' : ''}">
                  <div class="img-wrap">${renderImg(imgUrl, `Foto ${idx + 1}`)}</div>
                  ${
                    idx === 0
                      ? `<span style="position:absolute;top:4px;left:4px;padding:2px 6px;border-radius:4px;background:rgba(15,23,42,.85);color:#fff;font-size:9px;font-weight:600">Utama</span>`
                      : ''
                  }
                  <div class="photo-tile-actions">
                    ${
                      idx > 0
                        ? `<button type="button" data-img-main="${idx}" style="border:0;background:transparent;color:#fff;font-size:9px;font-weight:600;cursor:pointer;padding:2px 4px">Utama</button>`
                        : '<span></span>'
                    }
                    ${
                      pImages.length > 1
                        ? `<button type="button" data-img-del="${idx}" aria-label="Hapus foto" style="border:0;background:transparent;color:#fecaca;cursor:pointer;padding:2px">${icon('trash', 12)}</button>`
                        : ''
                    }
                  </div>
                </div>`,
                )
                .join('')}
            </div>
          </div>

          <div>
            <label class="label">Deskripsi Produk</label>
            <textarea id="pf-desc" rows="3" class="textarea">${esc(pDescription)}</textarea>
          </div>

          <div class="grid-3">
            <div>
              <label class="label">Top Notes</label>
              <input type="text" id="pf-notes-top" class="input" value="${esc(pNotesTop)}" />
            </div>
            <div>
              <label class="label">Middle Notes</label>
              <input type="text" id="pf-notes-mid" class="input" value="${esc(pNotesMiddle)}" />
            </div>
            <div>
              <label class="label">Base Notes</label>
              <input type="text" id="pf-notes-base" class="input" value="${esc(pNotesBase)}" />
            </div>
          </div>

          <div class="grid-2" style="padding-top:12px;border-top:1px solid var(--border);gap:12px">
            <div>
              <label class="label">Minimal Jumlah Pembelian</label>
              <input type="number" id="pf-min-qty" min="1" max="1000" class="input tabular-nums" value="${esc(pMinOrderQty)}" />
            </div>
            <div>
              <label class="label">Maksimal Jumlah Pembelian (0 = sesuai stok)</label>
              <input type="number" id="pf-max-qty" min="0" max="10000" class="input tabular-nums" value="${esc(pMaxOrderQty)}" />
            </div>
          </div>

          <div style="padding-top:12px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:12px">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
              <div style="display:flex;align-items:center;gap:6px">
                ${icon('layers', 15)}
                <span style="font-size:12px;font-weight:600">Variasi Bertingkat, Kode SKU &amp; Harga Coret per Varian</span>
              </div>
              <button type="button" id="pf-add-variant" class="btn btn-outline" style="padding:5px 10px" ${pVariants.length >= 30 ? 'disabled' : ''}>+ Tambah Baris Varian</button>
            </div>

            <div class="grid-2" style="background:var(--bg-soft);border:1px solid var(--border);border-radius:10px;padding:12px;gap:12px">
              <div>
                <label class="label" style="font-size:11px">Nama Variasi Tingkat 1 (mis. Ukuran / Paket)</label>
                <input type="text" id="pf-t1-name" maxlength="40" class="input" style="font-size:12px;margin-bottom:8px" value="${esc(pTier1Name)}" placeholder="Ukuran" />
                <input type="text" id="pf-t1-opts" class="input" style="font-size:12px" value="${esc(pTier1OptionsText)}" placeholder="Opsi dipisah koma: 10 ml, 30 ml, 50 ml" />
              </div>
              <div>
                <label class="label" style="font-size:11px">Nama Variasi Tingkat 2 (Opsional, mis. Kualitas)</label>
                <input type="text" id="pf-t2-name" maxlength="40" class="input" style="font-size:12px;margin-bottom:8px" value="${esc(pTier2Name)}" placeholder="Kosongkan jika hanya 1 tingkat" />
                <div style="display:flex;gap:8px">
                  <input type="text" id="pf-t2-opts" class="input" style="font-size:12px" value="${esc(pTier2OptionsText)}" placeholder="Opsi tingkat 2: Original, Premium" />
                  <button type="button" id="pf-gen-variants" class="btn btn-dark" style="padding:6px 12px">Terapkan</button>
                </div>
              </div>
            </div>

            <div style="display:flex;flex-direction:column;gap:8px">
              ${pVariants
                .map(
                  (v, idx) => `
                <div class="variant-row-card ${showTier2Col ? '' : 'single-tier'}">
                  <div>
                    <label class="label tier1-col-label" style="font-size:10px">${esc(pTier1Name.trim() || 'Tingkat 1')}</label>
                    <input type="text" required data-var-idx="${idx}" data-var-field="tier1Value" class="input" style="font-size:12px;padding:6px 8px" value="${esc(v.tier1Value ?? v.label)}" placeholder="30 ml" />
                  </div>
                  ${
                    showTier2Col
                      ? `
                    <div>
                      <label class="label tier2-col-label" style="font-size:10px">${esc(pTier2Name.trim() || 'Tingkat 2')}</label>
                      <input type="text" data-var-idx="${idx}" data-var-field="tier2Value" class="input" style="font-size:12px;padding:6px 8px" value="${esc(v.tier2Value || '')}" placeholder="Premium" />
                    </div>`
                      : ''
                  }
                  <div>
                    <label class="label" style="font-size:10px">Kode SKU</label>
                    <input type="text" maxlength="40" data-var-idx="${idx}" data-var-field="sku" class="input" style="font-size:12px;padding:6px 8px;text-transform:uppercase" value="${esc(v.sku || '')}" placeholder="PS-SKU-01" />
                  </div>
                  <div>
                    <label class="label" style="font-size:10px">Harga Jual (Rp)</label>
                    <input type="number" min="0" data-var-idx="${idx}" data-var-field="price" class="input tabular-nums" style="font-size:12px;padding:6px 8px" value="${Number(v.price || 0)}" />
                  </div>
                  <div>
                    <label class="label" style="font-size:10px">Harga Coret (Rp)</label>
                    <input type="number" min="0" data-var-idx="${idx}" data-var-field="originalPrice" class="input tabular-nums" style="font-size:12px;padding:6px 8px" value="${Number(v.originalPrice || 0)}" />
                  </div>
                  <div>
                    <label class="label" style="font-size:10px">Stok</label>
                    <input type="number" min="0" data-var-idx="${idx}" data-var-field="stock" class="input tabular-nums" style="font-size:12px;padding:6px 8px" value="${Number(v.stock || 0)}" />
                  </div>
                  <div style="display:flex;align-items:end;gap:4px">
                    <div style="flex:1;min-width:0">
                      <label class="label" style="font-size:10px">Gram</label>
                      <input type="number" min="10" data-var-idx="${idx}" data-var-field="weightGrams" class="input tabular-nums" style="font-size:12px;padding:6px 8px" value="${Number(v.weightGrams || 150)}" />
                    </div>
                    <button type="button" data-del-var="${idx}" class="btn-icon" aria-label="Hapus varian" ${pVariants.length <= 1 ? 'disabled' : ''}>${icon('trash', 15)}</button>
                  </div>
                </div>`,
                )
                .join('')}
            </div>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:12px;border-top:1px solid var(--hairline)">
            <button type="button" id="pf-cancel" class="btn btn-outline">Batal</button>
            <button type="submit" id="pf-submit" class="btn btn-dark" ${savingProduct ? 'disabled' : ''}>${savingProduct ? 'Menyimpan...' : 'Simpan Produk'}</button>
          </div>
        </div>
      </form>
    </div>`;
}

function renderImportModalHtml() {
  if (!showImportModal) return '';
  return `
    <div id="imp-modal-overlay" class="overlay center">
      <div class="sheet wide" style="max-width:672px">
        <div class="sheet-header">
          <div>
            <h2 style="margin:0;font-size:16px">Import Produk Lengkap (JSON / CSV)</h2>
            <p style="margin:2px 0 0;font-size:11px;color:var(--muted)">Mendukung import multi-varian bertingkat, kode SKU, harga coret per varian, multi-kategori, dan batas qty.</p>
          </div>
          <button type="button" id="imp-close" class="btn-icon" aria-label="Tutup">${icon('x', 18)}</button>
        </div>

        <div class="sheet-body" style="display:flex;flex-direction:column;gap:14px">
          <div style="padding:16px;border-radius:10px;background:var(--bg-soft);border:1px dashed #cbd5e1;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
            <div style="flex:1;min-width:200px;font-size:12px;color:#475569">
              <p style="margin:0;font-weight:600;color:var(--ink)">${esc(importSourceName || 'Pilih file .json atau .csv hasil export')}</p>
              <p style="margin:4px 0 0">File JSON menyimpan seluruh foto terupload. Untuk CSV, pisahkan multi-kategori menggunakan tanda <code>|</code>.</p>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px">
              <button type="button" id="imp-template" class="btn btn-outline">${icon('download', 14)}<span>Template CSV</span></button>
              <label class="btn btn-dark" style="cursor:pointer">
                ${icon('upload', 14)}<span>Pilih File</span>
                <input type="file" id="imp-file" accept=".json,.csv,application/json,text/csv" class="hidden" />
              </label>
            </div>
          </div>

          ${importError ? `<p class="alert-error" style="margin:0">${esc(importError)}</p>` : ''}

          ${
            importPreview.length > 0
              ? `
            <div>
              <p style="margin:0 0 8px;font-size:12px;font-weight:600">Pratinjau Import (${importPreview.length} produk siap disimpan — otomatis aktif di toko)</p>
              <div style="max-height:240px;overflow-y:auto;border:1px solid var(--border);border-radius:10px">
                ${importPreview
                  .map(
                    (item) => `
                  <div style="padding:10px 12px;border-bottom:1px solid var(--hairline);display:flex;align-items:center;justify-content:space-between;gap:12px;font-size:12px">
                    <div style="min-width:0">
                      <p class="truncate" style="margin:0;font-weight:600">${esc(item.title)}</p>
                      <p style="margin:2px 0 0;color:var(--muted)">
                        ${esc((item.categories || [item.category]).join(', '))} · ${item.variants.length} varian · Min ${item.minOrderQty || 1}${item.variants[0]?.sku ? ` · SKU ${esc(item.variants[0].sku)}` : ''}
                      </p>
                    </div>
                    <span class="tabular-nums" style="font-weight:600;flex-shrink:0">${formatIdr(item.minPrice)}</span>
                  </div>`,
                  )
                  .join('')}
              </div>
            </div>`
              : ''
          }

          <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:10px;border-top:1px solid var(--hairline)">
            <button type="button" id="imp-close-btn" class="btn btn-outline">Tutup</button>
            <button type="button" id="imp-confirm" class="btn btn-dark" ${importingProducts || importPreview.length === 0 ? 'disabled' : ''}>
              ${importingProducts ? 'Mengimport...' : `Import ${importPreview.length} Produk`}
            </button>
          </div>
        </div>
      </div>
    </div>`;
}

function render() {
  if (!authReady) {
    root.innerHTML = `<div class="card-box" style="max-width:440px;margin:48px auto;text-align:center;padding:36px">Memeriksa sesi admin...</div>`;
    return;
  }

  if (!currentUser) {
    root.innerHTML = `
      <div class="card-box" style="max-width:440px;margin:48px auto;text-align:center;padding:32px">
        <h1 style="margin:0;font-size:24px;font-weight:600">Login Admin Toko</h1>
        <p style="margin:10px 0 0;font-size:13px;color:#475569;line-height:1.6">
          Masuk dengan akun Google admin untuk menambah produk, mengubah stok varian, serta memproses pesanan masuk.
        </p>
        ${authError ? `<p class="alert-error" style="margin:14px 0 0">${esc(authError)}</p>` : ''}
        <button type="button" id="adm-login-btn" class="btn btn-dark" style="width:100%;padding:12px;margin-top:20px;font-size:13px">Masuk dengan Google</button>
        <a href="../" class="btn btn-outline" style="width:100%;padding:10px;margin-top:10px;font-size:13px">Kembali ke Katalog</a>
      </div>`;

    root.querySelector('#adm-login-btn').onclick = async () => {
      authError = '';
      try {
        await signInWithGoogle();
      } catch (err) {
        authError = err instanceof Error ? err.message : 'Login Google gagal.';
        render();
      }
    };
    return;
  }

  if (!isAdminUser(currentUser)) {
    root.innerHTML = `
      <div class="card-box" style="max-width:440px;margin:48px auto;text-align:center;padding:32px">
        <div style="color:#d97706;margin-bottom:10px">${icon('shieldAlert', 38)}</div>
        <h1 style="margin:0;font-size:20px;font-weight:600">Akses Terbatas</h1>
        <p style="margin:8px 0 0;font-size:13px;color:#475569;line-height:1.6">
          Akun <strong>${esc(currentUser.email || '')}</strong> tidak terdaftar sebagai admin marketplace. Silakan masuk menggunakan akun admin toko.
        </p>
        <div style="display:flex;flex-direction:column;gap:8px;margin-top:20px">
          <button type="button" id="adm-logout-btn" class="btn btn-dark" style="width:100%;padding:11px">Keluar Akun</button>
          <a href="../" class="btn btn-outline" style="width:100%;padding:10px">Kembali ke Katalog</a>
        </div>
      </div>`;

    root.querySelector('#adm-logout-btn').onclick = () => signOutAccount();
    return;
  }

  root.innerHTML = `
    <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:14px;padding-bottom:20px;border-bottom:1px solid var(--border)">
      <div>
        <h1 style="margin:0;font-size:26px;font-weight:600">Panel Admin Toko</h1>
        <p style="margin:4px 0 0;font-size:12px;color:var(--muted)">Masuk sebagai ${esc(currentUser.email || '')}</p>
      </div>
      <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
        <a href="../" class="btn btn-outline">${icon('arrowLeft', 14)}<span>Lihat Toko</span></a>
        <button type="button" id="adm-logout-btn" class="btn btn-outline">${icon('logOut', 14)}<span>Keluar</span></button>
      </div>
    </div>

    <div class="admin-tabs">
      <button type="button" data-tab="products" class="admin-tab ${activeTab === 'products' ? 'active' : ''}">Produk (${products.length})</button>
      <button type="button" data-tab="orders" class="admin-tab ${activeTab === 'orders' ? 'active' : ''}">Pesanan (${orders.length})</button>
      <button type="button" data-tab="settings" class="admin-tab ${activeTab === 'settings' ? 'active' : ''}">Pengaturan &amp; Promo</button>
    </div>

    ${activeTab === 'products' ? renderProductsTabHtml() : ''}
    ${activeTab === 'orders' ? renderOrdersTabHtml() : ''}
    ${activeTab === 'settings' ? renderSettingsTabHtml() : ''}

    ${renderProductFormModalHtml()}
    ${renderImportModalHtml()}
  `;

  bindDashboardEvents();
}

function bindDashboardEvents() {
  const logoutBtn = root.querySelector('#adm-logout-btn');
  if (logoutBtn) logoutBtn.onclick = () => signOutAccount();

  root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.onclick = () => {
      activeTab = btn.getAttribute('data-tab') || 'products';
      if (activeTab === 'orders') checkBackendHealth();
      render();
    };
  });

  if (activeTab === 'products') {
    const expJson = root.querySelector('#btn-export-json');
    const expCsv = root.querySelector('#btn-export-csv');
    const openImp = root.querySelector('#btn-open-import');
    const seedBtn = root.querySelector('#btn-seed-starter');
    const addBtn = root.querySelector('#btn-add-product');
    if (expJson) expJson.onclick = exportJson;
    if (expCsv) expCsv.onclick = exportCsv;
    if (openImp) {
      openImp.onclick = () => {
        importPreview = [];
        importError = '';
        importSourceName = '';
        showImportModal = true;
        render();
      };
    }
    if (seedBtn) seedBtn.onclick = seedStarterProducts;
    if (addBtn) addBtn.onclick = openAddProduct;

    root.querySelectorAll('[data-edit-product]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-edit-product');
        const prod = products.find((p) => p.id === id);
        if (prod) openEditProduct(prod);
      };
    });
    root.querySelectorAll('[data-delete-product]').forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-delete-product');
        if (!id) return;
        try {
          await deleteDoc(doc(db, 'products', id));
          showToast('Produk dihapus.');
        } catch (err) {
          showToast('Gagal menghapus produk.');
          handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
        }
      };
    });
  }

  if (activeTab === 'orders') {
    root.querySelectorAll('[data-order-filter]').forEach((btn) => {
      btn.onclick = () => {
        statusFilter = btn.getAttribute('data-order-filter') || 'all';
        render();
      };
    });

    root.querySelectorAll('[data-ord-status]').forEach((sel) => {
      sel.onchange = (e) => {
        const code = sel.getAttribute('data-ord-status');
        const order = orders.find((o) => o.orderCode === code);
        if (order) getOrderDraft(order).status = e.target.value;
      };
    });
    root.querySelectorAll('[data-ord-pay]').forEach((sel) => {
      sel.onchange = (e) => {
        const code = sel.getAttribute('data-ord-pay');
        const order = orders.find((o) => o.orderCode === code);
        if (order) getOrderDraft(order).paymentStatus = e.target.value;
      };
    });
    root.querySelectorAll('[data-ord-resi]').forEach((inp) => {
      inp.oninput = (e) => {
        const code = inp.getAttribute('data-ord-resi');
        const order = orders.find((o) => o.orderCode === code);
        if (order) getOrderDraft(order).trackingNumber = e.target.value;
      };
    });
    root.querySelectorAll('[data-ord-save]').forEach((btn) => {
      btn.onclick = () => {
        const code = btn.getAttribute('data-ord-save');
        const order = orders.find((o) => o.orderCode === code);
        if (order) updateOrder(order);
      };
    });

    root.querySelectorAll('[data-biteship-send]').forEach((btn) => {
      btn.onclick = () => {
        const code = btn.getAttribute('data-biteship-send');
        const order = orders.find((o) => o.orderCode === code);
        if (order) dispatchBiteship(order);
      };
    });
    root.querySelectorAll('[data-biteship-sync]').forEach((btn) => {
      btn.onclick = () => {
        const code = btn.getAttribute('data-biteship-sync');
        const bId = btn.getAttribute('data-bid');
        const order = orders.find((o) => o.orderCode === code);
        if (order && bId) syncBiteship(order, bId);
      };
    });
    root.querySelectorAll('[data-biteship-cancel]').forEach((btn) => {
      btn.onclick = () => {
        const code = btn.getAttribute('data-biteship-cancel');
        const bId = btn.getAttribute('data-bid');
        const order = orders.find((o) => o.orderCode === code);
        if (order && bId) cancelBiteship(order, bId);
      };
    });
    root.querySelectorAll('[data-copy-bid]').forEach((btn) => {
      btn.onclick = () => {
        const bId = btn.getAttribute('data-copy-bid') || '';
        navigator.clipboard?.writeText(bId);
        showToast('Biteship ID disalin.');
      };
    });
  }

  if (activeTab === 'settings') {
    const bindSetting = (id, key, transform = (v) => v) => {
      const el = root.querySelector(id);
      if (el) {
        el.oninput = (e) => {
          const val = transform(e.target.value);
          if (val !== e.target.value) e.target.value = val;
          settingsForm[key] = val;
        };
      }
    };
    bindSetting('#set-store-name', 'storeName');
    bindSetting('#set-origin-postal', 'originPostalCode', (v) => v.replace(/\D/g, '').slice(0, 5));
    bindSetting('#set-origin-label', 'originLabel');
    bindSetting('#set-whatsapp', 'whatsappAdmin');
    bindSetting('#set-bank-name', 'bankName');
    bindSetting('#set-bank-number', 'bankNumber');
    bindSetting('#set-bank-holder', 'bankHolder');
    bindSetting('#set-qris-label', 'qrisLabel');
    bindSetting('#set-cod-note', 'codNote');
    bindSetting('#set-avatar-url', 'storeAvatarUrl');
    bindSetting('#set-promo-label', 'promoLabel');
    bindSetting('#set-store-rating', 'storeRating');
    bindSetting('#set-ship-est', 'shippingEstimate');
    bindSetting('#set-loc-label', 'locationLabel');

    const badgePreview = root.querySelector('#set-badge-preview');
    const refreshBadgePreview = () => {
      if (badgePreview) {
        badgePreview.innerHTML = renderBadgeHtml(settingsForm.badgeLabel, settingsForm.badgeColor);
      }
    };
    const badgeLabelEl = root.querySelector('#set-badge-label');
    if (badgeLabelEl) {
      badgeLabelEl.oninput = (e) => {
        settingsForm.badgeLabel = e.target.value;
        refreshBadgePreview();
      };
    }
    const colorPicker = root.querySelector('#set-badge-color-picker');
    const colorText = root.querySelector('#set-badge-color-text');
    if (colorPicker) {
      colorPicker.oninput = (e) => {
        settingsForm.badgeColor = e.target.value;
        if (colorText) colorText.value = e.target.value;
        refreshBadgePreview();
      };
    }
    if (colorText) {
      colorText.oninput = (e) => {
        settingsForm.badgeColor = e.target.value;
        if (colorPicker && /^#[0-9a-f]{6}$/i.test(e.target.value)) {
          colorPicker.value = e.target.value;
        }
        refreshBadgePreview();
      };
    }
    root.querySelectorAll('[data-color-swatch]').forEach((btn) => {
      btn.onclick = () => {
        const clr = btn.getAttribute('data-color-swatch') || '#d0011b';
        settingsForm.badgeColor = clr;
        if (colorPicker) colorPicker.value = clr;
        if (colorText) colorText.value = clr;
        refreshBadgePreview();
      };
    });

    const avatarFile = root.querySelector('#set-avatar-file');
    if (avatarFile) {
      avatarFile.onchange = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        try {
          settingsForm.storeAvatarUrl = await compressAvatarToDataUrl(file);
          showToast('Foto profil siap. Klik Simpan Pengaturan untuk menyimpan.');
          render();
        } catch {
          showToast('Gagal memproses foto profil.');
        }
      };
    }
    const avatarRemove = root.querySelector('#set-avatar-remove');
    if (avatarRemove) {
      avatarRemove.onclick = () => {
        settingsForm.storeAvatarUrl = '';
        render();
      };
    }

    const settingsFormEl = root.querySelector('#settings-form');
    if (settingsFormEl) {
      settingsFormEl.onsubmit = async (e) => {
        e.preventDefault();
        try {
          await syncStoreSettingsDoc(promos, sReviews);
          showToast('Pengaturan toko disimpan.');
        } catch (err) {
          showToast('Gagal menyimpan pengaturan toko.');
          handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
        }
      };
    }

    // Promo CRUD
    const promoCodeIn = root.querySelector('#promo-code-in');
    const promoTypeIn = root.querySelector('#promo-type-in');
    const promoValIn = root.querySelector('#promo-val-in');
    const promoMinIn = root.querySelector('#promo-min-in');
    const promoValLabel = root.querySelector('#promo-value-label');
    if (promoCodeIn) {
      promoCodeIn.oninput = (e) => {
        newPromoCode = e.target.value.toUpperCase();
        e.target.value = newPromoCode;
      };
    }
    if (promoTypeIn) {
      promoTypeIn.onchange = (e) => {
        newPromoType = e.target.value;
        if (promoValLabel) {
          promoValLabel.textContent =
            newPromoType === 'shipping'
              ? 'Maks. Potongan (Rp)'
              : newPromoType === 'percent'
                ? 'Diskon (%)'
                : 'Potongan (Rp)';
        }
      };
    }
    if (promoValIn) promoValIn.oninput = (e) => (newPromoValue = e.target.value);
    if (promoMinIn) promoMinIn.oninput = (e) => (newPromoMinSpend = e.target.value);

    const promoCreateForm = root.querySelector('#promo-create-form');
    if (promoCreateForm) {
      promoCreateForm.onsubmit = async (e) => {
        e.preventDefault();
        const code = newPromoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
        if (code.length < 2) {
          showToast('Kode voucher minimal 2 karakter huruf/angka.');
          return;
        }
        const nextPromo = {
          code,
          type: newPromoType,
          value: Math.max(1, Math.round(Number(newPromoValue) || 0)),
          minSpend: Math.max(0, Math.round(Number(newPromoMinSpend) || 0)),
          active: true,
        };
        try {
          await setDoc(doc(db, 'promos', code), {
            ...nextPromo,
            updatedAt: serverTimestamp(),
          });
          const updatedList = [...promos.filter((p) => p.code !== code), nextPromo];
          await syncStoreSettingsDoc(updatedList, sReviews);
          newPromoCode = '';
          showToast(`Voucher ${code} dibuat & tersedia untuk pembeli.`);
          render();
        } catch (err) {
          showToast('Gagal membuat voucher.');
          handleFirestoreError(err, OperationType.WRITE, `promos/${code}`);
        }
      };
    }

    root.querySelectorAll('[data-delete-promo]').forEach((btn) => {
      btn.onclick = async () => {
        const code = btn.getAttribute('data-delete-promo');
        if (!code) return;
        try {
          await deleteDoc(doc(db, 'promos', code));
          await syncStoreSettingsDoc(
            promos.filter((p) => p.code !== code),
            sReviews,
          );
          showToast(`Voucher ${code} dihapus.`);
        } catch (err) {
          showToast('Gagal menghapus voucher.');
          handleFirestoreError(err, OperationType.DELETE, `promos/${code}`);
        }
      };
    });

    // Review CRUD
    const revName = root.querySelector('#rev-name');
    const revRating = root.querySelector('#rev-rating');
    const revDate = root.querySelector('#rev-date');
    const revVariant = root.querySelector('#rev-variant');
    const revComment = root.querySelector('#rev-comment');
    if (revName) revName.oninput = (e) => (rName = e.target.value);
    if (revRating) revRating.onchange = (e) => (rRating = e.target.value);
    if (revDate) revDate.oninput = (e) => (rDateLabel = e.target.value);
    if (revVariant) revVariant.oninput = (e) => (rVariantNote = e.target.value);
    if (revComment) revComment.oninput = (e) => (rComment = e.target.value);

    const revCancel = root.querySelector('#rev-cancel-edit');
    if (revCancel) {
      revCancel.onclick = () => {
        editingReviewId = null;
        rName = '';
        rRating = '5';
        rVariantNote = '';
        rDateLabel = 'Hari ini';
        rComment = '';
        render();
      };
    }

    const revForm = root.querySelector('#review-form');
    if (revForm) {
      revForm.onsubmit = async (e) => {
        e.preventDefault();
        if (!rName.trim() || !rComment.trim()) return;
        const entry = {
          id: editingReviewId || `rev-${Date.now()}`,
          reviewerName: rName.trim().slice(0, 60),
          rating: Math.min(5, Math.max(1, Number(rRating) || 5)),
          variantNote: rVariantNote.trim().slice(0, 80),
          dateLabel: rDateLabel.trim().slice(0, 40) || 'Hari ini',
          comment: rComment.trim().slice(0, 500),
        };
        const nextReviews = editingReviewId
          ? sReviews.map((r) => (r.id === editingReviewId ? entry : r))
          : [entry, ...sReviews];
        sReviews = nextReviews;
        try {
          await syncStoreSettingsDoc(promos, nextReviews);
          const wasEditing = Boolean(editingReviewId);
          editingReviewId = null;
          rName = '';
          rRating = '5';
          rVariantNote = '';
          rDateLabel = 'Hari ini';
          rComment = '';
          showToast(wasEditing ? 'Ulasan diperbarui.' : 'Ulasan baru ditambahkan.');
          render();
        } catch (err) {
          showToast('Gagal menyimpan ulasan.');
          handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
        }
      };
    }

    root.querySelectorAll('[data-edit-rev]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-edit-rev');
        const rev = sReviews.find((r) => r.id === id);
        if (!rev) return;
        editingReviewId = rev.id;
        rName = rev.reviewerName;
        rRating = String(rev.rating);
        rVariantNote = rev.variantNote || '';
        rDateLabel = rev.dateLabel || 'Hari ini';
        rComment = rev.comment;
        render();
      };
    });

    root.querySelectorAll('[data-del-rev]').forEach((btn) => {
      btn.onclick = async () => {
        const id = btn.getAttribute('data-del-rev');
        if (!id) return;
        const nextReviews = sReviews.filter((r) => r.id !== id);
        sReviews = nextReviews;
        try {
          await syncStoreSettingsDoc(promos, nextReviews);
          if (editingReviewId === id) {
            editingReviewId = null;
            rName = '';
            rComment = '';
          }
          showToast('Ulasan dihapus.');
          render();
        } catch (err) {
          showToast('Gagal menghapus ulasan.');
          handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
        }
      };
    });
  }

  if (showProductForm) {
    const ov = root.querySelector('#prod-modal-overlay');
    ov.onclick = (e) => {
      if (e.target === ov) {
        showProductForm = false;
        render();
      }
    };
    root.querySelector('#prod-modal-close').onclick = () => {
      showProductForm = false;
      render();
    };
    root.querySelector('#pf-cancel').onclick = () => {
      showProductForm = false;
      render();
    };
    root.querySelector('#pf-form').onsubmit = saveProductForm;

    root.querySelector('#pf-title').oninput = (e) => {
      pTitle = e.target.value;
      if (!editingProduct) pSlug = slugify(pTitle);
    };
    root.querySelector('#pf-desc').oninput = (e) => (pDescription = e.target.value);
    root.querySelector('#pf-notes-top').oninput = (e) => (pNotesTop = e.target.value);
    root.querySelector('#pf-notes-mid').oninput = (e) => (pNotesMiddle = e.target.value);
    root.querySelector('#pf-notes-base').oninput = (e) => (pNotesBase = e.target.value);
    root.querySelector('#pf-min-qty').oninput = (e) => (pMinOrderQty = e.target.value);
    root.querySelector('#pf-max-qty').oninput = (e) => (pMaxOrderQty = e.target.value);

    root.querySelectorAll('[data-pf-cat]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.getAttribute('data-pf-cat');
        if (!cat) return;
        if (pCategories.includes(cat)) {
          if (pCategories.length <= 1) return;
          pCategories = pCategories.filter((c) => c !== cat);
        } else {
          pCategories = [...pCategories, cat];
        }
        render();
      };
    });

    root.querySelector('#pf-images-input').onchange = async (e) => {
      const files = Array.from(e.target.files || []);
      e.target.value = '';
      if (files.length === 0) return;
      const remaining = Math.max(0, 6 - pImages.length);
      if (remaining === 0) {
        showToast('Maksimal 6 foto per produk.');
        return;
      }
      try {
        const compressed = await Promise.all(
          files.slice(0, remaining).map((file) => compressImageToDataUrl(file, 500, 0.72)),
        );
        pImages = [...pImages, ...compressed].slice(0, 6);
        showToast(`${compressed.length} foto ditambahkan & dikompresi.`);
        render();
      } catch {
        showToast('Sebagian foto gagal diproses.');
      }
    };

    root.querySelectorAll('[data-img-main]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute('data-img-main'));
        const picked = pImages[idx];
        if (!picked) return;
        pImages = [picked, ...pImages.filter((_, i) => i !== idx)];
        render();
      };
    });
    root.querySelectorAll('[data-img-del]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute('data-img-del'));
        if (pImages.length <= 1) return;
        pImages = pImages.filter((_, i) => i !== idx);
        render();
      };
    });

    root.querySelector('#pf-t1-name').oninput = (e) => {
      pTier1Name = e.target.value;
      root.querySelectorAll('.tier1-col-label').forEach((lbl) => {
        lbl.textContent = pTier1Name.trim() || 'Tingkat 1';
      });
    };
    root.querySelector('#pf-t1-opts').oninput = (e) => (pTier1OptionsText = e.target.value);
    const t2NameEl = root.querySelector('#pf-t2-name');
    t2NameEl.oninput = (e) => {
      pTier2Name = e.target.value;
      root.querySelectorAll('.tier2-col-label').forEach((lbl) => {
        lbl.textContent = pTier2Name.trim() || 'Tingkat 2';
      });
    };
    t2NameEl.onchange = () => render();
    root.querySelector('#pf-t2-opts').oninput = (e) => (pTier2OptionsText = e.target.value);
    root.querySelector('#pf-gen-variants').onclick = generateTieredVariants;

    root.querySelector('#pf-add-variant').onclick = () => {
      if (pVariants.length >= 30) return;
      pVariants.push({
        id: `v-${Date.now()}`,
        label: '50 ml',
        tier1Value: '50 ml',
        tier2Value: pTier2Name.trim() ? 'Original' : '',
        sku: '',
        price: 65000,
        originalPrice: 0,
        stock: 20,
        weightGrams: 220,
      });
      render();
    };

    root.querySelectorAll('[data-var-idx]').forEach((inp) => {
      inp.oninput = (e) => {
        const idx = Number(inp.getAttribute('data-var-idx'));
        const field = inp.getAttribute('data-var-field');
        const v = pVariants[idx];
        if (!v || !field) return;
        if (field === 'price' || field === 'originalPrice' || field === 'stock' || field === 'weightGrams') {
          v[field] = Number(e.target.value);
        } else {
          v[field] = e.target.value;
          v.label = v.tier2Value ? `${v.tier1Value || ''} / ${v.tier2Value}` : v.tier1Value || v.label;
        }
      };
    });

    root.querySelectorAll('[data-del-var]').forEach((btn) => {
      btn.onclick = () => {
        const idx = Number(btn.getAttribute('data-del-var'));
        if (pVariants.length <= 1) return;
        pVariants = pVariants.filter((_, i) => i !== idx);
        render();
      };
    });
  }

  if (showImportModal) {
    const ov = root.querySelector('#imp-modal-overlay');
    ov.onclick = (e) => {
      if (e.target === ov) {
        showImportModal = false;
        render();
      }
    };
    root.querySelector('#imp-close').onclick = () => {
      showImportModal = false;
      render();
    };
    root.querySelector('#imp-close-btn').onclick = () => {
      showImportModal = false;
      render();
    };
    root.querySelector('#imp-template').onclick = downloadCsvTemplate;
    root.querySelector('#imp-file').onchange = (e) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (file) handleImportFile(file);
    };
    root.querySelector('#imp-confirm').onclick = confirmImportProducts;
  }
}

// Init
testConnection();

onSnapshot(
  doc(db, 'storeSettings', 'main'),
  (snap) => {
    if (snap.exists()) {
      hydrateSettingsFromDoc(snap.data());
      render();
    }
  },
  () => {},
);

onAuthStateChanged(auth, (user) => {
  authReady = true;
  currentUser = user;
  if (isAdminUser(user)) {
    startAdminListeners();
    checkBackendHealth();
  } else {
    stopAdminListeners();
  }
  render();
});

render();
