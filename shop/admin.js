import {
  ADMIN_EMAIL,
  DEFAULT_CATEGORIES,
  DEFAULT_STORE_SETTINGS,
  STARTER_PRODUCTS,
  STUDIO_IMAGE_PRESETS,
  computeLookupId,
  esc,
  formatDisplayReviewCount,
  formatIdr,
  getApiUrl,
  getResolvedCategories,
  icon,
  normalizeImageUrl,
  normalizeLookupEmail,
  normalizeLookupPhone,
  renderBadgeHtml,
  renderImg,
  setPopupLayerOpen,
  showToast,
  slugify,
} from './config.js';
import {
  auth,
  collection,
  db,
  deleteDoc,
  doc,
  getDoc,
  handleFirestoreError,
  limit,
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
let activeTab = 'products'; // 'products' | 'orders' | 'gallery' | 'settings'
let statusFilter = 'all';

let products = [];
let orders = [];
let promos = [];
let galleryDocs = [];
let storeSettings = { ...DEFAULT_STORE_SETTINGS };

let unsubProducts = null;
let unsubOrders = null;
let unsubPromos = null;
let unsubGallery = null;

// Products filter & bulk edit state
let productSearch = '';
let productCategoryFilter = 'all';
let selectedProductIds = new Set();
let confirmBulkDelete = false;
let bulkDeleting = false;

let showBulkEditModal = false;
let bulkStatusMode = 'keep'; // 'keep' | 'active' | 'inactive'
let bulkCategoryMode = 'keep'; // 'keep' | 'add' | 'replace'
let bulkCategories = [];
let bulkMinQty = '';
let bulkMaxQty = '';
let bulkPriceMode = 'keep'; // 'keep' | 'set' | 'delta_rp' | 'delta_pct'
let bulkPriceVal = '';
let bulkOrigMode = 'keep'; // 'keep' | 'set' | 'clear'
let bulkOrigVal = '';
let bulkStockMode = 'keep'; // 'keep' | 'set' | 'delta'
let bulkStockVal = '';
let bulkWeightVal = '';
let bulkImageMode = 'keep'; // 'keep' | 'cover' | 'append'
let bulkImageUrl = '';
let savingBulkEdit = false;

// Gallery & Gallery Picker state
let galleryFilter = 'all'; // 'all' | 'used' | 'saved' | 'presets'
let gallerySearch = '';
let galleryUrlLabel = '';
let galleryUrlInput = '';
let savingGallery = false;
let confirmDeleteGalleryId = null;

let showGalleryPicker = false;
let galleryPickerTarget = 'product'; // 'product' | 'bulk'
let galleryPickerSearch = '';
let galleryPickerSelected = [];

let biteshipHealth = {
  available: false,
  biteshipEnv: 'none',
  lastBiteshipError: null,
};
let biteshipBusyOrder = null;

// Product Form Modal state
let showProductForm = false;
let editingProduct = null;
let isDuplicatingProduct = false;
let pTitle = '';
let pSlug = '';
let pCategories = [DEFAULT_CATEGORIES[0]];
let pfQuickCatName = '';
let pDescription = '';
let pNotesTop = '';
let pNotesMiddle = '';
let pNotesBase = '';
let pImages = [STUDIO_IMAGE_PRESETS[0].url];
let pHasVariants = true;
let pVariantTiers = [];
let pSingleVariant = {
  id: 'v-single',
  sku: 'PS-NEW-01',
  price: 35000,
  originalPrice: 0,
  stock: 20,
  weightGrams: 150,
};
let pBulkPrice = '';
let pBulkOrigPrice = '';
let pBulkStock = '';
let pBulkWeight = '';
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
  reviewCountLabel: DEFAULT_STORE_SETTINGS.reviewCountLabel || '',
  shippingEstimate: DEFAULT_STORE_SETTINGS.shippingEstimate ?? '1-3 Hari',
  locationLabel: DEFAULT_STORE_SETTINGS.locationLabel ?? 'Kartasura, Solo',
};
let sReviews = [...(DEFAULT_STORE_SETTINGS.reviews || [])];
let sCategories = [...DEFAULT_CATEGORIES];

// Category manager draft
let newCatName = '';
let editingCatOldName = null;
let editingCatDraftName = '';
let savingCategories = false;

// Review form draft
let editingReviewId = null;
let rName = '';
let rRating = '5';
let rVariantNote = '';
let rDateLabel = 'Hari ini';
let rComment = '';

// Bulk Review Import Modal state
let showReviewImportModal = false;
let reviewImportPreview = [];
let reviewImportSourceName = '';
let reviewImportError = '';
let reviewImportMode = 'append'; // 'append' | 'replace'
let importingReviews = false;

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

function getActiveCategories() {
  return sCategories.length > 0 ? sCategories : [...DEFAULT_CATEGORIES];
}

function getProductModalCategories() {
  const base = getActiveCategories();
  const seen = new Set(base.map((c) => c.toLowerCase()));
  const extra = pCategories.filter((c) => c && !seen.has(c.toLowerCase()));
  return [...base, ...extra];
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
    reviewCountLabel: storeSettings.reviewCountLabel || '',
    shippingEstimate: storeSettings.shippingEstimate !== undefined ? storeSettings.shippingEstimate : '1-3 Hari',
    locationLabel: storeSettings.locationLabel !== undefined ? storeSettings.locationLabel : 'Kartasura, Solo',
  };
  sReviews = Array.isArray(storeSettings.reviews) ? [...storeSettings.reviews] : [];
  sCategories = getResolvedCategories(storeSettings);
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
  if (unsubGallery) {
    unsubGallery();
    unsubGallery = null;
  }
}

function startAdminListeners() {
  stopAdminListeners();

  unsubProducts = onSnapshot(
    collection(db, 'products'),
    (snap) => {
      products = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      const validIds = new Set(products.map((p) => p.id));
      for (const id of Array.from(selectedProductIds)) {
        if (!validIds.has(id)) selectedProductIds.delete(id);
      }
      render();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'products'),
  );

  unsubOrders = onSnapshot(
    query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
    (snap) => {
      orders = snap.docs.map((d) => d.data());
      syncOrderLookupsFromAdmin(orders);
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

  unsubGallery = onSnapshot(
    query(collection(db, 'galleryImages'), orderBy('createdAt', 'desc'), limit(200)),
    (snap) => {
      galleryDocs = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      render();
    },
    (err) => handleFirestoreError(err, OperationType.LIST, 'galleryImages'),
  );
}

let lookupSyncInFlight = false;
const syncedLookupSignatures = new Map();

async function syncOrderLookupsFromAdmin(ordersList) {
  if (lookupSyncInFlight || !Array.isArray(ordersList) || ordersList.length === 0) return;
  lookupSyncInFlight = true;
  try {
    const groups = new Map();
    const sortedAsc = [...ordersList].reverse(); // oldest -> newest so lastOrderCode is newest
    for (const ord of sortedAsc) {
      const code = String(ord?.orderCode || '').trim();
      if (!code || code.length < 6) continue;
      const email = normalizeLookupEmail(ord?.customerEmail);
      if (email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        const id = await computeLookupId('em', email);
        if (id) {
          const list = groups.get(id) || [];
          if (!list.includes(code)) list.push(code);
          groups.set(id, list);
        }
      }
      const phone = normalizeLookupPhone(ord?.customerWhatsapp);
      if (phone.length >= 8) {
        const id = await computeLookupId('ph', phone);
        if (id) {
          const list = groups.get(id) || [];
          if (!list.includes(code)) list.push(code);
          groups.set(id, list);
        }
      }
    }

    for (const [lookupId, codes] of groups.entries()) {
      const latestCodes = codes.slice(-100);
      const sig = latestCodes.join(',');
      if (syncedLookupSignatures.get(lookupId) === sig) continue;

      try {
        const lSnap = await getDoc(doc(db, 'orderLookups', lookupId));
        const existingCodes =
          lSnap.exists() && Array.isArray(lSnap.data()?.orderCodes)
            ? lSnap.data().orderCodes
            : [];
        const merged = [...existingCodes];
        let changed = !lSnap.exists();
        for (const c of latestCodes) {
          if (!merged.includes(c) && merged.length < 100) {
            merged.push(c);
            changed = true;
          }
        }
        if (!changed) {
          syncedLookupSignatures.set(lookupId, sig);
          continue;
        }
        const candidateLast = merged[merged.length - 1];
        const tSnap = await getDoc(doc(db, 'orderTracking', candidateLast));
        if (!tSnap.exists()) continue;

        await setDoc(doc(db, 'orderLookups', lookupId), {
          orderCodes: merged,
          lastOrderCode: candidateLast,
          updatedAt: serverTimestamp(),
        });
        syncedLookupSignatures.set(lookupId, sig);
      } catch {
        // Ignore single lookup failure so UI never breaks
      }
    }
  } finally {
    lookupSyncInFlight = false;
  }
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

let _uidSeq = 1;
function makeTierId() {
  _uidSeq += 1;
  return `tier-${Date.now().toString(36)}-${_uidSeq}`;
}
function makeOptId() {
  _uidSeq += 1;
  return `opt-${Date.now().toString(36)}-${_uidSeq}`;
}

function getVariantTierValues(v) {
  if (Array.isArray(v?.tierValues) && v.tierValues.length > 0) {
    return v.tierValues.map((x) => String(x || '').trim()).filter(Boolean);
  }
  const vals = [];
  const t1 = String(v?.tier1Value || '').trim();
  const t2 = String(v?.tier2Value || '').trim();
  if (t1) vals.push(t1);
  if (t2) vals.push(t2);
  if (vals.length > 0) return vals;
  const lbl = String(v?.label || '').trim();
  if (!lbl || lbl.toLowerCase() === 'standar') return [];
  return lbl
    .split(/\s*\/\s*/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function createDefaultTiers() {
  const o1 = makeOptId();
  const o2 = makeOptId();
  return {
    tiers: [
      {
        id: makeTierId(),
        name: 'Ukuran',
        options: [
          { id: o1, label: '10 ml', description: '' },
          { id: o2, label: '30 ml', description: '' },
        ],
        draftLabel: '',
        draftDescription: '',
      },
    ],
    optionIds: [o1, o2],
  };
}

function rebuildVariantsFromTiers() {
  const activeTiers = pVariantTiers
    .map((tier, idx) => ({
      tierIndex: idx,
      name: String(tier.name || `Variasi ${idx + 1}`).trim() || `Variasi ${idx + 1}`,
      options: (tier.options || [])
        .map((o) => ({
          id: o.id || makeOptId(),
          label: String(o.label || '').trim(),
          description: String(o.description || '').trim(),
        }))
        .filter((o) => o.label !== ''),
    }))
    .filter((t) => t.options.length > 0);

  if (activeTiers.length === 0) {
    pVariants = [];
    return;
  }

  let combos = [[]];
  for (const tier of activeTiers) {
    const nextCombos = [];
    for (const prev of combos) {
      for (const opt of tier.options) {
        if (nextCombos.length >= 500) break;
        nextCombos.push([...prev, opt]);
      }
      if (nextCombos.length >= 500) break;
    }
    combos = nextCombos;
  }

  const prevByOptIds = new Map();
  const prevByLabelKey = new Map();
  for (const oldVar of pVariants) {
    if (Array.isArray(oldVar.tierOptionIds) && oldVar.tierOptionIds.length > 0) {
      prevByOptIds.set(oldVar.tierOptionIds.join('|'), oldVar);
    }
    const vals = getVariantTierValues(oldVar);
    if (vals.length > 0) {
      prevByLabelKey.set(vals.map((s) => s.toLowerCase()).join('|'), oldVar);
    }
  }

  const baseSku = (slugify(pSlug || pTitle || 'PS') || 'PS').toUpperCase().slice(0, 10);
  const fallbackPrice = pVariants[0]?.price ?? pSingleVariant.price ?? 35000;
  const fallbackWeight = pVariants[0]?.weightGrams ?? pSingleVariant.weightGrams ?? 150;

  pVariants = combos.map((combo, idx) => {
    const optIds = combo.map((o) => o.id);
    const vals = combo.map((o) => o.label);
    const optKey = optIds.join('|');
    const lblKey = vals.map((s) => s.toLowerCase()).join('|');

    let matched = prevByOptIds.get(optKey) || prevByLabelKey.get(lblKey);
    if (!matched && optIds.length > 1) {
      const prefixKey = optIds.slice(0, -1).join('|');
      matched = pVariants.find(
        (v) => Array.isArray(v.tierOptionIds) && v.tierOptionIds.join('|') === prefixKey,
      );
    }

    const combinedLabel = vals.join(' / ');
    const autoSku = `${baseSku}-${vals
      .map((s) => slugify(s).toUpperCase().slice(0, 6))
      .filter(Boolean)
      .join('-')}`.slice(0, 40);

    return {
      id: matched && prevByOptIds.has(optKey) ? matched.id : `v-${idx + 1}-${optIds.join('_').slice(0, 24)}`,
      label: combinedLabel.slice(0, 80),
      tierValues: vals,
      tierOptionIds: optIds,
      tier1Value: vals[0] || '',
      tier2Value: vals[1] || '',
      sku: matched ? String(matched.sku || '') : autoSku,
      price: matched ? Number(matched.price ?? 0) : fallbackPrice,
      originalPrice: matched ? Number(matched.originalPrice ?? 0) : 0,
      stock: matched ? Number(matched.stock ?? 0) : 20,
      weightGrams: matched ? Number(matched.weightGrams ?? 150) : fallbackWeight,
    };
  });
}

function hydrateVariationStateFromProduct(product) {
  const rawVariants = Array.isArray(product?.variants) ? product.variants : [];
  const storedTiers = Array.isArray(product?.variantTiers) ? product.variantTiers : [];

  const inferredHasVariants =
    typeof product?.hasVariants === 'boolean'
      ? product.hasVariants
      : storedTiers.length > 0 ||
        rawVariants.length > 1 ||
        Boolean(product?.variantTier2Name) ||
        (rawVariants.length === 1 &&
          Boolean((rawVariants[0]?.tier1Value || '').trim()) &&
          rawVariants[0].tier1Value.trim().toLowerCase() !== 'standar');

  pHasVariants = inferredHasVariants;

  const firstVar = rawVariants[0] || {
    id: 'v-single',
    sku: '',
    price: 35000,
    originalPrice: 0,
    stock: 20,
    weightGrams: 150,
  };
  pSingleVariant = {
    id: firstVar.id || 'v-single',
    sku: String(firstVar.sku || ''),
    price: Number(firstVar.price ?? 35000),
    originalPrice: Number(firstVar.originalPrice ?? product?.originalPrice ?? 0),
    stock: Number(firstVar.stock ?? 20),
    weightGrams: Number(firstVar.weightGrams ?? 150),
  };

  if (storedTiers.length > 0) {
    pVariantTiers = storedTiers.map((t, tIdx) => ({
      id: t.id || makeTierId(),
      name: String(t.name || `Variasi ${tIdx + 1}`).trim() || `Variasi ${tIdx + 1}`,
      options: (Array.isArray(t.options) ? t.options : []).map((o) => ({
        id: o.id || makeOptId(),
        label: String(o.label || '').trim(),
        description: String(o.description || '').trim(),
      })),
      draftLabel: '',
      draftDescription: '',
    }));
  } else if (rawVariants.length > 0 && inferredHasVariants) {
    const maxCols = Math.max(1, ...rawVariants.map((v) => getVariantTierValues(v).length));
    const tiers = [];
    for (let col = 0; col < maxCols; col += 1) {
      const seen = new Map();
      for (const v of rawVariants) {
        const vals = getVariantTierValues(v);
        const val = (vals[col] || (col === 0 ? v.label || 'Standar' : '')).trim();
        if (val && !seen.has(val.toLowerCase())) {
          seen.set(val.toLowerCase(), {
            id: makeOptId(),
            label: val,
            description: '',
          });
        }
      }
      const fallbackName =
        col === 0
          ? product?.variantTier1Name || 'Ukuran'
          : col === 1
            ? product?.variantTier2Name || 'Kualitas'
            : `Variasi ${col + 1}`;
      tiers.push({
        id: makeTierId(),
        name: fallbackName,
        options: Array.from(seen.values()),
        draftLabel: '',
        draftDescription: '',
      });
    }
    pVariantTiers = tiers;
  } else {
    pVariantTiers = createDefaultTiers().tiers;
  }

  pVariants = rawVariants.map((v, idx) => {
    const vals = getVariantTierValues(v);
    const optIds =
      Array.isArray(v.tierOptionIds) && v.tierOptionIds.length === pVariantTiers.length
        ? v.tierOptionIds
        : pVariantTiers.map((tier, tIdx) => {
            const val = (vals[tIdx] || '').toLowerCase();
            const found = tier.options.find((o) => o.label.toLowerCase() === val);
            return found ? found.id : makeOptId();
          });
    return {
      ...v,
      id: v.id || `v-${idx + 1}`,
      label: vals.length > 0 ? vals.join(' / ') : v.label || 'Standar',
      tierValues: vals,
      tierOptionIds: optIds,
      tier1Value: vals[0] || v.tier1Value || '',
      tier2Value: vals[1] || v.tier2Value || '',
      sku: String(v.sku || ''),
      price: Number(v.price ?? 0),
      originalPrice: Number(v.originalPrice ?? product?.originalPrice ?? 0),
      stock: Number(v.stock ?? 0),
      weightGrams: Number(v.weightGrams ?? 150),
    };
  });

  if (pHasVariants && pVariants.length === 0) {
    rebuildVariantsFromTiers();
  }
}

function buildUniqueCopyIdentity(baseTitle) {
  const cleanBase = String(baseTitle || 'Produk')
    .replace(/\s*\(Salinan(?:\s+\d+)?\)\s*$/i, '')
    .trim() || 'Produk';
  const existingSlugs = new Set(
    products.flatMap((p) => [p.id, p.slug].filter(Boolean).map((s) => String(s).toLowerCase())),
  );
  let n = 1;
  while (n < 500) {
    const suffix = n === 1 ? ' (Salinan)' : ` (Salinan ${n})`;
    const title = `${cleanBase.slice(0, Math.max(1, 120 - suffix.length))}${suffix}`;
    const slug = slugify(title).slice(0, 140) || `produk-salinan-${n}`;
    if (!existingSlugs.has(slug.toLowerCase())) {
      return { title, slug };
    }
    n += 1;
  }
  const fallbackSlug = `${slugify(cleanBase).slice(0, 110)}-${Date.now()}`;
  return { title: `${cleanBase.slice(0, 108)} (Salinan)`, slug: fallbackSlug };
}

function openAddProduct() {
  editingProduct = null;
  isDuplicatingProduct = false;
  pTitle = '';
  pSlug = '';
  pCategories = [getActiveCategories()[0]];
  pfQuickCatName = '';
  pDescription = '';
  pNotesTop = '';
  pNotesMiddle = '';
  pNotesBase = '';
  pImages = [STUDIO_IMAGE_PRESETS[0].url];
  pHasVariants = true;
  pSingleVariant = {
    id: 'v-single',
    sku: 'PS-NEW-01',
    price: 35000,
    originalPrice: 0,
    stock: 20,
    weightGrams: 150,
  };
  const def = createDefaultTiers();
  pVariantTiers = def.tiers;
  pVariants = [
    {
      id: 'v-10',
      label: '10 ml',
      tierValues: ['10 ml'],
      tierOptionIds: [def.optionIds[0]],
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
      tierValues: ['30 ml'],
      tierOptionIds: [def.optionIds[1]],
      tier1Value: '30 ml',
      tier2Value: '',
      sku: 'PS-NEW-30',
      price: 42000,
      originalPrice: 0,
      stock: 25,
      weightGrams: 160,
    },
  ];
  pBulkPrice = '';
  pBulkOrigPrice = '';
  pBulkStock = '';
  pBulkWeight = '';
  pMinOrderQty = '1';
  pMaxOrderQty = '0';
  showProductForm = true;
  render();
}

function openEditProduct(product) {
  editingProduct = product;
  isDuplicatingProduct = false;
  pTitle = product.title || '';
  pSlug = product.slug || '';
  pCategories =
    Array.isArray(product.categories) && product.categories.length > 0
      ? [...product.categories]
      : [product.category || getActiveCategories()[0]];
  pfQuickCatName = '';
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

  hydrateVariationStateFromProduct(product);
  pBulkPrice = '';
  pBulkOrigPrice = '';
  pBulkStock = '';
  pBulkWeight = '';
  pMinOrderQty = String(Math.max(1, product.minOrderQty || 1));
  pMaxOrderQty = String(Math.max(0, product.maxOrderQty || 0));
  showProductForm = true;
  render();
}

function openDuplicateProduct(product) {
  openEditProduct(product);
  const copy = buildUniqueCopyIdentity(product.title);
  editingProduct = null;
  isDuplicatingProduct = true;
  pTitle = copy.title;
  pSlug = copy.slug;
  render();
  showToast('Produk diduplikat. Ubah nama/SKU bila perlu lalu klik Simpan Produk.');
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
      reviewCountLabel: storeSettings.reviewCountLabel || '',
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
  if (!title || !cleanSlug) {
    showToast('Lengkapi nama produk terlebih dahulu.');
    return;
  }

  let cleanTiers = [];
  let cleanVariants = [];
  let tier1Name = '';
  let tier2Name = '';

  if (pHasVariants) {
    cleanTiers = pVariantTiers
      .map((t, tIdx) => ({
        id: t.id || `tier-${tIdx + 1}`,
        name: String(t.name || `Variasi ${tIdx + 1}`).trim().slice(0, 40) || `Variasi ${tIdx + 1}`,
        options: (t.options || [])
          .map((o) => ({
            id: o.id || makeOptId(),
            label: String(o.label || '').trim().slice(0, 40),
            description: String(o.description || '').trim().slice(0, 120),
          }))
          .filter((o) => o.label !== ''),
      }))
      .filter((t) => t.options.length > 0)
      .slice(0, 20);

    if (cleanTiers.length === 0 || pVariants.length === 0) {
      showToast('Tambahkan minimal 1 opsi variasi, atau pilih mode Produk Single.');
      return;
    }

    tier1Name = cleanTiers[0]?.name || 'Ukuran';
    tier2Name = cleanTiers[1]?.name || '';

    cleanVariants = pVariants.slice(0, 500).map((v, idx) => {
      const vals = getVariantTierValues(v);
      const t1 = (vals[0] || v.tier1Value || v.label || `Varian ${idx + 1}`).trim().slice(0, 40);
      const t2 = (vals[1] || v.tier2Value || '').trim().slice(0, 40);
      const combinedLabel = vals.length > 0 ? vals.join(' / ') : t2 ? `${t1} / ${t2}` : t1;
      return {
        id: v.id || `v-${idx + 1}`,
        label: combinedLabel.slice(0, 80),
        tierValues: vals.length > 0 ? vals.map((s) => s.slice(0, 40)) : [t1],
        tierOptionIds: Array.isArray(v.tierOptionIds) ? v.tierOptionIds : [],
        tier1Value: t1,
        tier2Value: t2,
        sku: (v.sku || '').trim().slice(0, 40),
        price: Math.max(0, Math.round(Number(v.price) || 0)),
        originalPrice: Math.max(0, Math.round(Number(v.originalPrice) || 0)),
        stock: Math.max(0, Math.round(Number(v.stock) || 0)),
        weightGrams: Math.max(10, Math.round(Number(v.weightGrams) || 150)),
      };
    });
  } else {
    cleanTiers = [];
    tier1Name = '';
    tier2Name = '';
    cleanVariants = [
      {
        id: pSingleVariant.id || 'v-single',
        label: 'Standar',
        tierValues: [],
        tierOptionIds: [],
        tier1Value: 'Standar',
        tier2Value: '',
        sku: (pSingleVariant.sku || '').trim().slice(0, 40),
        price: Math.max(0, Math.round(Number(pSingleVariant.price) || 0)),
        originalPrice: Math.max(0, Math.round(Number(pSingleVariant.originalPrice) || 0)),
        stock: Math.max(0, Math.round(Number(pSingleVariant.stock) || 0)),
        weightGrams: Math.max(10, Math.round(Number(pSingleVariant.weightGrams) || 150)),
      },
    ];
  }

  const cleanCategories = (pCategories.length > 0 ? pCategories : [getActiveCategories()[0]])
    .map((c) => c.trim().slice(0, 60))
    .filter(Boolean)
    .slice(0, 10);

  const gallery = (pImages.length > 0 ? pImages : [STUDIO_IMAGE_PRESETS[0].url])
    .map((img) => img.trim().slice(0, 250000))
    .filter(Boolean)
    .slice(0, 6);

  const minOrderQty = Math.min(1000, Math.max(1, Math.round(Number(pMinOrderQty) || 1)));
  const rawMaxQty = Math.min(10000, Math.max(0, Math.round(Number(pMaxOrderQty) || 0)));
  const maxOrderQty = rawMaxQty > 0 && rawMaxQty < minOrderQty ? minOrderQty : rawMaxQty;

  const prices = cleanVariants.map((v) => v.price);
  const minPrice = Math.min(...prices);
  const maxPrice = Math.max(...prices);
  const totalStock = cleanVariants.reduce((sum, v) => sum + v.stock, 0);
  let finalSlug = cleanSlug;
  let docId = editingProduct ? editingProduct.id : cleanSlug;
  if (!editingProduct) {
    const existingIds = new Set(products.map((p) => String(p.id || '').toLowerCase()));
    let suffixNum = 2;
    while (existingIds.has(docId.toLowerCase()) && suffixNum < 500) {
      const candidate = `${cleanSlug.slice(0, 120)}-${suffixNum}`;
      docId = candidate;
      finalSlug = candidate;
      suffixNum += 1;
    }
  }

  savingProduct = true;
  render();
  try {
    await setDoc(
      doc(db, 'products', docId),
      {
        title,
        slug: finalSlug,
        category: cleanCategories[0],
        categories: cleanCategories,
        description: pDescription.trim().slice(0, 2000),
        notesTop: pNotesTop.trim().slice(0, 200),
        notesMiddle: pNotesMiddle.trim().slice(0, 200),
        notesBase: pNotesBase.trim().slice(0, 200),
        imageUrl: gallery[0],
        images: gallery,
        hasVariants: Boolean(pHasVariants),
        variantTiers: cleanTiers,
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
      hasVariants: typeof p.hasVariants === 'boolean' ? p.hasVariants : true,
      variantTiers: Array.isArray(p.variantTiers) ? p.variantTiers : [],
      variantTier1Name: p.variantTier1Name || 'Ukuran',
      variantTier2Name: p.variantTier2Name || '',
      minOrderQty: Math.max(1, p.minOrderQty || 1),
      maxOrderQty: Math.max(0, p.maxOrderQty || 0),
      soldCount: p.soldCount || 0,
      variants: (p.variants || []).map((v) => ({
        id: v.id,
        sku: v.sku || '',
        tierValues: Array.isArray(v.tierValues) ? v.tierValues : undefined,
        tierOptionIds: Array.isArray(v.tierOptionIds) ? v.tierOptionIds : undefined,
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
    'has_variants',
    'tier_names',
    'tier1_name',
    'tier2_name',
    'min_order_qty',
    'max_order_qty',
    'sold_count',
    'image_urls',
    'variant_id',
    'variant_sku',
    'variant_tier_values',
    'variant_tier_descriptions',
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
    const tiers = Array.isArray(p.variantTiers) ? p.variantTiers : [];
    const tierNames =
      p.hasVariants === false
        ? ''
        : tiers.length > 0
          ? tiers.map((t) => t.name).filter(Boolean).join('|')
          : [p.variantTier1Name || 'Ukuran', p.variantTier2Name || ''].filter(Boolean).join('|');
    for (const v of p.variants || []) {
      const vals = p.hasVariants === false ? [] : getVariantTierValues(v);
      const descs = vals.map((val, idx) => {
        const opts = Array.isArray(tiers[idx]?.options) ? tiers[idx].options : [];
        const matched = opts.find(
          (o) => String(o.label || '').trim().toLowerCase() === val.toLowerCase(),
        );
        return String(matched?.description || '').trim();
      });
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
          p.hasVariants === false ? 'false' : 'true',
          tierNames,
          p.hasVariants === false ? '' : p.variantTier1Name || 'Ukuran',
          p.hasVariants === false ? '' : p.variantTier2Name || '',
          Math.max(1, p.minOrderQty || 1),
          Math.max(0, p.maxOrderQty || 0),
          p.soldCount || 0,
          gallery,
          v.id,
          v.sku || '',
          vals.join('|'),
          descs.some(Boolean) ? descs.join('|') : '',
          vals[0] || v.tier1Value || v.label,
          vals[1] || v.tier2Value || '',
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
    'product_id,title,slug,categories,description,notes_top,notes_middle,notes_base,has_variants,tier_names,tier1_name,tier2_name,min_order_qty,max_order_qty,sold_count,image_urls,variant_id,variant_sku,variant_tier_values,variant_tier_descriptions,variant_tier1,variant_tier2,variant_price,variant_original_price,variant_stock,variant_weight_grams',
    'contoh-amber-royal,Contoh Amber Royal,contoh-amber-royal,"Extrait de Parfum|Eau de Parfum","Parfum hangat elegan untuk acara malam.","Bergamot, Saffron","Agarwood, Rose","Amber, Musk",true,Ukuran|Kualitas,Ukuran,Kualitas,1,5,0,,v-10-ori,PS-AMB-10-ORI,10 ml|Original,"Botol travel saku|Aroma harian 4-6 jam",10 ml,Original,25000,32000,30,80',
    'contoh-amber-royal,Contoh Amber Royal,contoh-amber-royal,"Extrait de Parfum|Eau de Parfum","Parfum hangat elegan untuk acara malam.","Bergamot, Saffron","Agarwood, Rose","Amber, Musk",true,Ukuran|Kualitas,Ukuran,Kualitas,1,5,0,,v-30-prm,PS-AMB-30-PRM,30 ml|Premium,"Botol 30 ml eksklusif|Konsentrasi pekat 8-12 jam",30 ml,Premium,59000,72000,20,160',
    'contoh-parfum-single,Contoh Parfum Single,contoh-parfum-single,Eau de Parfum,"Contoh produk tanpa varian (Produk Single).","Lemon, Pear","Jasmine, Vanilla","White Musk",false,,,,1,0,0,,v-single,PS-SINGLE-01,,,,,45000,55000,25,150',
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
            : String(raw.category || getActiveCategories()[0])
                .split('|')
                .map((c) => c.trim())
                .filter(Boolean);
          const categories = (rawCats.length > 0 ? rawCats : [getActiveCategories()[0]]).slice(0, 10);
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
            .slice(0, 500)
            .map((rv, vIdx) => {
              const vals = Array.isArray(rv.tierValues) && rv.tierValues.length > 0
                ? rv.tierValues.map((s) => String(s || '').trim().slice(0, 40)).filter(Boolean)
                : [];
              const t1 = String(vals[0] || rv.tier1Value || rv.label || `Varian ${vIdx + 1}`)
                .trim()
                .slice(0, 40);
              const t2 = String(vals[1] || rv.tier2Value || '').trim().slice(0, 40);
              const resolvedVals = vals.length > 0 ? vals : t2 ? [t1, t2] : [t1];
              return {
                id: String(rv.id || `v-${vIdx + 1}`),
                label: resolvedVals.join(' / ').slice(0, 80),
                tierValues: resolvedVals,
                tierOptionIds: Array.isArray(rv.tierOptionIds) ? rv.tierOptionIds : [],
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
            hasVariants: typeof raw.hasVariants === 'boolean' ? raw.hasVariants : true,
            variantTiers: Array.isArray(raw.variantTiers) ? raw.variantTiers.slice(0, 20) : [],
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
      const rawTierValues = get('variant_tier_values')
        .split('|')
        .map((s) => s.trim().slice(0, 40))
        .filter(Boolean);
      const rawTierDescs = (
        get('variant_tier_descriptions') ||
        get('tier_descriptions') ||
        get('variant_descriptions')
      )
        .split('|')
        .map((s) => s.trim().slice(0, 120));
      const rawHasVar = get('has_variants').toLowerCase();
      const hasVariants = rawHasVar === 'false' || rawHasVar === '0' ? false : true;
      const t1 = hasVariants
        ? (rawTierValues[0] || get('variant_tier1') || get('variant_label') || '30 ml').slice(0, 40)
        : 'Standar';
      const t2 = hasVariants ? (rawTierValues[1] || get('variant_tier2') || '').slice(0, 40) : '';
      const resolvedVals = !hasVariants
        ? []
        : rawTierValues.length > 0
          ? rawTierValues
          : t2
            ? [t1, t2]
            : [t1];

      const parseCsvWholeNumber = (raw, fallback = 0) => {
        const str = String(raw || '').trim().replace(/^rp\s*/i, '');
        if (!str) return fallback;
        if (/^\d{1,3}([.,]\d{3})+$/.test(str)) {
          return Number(str.replace(/\D/g, '')) || fallback;
        }
        const decMatch = str.match(/^([\d.,]+)[.,](\d{1,2})$/);
        if (decMatch) {
          const intDigits = decMatch[1].replace(/\D/g, '');
          return intDigits ? Number(intDigits) : fallback;
        }
        const digits = str.replace(/\D/g, '');
        return digits ? Number(digits) : fallback;
      };

      const variant = {
        id: get('variant_id') || (hasVariants ? `v-${rIdx + 1}` : 'v-single'),
        label: hasVariants ? resolvedVals.join(' / ').slice(0, 80) : 'Standar',
        tierValues: resolvedVals,
        tier1Value: t1,
        tier2Value: t2,
        sku: get('variant_sku').slice(0, 40),
        price: Math.max(0, Math.round(parseCsvWholeNumber(get('variant_price'), 0))),
        originalPrice: Math.max(0, Math.round(parseCsvWholeNumber(get('variant_original_price'), 0))),
        stock: Math.max(0, Math.round(parseCsvWholeNumber(get('variant_stock'), 0))),
        weightGrams: Math.max(10, Math.round(parseCsvWholeNumber(get('variant_weight_grams'), 150))),
        _tierDescs: hasVariants ? rawTierDescs : [],
      };

      const rowImgs = get('image_urls')
        .split('|')
        .map((u) => u.trim().slice(0, 250000))
        .filter(Boolean);

      const existing = grouped.get(docId);
      if (existing) {
        if (existing.variants.length < 500) {
          existing.variants.push(variant);
        }
        for (const imgUrl of rowImgs) {
          if (existing.images.length >= 6) break;
          if (!existing.images.includes(imgUrl)) {
            existing.images.push(imgUrl);
          }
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
      const categories = (rawCats.length > 0 ? rawCats : [getActiveCategories()[0]]).slice(0, 10);
      const gallery = (rowImgs.length > 0 ? rowImgs : [STUDIO_IMAGE_PRESETS[0].url]).slice(0, 6);
      const minOrderQty = Math.min(1000, Math.max(1, Math.round(parseCsvWholeNumber(get('min_order_qty'), 1))));
      const rawMax = Math.min(10000, Math.max(0, Math.round(parseCsvWholeNumber(get('max_order_qty'), 0))));
      const maxOrderQty = rawMax > 0 && rawMax < minOrderQty ? minOrderQty : rawMax;
      const tierNamesRaw = get('tier_names')
        .split('|')
        .map((s) => s.trim().slice(0, 40))
        .filter(Boolean);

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
        hasVariants,
        variantTiers: [],
        variantTier1Name: hasVariants ? (tierNamesRaw[0] || get('tier1_name') || 'Ukuran').slice(0, 40) : '',
        variantTier2Name: hasVariants ? (tierNamesRaw[1] || get('tier2_name') || '').slice(0, 40) : '',
        _tierNamesCsv: tierNamesRaw,
        minOrderQty,
        maxOrderQty,
        variants: [variant],
        minPrice: variant.price,
        maxPrice: variant.price,
        totalStock: variant.stock,
        soldCount: Math.max(0, Math.round(parseCsvWholeNumber(get('sold_count'), 0))),
        featured: true,
        active: true,
      });
    });

    const parsed = Array.from(grouped.values()).map((prod) => {
      if (prod.hasVariants === false) {
        prod.variants = prod.variants.slice(0, 1).map((v) => {
          const cleanV = { ...v, tierOptionIds: [] };
          delete cleanV._tierDescs;
          return cleanV;
        });
        delete prod._tierNamesCsv;
        return prod;
      }
      const names = prod._tierNamesCsv || [];
      const maxCols = Math.max(
        names.length,
        ...prod.variants.map((v) => (v.tierValues ? v.tierValues.length : 1)),
      );
      const tiers = [];
      for (let idx = 0; idx < maxCols; idx += 1) {
        const byKey = new Map();
        for (const v of prod.variants) {
          const val = String((v.tierValues && v.tierValues[idx]) || '').trim();
          if (!val) continue;
          const desc = String((v._tierDescs && v._tierDescs[idx]) || '').trim().slice(0, 120);
          const k = val.toLowerCase();
          if (!byKey.has(k)) {
            byKey.set(k, {
              id: makeOptId(idx, byKey.size),
              label: val,
              description: desc,
            });
          } else if (desc && !byKey.get(k).description) {
            byKey.get(k).description = desc;
          }
        }
        const opts = Array.from(byKey.values());
        if (opts.length > 0) {
          tiers.push({
            id: makeTierId(idx),
            name: names[idx] || (idx === 0 ? prod.variantTier1Name : idx === 1 ? prod.variantTier2Name : `Variasi ${idx + 1}`) || `Variasi ${idx + 1}`,
            options: opts,
          });
        }
      }
      prod.variantTiers = tiers;
      prod.variants = prod.variants.map((v) => {
        const tierOptionIds = tiers.map((tier, idx) => {
          const valLow = String((v.tierValues && v.tierValues[idx]) || '').trim().toLowerCase();
          const matched = tier.options.find((o) => o.label.toLowerCase() === valLow);
          return matched ? matched.id : makeOptId(idx, 0);
        });
        const cleanV = { ...v, tierOptionIds };
        delete cleanV._tierDescs;
        return cleanV;
      });
      delete prod._tierNamesCsv;
      return prod;
    });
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
            hasVariants: typeof item.hasVariants === 'boolean' ? item.hasVariants : true,
            variantTiers: Array.isArray(item.variantTiers) ? item.variantTiers : [],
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

function exportReviewsCsv() {
  const headers = ['reviewer_name', 'rating', 'variant_note', 'date_label', 'comment'];
  const lines = [headers.join(',')];
  for (const r of sReviews) {
    lines.push(
      [
        r.reviewerName || '',
        Math.min(5, Math.max(1, Number(r.rating) || 5)),
        r.variantNote || '',
        r.dateLabel || 'Hari ini',
        r.comment || '',
      ]
        .map(escapeCsvCell)
        .join(','),
    );
  }
  triggerDownload(
    `ulasan-toko-parfum-sarjana-${new Date().toISOString().slice(0, 10)}.csv`,
    '\uFEFF' + lines.join('\n'),
    'text/csv;charset=utf-8',
  );
  showToast(`${sReviews.length} ulasan diexport ke CSV.`);
}

function downloadReviewCsvTemplate() {
  const sample = [
    'reviewer_name,rating,variant_note,date_label,comment',
    'Nadia Pratama,5,Vanilla Sky 30 ml,Hari ini,"Wanginya tahan lama seharian, kemasan botol kaca rapi dan aman sampai tujuan."',
    'Rizky Ramadhan,5,Midnight Oud 30 ml - CEO,2 hari lalu,"Aroma oud-nya elegan tidak menyengat, cocok dipakai acara formal malam hari."',
    'Sinta Dewi,4,Rose Velvet 10 ml,Minggu lalu,"Botol travel praktis dibawa kemana-mana, pengiriman cepat."',
  ].join('\n');
  triggerDownload('template-import-ulasan.csv', '\uFEFF' + sample, 'text/csv;charset=utf-8');
}

function normalizeImportedReview(raw, idx) {
  const reviewerName = String(
    raw.reviewerName ?? raw.reviewer_name ?? raw.nama ?? raw.name ?? raw.pembeli ?? '',
  )
    .trim()
    .slice(0, 60);
  const comment = String(
    raw.comment ?? raw.ulasan ?? raw.komentar ?? raw.review ?? raw.isi ?? '',
  )
    .trim()
    .slice(0, 500);
  if (!reviewerName && !comment) return null;
  const ratingRaw = Number(raw.rating ?? raw.bintang ?? raw.nilai ?? raw.stars ?? 5);
  const rating = Number.isFinite(ratingRaw) ? Math.min(5, Math.max(1, Math.round(ratingRaw))) : 5;
  const variantNote = String(
    raw.variantNote ?? raw.variant_note ?? raw.varian ?? raw.variant ?? raw.produk ?? '',
  )
    .trim()
    .slice(0, 80);
  const dateLabel =
    String(raw.dateLabel ?? raw.date_label ?? raw.tanggal ?? raw.date ?? '')
      .trim()
      .slice(0, 40) || 'Hari ini';
  return {
    id: `rev-${Date.now()}-${idx + 1}`,
    reviewerName: reviewerName || 'Pembeli',
    rating,
    variantNote,
    dateLabel,
    comment: comment || 'Wangi mantap dan kemasan rapi.',
  };
}

async function handleReviewImportFile(file) {
  if (!file) return;
  reviewImportError = '';
  reviewImportSourceName = file.name;
  try {
    const text = await file.text();
    let parsed = [];
    if (file.name.toLowerCase().endsWith('.json') || text.trim().startsWith('[')) {
      const rawList = JSON.parse(text);
      if (!Array.isArray(rawList)) {
        throw new Error('File JSON ulasan harus berupa array daftar ulasan.');
      }
      parsed = rawList.map((raw, idx) => normalizeImportedReview(raw || {}, idx)).filter(Boolean);
    } else {
      const rows = parseCsvRows(text);
      if (rows.length < 2) {
        throw new Error('File CSV ulasan kosong atau hanya berisi header.');
      }
      const header = rows[0].map((h) => h.trim().toLowerCase());
      const findCol = (aliases) => {
        for (const a of aliases) {
          const i = header.indexOf(a);
          if (i >= 0) return i;
        }
        return -1;
      };
      const nameIdx = findCol(['reviewer_name', 'reviewername', 'nama', 'name', 'pembeli', 'customer_name']);
      const ratingIdx = findCol(['rating', 'bintang', 'nilai', 'stars']);
      const variantIdx = findCol(['variant_note', 'variantnote', 'varian', 'variant', 'produk', 'product']);
      const dateIdx = findCol(['date_label', 'datelabel', 'tanggal', 'date']);
      const commentIdx = findCol(['comment', 'ulasan', 'komentar', 'review', 'isi']);

      if (nameIdx < 0 && commentIdx < 0) {
        throw new Error('Header CSV harus memiliki kolom "reviewer_name" atau "comment" (ulasan).');
      }

      parsed = rows
        .slice(1)
        .map((cells, idx) =>
          normalizeImportedReview(
            {
              reviewerName: nameIdx >= 0 ? cells[nameIdx] : '',
              rating: ratingIdx >= 0 ? cells[ratingIdx] : 5,
              variantNote: variantIdx >= 0 ? cells[variantIdx] : '',
              dateLabel: dateIdx >= 0 ? cells[dateIdx] : '',
              comment: commentIdx >= 0 ? cells[commentIdx] : '',
            },
            idx,
          ),
        )
        .filter(Boolean);
    }

    if (parsed.length === 0) {
      throw new Error('Tidak ada baris ulasan valid yang ditemukan dalam file.');
    }
    reviewImportPreview = parsed.slice(0, 300);
  } catch (err) {
    reviewImportPreview = [];
    reviewImportError = err instanceof Error ? err.message : 'Gagal membaca file ulasan.';
  }
  render();
}

async function confirmImportReviews() {
  if (reviewImportPreview.length === 0) return;
  importingReviews = true;
  render();
  try {
    const merged =
      reviewImportMode === 'replace'
        ? reviewImportPreview.slice(0, 300)
        : [...reviewImportPreview, ...sReviews].slice(0, 300);
    await syncStoreSettingsDoc(promos, merged, sCategories);
    const importedCount = Math.min(reviewImportPreview.length, 300);
    sReviews = merged;
    showReviewImportModal = false;
    reviewImportPreview = [];
    reviewImportSourceName = '';
    reviewImportError = '';
    showToast(`${importedCount} ulasan toko berhasil disimpan (total ${merged.length} ulasan).`);
  } catch (err) {
    showToast('Gagal mengimport ulasan.');
    handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
  } finally {
    importingReviews = false;
    render();
  }
}

async function syncStoreSettingsDoc(
  nextPromos = promos,
  nextReviews = sReviews,
  nextCategories = sCategories,
) {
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

  const cleanReviews = nextReviews.slice(0, 300).map((r) => ({
    id: r.id,
    reviewerName: (r.reviewerName || '').trim().slice(0, 60) || 'Pembeli',
    rating: Math.min(5, Math.max(1, Number(r.rating) || 5)),
    comment: (r.comment || '').trim().slice(0, 500),
    variantNote: (r.variantNote || '').trim().slice(0, 80),
    dateLabel: (r.dateLabel || '').trim().slice(0, 40) || 'Hari ini',
  }));

  const cleanCats = getResolvedCategories({ categories: nextCategories });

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
    storeRating: (() => {
      const n = Number(String(settingsForm.storeRating ?? '5').replace(',', '.'));
      return Number.isFinite(n) ? Math.min(5, Math.max(0, Number(n.toFixed(1)))) : 5.0;
    })(),
    reviewCountLabel: String(settingsForm.reviewCountLabel || '')
      .trim()
      .replace(/\s*ulasan$/i, '')
      .trim()
      .slice(0, 30),
    shippingEstimate: settingsForm.shippingEstimate.trim().slice(0, 30),
    locationLabel: settingsForm.locationLabel.trim().slice(0, 40),
    categories: cleanCats,
    reviews: cleanReviews,
    publicVouchers: cleanVouchers,
    updatedAt: serverTimestamp(),
  });
}

async function applyCategoryUpdateToProducts(transformCatsFn) {
  const toUpdate = [];
  for (const prod of products) {
    const oldCats =
      Array.isArray(prod.categories) && prod.categories.length > 0
        ? prod.categories
        : [prod.category || getActiveCategories()[0]];
    const nextCats = transformCatsFn(oldCats);
    const changed =
      nextCats.length !== oldCats.length ||
      nextCats.some((c, idx) => c !== oldCats[idx]) ||
      nextCats[0] !== prod.category;
    if (changed && nextCats.length > 0) {
      toUpdate.push({ id: prod.id, nextCats: nextCats.slice(0, 10) });
    }
  }
  for (let i = 0; i < toUpdate.length; i += 250) {
    const chunk = toUpdate.slice(i, i + 250);
    const batch = writeBatch(db);
    for (const item of chunk) {
      batch.update(doc(db, 'products', item.id), {
        category: item.nextCats[0],
        categories: item.nextCats,
        updatedAt: serverTimestamp(),
      });
    }
    await batch.commit();
  }
  return toUpdate.length;
}

async function handleAddCategory(rawName) {
  const name = String(rawName || '').trim().slice(0, 60);
  if (!name) {
    showToast('Masukkan nama kategori terlebih dahulu.');
    return false;
  }
  if (name.toLowerCase() === 'semua') {
    showToast('Nama "Semua" dicadangkan untuk filter semua produk.');
    return false;
  }
  const current = getActiveCategories();
  if (current.some((c) => c.toLowerCase() === name.toLowerCase())) {
    showToast(`Kategori "${name}" sudah ada.`);
    return false;
  }
  if (current.length >= 50) {
    showToast('Maksimal 50 kategori.');
    return false;
  }
  const next = [...current, name];
  sCategories = next;
  savingCategories = true;
  render();
  try {
    await syncStoreSettingsDoc(promos, sReviews, next);
    showToast(`Kategori "${name}" ditambahkan.`);
    return true;
  } catch (err) {
    sCategories = current;
    showToast('Gagal menyimpan kategori.');
    handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
    return false;
  } finally {
    savingCategories = false;
    render();
  }
}

async function handleRenameCategory(oldName, rawNewName) {
  const newName = String(rawNewName || '').trim().slice(0, 60);
  if (!newName) {
    showToast('Nama kategori tidak boleh kosong.');
    return;
  }
  if (newName.toLowerCase() === 'semua') {
    showToast('Nama "Semua" dicadangkan untuk filter semua produk.');
    return;
  }
  const current = getActiveCategories();
  if (
    newName.toLowerCase() !== oldName.toLowerCase() &&
    current.some((c) => c.toLowerCase() === newName.toLowerCase())
  ) {
    showToast(`Kategori "${newName}" sudah ada.`);
    return;
  }
  if (newName === oldName) {
    editingCatOldName = null;
    editingCatDraftName = '';
    render();
    return;
  }
  const next = current.map((c) => (c === oldName ? newName : c));
  sCategories = next;
  savingCategories = true;
  render();
  try {
    await syncStoreSettingsDoc(promos, sReviews, next);
    const updatedCount = await applyCategoryUpdateToProducts((oldCats) => {
      const seen = new Set();
      const out = [];
      for (const c of oldCats) {
        const mapped = c === oldName ? newName : c;
        if (mapped && !seen.has(mapped.toLowerCase())) {
          seen.add(mapped.toLowerCase());
          out.push(mapped);
        }
      }
      return out.length > 0 ? out : [next[0]];
    });
    if (pCategories.includes(oldName)) {
      pCategories = pCategories.map((c) => (c === oldName ? newName : c));
    }
    editingCatOldName = null;
    editingCatDraftName = '';
    showToast(
      updatedCount > 0
        ? `Kategori diubah ke "${newName}" & ${updatedCount} produk diperbarui.`
        : `Kategori diubah menjadi "${newName}".`,
    );
  } catch (err) {
    sCategories = current;
    showToast('Gagal mengubah kategori.');
    handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
  } finally {
    savingCategories = false;
    render();
  }
}

async function handleDeleteCategory(catName) {
  const current = getActiveCategories();
  if (current.length <= 1) {
    showToast('Minimal harus ada 1 kategori produk.');
    return;
  }
  const next = current.filter((c) => c !== catName);
  sCategories = next;
  savingCategories = true;
  render();
  try {
    await syncStoreSettingsDoc(promos, sReviews, next);
    await applyCategoryUpdateToProducts((oldCats) => {
      const filtered = oldCats.filter((c) => c !== catName);
      return filtered.length > 0 ? filtered : [next[0]];
    });
    if (pCategories.includes(catName)) {
      const filteredForm = pCategories.filter((c) => c !== catName);
      pCategories = filteredForm.length > 0 ? filteredForm : [next[0]];
    }
    if (editingCatOldName === catName) {
      editingCatOldName = null;
      editingCatDraftName = '';
    }
    showToast(`Kategori "${catName}" dihapus.`);
  } catch (err) {
    sCategories = current;
    showToast('Gagal menghapus kategori.');
    handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
  } finally {
    savingCategories = false;
    render();
  }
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

function getGalleryItems() {
  const byKey = new Map();

  const ensureEntry = (rawUrl, fallbackLabel) => {
    const cleanRaw = String(rawUrl || '').trim();
    if (!cleanRaw) return null;
    const norm = normalizeImageUrl(cleanRaw);
    const key = norm;
    let entry = byKey.get(key);
    if (!entry) {
      entry = {
        key,
        url: norm,
        rawUrl: cleanRaw,
        label: String(fallbackLabel || '').trim() || 'Foto Toko',
        docId: null,
        inGalleryCollection: false,
        isPreset: false,
        usedInAvatar: false,
        usedInProducts: [],
      };
      byKey.set(key, entry);
    }
    return entry;
  };

  for (const g of galleryDocs) {
    const entry = ensureEntry(g.url, g.label || 'Foto Galeri');
    if (!entry) continue;
    entry.docId = g.id;
    entry.inGalleryCollection = true;
    if (g.label) entry.label = String(g.label).trim();
  }

  for (const prod of products) {
    const list =
      Array.isArray(prod.images) && prod.images.length > 0
        ? prod.images
        : prod.imageUrl
          ? [prod.imageUrl]
          : [];
    const seenOnProd = new Set();
    for (let idx = 0; idx < list.length; idx += 1) {
      const entry = ensureEntry(list[idx], `${prod.title || 'Produk'} (${idx + 1})`);
      if (!entry || seenOnProd.has(entry.key)) continue;
      seenOnProd.add(entry.key);
      entry.usedInProducts.push({ id: prod.id, title: prod.title || prod.slug || prod.id });
    }
  }

  if (storeSettings.storeAvatarUrl) {
    const av = ensureEntry(storeSettings.storeAvatarUrl, 'Foto Profil Toko');
    if (av) av.usedInAvatar = true;
  }

  for (const preset of STUDIO_IMAGE_PRESETS) {
    const entry = ensureEntry(preset.url, preset.label);
    if (!entry) continue;
    entry.isPreset = true;
    if (!entry.inGalleryCollection && entry.usedInProducts.length === 0) {
      entry.label = preset.label;
    }
  }

  return Array.from(byKey.values());
}

async function persistImagesToGallery(entries, silent = false) {
  const validEntries = (entries || [])
    .map((item) => ({
      label: String(item.label || 'Foto Toko').trim().slice(0, 120) || 'Foto Toko',
      url: String(item.url || '').trim().slice(0, 250000),
    }))
    .filter((item) => item.url.length > 0);
  if (validEntries.length === 0) return 0;

  const existingKeys = new Set(galleryDocs.map((g) => normalizeImageUrl(g.url)));
  const toSave = [];
  for (const item of validEntries) {
    const norm = normalizeImageUrl(item.url);
    if (existingKeys.has(norm)) continue;
    existingKeys.add(norm);
    toSave.push(item);
  }
  if (toSave.length === 0) return 0;

  let savedCount = 0;
  try {
    for (let i = 0; i < toSave.length; i += 200) {
      const chunk = toSave.slice(i, i + 200);
      const batch = writeBatch(db);
      for (let j = 0; j < chunk.length; j += 1) {
        const docId = `gal-${Date.now().toString(36)}-${i + j}-${Math.random().toString(36).slice(2, 6)}`;
        batch.set(doc(db, 'galleryImages', docId), {
          label: chunk[j].label,
          url: chunk[j].url,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        savedCount += 1;
      }
      await batch.commit();
    }
    return savedCount;
  } catch (err) {
    if (!silent) {
      showToast('Gagal menyimpan foto ke galeri.');
      handleFirestoreError(err, OperationType.WRITE, 'galleryImages');
    }
    return 0;
  }
}

async function handleGalleryUploadFiles(files) {
  if (!files || files.length === 0) return;
  savingGallery = true;
  render();
  try {
    const compressed = await Promise.all(
      Array.from(files)
        .slice(0, 20)
        .map(async (file) => ({
          label: String(file.name || 'Foto')
            .replace(/\.[^.]+$/, '')
            .replace(/[-_]+/g, ' ')
            .trim()
            .slice(0, 120) || 'Foto Toko',
          url: await compressImageToDataUrl(file, 500, 0.72),
        })),
    );
    const saved = await persistImagesToGallery(compressed);
    showToast(
      saved > 0
        ? `${saved} foto ditambahkan ke Galeri Toko.`
        : 'Foto tersebut sudah tersedia di Galeri.',
    );
  } catch {
    showToast('Gagal memproses file foto.');
  } finally {
    savingGallery = false;
    render();
  }
}

async function handleGalleryAddUrl(e) {
  e.preventDefault();
  const rawUrl = galleryUrlInput.trim().slice(0, 250000);
  if (
    !rawUrl ||
    (!/^https?:\/\//i.test(rawUrl) && !rawUrl.startsWith('/shop/') && !rawUrl.startsWith('data:image/'))
  ) {
    showToast('Masukkan URL foto valid (https://... atau /shop/img/...).');
    return;
  }
  const label = galleryUrlLabel.trim().slice(0, 120) || 'Foto Galeri';
  savingGallery = true;
  render();
  try {
    const saved = await persistImagesToGallery([{ label, url: rawUrl }]);
    galleryUrlInput = '';
    galleryUrlLabel = '';
    showToast(saved > 0 ? 'Foto berhasil disimpan ke Galeri.' : 'Foto sudah ada di Galeri.');
  } finally {
    savingGallery = false;
    render();
  }
}

async function handleDeleteGalleryDoc(docId) {
  if (!docId) return;
  try {
    await deleteDoc(doc(db, 'galleryImages', docId));
    confirmDeleteGalleryId = null;
    showToast('Foto dihapus dari daftar Galeri.');
  } catch (err) {
    showToast('Gagal menghapus foto dari Galeri.');
    handleFirestoreError(err, OperationType.DELETE, `galleryImages/${docId}`);
  }
}

function getFilteredProducts() {
  const q = productSearch.trim().toLowerCase();
  return products.filter((p) => {
    const cats =
      Array.isArray(p.categories) && p.categories.length > 0 ? p.categories : [p.category];
    if (productCategoryFilter !== 'all' && !cats.includes(productCategoryFilter)) {
      return false;
    }
    if (!q) return true;
    const matchTitle = String(p.title || '').toLowerCase().includes(q);
    const matchSku = (p.variants || []).some((v) =>
      String(v.sku || '').toLowerCase().includes(q),
    );
    return matchTitle || matchSku;
  });
}

function openBulkEditModal() {
  if (selectedProductIds.size === 0) return;
  bulkStatusMode = 'keep';
  bulkCategoryMode = 'keep';
  bulkCategories = [];
  bulkMinQty = '';
  bulkMaxQty = '';
  bulkPriceMode = 'keep';
  bulkPriceVal = '';
  bulkOrigMode = 'keep';
  bulkOrigVal = '';
  bulkStockMode = 'keep';
  bulkStockVal = '';
  bulkWeightVal = '';
  bulkImageMode = 'keep';
  bulkImageUrl = '';
  showBulkEditModal = true;
  render();
}

async function handleBulkDeleteProducts() {
  const targets = products.filter((p) => selectedProductIds.has(p.id));
  if (targets.length === 0) return;
  bulkDeleting = true;
  render();
  try {
    for (let i = 0; i < targets.length; i += 250) {
      const chunk = targets.slice(i, i + 250);
      const batch = writeBatch(db);
      for (const prod of chunk) {
        batch.delete(doc(db, 'products', prod.id));
      }
      await batch.commit();
    }
    const count = targets.length;
    selectedProductIds.clear();
    confirmBulkDelete = false;
    showToast(`${count} produk berhasil dihapus.`);
  } catch (err) {
    showToast('Gagal menghapus sebagian produk.');
    handleFirestoreError(err, OperationType.DELETE, 'products/bulk');
  } finally {
    bulkDeleting = false;
    render();
  }
}

async function handleSaveBulkEdit(e) {
  e.preventDefault();
  const selectedList = products.filter((p) => selectedProductIds.has(p.id));
  if (selectedList.length === 0) return;

  const hasMinQty = bulkMinQty.trim() !== '';
  const hasMaxQty = bulkMaxQty.trim() !== '';
  const hasPriceEdit = bulkPriceMode !== 'keep' && bulkPriceVal.trim() !== '';
  const hasOrigEdit =
    bulkOrigMode === 'clear' || (bulkOrigMode === 'set' && bulkOrigVal.trim() !== '');
  const hasStockEdit = bulkStockMode !== 'keep' && bulkStockVal.trim() !== '';
  const hasWeightEdit = bulkWeightVal.trim() !== '';
  const hasCatEdit = bulkCategoryMode !== 'keep' && bulkCategories.length > 0;
  const hasImgEdit = bulkImageMode !== 'keep' && bulkImageUrl.trim() !== '';
  const hasStatusEdit = bulkStatusMode !== 'keep';

  if (
    !hasStatusEdit &&
    !hasCatEdit &&
    !hasMinQty &&
    !hasMaxQty &&
    !hasPriceEdit &&
    !hasOrigEdit &&
    !hasStockEdit &&
    !hasWeightEdit &&
    !hasImgEdit
  ) {
    showToast('Pilih minimal satu perubahan untuk diterapkan ke produk.');
    return;
  }

  savingBulkEdit = true;
  render();
  try {
    for (let i = 0; i < selectedList.length; i += 250) {
      const chunk = selectedList.slice(i, i + 250);
      const batch = writeBatch(db);

      for (const prod of chunk) {
        const updatePayload = { updatedAt: serverTimestamp() };

        if (hasStatusEdit) {
          updatePayload.active = bulkStatusMode === 'active';
        }

        if (hasCatEdit) {
          const oldCats =
            Array.isArray(prod.categories) && prod.categories.length > 0
              ? prod.categories
              : [prod.category || getActiveCategories()[0]];
          let nextCats;
          if (bulkCategoryMode === 'replace') {
            nextCats = [...bulkCategories];
          } else {
            const seen = new Set(oldCats.map((c) => c.toLowerCase()));
            nextCats = [...oldCats];
            for (const c of bulkCategories) {
              if (!seen.has(c.toLowerCase())) {
                seen.add(c.toLowerCase());
                nextCats.push(c);
              }
            }
          }
          const cleanCats = nextCats
            .map((c) => String(c || '').trim().slice(0, 60))
            .filter(Boolean)
            .slice(0, 10);
          if (cleanCats.length > 0) {
            updatePayload.category = cleanCats[0];
            updatePayload.categories = cleanCats;
          }
        }

        if (hasMinQty || hasMaxQty) {
          const nextMin = hasMinQty
            ? Math.min(1000, Math.max(1, Math.round(Number(bulkMinQty) || 1)))
            : Math.max(1, Number(prod.minOrderQty) || 1);
          const rawMax = hasMaxQty
            ? Math.min(10000, Math.max(0, Math.round(Number(bulkMaxQty) || 0)))
            : Math.max(0, Number(prod.maxOrderQty) || 0);
          const nextMax = rawMax > 0 && rawMax < nextMin ? nextMin : rawMax;
          updatePayload.minOrderQty = nextMin;
          updatePayload.maxOrderQty = nextMax;
        }

        if (hasImgEdit) {
          const cleanImg = bulkImageUrl.trim().slice(0, 250000);
          const existingImgs =
            Array.isArray(prod.images) && prod.images.length > 0
              ? prod.images.filter(Boolean)
              : prod.imageUrl
                ? [prod.imageUrl]
                : [];
          const normTarget = normalizeImageUrl(cleanImg);
          let nextImgs;
          if (bulkImageMode === 'cover') {
            nextImgs = [
              cleanImg,
              ...existingImgs.filter((im) => normalizeImageUrl(im) !== normTarget),
            ].slice(0, 6);
          } else {
            const alreadyHas = existingImgs.some((im) => normalizeImageUrl(im) === normTarget);
            nextImgs = alreadyHas ? existingImgs : [...existingImgs, cleanImg].slice(0, 6);
          }
          if (nextImgs.length > 0) {
            updatePayload.imageUrl = nextImgs[0];
            updatePayload.images = nextImgs;
          }
        }

        if (hasPriceEdit || hasOrigEdit || hasStockEdit || hasWeightEdit) {
          const oldVars =
            Array.isArray(prod.variants) && prod.variants.length > 0
              ? prod.variants
              : [
                  {
                    id: 'v-single',
                    label: 'Standar',
                    tierValues: [],
                    tierOptionIds: [],
                    tier1Value: 'Standar',
                    tier2Value: '',
                    sku: '',
                    price: Number(prod.minPrice || 0),
                    originalPrice: Number(prod.originalPrice || 0),
                    stock: Number(prod.totalStock || 0),
                    weightGrams: 150,
                  },
                ];

          const nextVars = oldVars.map((v) => {
            let nextPrice = Math.max(0, Math.round(Number(v.price) || 0));
            if (hasPriceEdit) {
              const pVal = Number(bulkPriceVal) || 0;
              if (bulkPriceMode === 'set') {
                nextPrice = Math.max(0, Math.round(pVal));
              } else if (bulkPriceMode === 'delta_rp') {
                nextPrice = Math.max(0, Math.round(nextPrice + pVal));
              } else if (bulkPriceMode === 'delta_pct') {
                nextPrice = Math.max(0, Math.round(nextPrice * (1 + pVal / 100)));
              }
            }

            let nextOrig = Math.max(0, Math.round(Number(v.originalPrice) || 0));
            if (hasOrigEdit) {
              nextOrig =
                bulkOrigMode === 'clear' ? 0 : Math.max(0, Math.round(Number(bulkOrigVal) || 0));
            }

            let nextStock = Math.max(0, Math.round(Number(v.stock) || 0));
            if (hasStockEdit) {
              const sVal = Number(bulkStockVal) || 0;
              if (bulkStockMode === 'set') {
                nextStock = Math.max(0, Math.round(sVal));
              } else if (bulkStockMode === 'delta') {
                nextStock = Math.max(0, Math.round(nextStock + sVal));
              }
            }

            const nextWeight = hasWeightEdit
              ? Math.max(10, Math.round(Number(bulkWeightVal) || 150))
              : Math.max(10, Math.round(Number(v.weightGrams) || 150));

            return {
              ...v,
              price: nextPrice,
              originalPrice: nextOrig,
              stock: nextStock,
              weightGrams: nextWeight,
            };
          });

          const prices = nextVars.map((v) => v.price);
          updatePayload.variants = nextVars;
          updatePayload.minPrice = Math.min(...prices);
          updatePayload.maxPrice = Math.max(...prices);
          updatePayload.totalStock = nextVars.reduce((sum, v) => sum + v.stock, 0);
        }

        batch.update(doc(db, 'products', prod.id), updatePayload);
      }

      await batch.commit();
    }

    const updatedCount = selectedList.length;
    showBulkEditModal = false;
    selectedProductIds.clear();
    confirmBulkDelete = false;
    showToast(`${updatedCount} produk berhasil diperbarui secara massal.`);
  } catch (err) {
    showToast('Gagal menyimpan perubahan massal.');
    handleFirestoreError(err, OperationType.UPDATE, 'products/bulk');
  } finally {
    savingBulkEdit = false;
    render();
  }
}

function renderProductsTabHtml() {
  const filtered = getFilteredProducts();
  const allFilteredSelected =
    filtered.length > 0 && filtered.every((p) => selectedProductIds.has(p.id));
  const selectedCount = selectedProductIds.size;

  return `
    <div style="margin-top:24px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px;margin-bottom:16px">
        <p style="margin:0;font-size:13px;color:#475569">
          Kelola katalog parfum, edit massal harga/stok/kategori, variasi bertingkat, dan import/export produk.
        </p>
        <div style="display:flex;flex-wrap:wrap;gap:8px">
          <button type="button" id="btn-export-json" class="btn btn-outline">${icon('download', 14)}<span>Export JSON</span></button>
          <button type="button" id="btn-export-csv" class="btn btn-outline">${icon('download', 14)}<span>Export CSV</span></button>
          <button type="button" id="btn-open-import" class="btn btn-outline">${icon('upload', 14)}<span>Import Produk</span></button>
          <button type="button" id="btn-seed-starter" class="btn btn-outline">${icon('upload', 14)}<span>Reset Katalog Awal</span></button>
          <button type="button" id="btn-manage-cats" class="btn btn-outline">${icon('layers', 14)}<span>Kelola Kategori (${getActiveCategories().length})</span></button>
          <button type="button" id="btn-add-product" class="btn btn-dark">${icon('plus', 14)}<span>Tambah Produk</span></button>
        </div>
      </div>

      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-bottom:14px">
        <div style="position:relative;flex:1;min-width:200px;max-width:340px">
          <input
            type="text"
            id="prod-search-in"
            class="input"
            style="padding-left:34px"
            value="${esc(productSearch)}"
            placeholder="Cari nama produk atau SKU..."
          />
          <span style="position:absolute;left:11px;top:50%;transform:translateY(-50%);color:#94a3b8;display:inline-flex;pointer-events:none">${icon('search', 14)}</span>
        </div>
        <select id="prod-cat-filter" class="select" style="width:auto;min-width:170px">
          <option value="all" ${productCategoryFilter === 'all' ? 'selected' : ''}>Semua Kategori</option>
          ${getActiveCategories()
            .map((cat) => `<option value="${esc(cat)}" ${productCategoryFilter === cat ? 'selected' : ''}>${esc(cat)}</option>`)
            .join('')}
        </select>
        <span class="tabular-nums" style="font-size:12px;color:var(--muted);margin-left:auto">
          Menampilkan ${filtered.length} dari ${products.length} produk
        </span>
      </div>

      ${
        selectedCount > 0
          ? `
        <div class="admin-bulk-bar">
          <div style="display:flex;align-items:center;gap:10px;font-size:13px;font-weight:600">
            <span class="tabular-nums">${selectedCount} produk dipilih</span>
          </div>
          <div style="display:flex;flex-wrap:wrap;align-items:center;gap:8px">
            <button type="button" id="btn-open-bulk-edit" class="btn" style="background:#ffffff;color:#000000;border:1px solid #ffffff">
              ${icon('edit', 14)}<span>Edit Massal (${selectedCount})</span>
            </button>
            ${
              confirmBulkDelete
                ? `
                  <button type="button" id="btn-bulk-delete-confirm" class="btn" style="background:#dc2626;color:#ffffff;border:1px solid #dc2626" ${bulkDeleting ? 'disabled' : ''}>
                    ${bulkDeleting ? 'Menghapus...' : `Ya, Hapus ${selectedCount} Produk`}
                  </button>
                  <button type="button" id="btn-bulk-delete-cancel" class="btn" style="background:transparent;color:#ffffff;border:1px solid rgba(255,255,255,0.35)">Batal</button>
                `
                : `
                  <button type="button" id="btn-bulk-delete-ask" class="btn" style="background:rgba(220,38,38,0.18);color:#fecaca;border:1px solid rgba(248,113,113,0.45)">
                    ${icon('trash', 14)}<span>Hapus Massal</span>
                  </button>
                `
            }
            <button type="button" id="btn-bulk-clear" class="btn" style="background:transparent;color:#cbd5e1;border:1px solid rgba(255,255,255,0.25)">Batal Pilih</button>
          </div>
        </div>`
          : ''
      }

      <div class="table-wrap">
        <table class="admin-table">
          <thead>
            <tr>
              <th style="width:40px;text-align:center">
                <input
                  type="checkbox"
                  id="prod-select-all"
                  class="admin-check"
                  aria-label="Pilih semua produk tampil"
                  ${allFilteredSelected ? 'checked' : ''}
                  ${filtered.length === 0 ? 'disabled' : ''}
                />
              </th>
              <th>Produk</th>
              <th>Status</th>
              <th>Kategori</th>
              <th>Harga</th>
              <th>Stok Total</th>
              <th>Batas Beli</th>
              <th style="text-align:right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            ${
              filtered.length === 0
                ? '<tr><td colspan="8" style="text-align:center;color:var(--muted);padding:32px">Tidak ada produk yang cocok. Klik "Tambah Produk" atau ubah filter pencarian.</td></tr>'
                : filtered
                    .map((product) => {
                      const isChecked = selectedProductIds.has(product.id);
                      const isActive = product.active !== false;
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
                        <tr style="${isChecked ? 'background:#f8fafc' : ''}">
                          <td style="text-align:center">
                            <input
                              type="checkbox"
                              data-prod-select="${esc(product.id)}"
                              class="admin-check"
                              aria-label="Pilih ${esc(product.title)}"
                              ${isChecked ? 'checked' : ''}
                            />
                          </td>
                          <td>
                            <div style="display:flex;align-items:center;gap:12px">
                              <div style="width:48px;height:36px;border-radius:6px;overflow:hidden;border:1px solid var(--border);flex-shrink:0">
                                <div class="img-wrap">${renderImg(imgSrc, product.title)}</div>
                              </div>
                              <div>
                                <div style="font-weight:600;color:var(--ink)">${esc(product.title)}</div>
                                <div style="font-size:11px;color:var(--muted)">
                                  ${product.hasVariants === false ? 'Produk Single' : `${(product.variants || []).length} varian`} ·
                                  ${imgCount > 1 ? `${imgCount} foto · ` : ''}
                                  Terjual <span class="tabular-nums">${Number(product.soldCount || 0)}</span>
                                </div>
                              </div>
                            </div>
                          </td>
                          <td>
                            <span class="status-chip ${isActive ? 'active' : 'inactive'}">${isActive ? 'Aktif' : 'Nonaktif'}</span>
                          </td>
                          <td style="color:#475569">${esc(cats.join(', '))}</td>
                          <td class="tabular-nums" style="font-weight:500">${esc(priceLabel)}</td>
                          <td class="tabular-nums">${Number(product.totalStock || 0)}</td>
                          <td class="tabular-nums" style="font-size:12px;color:#475569">Min ${minOrder} · ${esc(maxOrderLabel)}</td>
                          <td style="text-align:right;white-space:nowrap">
                            <button type="button" data-duplicate-product="${esc(product.id)}" class="btn btn-outline" style="padding:6px 10px;margin-right:6px" title="Duplikat produk">${icon('copy', 13)}<span>Duplikat</span></button>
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

function renderGalleryTabHtml() {
  const allItems = getGalleryItems();
  const q = gallerySearch.trim().toLowerCase();
  const filtered = allItems.filter((item) => {
    if (galleryFilter === 'used' && item.usedInProducts.length === 0 && !item.usedInAvatar) return false;
    if (galleryFilter === 'saved' && !item.inGalleryCollection) return false;
    if (galleryFilter === 'presets' && !item.isPreset) return false;
    if (!q) return true;
    const matchLabel = item.label.toLowerCase().includes(q);
    const matchProd = item.usedInProducts.some((p) => p.title.toLowerCase().includes(q));
    return matchLabel || matchProd;
  });

  return `
    <div style="margin-top:24px;display:flex;flex-direction:column;gap:16px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
        <div>
          <h2 style="margin:0;font-size:16px;font-weight:600">Galeri Foto /shop (<span class="tabular-nums">${allItems.length}</span> foto)</h2>
          <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">Menampilkan seluruh foto yang dipakai di produk, avatar toko, foto bawaan, serta foto tersimpan di Galeri.</p>
        </div>
        <label class="btn btn-dark" style="cursor:pointer">
          ${icon('imagePlus', 14)}<span>${savingGallery ? 'Mengunggah...' : 'Unggah ke Galeri'}</span>
          <input type="file" id="gal-upload-input" accept="image/*" multiple class="hidden" ${savingGallery ? 'disabled' : ''} />
        </label>
      </div>

      <form id="gal-url-form" class="card-box" style="background:var(--bg-soft);display:flex;flex-wrap:wrap;align-items:end;gap:10px">
        <div style="flex:1;min-width:160px">
          <label class="label" style="font-size:11px">Nama / Label Foto</label>
          <input type="text" id="gal-url-label" maxlength="120" class="input" value="${esc(galleryUrlLabel)}" placeholder="Mis. Botol Oud Terbaru" />
        </div>
        <div style="flex:2;min-width:220px">
          <label class="label" style="font-size:11px">URL Gambar (https://... atau /shop/img/...)</label>
          <input type="text" id="gal-url-in" class="input" value="${esc(galleryUrlInput)}" placeholder="https://contoh.com/parfum.jpg" />
        </div>
        <button type="submit" class="btn btn-dark" style="padding:9px 14px" ${savingGallery ? 'disabled' : ''}>
          ${icon('plus', 14)}<span>Simpan URL</span>
        </button>
      </form>

      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
        <div style="display:flex;flex-wrap:wrap;gap:6px">
          ${[
            { id: 'all', label: `Semua (${allItems.length})` },
            {
              id: 'used',
              label: `Dipakai di /shop (${allItems.filter((i) => i.usedInProducts.length > 0 || i.usedInAvatar).length})`,
            },
            {
              id: 'saved',
              label: `Tersimpan di Galeri (${allItems.filter((i) => i.inGalleryCollection).length})`,
            },
            {
              id: 'presets',
              label: `Bawaan Toko (${allItems.filter((i) => i.isPreset).length})`,
            },
          ]
            .map(
              (f) =>
                `<button type="button" data-gal-filter="${f.id}" class="btn ${galleryFilter === f.id ? 'btn-dark' : 'btn-outline'}" style="padding:6px 12px">${esc(f.label)}</button>`,
            )
            .join('')}
        </div>
        <div style="position:relative;min-width:210px;flex:1;max-width:300px">
          <input
            type="text"
            id="gal-search-in"
            class="input"
            style="padding-left:34px"
            value="${esc(gallerySearch)}"
            placeholder="Cari label atau nama produk..."
          />
          <span style="position:absolute;left:11px;top:50%;transform:translateY(-50%);color:#94a3b8;display:inline-flex;pointer-events:none">${icon('search', 14)}</span>
        </div>
      </div>

      ${
        filtered.length === 0
          ? `<div class="card-box" style="text-align:center;color:var(--muted);padding:36px;font-size:13px">Tidak ada foto yang sesuai filter saat ini.</div>`
          : `
        <div class="gallery-grid">
          ${filtered
            .map((item) => {
              const usageParts = [];
              if (item.usedInProducts.length > 0) usageParts.push(`${item.usedInProducts.length} produk`);
              if (item.usedInAvatar) usageParts.push('Avatar');
              if (item.isPreset) usageParts.push('Bawaan');
              const usageText = usageParts.length > 0 ? usageParts.join(' · ') : 'Galeri';
              const usedNames = item.usedInProducts.map((p) => p.title).join(', ');
              const isConfirmingDel = item.docId && confirmDeleteGalleryId === item.docId;

              return `
                <div class="gallery-card">
                  <div class="gallery-thumb">
                    <div class="img-wrap">${renderImg(item.url, item.label)}</div>
                    <span class="gallery-badge" title="${esc(usedNames || usageText)}">${esc(usageText)}</span>
                  </div>
                  <div class="gallery-card-body">
                    <div class="truncate" style="font-size:12px;font-weight:600;color:var(--ink)" title="${esc(item.label)}">${esc(item.label)}</div>
                    <div class="truncate" style="font-size:11px;color:var(--muted)" title="${esc(usedNames)}">
                      ${item.usedInProducts.length > 0 ? `Dipakai: ${esc(usedNames)}` : item.usedInAvatar ? 'Foto profil toko' : item.inGalleryCollection ? 'Siap dipakai di produk' : 'Aset bawaan toko'}
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;margin-top:auto;padding-top:4px;flex-wrap:wrap">
                      <button type="button" data-gal-copy="${esc(item.url)}" class="btn btn-outline" style="padding:4px 8px;font-size:11px;flex:1">
                        ${icon('copy', 11)}<span>Salin</span>
                      </button>
                      ${
                        !item.inGalleryCollection
                          ? `<button type="button" data-gal-save="${esc(item.key)}" class="btn btn-outline" style="padding:4px 8px;font-size:11px" title="Simpan permanen ke koleksi Galeri">${icon('plus', 11)}<span>Simpan</span></button>`
                          : isConfirmingDel
                            ? `<button type="button" data-gal-del-yes="${esc(item.docId)}" class="btn" style="padding:4px 8px;font-size:11px;background:#dc2626;color:#fff;border-color:#dc2626">Hapus?</button>
                               <button type="button" id="gal-del-no" class="btn btn-outline" style="padding:4px 8px;font-size:11px">Batal</button>`
                            : `<button type="button" data-gal-del="${esc(item.docId)}" class="btn btn-danger-outline" style="padding:4px 8px;font-size:11px" aria-label="Hapus dari Galeri">${icon('trash', 11)}</button>`
                      }
                    </div>
                  </div>
                </div>`;
            })
            .join('')}
        </div>`
      }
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
                        <p style="margin:4px 0 0;font-size:12px;color:#475569">${esc(order.customerName)} · ${esc(order.customerWhatsapp)}${order.customerEmail ? ` · ${esc(order.customerEmail)}` : ''}</p>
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
              <label class="label">Rating Bintang Toko (0 - 5.0)</label>
              <input type="number" id="set-store-rating" min="0" max="5" step="0.1" class="input tabular-nums" value="${esc(settingsForm.storeRating)}" />
            </div>
            <div>
              <label class="label">Jumlah Ulasan Ditampilkan</label>
              <input type="text" id="set-review-count-label" maxlength="30" class="input" value="${esc(settingsForm.reviewCountLabel)}" placeholder="Mis. 10.000+ (kosong = otomatis)" />
            </div>
          </div>

          <div>
            <label class="label">Label Promo Oranye (Semua Produk)</label>
            <input type="text" id="set-promo-label" maxlength="40" class="input" value="${esc(settingsForm.promoLabel)}" placeholder="Opsional (mis. Promo Terbatas)" />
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

        <div id="cat-manage-card" class="card-box" style="display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;align-items:center;justify-content:space-between;gap:8px">
            <div>
              <h2 style="margin:0;font-size:16px;font-weight:600">Kelola Kategori Produk</h2>
              <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">Tampil di modal filter Kategori toko dan pilihan kategori produk.</p>
            </div>
            <span class="tabular-nums" style="font-size:12px;font-weight:500;color:var(--muted)">${getActiveCategories().length} kategori</span>
          </div>

          <form id="cat-create-form" style="display:flex;gap:8px;align-items:center">
            <input
              type="text"
              id="cat-new-input"
              maxlength="60"
              class="input"
              style="flex:1"
              value="${esc(newCatName)}"
              placeholder="Nama kategori baru (mis. Unisex, Woody, Gift Set)"
              ${savingCategories ? 'disabled' : ''}
            />
            <button type="submit" class="btn btn-dark" style="padding:9px 14px;flex-shrink:0" ${savingCategories ? 'disabled' : ''}>
              ${icon('plus', 14)}<span>Tambah</span>
            </button>
          </form>

          <div style="border-top:1px solid var(--hairline)">
            ${getActiveCategories()
              .map((cat) => {
                const isEditing = editingCatOldName === cat;
                const usedCount = products.filter((p) => {
                  const list = Array.isArray(p.categories) && p.categories.length > 0 ? p.categories : [p.category];
                  return list.includes(cat);
                }).length;
                if (isEditing) {
                  return `
                    <form data-cat-edit-form="${esc(cat)}" style="padding:10px 0;border-bottom:1px solid var(--hairline);display:flex;align-items:center;gap:8px">
                      <input
                        type="text"
                        id="cat-edit-input"
                        maxlength="60"
                        required
                        class="input"
                        style="flex:1;padding:6px 10px;font-size:13px"
                        value="${esc(editingCatDraftName)}"
                        ${savingCategories ? 'disabled' : ''}
                      />
                      <button type="submit" class="btn btn-dark" style="padding:6px 12px" ${savingCategories ? 'disabled' : ''}>Simpan</button>
                      <button type="button" id="cat-edit-cancel" class="btn btn-outline" style="padding:6px 10px" ${savingCategories ? 'disabled' : ''}>Batal</button>
                    </form>`;
                }
                return `
                  <div style="padding:10px 0;border-bottom:1px solid var(--hairline);display:flex;align-items:center;justify-content:space-between;gap:10px">
                    <div style="min-width:0">
                      <p style="margin:0;font-size:13px;font-weight:600;color:var(--ink)">${esc(cat)}</p>
                      <p class="tabular-nums" style="margin:2px 0 0;font-size:11px;color:var(--muted)">${usedCount} produk memakai kategori ini</p>
                    </div>
                    <div style="display:flex;align-items:center;gap:6px;flex-shrink:0">
                      <button type="button" data-cat-edit="${esc(cat)}" class="btn btn-outline" style="padding:5px 10px" ${savingCategories ? 'disabled' : ''}>${icon('edit', 12)}<span>Edit</span></button>
                      <button type="button" data-cat-del="${esc(cat)}" class="btn btn-danger-outline" style="padding:5px 10px" ${savingCategories || getActiveCategories().length <= 1 ? 'disabled' : ''}>${icon('trash', 12)}<span>Hapus</span></button>
                    </div>
                  </div>`;
              })
              .join('')}
          </div>
        </div>

        <div class="card-box" style="display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
            <div>
              <h2 style="margin:0;font-size:16px;font-weight:600">Kelola Penilaian &amp; Ulasan Toko</h2>
              <p style="margin:2px 0 0;font-size:12px;color:var(--muted)">
                Ditampilkan: <span id="set-review-preview"><strong>&#9733; ${(() => {
                  const n = Number(String(settingsForm.storeRating || '').replace(',', '.'));
                  if (n > 0) return Math.min(5, n).toFixed(1);
                  return sReviews.length > 0
                    ? (sReviews.reduce((s, r) => s + Number(r.rating || 5), 0) / sReviews.length).toFixed(1)
                    : '5.0';
                })()}</strong> (${esc(formatDisplayReviewCount({ reviewCountLabel: settingsForm.reviewCountLabel }, sReviews.length))} ulasan)</span> · Maks. 300 ulasan terbaca.
              </p>
            </div>
            <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
              <span class="tabular-nums" style="font-size:12px;font-weight:500;color:var(--muted)">${sReviews.length}/300 ulasan</span>
              <button type="button" id="btn-export-rev-csv" class="btn btn-outline" style="padding:6px 10px" ${sReviews.length === 0 ? 'disabled' : ''}>${icon('download', 13)}<span>Export CSV</span></button>
              <button type="button" id="btn-open-rev-import" class="btn btn-dark" style="padding:6px 12px">${icon('upload', 13)}<span>Import Massal</span></button>
            </div>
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

function renderTierOptionItemHtml(tIdx, opt, oIdx, totalOpts, isDraft) {
  return `
    <div class="var-opt-item" ${isDraft ? `data-opt-draft="${tIdx}"` : `data-opt-row="${tIdx}:${oIdx}"`}>
      <div class="var-opt-inputs">
        <input
          type="text"
          maxlength="40"
          class="var-opt-in-label"
          ${isDraft ? `data-draft-label="${tIdx}"` : `data-opt-label="${tIdx}:${oIdx}"`}
          value="${esc(opt.label)}"
          placeholder="Masukkan"
        />
        <input
          type="text"
          maxlength="120"
          class="var-opt-in-desc"
          ${isDraft ? `data-draft-desc="${tIdx}"` : `data-opt-desc="${tIdx}:${oIdx}"`}
          value="${esc(opt.description)}"
          placeholder="Tulis penjelasan"
        />
      </div>
      <div class="var-opt-actions" ${isDraft ? 'style="visibility:hidden"' : ''}>
        <button
          type="button"
          class="var-opt-btn"
          data-opt-move="${tIdx}:${oIdx}"
          title="Geser urutan opsi"
          aria-label="Geser urutan opsi"
          ${totalOpts <= 1 ? 'disabled' : ''}
        >${icon('move', 13)}</button>
        <button
          type="button"
          class="var-opt-btn"
          data-opt-del="${tIdx}:${oIdx}"
          title="Hapus opsi"
          aria-label="Hapus opsi"
        >${icon('trash', 13)}</button>
      </div>
    </div>`;
}

function renderTiersBuilderHtml() {
  return `
    <div id="pf-tiers-list" style="display:flex;flex-direction:column;gap:12px">
      ${pVariantTiers
        .map((tier, tIdx) => {
          const opts = tier.options || [];
          return `
            <div class="var-tier-card" data-tier-card="${tIdx}">
              <div class="var-tier-head">
                <span style="font-size:12px;font-weight:600;color:#334155">Variasi ${tIdx + 1}</span>
                ${
                  pVariantTiers.length > 1
                    ? `<button type="button" data-tier-del="${tIdx}" class="var-opt-btn" title="Hapus tingkat variasi" aria-label="Hapus tingkat variasi">${icon('x', 15)}</button>`
                    : '<span></span>'
                }
              </div>

              <div style="max-width:340px">
                <input
                  type="text"
                  maxlength="40"
                  data-tier-name="${tIdx}"
                  class="input"
                  style="font-size:12px"
                  value="${esc(tier.name)}"
                  placeholder="Nama variasi (mis. Ukuran, Ketahanan, Botol)"
                />
              </div>

              <div>
                <span class="label" style="font-size:11px;margin-bottom:6px">Opsi</span>
                <div class="var-opt-grid" data-tier-opt-grid="${tIdx}">
                  ${opts.map((opt, oIdx) => renderTierOptionItemHtml(tIdx, opt, oIdx, opts.length, false)).join('')}
                  ${renderTierOptionItemHtml(
                    tIdx,
                    { label: tier.draftLabel || '', description: tier.draftDescription || '' },
                    opts.length,
                    opts.length,
                    true,
                  )}
                </div>
              </div>
            </div>`;
        })
        .join('')}

      <div>
        <button type="button" id="pf-add-tier" class="btn btn-outline" style="border-style:dashed;width:100%;padding:9px 14px">
          ${icon('plus', 14)}<span>Tambah Variasi</span>
        </button>
      </div>
    </div>`;
}

function renderVariantMatrixHtml() {
  const activeTiers = pVariantTiers
    .map((t, idx) => ({
      name: String(t.name || `Variasi ${idx + 1}`).trim() || `Variasi ${idx + 1}`,
      hasOpts: (t.options || []).some((o) => String(o.label || '').trim() !== ''),
    }))
    .filter((t) => t.hasOpts);
  const emptyTierNames = pVariantTiers
    .map((t, idx) => ({
      name: String(t.name || `Variasi ${idx + 1}`).trim() || `Variasi ${idx + 1}`,
      hasOpts: (t.options || []).some((o) => String(o.label || '').trim() !== ''),
    }))
    .filter((t) => !t.hasOpts)
    .map((t) => t.name);

  if (pVariants.length === 0) {
    return `<div class="card-box" style="text-align:center;color:var(--muted);font-size:12px;padding:24px">Ketik minimal 1 opsi pada <strong>Variasi 1</strong> (di kolom <em>Masukkan</em>) agar baris varian otomatis muncul di sini.</div>`;
  }

  return `
    <div style="display:flex;flex-direction:column;gap:10px">
      <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
        <span style="font-size:12px;font-weight:600">Daftar Kombinasi Varian (<span class="tabular-nums">${pVariants.length}</span> baris otomatis)</span>
        ${
          emptyTierNames.length > 0
            ? `<span style="font-size:11px;color:#b45309">Isi opsi di ${esc(emptyTierNames.join(', '))} untuk menambahkan kombinasinya.</span>`
            : ''
        }
      </div>

      <div class="var-bulk-bar">
        <span style="font-size:11px;font-weight:600;color:#475569">Atur Massal:</span>
        <input type="number" min="0" id="pf-bulk-price" class="input tabular-nums" value="${esc(pBulkPrice)}" placeholder="Harga Jual" />
        <input type="number" min="0" id="pf-bulk-orig" class="input tabular-nums" value="${esc(pBulkOrigPrice)}" placeholder="Harga Coret" />
        <input type="number" min="0" id="pf-bulk-stock" class="input tabular-nums" value="${esc(pBulkStock)}" placeholder="Stok" />
        <input type="number" min="10" id="pf-bulk-weight" class="input tabular-nums" value="${esc(pBulkWeight)}" placeholder="Gram" />
        <button type="button" id="pf-bulk-apply" class="btn btn-dark" style="padding:6px 12px">Terapkan ke Semua</button>
      </div>

      <div class="var-table-wrap">
        <table class="var-matrix-table">
          <thead>
            <tr>
              ${activeTiers.map((t, i) => `<th class="tier-col-head" data-tier-head-idx="${i}">${esc(t.name)}</th>`).join('')}
              <th>Kode SKU</th>
              <th>Harga Jual (Rp)</th>
              <th>Harga Coret (Rp)</th>
              <th>Stok</th>
              <th>Gram</th>
            </tr>
          </thead>
          <tbody>
            ${pVariants
              .map((v, idx) => {
                const vals = getVariantTierValues(v);
                return `
                  <tr>
                    ${activeTiers
                      .map(
                        (_, cIdx) =>
                          `<td style="font-weight:500;color:var(--ink);white-space:nowrap">${esc(vals[cIdx] || '-')}</td>`,
                      )
                      .join('')}
                    <td><input type="text" maxlength="40" data-var-idx="${idx}" data-var-field="sku" class="input" style="text-transform:uppercase;min-width:110px" value="${esc(v.sku || '')}" placeholder="PS-SKU-01" /></td>
                    <td><input type="number" min="0" data-var-idx="${idx}" data-var-field="price" class="input tabular-nums" value="${Number(v.price || 0)}" /></td>
                    <td><input type="number" min="0" data-var-idx="${idx}" data-var-field="originalPrice" class="input tabular-nums" value="${Number(v.originalPrice || 0)}" /></td>
                    <td><input type="number" min="0" data-var-idx="${idx}" data-var-field="stock" class="input tabular-nums" style="min-width:68px" value="${Number(v.stock || 0)}" /></td>
                    <td><input type="number" min="10" data-var-idx="${idx}" data-var-field="weightGrams" class="input tabular-nums" style="min-width:68px" value="${Number(v.weightGrams || 150)}" /></td>
                  </tr>`;
              })
              .join('')}
          </tbody>
        </table>
      </div>
    </div>`;
}

function renderVariationSectionHtml() {
  if (!pHasVariants) {
    return `
      <div class="var-single-grid">
        <div>
          <label class="label" style="font-size:11px">Kode SKU</label>
          <input type="text" maxlength="40" id="pf-single-sku" class="input" style="text-transform:uppercase;font-size:12px" value="${esc(pSingleVariant.sku)}" placeholder="PS-SINGLE-01" />
        </div>
        <div>
          <label class="label" style="font-size:11px">Harga Jual (Rp)</label>
          <input type="number" min="0" id="pf-single-price" class="input tabular-nums" style="font-size:12px" value="${Number(pSingleVariant.price || 0)}" />
        </div>
        <div>
          <label class="label" style="font-size:11px">Harga Coret (Rp)</label>
          <input type="number" min="0" id="pf-single-orig" class="input tabular-nums" style="font-size:12px" value="${Number(pSingleVariant.originalPrice || 0)}" />
        </div>
        <div>
          <label class="label" style="font-size:11px">Stok</label>
          <input type="number" min="0" id="pf-single-stock" class="input tabular-nums" style="font-size:12px" value="${Number(pSingleVariant.stock || 0)}" />
        </div>
        <div>
          <label class="label" style="font-size:11px">Gram</label>
          <input type="number" min="10" id="pf-single-weight" class="input tabular-nums" style="font-size:12px" value="${Number(pSingleVariant.weightGrams || 150)}" />
        </div>
      </div>`;
  }

  return `
    <div style="display:flex;flex-direction:column;gap:14px">
      ${renderTiersBuilderHtml()}
      <div id="pf-variants-list">
        ${renderVariantMatrixHtml()}
      </div>
    </div>`;
}

function renderProductFormModalHtml() {
  if (!showProductForm) return '';

  return `
    <div id="prod-modal-overlay" class="overlay center">
      <form id="prod-form" class="sheet wide" style="max-width:840px">
        <div class="sheet-header">
          <h2>${editingProduct ? 'Edit Produk' : isDuplicatingProduct ? 'Duplikat Produk' : 'Tambah Produk Baru'}</h2>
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
              ${getProductModalCategories()
                .map((cat) => {
                  const selected = pCategories.includes(cat);
                  return `<button type="button" data-pf-cat="${esc(cat)}" class="btn ${selected ? 'btn-dark' : 'btn-outline'}" style="padding:6px 12px">${selected ? `✓ ${esc(cat)}` : esc(cat)}</button>`;
                })
                .join('')}
            </div>
            <div style="display:flex;gap:8px;align-items:center;margin-top:8px;max-width:340px">
              <input type="text" id="pf-quick-cat-input" maxlength="60" class="input" style="padding:6px 10px;font-size:12px" value="${esc(pfQuickCatName)}" placeholder="Tambah kategori baru..." />
              <button type="button" id="pf-quick-cat-add" class="btn btn-outline" style="padding:6px 10px;font-size:12px;flex-shrink:0" ${savingCategories ? 'disabled' : ''}>${icon('plus', 12)}<span>Tambah</span></button>
            </div>
          </div>

          <div style="padding-top:12px;border-top:1px solid var(--border);display:flex;flex-direction:column;gap:10px">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
              <div>
                <p style="margin:0;font-size:12px;font-weight:600">Foto Produk (Maksimal 6 Foto)</p>
                <p style="margin:2px 0 0;font-size:11px;color:var(--muted)">Foto pertama menjadi sampul utama di katalog. Bisa unggah baru atau pilih foto dari Galeri.</p>
              </div>
              <div style="display:flex;flex-wrap:wrap;gap:8px">
                <button type="button" id="pf-open-gallery-picker" class="btn btn-outline" ${pImages.length >= 6 ? 'disabled' : ''}>
                  ${icon('grid', 14)}<span>Pilih dari Galeri</span>
                </button>
                <label class="btn btn-dark" style="cursor:pointer">
                  ${icon('imagePlus', 14)}<span>Unggah Foto (${pImages.length}/6)</span>
                  <input type="file" id="pf-images-input" accept="image/*" multiple class="hidden" />
                </label>
              </div>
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
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
              <div style="display:flex;align-items:center;gap:6px">
                ${icon('layers', 15)}
                <span style="font-size:13px;font-weight:600">Variasi Produk</span>
              </div>
              <div class="var-mode-row">
                <button type="button" data-var-mode="single" class="var-mode-btn ${!pHasVariants ? 'active' : ''}">
                  <span class="var-mode-dot"></span><span>Produk Single (Tanpa Varian)</span>
                </button>
                <button type="button" data-var-mode="tiered" class="var-mode-btn ${pHasVariants ? 'active' : ''}">
                  <span class="var-mode-dot"></span><span>Memiliki Varian (Bertingkat)</span>
                </button>
              </div>
            </div>

            <div id="pf-variation-area">
              ${renderVariationSectionHtml()}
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
              <p style="margin:4px 0 0">File JSON menyimpan seluruh foto terupload. Untuk CSV, pisahkan multi-kategori, tingkat variasi (<code>tier_names</code>), opsi variasi (<code>variant_tier_values</code>), dan penjelasan variasi (<code>variant_tier_descriptions</code>) menggunakan tanda <code>|</code>.</p>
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
                        ${esc((item.categories || [item.category]).join(', '))} · ${item.hasVariants === false ? 'Produk Single' : `${item.variants.length} varian`} · Min ${item.minOrderQty || 1}${item.variants[0]?.sku ? ` · SKU ${esc(item.variants[0].sku)}` : ''}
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

function renderReviewImportModalHtml() {
  if (!showReviewImportModal) return '';
  const totalAfter =
    reviewImportMode === 'replace'
      ? Math.min(300, reviewImportPreview.length)
      : Math.min(300, sReviews.length + reviewImportPreview.length);
  const willTruncate =
    reviewImportMode === 'append' && sReviews.length + reviewImportPreview.length > 300;
  return `
    <div id="rev-imp-modal-overlay" class="overlay center">
      <div class="sheet wide" style="max-width:640px">
        <div class="sheet-header">
          <div>
            <h2 style="margin:0;font-size:16px">Import Massal Penilaian Toko (CSV / JSON)</h2>
            <p style="margin:2px 0 0;font-size:11px;color:var(--muted)">Upload banyak ulasan sekaligus (maks. 300 ulasan tersimpan di toko).</p>
          </div>
          <button type="button" id="rev-imp-close" class="btn-icon" aria-label="Tutup">${icon('x', 18)}</button>
        </div>

        <div class="sheet-body" style="display:flex;flex-direction:column;gap:14px">
          <div style="padding:16px;border-radius:10px;background:var(--bg-soft);border:1px dashed #cbd5e1;display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px">
            <div style="flex:1;min-width:200px;font-size:12px;color:#475569">
              <p style="margin:0;font-weight:600;color:var(--ink)">${esc(reviewImportSourceName || 'Pilih file .csv atau .json daftar ulasan')}</p>
              <p style="margin:4px 0 0">Kolom CSV: <code>reviewer_name</code>, <code>rating</code> (1-5), <code>variant_note</code>, <code>date_label</code>, <code>comment</code>.</p>
            </div>
            <div style="display:flex;flex-wrap:wrap;gap:8px">
              <button type="button" id="rev-imp-template" class="btn btn-outline">${icon('download', 14)}<span>Template CSV</span></button>
              <label class="btn btn-dark" style="cursor:pointer">
                ${icon('upload', 14)}<span>Pilih File</span>
                <input type="file" id="rev-imp-file" accept=".csv,.json,text/csv,application/json" class="hidden" />
              </label>
            </div>
          </div>

          <div style="display:flex;flex-direction:column;gap:6px">
            <span class="label" style="margin:0">Mode Penggabungan Ulasan</span>
            <div class="var-mode-row">
              <button type="button" data-rev-imp-mode="append" class="var-mode-btn ${reviewImportMode === 'append' ? 'active' : ''}">
                <span class="var-mode-dot"></span><span>Tambahkan ke ${sReviews.length} ulasan saat ini</span>
              </button>
              <button type="button" data-rev-imp-mode="replace" class="var-mode-btn ${reviewImportMode === 'replace' ? 'active' : ''}">
                <span class="var-mode-dot"></span><span>Ganti semua ulasan lama</span>
              </button>
            </div>
          </div>

          ${reviewImportError ? `<p class="alert-error" style="margin:0">${esc(reviewImportError)}</p>` : ''}
          ${
            willTruncate
              ? `<p style="margin:0;font-size:12px;padding:10px 12px;border-radius:8px;background:#fef3c7;color:#92400e">Batas maksimal toko adalah 300 ulasan. Sebagian ulasan paling lama tidak akan ikut tersimpan.</p>`
              : ''
          }

          ${
            reviewImportPreview.length > 0
              ? `
            <div>
              <p style="margin:0 0 8px;font-size:12px;font-weight:600">Pratinjau (${reviewImportPreview.length} ulasan dibaca · Total akhir ${totalAfter} ulasan)</p>
              <div style="max-height:240px;overflow-y:auto;border:1px solid var(--border);border-radius:10px">
                ${reviewImportPreview
                  .map(
                    (rev) => `
                  <div style="padding:10px 12px;border-bottom:1px solid var(--hairline);font-size:12px">
                    <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
                      <span style="font-weight:600;color:var(--ink)">${esc(rev.reviewerName)}</span>
                      <span style="display:inline-flex;align-items:center;gap:3px;font-weight:600;color:#d97706">${icon('star', 11, 'fill="#f59e0b"')} ${rev.rating}</span>
                      ${rev.variantNote ? `<span style="color:var(--muted)">· ${esc(rev.variantNote)}</span>` : ''}
                      <span style="color:var(--muted-light);margin-left:auto">${esc(rev.dateLabel)}</span>
                    </div>
                    <p style="margin:4px 0 0;color:#334155">${esc(rev.comment)}</p>
                  </div>`,
                  )
                  .join('')}
              </div>
            </div>`
              : ''
          }

          <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:10px;border-top:1px solid var(--hairline)">
            <button type="button" id="rev-imp-close-btn" class="btn btn-outline">Tutup</button>
            <button type="button" id="rev-imp-confirm" class="btn btn-dark" ${importingReviews || reviewImportPreview.length === 0 ? 'disabled' : ''}>
              ${importingReviews ? 'Menyimpan...' : `Import ${reviewImportPreview.length} Ulasan`}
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

function renderBulkEditModalHtml() {
  if (!showBulkEditModal) return '';
  const selectedProds = products.filter((p) => selectedProductIds.has(p.id));
  const totalVariants = selectedProds.reduce((sum, p) => sum + ((p.variants || []).length || 1), 0);

  return `
    <div id="bulk-edit-modal-overlay" class="overlay center">
      <form id="bulk-edit-form" class="sheet wide" style="max-width:760px">
        <div class="sheet-header">
          <div>
            <h2 style="margin:0;font-size:16px">Edit Produk Massal (${selectedProds.length} Produk)</h2>
            <p style="margin:2px 0 0;font-size:11px;color:var(--muted)">Hanya bagian yang diubah yang akan memperbarui ${selectedProds.length} produk (${totalVariants} varian).</p>
          </div>
          <button type="button" id="bulk-modal-close" class="btn-icon" aria-label="Tutup">${icon('x', 18)}</button>
        </div>

        <div class="sheet-body" style="display:flex;flex-direction:column;gap:14px">
          <div style="display:flex;flex-wrap:wrap;gap:6px;padding:8px 10px;border-radius:8px;background:var(--bg-soft);border:1px solid var(--hairline)">
            ${selectedProds
              .slice(0, 8)
              .map(
                (p) =>
                  `<span style="font-size:11px;font-weight:500;padding:3px 8px;border-radius:6px;background:#ffffff;border:1px solid var(--border)">${esc(p.title)}</span>`,
              )
              .join('')}
            ${selectedProds.length > 8 ? `<span style="font-size:11px;color:var(--muted);padding:3px 6px">+${selectedProds.length - 8} lainnya</span>` : ''}
          </div>

          <div class="grid-2" style="gap:12px">
            <div class="bulk-section-card">
              <label class="label" style="margin:0">Status Tampil di Toko</label>
              <select id="be-status-mode" class="select">
                <option value="keep" ${bulkStatusMode === 'keep' ? 'selected' : ''}>Tidak diubah</option>
                <option value="active" ${bulkStatusMode === 'active' ? 'selected' : ''}>Aktifkan Semua (Tampil di /shop)</option>
                <option value="inactive" ${bulkStatusMode === 'inactive' ? 'selected' : ''}>Nonaktifkan (Sembunyikan dari /shop)</option>
              </select>
            </div>

            <div class="bulk-section-card">
              <label class="label" style="margin:0">Batas Jumlah Pembelian</label>
              <div class="grid-2" style="gap:8px">
                <input type="number" min="1" max="1000" id="be-min-qty" class="input tabular-nums" value="${esc(bulkMinQty)}" placeholder="Min Qty (kosong = tetap)" />
                <input type="number" min="0" max="10000" id="be-max-qty" class="input tabular-nums" value="${esc(bulkMaxQty)}" placeholder="Maks Qty (0 = bebas)" />
              </div>
            </div>
          </div>

          <div class="bulk-section-card">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
              <label class="label" style="margin:0">Kategori Produk</label>
              <select id="be-cat-mode" class="select" style="width:auto;min-width:190px">
                <option value="keep" ${bulkCategoryMode === 'keep' ? 'selected' : ''}>Tidak diubah</option>
                <option value="add" ${bulkCategoryMode === 'add' ? 'selected' : ''}>Tambahkan Kategori ke Produk</option>
                <option value="replace" ${bulkCategoryMode === 'replace' ? 'selected' : ''}>Ganti Semua Kategori Produk</option>
              </select>
            </div>
            ${
              bulkCategoryMode !== 'keep'
                ? `
              <div style="display:flex;flex-wrap:wrap;gap:6px">
                ${getActiveCategories()
                  .map((cat) => {
                    const sel = bulkCategories.includes(cat);
                    return `<button type="button" data-be-cat="${esc(cat)}" class="btn ${sel ? 'btn-dark' : 'btn-outline'}" style="padding:5px 10px;font-size:12px">${sel ? `✓ ${esc(cat)}` : esc(cat)}</button>`;
                  })
                  .join('')}
              </div>`
                : `<p style="margin:0;font-size:11px;color:var(--muted)">Pilih mode Tambah atau Ganti untuk memilih kategori.</p>`
            }
          </div>

          <div class="bulk-section-card">
            <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:8px">
              <label class="label" style="margin:0">Foto Produk (Pilih dari Galeri)</label>
              <select id="be-img-mode" class="select" style="width:auto;min-width:210px">
                <option value="keep" ${bulkImageMode === 'keep' ? 'selected' : ''}>Tidak diubah</option>
                <option value="cover" ${bulkImageMode === 'cover' ? 'selected' : ''}>Jadikan Foto Sampul Utama</option>
                <option value="append" ${bulkImageMode === 'append' ? 'selected' : ''}>Tambahkan ke Galeri Produk (Maks 6)</option>
              </select>
            </div>
            ${
              bulkImageMode !== 'keep'
                ? `
              <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
                ${
                  bulkImageUrl
                    ? `<div style="width:52px;height:52px;border-radius:8px;overflow:hidden;border:1px solid var(--border);flex-shrink:0"><div class="img-wrap">${renderImg(bulkImageUrl, 'Foto terpilih')}</div></div>`
                    : ''
                }
                <button type="button" id="be-open-gallery-picker" class="btn btn-outline">${icon('grid', 14)}<span>${bulkImageUrl ? 'Ganti Foto dari Galeri' : 'Pilih Foto dari Galeri'}</span></button>
                ${
                  bulkImageUrl
                    ? `<button type="button" id="be-clear-img" class="btn btn-danger-outline" style="padding:6px 10px">Hapus Pilihan</button>`
                    : ''
                }
              </div>`
                : `<p style="margin:0;font-size:11px;color:var(--muted)">Ubah foto sampul atau tambahkan foto yang sama ke banyak produk sekaligus dari Galeri.</p>`
            }
          </div>

          <div class="bulk-section-card">
            <p style="margin:0;font-size:12px;font-weight:600;color:var(--ink)">Harga, Stok &amp; Berat (Berlaku ke Semua Varian Produk Terpilih)</p>
            <div class="grid-2" style="gap:10px">
              <div>
                <label class="label" style="font-size:11px">Harga Jual</label>
                <div style="display:flex;gap:6px">
                  <select id="be-price-mode" class="select" style="flex:1.2">
                    <option value="keep" ${bulkPriceMode === 'keep' ? 'selected' : ''}>Tidak diubah</option>
                    <option value="set" ${bulkPriceMode === 'set' ? 'selected' : ''}>Atur Nominal (Rp)</option>
                    <option value="delta_rp" ${bulkPriceMode === 'delta_rp' ? 'selected' : ''}>Tambah/Kurangi (Rp)</option>
                    <option value="delta_pct" ${bulkPriceMode === 'delta_pct' ? 'selected' : ''}>Ubah Persen (%)</option>
                  </select>
                  ${
                    bulkPriceMode !== 'keep'
                      ? `<input type="number" id="be-price-val" class="input tabular-nums" style="flex:1" value="${esc(bulkPriceVal)}" placeholder="${bulkPriceMode === 'delta_pct' ? '-10 / +15' : 'Nominal'}" />`
                      : ''
                  }
                </div>
              </div>

              <div>
                <label class="label" style="font-size:11px">Harga Coret (Asli)</label>
                <div style="display:flex;gap:6px">
                  <select id="be-orig-mode" class="select" style="flex:1.2">
                    <option value="keep" ${bulkOrigMode === 'keep' ? 'selected' : ''}>Tidak diubah</option>
                    <option value="set" ${bulkOrigMode === 'set' ? 'selected' : ''}>Atur Nominal (Rp)</option>
                    <option value="clear" ${bulkOrigMode === 'clear' ? 'selected' : ''}>Hapus Harga Coret (0)</option>
                  </select>
                  ${
                    bulkOrigMode === 'set'
                      ? `<input type="number" min="0" id="be-orig-val" class="input tabular-nums" style="flex:1" value="${esc(bulkOrigVal)}" placeholder="Nominal Rp" />`
                      : ''
                  }
                </div>
              </div>

              <div>
                <label class="label" style="font-size:11px">Stok Varian</label>
                <div style="display:flex;gap:6px">
                  <select id="be-stock-mode" class="select" style="flex:1.2">
                    <option value="keep" ${bulkStockMode === 'keep' ? 'selected' : ''}>Tidak diubah</option>
                    <option value="set" ${bulkStockMode === 'set' ? 'selected' : ''}>Atur Stok Tetap</option>
                    <option value="delta" ${bulkStockMode === 'delta' ? 'selected' : ''}>Tambah/Kurangi Stok</option>
                  </select>
                  ${
                    bulkStockMode !== 'keep'
                      ? `<input type="number" id="be-stock-val" class="input tabular-nums" style="flex:1" value="${esc(bulkStockVal)}" placeholder="Jumlah stok" />`
                      : ''
                  }
                </div>
              </div>

              <div>
                <label class="label" style="font-size:11px">Berat Varian (Gram)</label>
                <input type="number" min="10" id="be-weight-val" class="input tabular-nums" value="${esc(bulkWeightVal)}" placeholder="Kosongkan jika tetap" />
              </div>
            </div>
          </div>

          <div style="display:flex;justify-content:flex-end;gap:10px;padding-top:10px;border-top:1px solid var(--hairline)">
            <button type="button" id="bulk-cancel" class="btn btn-outline">Batal</button>
            <button type="submit" id="bulk-submit" class="btn btn-dark" ${savingBulkEdit ? 'disabled' : ''}>
              ${savingBulkEdit ? 'Menyimpan...' : `Terapkan ke ${selectedProds.length} Produk`}
            </button>
          </div>
        </div>
      </form>
    </div>`;
}

function renderGalleryPickerModalHtml() {
  if (!showGalleryPicker) return '';
  const allItems = getGalleryItems();
  const q = galleryPickerSearch.trim().toLowerCase();
  const filtered = q
    ? allItems.filter(
        (it) =>
          it.label.toLowerCase().includes(q) ||
          it.usedInProducts.some((p) => p.title.toLowerCase().includes(q)),
      )
    : allItems;

  const isBulk = galleryPickerTarget === 'bulk';
  const remainingSlots = isBulk ? 1 : Math.max(0, 6 - pImages.length);
  const existingProductUrls = new Set(pImages.map(normalizeImageUrl));

  return `
    <div id="gallery-picker-overlay" class="overlay center overlay-high">
      <div class="sheet wide" style="max-width:780px">
        <div class="sheet-header">
          <div>
            <h2 style="margin:0;font-size:16px">Pilih Foto dari Galeri</h2>
            <p style="margin:2px 0 0;font-size:11px;color:var(--muted)">
              ${
                isBulk
                  ? 'Pilih 1 foto dari Galeri untuk diterapkan ke produk terpilih.'
                  : `Pilih hingga ${remainingSlots} foto untuk ditambahkan ke produk (${pImages.length}/6 terisi).`
              }
            </p>
          </div>
          <button type="button" id="gp-close" class="btn-icon" aria-label="Tutup">${icon('x', 18)}</button>
        </div>

        <div class="sheet-body" style="display:flex;flex-direction:column;gap:12px">
          <div style="display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px">
            <div style="position:relative;flex:1;min-width:200px">
              <input
                type="text"
                id="gp-search-in"
                class="input"
                style="padding-left:34px"
                value="${esc(galleryPickerSearch)}"
                placeholder="Cari foto di galeri..."
              />
              <span style="position:absolute;left:11px;top:50%;transform:translateY(-50%);color:#94a3b8;display:inline-flex;pointer-events:none">${icon('search', 14)}</span>
            </div>
            <label class="btn btn-outline" style="cursor:pointer">
              ${icon('imagePlus', 14)}<span>${savingGallery ? 'Mengunggah...' : 'Unggah Foto Baru'}</span>
              <input type="file" id="gp-upload-in" accept="image/*" multiple class="hidden" ${savingGallery ? 'disabled' : ''} />
            </label>
          </div>

          <div style="max-height:380px;overflow-y:auto;padding:2px">
            ${
              filtered.length === 0
                ? `<div style="text-align:center;padding:32px;color:var(--muted);font-size:13px">Belum ada foto di galeri yang cocok.</div>`
                : `
              <div class="gallery-grid" style="grid-template-columns:repeat(auto-fill,minmax(130px,1fr))">
                ${filtered
                  .map((item) => {
                    const alreadyInProd = !isBulk && existingProductUrls.has(item.key);
                    const isPicked = galleryPickerSelected.includes(item.key);
                    return `
                      <button
                        type="button"
                        data-gp-item="${esc(item.key)}"
                        class="gallery-card ${isPicked ? 'selected' : ''}"
                        style="text-align:left;cursor:${alreadyInProd ? 'not-allowed' : 'pointer'};padding:0;${alreadyInProd ? 'opacity:0.55' : ''}"
                        ${alreadyInProd ? 'disabled' : ''}
                      >
                        <div class="gallery-thumb">
                          <div class="img-wrap">${renderImg(item.url, item.label)}</div>
                          <span class="gallery-picker-check">${isPicked || alreadyInProd ? icon('check', 13) : ''}</span>
                          ${
                            alreadyInProd
                              ? `<span class="gallery-badge">Sudah dipilih</span>`
                              : item.usedInProducts.length > 0
                                ? `<span class="gallery-badge">${item.usedInProducts.length} produk</span>`
                                : ''
                          }
                        </div>
                        <div class="gallery-card-body" style="padding:6px 8px">
                          <div class="truncate" style="font-size:11px;font-weight:600;color:var(--ink)">${esc(item.label)}</div>
                        </div>
                      </button>`;
                  })
                  .join('')}
              </div>`
            }
          </div>

          <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding-top:10px;border-top:1px solid var(--hairline)">
            <span class="tabular-nums" style="font-size:12px;color:var(--muted)">
              ${galleryPickerSelected.length} foto dipilih
            </span>
            <div style="display:flex;gap:8px">
              <button type="button" id="gp-cancel" class="btn btn-outline">Batal</button>
              <button type="button" id="gp-apply" class="btn btn-dark" ${galleryPickerSelected.length === 0 ? 'disabled' : ''}>
                Gunakan Foto Terpilih
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>`;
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
      <button type="button" data-tab="gallery" class="admin-tab ${activeTab === 'gallery' ? 'active' : ''}">Galeri Foto (${getGalleryItems().length})</button>
      <button type="button" data-tab="settings" class="admin-tab ${activeTab === 'settings' ? 'active' : ''}">Pengaturan &amp; Promo</button>
    </div>

    ${activeTab === 'products' ? renderProductsTabHtml() : ''}
    ${activeTab === 'orders' ? renderOrdersTabHtml() : ''}
    ${activeTab === 'gallery' ? renderGalleryTabHtml() : ''}
    ${activeTab === 'settings' ? renderSettingsTabHtml() : ''}

    ${renderProductFormModalHtml()}
    ${renderBulkEditModalHtml()}
    ${renderImportModalHtml()}
    ${renderReviewImportModalHtml()}
    ${renderGalleryPickerModalHtml()}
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
    const manageCatsBtn = root.querySelector('#btn-manage-cats');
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
    if (manageCatsBtn) {
      manageCatsBtn.onclick = () => {
        activeTab = 'settings';
        render();
        window.setTimeout(() => {
          document.getElementById('cat-manage-card')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 40);
      };
    }
    if (addBtn) addBtn.onclick = openAddProduct;

    const prodSearchEl = root.querySelector('#prod-search-in');
    if (prodSearchEl) {
      prodSearchEl.oninput = (e) => {
        productSearch = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const nextEl = root.querySelector('#prod-search-in');
        if (nextEl) {
          nextEl.focus();
          if (typeof pos === 'number') nextEl.setSelectionRange(pos, pos);
        }
      };
    }

    const prodCatEl = root.querySelector('#prod-cat-filter');
    if (prodCatEl) {
      prodCatEl.onchange = (e) => {
        productCategoryFilter = e.target.value;
        render();
      };
    }

    const selectAllEl = root.querySelector('#prod-select-all');
    if (selectAllEl) {
      selectAllEl.onchange = (e) => {
        const filtered = getFilteredProducts();
        if (e.target.checked) {
          filtered.forEach((p) => selectedProductIds.add(p.id));
        } else {
          filtered.forEach((p) => selectedProductIds.delete(p.id));
        }
        confirmBulkDelete = false;
        render();
      };
    }

    root.querySelectorAll('[data-prod-select]').forEach((cb) => {
      cb.onchange = (e) => {
        const id = cb.getAttribute('data-prod-select');
        if (!id) return;
        if (e.target.checked) selectedProductIds.add(id);
        else selectedProductIds.delete(id);
        confirmBulkDelete = false;
        render();
      };
    });

    const openBulkEditBtn = root.querySelector('#btn-open-bulk-edit');
    if (openBulkEditBtn) openBulkEditBtn.onclick = openBulkEditModal;

    const bulkDelAskBtn = root.querySelector('#btn-bulk-delete-ask');
    if (bulkDelAskBtn) {
      bulkDelAskBtn.onclick = () => {
        confirmBulkDelete = true;
        render();
      };
    }
    const bulkDelCancelBtn = root.querySelector('#btn-bulk-delete-cancel');
    if (bulkDelCancelBtn) {
      bulkDelCancelBtn.onclick = () => {
        confirmBulkDelete = false;
        render();
      };
    }
    const bulkDelConfirmBtn = root.querySelector('#btn-bulk-delete-confirm');
    if (bulkDelConfirmBtn) bulkDelConfirmBtn.onclick = handleBulkDeleteProducts;

    const bulkClearBtn = root.querySelector('#btn-bulk-clear');
    if (bulkClearBtn) {
      bulkClearBtn.onclick = () => {
        selectedProductIds.clear();
        confirmBulkDelete = false;
        render();
      };
    }

    root.querySelectorAll('[data-duplicate-product]').forEach((btn) => {
      btn.onclick = () => {
        const id = btn.getAttribute('data-duplicate-product');
        const prod = products.find((p) => p.id === id);
        if (prod) openDuplicateProduct(prod);
      };
    });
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
          selectedProductIds.delete(id);
          showToast('Produk dihapus.');
        } catch (err) {
          showToast('Gagal menghapus produk.');
          handleFirestoreError(err, OperationType.DELETE, `products/${id}`);
        }
      };
    });
  }

  if (activeTab === 'gallery') {
    const galUploadEl = root.querySelector('#gal-upload-input');
    if (galUploadEl) {
      galUploadEl.onchange = (e) => {
        const files = e.target.files;
        handleGalleryUploadFiles(files);
        e.target.value = '';
      };
    }

    const galUrlLbl = root.querySelector('#gal-url-label');
    if (galUrlLbl) galUrlLbl.oninput = (e) => (galleryUrlLabel = e.target.value);
    const galUrlIn = root.querySelector('#gal-url-in');
    if (galUrlIn) galUrlIn.oninput = (e) => (galleryUrlInput = e.target.value);
    const galUrlForm = root.querySelector('#gal-url-form');
    if (galUrlForm) galUrlForm.onsubmit = handleGalleryAddUrl;

    root.querySelectorAll('[data-gal-filter]').forEach((btn) => {
      btn.onclick = () => {
        galleryFilter = btn.getAttribute('data-gal-filter') || 'all';
        render();
      };
    });

    const galSearchEl = root.querySelector('#gal-search-in');
    if (galSearchEl) {
      galSearchEl.oninput = (e) => {
        gallerySearch = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const nextEl = root.querySelector('#gal-search-in');
        if (nextEl) {
          nextEl.focus();
          if (typeof pos === 'number') nextEl.setSelectionRange(pos, pos);
        }
      };
    }

    root.querySelectorAll('[data-gal-copy]').forEach((btn) => {
      btn.onclick = () => {
        const u = btn.getAttribute('data-gal-copy') || '';
        navigator.clipboard?.writeText(u);
        showToast('URL foto disalin.');
      };
    });

    root.querySelectorAll('[data-gal-save]').forEach((btn) => {
      btn.onclick = async () => {
        const key = btn.getAttribute('data-gal-save');
        const found = getGalleryItems().find((it) => it.key === key);
        if (!found) return;
        const saved = await persistImagesToGallery([{ label: found.label, url: found.url }]);
        if (saved > 0) showToast('Foto disimpan permanen ke Galeri.');
      };
    });

    root.querySelectorAll('[data-gal-del]').forEach((btn) => {
      btn.onclick = () => {
        confirmDeleteGalleryId = btn.getAttribute('data-gal-del');
        render();
      };
    });

    const galDelNo = root.querySelector('#gal-del-no');
    if (galDelNo) {
      galDelNo.onclick = () => {
        confirmDeleteGalleryId = null;
        render();
      };
    }

    root.querySelectorAll('[data-gal-del-yes]').forEach((btn) => {
      btn.onclick = () => {
        const docId = btn.getAttribute('data-gal-del-yes');
        if (docId) handleDeleteGalleryDoc(docId);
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
    const reviewSummaryPreviewEl = root.querySelector('#set-review-preview');
    const refreshReviewSummaryPreview = () => {
      if (!reviewSummaryPreviewEl) return;
      const n = Number(String(settingsForm.storeRating || '').replace(',', '.'));
      const starTxt =
        n > 0
          ? Math.min(5, n).toFixed(1)
          : sReviews.length > 0
            ? (sReviews.reduce((s, r) => s + Number(r.rating || 5), 0) / sReviews.length).toFixed(1)
            : '5.0';
      const cntTxt = formatDisplayReviewCount(
        { reviewCountLabel: settingsForm.reviewCountLabel },
        sReviews.length,
      );
      reviewSummaryPreviewEl.innerHTML = `<strong>&#9733; ${esc(starTxt)}</strong> (${esc(cntTxt)} ulasan)`;
    };
    const ratingEl = root.querySelector('#set-store-rating');
    if (ratingEl) {
      ratingEl.oninput = (e) => {
        settingsForm.storeRating = e.target.value;
        refreshReviewSummaryPreview();
      };
    }
    const revCntEl = root.querySelector('#set-review-count-label');
    if (revCntEl) {
      revCntEl.oninput = (e) => {
        settingsForm.reviewCountLabel = e.target.value;
        refreshReviewSummaryPreview();
      };
    }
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

    // Category CRUD
    const catNewIn = root.querySelector('#cat-new-input');
    if (catNewIn) catNewIn.oninput = (e) => (newCatName = e.target.value);

    const catCreateForm = root.querySelector('#cat-create-form');
    if (catCreateForm) {
      catCreateForm.onsubmit = async (e) => {
        e.preventDefault();
        const ok = await handleAddCategory(newCatName);
        if (ok) {
          newCatName = '';
          render();
        }
      };
    }

    root.querySelectorAll('[data-cat-edit]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.getAttribute('data-cat-edit');
        if (!cat) return;
        editingCatOldName = cat;
        editingCatDraftName = cat;
        render();
        root.querySelector('#cat-edit-input')?.focus();
      };
    });

    const catEditIn = root.querySelector('#cat-edit-input');
    if (catEditIn) catEditIn.oninput = (e) => (editingCatDraftName = e.target.value);

    const catEditCancel = root.querySelector('#cat-edit-cancel');
    if (catEditCancel) {
      catEditCancel.onclick = () => {
        editingCatOldName = null;
        editingCatDraftName = '';
        render();
      };
    }

    root.querySelectorAll('[data-cat-edit-form]').forEach((formEl) => {
      formEl.onsubmit = async (e) => {
        e.preventDefault();
        const oldName = formEl.getAttribute('data-cat-edit-form');
        if (!oldName) return;
        await handleRenameCategory(oldName, editingCatDraftName);
      };
    });

    root.querySelectorAll('[data-cat-del]').forEach((btn) => {
      btn.onclick = async () => {
        const cat = btn.getAttribute('data-cat-del');
        if (!cat) return;
        await handleDeleteCategory(cat);
      };
    });

    // Bulk Review Import triggers
    const expRevCsvBtn = root.querySelector('#btn-export-rev-csv');
    if (expRevCsvBtn) expRevCsvBtn.onclick = exportReviewsCsv;

    const openRevImpBtn = root.querySelector('#btn-open-rev-import');
    if (openRevImpBtn) {
      openRevImpBtn.onclick = () => {
        showReviewImportModal = true;
        reviewImportPreview = [];
        reviewImportSourceName = '';
        reviewImportError = '';
        reviewImportMode = 'append';
        render();
      };
    }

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
    root.querySelector('#prod-form').onsubmit = saveProductForm;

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

    const quickCatIn = root.querySelector('#pf-quick-cat-input');
    const quickCatBtn = root.querySelector('#pf-quick-cat-add');
    if (quickCatIn) {
      quickCatIn.oninput = (e) => (pfQuickCatName = e.target.value);
      quickCatIn.onkeydown = (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          quickCatBtn?.click();
        }
      };
    }
    if (quickCatBtn) {
      quickCatBtn.onclick = async () => {
        const candidate = pfQuickCatName.trim().slice(0, 60);
        const ok = await handleAddCategory(candidate);
        if (ok) {
          if (!pCategories.includes(candidate)) {
            pCategories = [...pCategories, candidate];
          }
          pfQuickCatName = '';
          render();
        }
      };
    }

    const openGalPickerBtn = root.querySelector('#pf-open-gallery-picker');
    if (openGalPickerBtn) {
      openGalPickerBtn.onclick = () => {
        galleryPickerTarget = 'product';
        galleryPickerSearch = '';
        galleryPickerSelected = [];
        showGalleryPicker = true;
        render();
      };
    }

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
        const pickedFiles = files.slice(0, remaining);
        const compressed = await Promise.all(
          pickedFiles.map((file) => compressImageToDataUrl(file, 500, 0.72)),
        );
        pImages = [...pImages, ...compressed].slice(0, 6);
        persistImagesToGallery(
          pickedFiles.map((file, idx) => ({
            label:
              String(pTitle || file.name || 'Foto Produk')
                .replace(/\.[^.]+$/, '')
                .trim()
                .slice(0, 120) || 'Foto Produk',
            url: compressed[idx],
          })),
          true,
        );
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

    const refreshVariantMatrixInPlace = () => {
      const listEl = root.querySelector('#pf-variants-list');
      if (!listEl) return;
      listEl.innerHTML = renderVariantMatrixHtml();
      bindMatrixEvents();
    };

    const refreshVariationArea = () => {
      const area = root.querySelector('#pf-variation-area');
      if (!area) return;
      area.innerHTML = renderVariationSectionHtml();
      root.querySelectorAll('[data-var-mode]').forEach((btn) => {
        const mode = btn.getAttribute('data-var-mode');
        btn.classList.toggle('active', (mode === 'tiered') === pHasVariants);
      });
      bindVariationEvents();
    };

    const bindMatrixEvents = () => {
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
          }
        };
      });

      const bulkPriceEl = root.querySelector('#pf-bulk-price');
      const bulkOrigEl = root.querySelector('#pf-bulk-orig');
      const bulkStockEl = root.querySelector('#pf-bulk-stock');
      const bulkWeightEl = root.querySelector('#pf-bulk-weight');
      const bulkApplyBtn = root.querySelector('#pf-bulk-apply');

      if (bulkPriceEl) bulkPriceEl.oninput = (e) => (pBulkPrice = e.target.value);
      if (bulkOrigEl) bulkOrigEl.oninput = (e) => (pBulkOrigPrice = e.target.value);
      if (bulkStockEl) bulkStockEl.oninput = (e) => (pBulkStock = e.target.value);
      if (bulkWeightEl) bulkWeightEl.oninput = (e) => (pBulkWeight = e.target.value);
      if (bulkApplyBtn) {
        bulkApplyBtn.onclick = () => {
          const hasP = pBulkPrice.trim() !== '';
          const hasO = pBulkOrigPrice.trim() !== '';
          const hasS = pBulkStock.trim() !== '';
          const hasW = pBulkWeight.trim() !== '';
          if (!hasP && !hasO && !hasS && !hasW) {
            showToast('Isi minimal satu kolom massal sebelum klik Terapkan.');
            return;
          }
          pVariants.forEach((v) => {
            if (hasP) v.price = Math.max(0, Math.round(Number(pBulkPrice) || 0));
            if (hasO) v.originalPrice = Math.max(0, Math.round(Number(pBulkOrigPrice) || 0));
            if (hasS) v.stock = Math.max(0, Math.round(Number(pBulkStock) || 0));
            if (hasW) v.weightGrams = Math.max(10, Math.round(Number(pBulkWeight) || 150));
          });
          refreshVariantMatrixInPlace();
          showToast(`Diterapkan ke ${pVariants.length} baris varian.`);
        };
      }
    };

    const bindOptionRowEvents = (rowEl, tIdx, oIdx) => {
      const lblIn = rowEl.querySelector('[data-opt-label]');
      const descIn = rowEl.querySelector('[data-opt-desc]');
      const moveBtn = rowEl.querySelector('[data-opt-move]');
      const delBtn = rowEl.querySelector('[data-opt-del]');

      if (lblIn) {
        lblIn.oninput = (e) => {
          const opt = pVariantTiers[tIdx]?.options?.[oIdx];
          if (!opt) return;
          opt.label = e.target.value;
          rebuildVariantsFromTiers();
          refreshVariantMatrixInPlace();
        };
      }
      if (descIn) {
        descIn.oninput = (e) => {
          const opt = pVariantTiers[tIdx]?.options?.[oIdx];
          if (!opt) return;
          opt.description = e.target.value;
        };
      }
      if (moveBtn) {
        moveBtn.onclick = () => {
          const opts = pVariantTiers[tIdx]?.options;
          if (!opts || opts.length < 2) return;
          const targetIdx = (oIdx + 1) % opts.length;
          const tmp = opts[oIdx];
          opts[oIdx] = opts[targetIdx];
          opts[targetIdx] = tmp;
          rebuildVariantsFromTiers();
          refreshVariationArea();
        };
      }
      if (delBtn) {
        delBtn.onclick = () => {
          const opts = pVariantTiers[tIdx]?.options;
          if (!opts) return;
          opts.splice(oIdx, 1);
          rebuildVariantsFromTiers();
          refreshVariationArea();
        };
      }
    };

    const bindDraftRowEvents = (draftEl, tIdx) => {
      const draftLblIn = draftEl.querySelector('[data-draft-label]');
      const draftDescIn = draftEl.querySelector('[data-draft-desc]');

      const promoteDraftToOption = (focusDesc) => {
        const tier = pVariantTiers[tIdx];
        if (!tier) return;
        const val = String(tier.draftLabel || '').trim();
        if (!val && !focusDesc) return;
        const newIdx = tier.options.length;
        const newOpt = {
          id: makeOptId(),
          label: tier.draftLabel,
          description: tier.draftDescription || '',
        };
        tier.options.push(newOpt);
        tier.draftLabel = '';
        tier.draftDescription = '';

        // Promote current DOM element in-place so cursor & focus never get lost
        draftEl.removeAttribute('data-opt-draft');
        draftEl.setAttribute('data-opt-row', `${tIdx}:${newIdx}`);
        if (draftLblIn) {
          draftLblIn.removeAttribute('data-draft-label');
          draftLblIn.setAttribute('data-opt-label', `${tIdx}:${newIdx}`);
        }
        if (draftDescIn) {
          draftDescIn.removeAttribute('data-draft-desc');
          draftDescIn.setAttribute('data-opt-desc', `${tIdx}:${newIdx}`);
        }
        const actionsEl = draftEl.querySelector('.var-opt-actions');
        if (actionsEl) {
          actionsEl.style.visibility = 'visible';
          const mv = actionsEl.querySelector('[data-opt-move]');
          const dl = actionsEl.querySelector('[data-opt-del]');
          if (mv) {
            mv.setAttribute('data-opt-move', `${tIdx}:${newIdx}`);
            mv.disabled = tier.options.length <= 1;
          }
          if (dl) dl.setAttribute('data-opt-del', `${tIdx}:${newIdx}`);
        }
        bindOptionRowEvents(draftEl, tIdx, newIdx);

        // Enable move buttons on sibling rows now that >= 2 options exist
        const gridEl = draftEl.parentElement;
        if (gridEl) {
          gridEl.querySelectorAll('[data-opt-move]').forEach((b) => {
            b.disabled = tier.options.length <= 1;
          });
          const tempWrap = document.createElement('div');
          tempWrap.innerHTML = renderTierOptionItemHtml(
            tIdx,
            { label: '', description: '' },
            tier.options.length,
            tier.options.length,
            true,
          );
          const nextDraftEl = tempWrap.firstElementChild;
          if (nextDraftEl) {
            gridEl.appendChild(nextDraftEl);
            bindDraftRowEvents(nextDraftEl, tIdx);
          }
        }

        rebuildVariantsFromTiers();
        refreshVariantMatrixInPlace();
      };

      if (draftLblIn) {
        draftLblIn.oninput = (e) => {
          const tier = pVariantTiers[tIdx];
          if (!tier) return;
          tier.draftLabel = e.target.value;
          if (e.target.value.trim() !== '') {
            promoteDraftToOption(false);
          }
        };
      }
      if (draftDescIn) {
        draftDescIn.oninput = (e) => {
          const tier = pVariantTiers[tIdx];
          if (!tier) return;
          tier.draftDescription = e.target.value;
        };
      }
    };

    const bindVariationEvents = () => {
      if (!pHasVariants) {
        const sSku = root.querySelector('#pf-single-sku');
        const sPrice = root.querySelector('#pf-single-price');
        const sOrig = root.querySelector('#pf-single-orig');
        const sStock = root.querySelector('#pf-single-stock');
        const sWeight = root.querySelector('#pf-single-weight');
        if (sSku) sSku.oninput = (e) => (pSingleVariant.sku = e.target.value);
        if (sPrice) sPrice.oninput = (e) => (pSingleVariant.price = Number(e.target.value));
        if (sOrig) sOrig.oninput = (e) => (pSingleVariant.originalPrice = Number(e.target.value));
        if (sStock) sStock.oninput = (e) => (pSingleVariant.stock = Number(e.target.value));
        if (sWeight) sWeight.oninput = (e) => (pSingleVariant.weightGrams = Number(e.target.value));
        return;
      }

      root.querySelectorAll('[data-tier-name]').forEach((inp) => {
        inp.oninput = (e) => {
          const tIdx = Number(inp.getAttribute('data-tier-name'));
          if (!pVariantTiers[tIdx]) return;
          pVariantTiers[tIdx].name = e.target.value;
          const activeIdx = pVariantTiers
            .slice(0, tIdx)
            .filter((t) => (t.options || []).some((o) => String(o.label || '').trim() !== '')).length;
          const hasOpts = (pVariantTiers[tIdx].options || []).some(
            (o) => String(o.label || '').trim() !== '',
          );
          if (hasOpts) {
            const th = root.querySelector(`[data-tier-head-idx="${activeIdx}"]`);
            if (th) th.textContent = e.target.value.trim() || `Variasi ${tIdx + 1}`;
          }
        };
      });

      root.querySelectorAll('[data-tier-del]').forEach((btn) => {
        btn.onclick = () => {
          const tIdx = Number(btn.getAttribute('data-tier-del'));
          if (pVariantTiers.length <= 1) return;
          pVariantTiers.splice(tIdx, 1);
          rebuildVariantsFromTiers();
          refreshVariationArea();
        };
      });

      root.querySelectorAll('[data-opt-row]').forEach((rowEl) => {
        const [tStr, oStr] = String(rowEl.getAttribute('data-opt-row') || '').split(':');
        bindOptionRowEvents(rowEl, Number(tStr), Number(oStr));
      });

      root.querySelectorAll('[data-opt-draft]').forEach((draftEl) => {
        const tIdx = Number(draftEl.getAttribute('data-opt-draft'));
        bindDraftRowEvents(draftEl, tIdx);
      });

      const addTierBtn = root.querySelector('#pf-add-tier');
      if (addTierBtn) {
        addTierBtn.onclick = () => {
          pVariantTiers.push({
            id: makeTierId(),
            name: `Variasi ${pVariantTiers.length + 1}`,
            options: [],
            draftLabel: '',
            draftDescription: '',
          });
          refreshVariationArea();
        };
      }

      bindMatrixEvents();
    };

    root.querySelectorAll('[data-var-mode]').forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.getAttribute('data-var-mode');
        const nextHasVariants = mode === 'tiered';
        if (nextHasVariants === pHasVariants) return;
        pHasVariants = nextHasVariants;
        if (pHasVariants) {
          if (pVariantTiers.length === 0) {
            pVariantTiers = createDefaultTiers().tiers;
          }
          rebuildVariantsFromTiers();
        }
        refreshVariationArea();
      };
    });

    bindVariationEvents();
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

  if (showReviewImportModal) {
    const ov = root.querySelector('#rev-imp-modal-overlay');
    if (ov) {
      ov.onclick = (e) => {
        if (e.target === ov) {
          showReviewImportModal = false;
          render();
        }
      };
    }
    const closeTop = root.querySelector('#rev-imp-close');
    if (closeTop) {
      closeTop.onclick = () => {
        showReviewImportModal = false;
        render();
      };
    }
    const closeBottom = root.querySelector('#rev-imp-close-btn');
    if (closeBottom) {
      closeBottom.onclick = () => {
        showReviewImportModal = false;
        render();
      };
    }
    const tplBtn = root.querySelector('#rev-imp-template');
    if (tplBtn) tplBtn.onclick = downloadReviewCsvTemplate;
    const fileIn = root.querySelector('#rev-imp-file');
    if (fileIn) {
      fileIn.onchange = (e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) handleReviewImportFile(file);
      };
    }
    root.querySelectorAll('[data-rev-imp-mode]').forEach((btn) => {
      btn.onclick = () => {
        const mode = btn.getAttribute('data-rev-imp-mode');
        if (mode === 'append' || mode === 'replace') {
          reviewImportMode = mode;
          render();
        }
      };
    });
    const confirmBtn = root.querySelector('#rev-imp-confirm');
    if (confirmBtn) confirmBtn.onclick = confirmImportReviews;
  }

  if (showBulkEditModal) {
    const ov = root.querySelector('#bulk-edit-modal-overlay');
    if (ov) {
      ov.onclick = (e) => {
        if (e.target === ov) {
          showBulkEditModal = false;
          render();
        }
      };
    }
    const closeBtn = root.querySelector('#bulk-modal-close');
    if (closeBtn) {
      closeBtn.onclick = () => {
        showBulkEditModal = false;
        render();
      };
    }
    const cancelBtn = root.querySelector('#bulk-cancel');
    if (cancelBtn) {
      cancelBtn.onclick = () => {
        showBulkEditModal = false;
        render();
      };
    }
    const bulkForm = root.querySelector('#bulk-edit-form');
    if (bulkForm) bulkForm.onsubmit = handleSaveBulkEdit;

    const statusSel = root.querySelector('#be-status-mode');
    if (statusSel) statusSel.onchange = (e) => (bulkStatusMode = e.target.value);

    const minQtyIn = root.querySelector('#be-min-qty');
    if (minQtyIn) minQtyIn.oninput = (e) => (bulkMinQty = e.target.value);
    const maxQtyIn = root.querySelector('#be-max-qty');
    if (maxQtyIn) maxQtyIn.oninput = (e) => (bulkMaxQty = e.target.value);

    const catModeSel = root.querySelector('#be-cat-mode');
    if (catModeSel) {
      catModeSel.onchange = (e) => {
        bulkCategoryMode = e.target.value;
        render();
      };
    }
    root.querySelectorAll('[data-be-cat]').forEach((btn) => {
      btn.onclick = () => {
        const cat = btn.getAttribute('data-be-cat');
        if (!cat) return;
        if (bulkCategories.includes(cat)) {
          bulkCategories = bulkCategories.filter((c) => c !== cat);
        } else {
          bulkCategories = [...bulkCategories, cat];
        }
        render();
      };
    });

    const imgModeSel = root.querySelector('#be-img-mode');
    if (imgModeSel) {
      imgModeSel.onchange = (e) => {
        bulkImageMode = e.target.value;
        render();
      };
    }
    const beOpenPicker = root.querySelector('#be-open-gallery-picker');
    if (beOpenPicker) {
      beOpenPicker.onclick = () => {
        galleryPickerTarget = 'bulk';
        galleryPickerSearch = '';
        galleryPickerSelected = bulkImageUrl ? [normalizeImageUrl(bulkImageUrl)] : [];
        showGalleryPicker = true;
        render();
      };
    }
    const beClearImg = root.querySelector('#be-clear-img');
    if (beClearImg) {
      beClearImg.onclick = () => {
        bulkImageUrl = '';
        render();
      };
    }

    const priceModeSel = root.querySelector('#be-price-mode');
    if (priceModeSel) {
      priceModeSel.onchange = (e) => {
        bulkPriceMode = e.target.value;
        render();
      };
    }
    const priceValIn = root.querySelector('#be-price-val');
    if (priceValIn) priceValIn.oninput = (e) => (bulkPriceVal = e.target.value);

    const origModeSel = root.querySelector('#be-orig-mode');
    if (origModeSel) {
      origModeSel.onchange = (e) => {
        bulkOrigMode = e.target.value;
        render();
      };
    }
    const origValIn = root.querySelector('#be-orig-val');
    if (origValIn) origValIn.oninput = (e) => (bulkOrigVal = e.target.value);

    const stockModeSel = root.querySelector('#be-stock-mode');
    if (stockModeSel) {
      stockModeSel.onchange = (e) => {
        bulkStockMode = e.target.value;
        render();
      };
    }
    const stockValIn = root.querySelector('#be-stock-val');
    if (stockValIn) stockValIn.oninput = (e) => (bulkStockVal = e.target.value);

    const weightValIn = root.querySelector('#be-weight-val');
    if (weightValIn) weightValIn.oninput = (e) => (bulkWeightVal = e.target.value);
  }

  if (showGalleryPicker) {
    const ov = root.querySelector('#gallery-picker-overlay');
    if (ov) {
      ov.onclick = (e) => {
        if (e.target === ov) {
          showGalleryPicker = false;
          render();
        }
      };
    }
    const gpClose = root.querySelector('#gp-close');
    if (gpClose) {
      gpClose.onclick = () => {
        showGalleryPicker = false;
        render();
      };
    }
    const gpCancel = root.querySelector('#gp-cancel');
    if (gpCancel) {
      gpCancel.onclick = () => {
        showGalleryPicker = false;
        render();
      };
    }
    const gpSearch = root.querySelector('#gp-search-in');
    if (gpSearch) {
      gpSearch.oninput = (e) => {
        galleryPickerSearch = e.target.value;
        const pos = e.target.selectionStart;
        render();
        const nextEl = root.querySelector('#gp-search-in');
        if (nextEl) {
          nextEl.focus();
          if (typeof pos === 'number') nextEl.setSelectionRange(pos, pos);
        }
      };
    }
    const gpUpload = root.querySelector('#gp-upload-in');
    if (gpUpload) {
      gpUpload.onchange = (e) => {
        const files = e.target.files;
        handleGalleryUploadFiles(files);
        e.target.value = '';
      };
    }

    root.querySelectorAll('[data-gp-item]').forEach((btn) => {
      btn.onclick = () => {
        const key = btn.getAttribute('data-gp-item');
        if (!key) return;
        if (galleryPickerTarget === 'bulk') {
          galleryPickerSelected = galleryPickerSelected.includes(key) ? [] : [key];
        } else if (galleryPickerSelected.includes(key)) {
          galleryPickerSelected = galleryPickerSelected.filter((k) => k !== key);
        } else {
          const remaining = Math.max(0, 6 - pImages.length);
          if (galleryPickerSelected.length >= remaining) {
            showToast(`Maksimal ${remaining} foto tambahan dapat dipilih (batas 6 foto).`);
            return;
          }
          galleryPickerSelected = [...galleryPickerSelected, key];
        }
        render();
      };
    });

    const gpApply = root.querySelector('#gp-apply');
    if (gpApply) {
      gpApply.onclick = () => {
        const itemsByKey = new Map(getGalleryItems().map((it) => [it.key, it]));
        const resolvedUrls = galleryPickerSelected
          .map((k) => itemsByKey.get(k)?.url || k)
          .filter(Boolean);
        if (resolvedUrls.length === 0) return;

        if (galleryPickerTarget === 'bulk') {
          bulkImageUrl = resolvedUrls[0];
        } else {
          const existingNorm = new Set(pImages.map(normalizeImageUrl));
          const toAdd = resolvedUrls.filter((u) => !existingNorm.has(normalizeImageUrl(u)));
          pImages = [...pImages, ...toAdd].slice(0, 6);
          if (toAdd.length > 0) {
            showToast(`${toAdd.length} foto dari Galeri ditambahkan ke produk.`);
          }
        }
        showGalleryPicker = false;
        galleryPickerSelected = [];
        render();
      };
    }
  }

  setPopupLayerOpen('admin-product', showProductForm, () => {
    showProductForm = false;
    render();
  });
  setPopupLayerOpen('admin-bulk-edit', showBulkEditModal, () => {
    showBulkEditModal = false;
    render();
  });
  setPopupLayerOpen('admin-import', showImportModal, () => {
    showImportModal = false;
    render();
  });
  setPopupLayerOpen('admin-review-import', showReviewImportModal, () => {
    showReviewImportModal = false;
    render();
  });
  setPopupLayerOpen('admin-gallery-picker', showGalleryPicker, () => {
    showGalleryPicker = false;
    render();
  });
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
