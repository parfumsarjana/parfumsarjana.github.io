import { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Copy,
  Edit3,
  LogOut,
  Plus,
  RefreshCw,
  Send,
  ShieldAlert,
  Star,
  Trash2,
  Truck,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  collection,
  deleteDoc,
  doc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import {
  db,
  handleFirestoreError,
  OperationType,
  signInWithGoogle,
  signOutAccount,
} from '../firebase';
import {
  STARTER_PRODUCTS,
  STUDIO_IMAGE_PRESETS,
} from '../seedData';
import {
  ADMIN_EMAIL,
  CATEGORIES,
  formatIdr,
  slugify,
  type Order,
  type OrderStatus,
  type PaymentStatus,
  type Product,
  type ProductVariant,
  type Promo,
  type StoreReview,
  type StoreSettings,
} from '../types';
import { ImageWithFallback } from './ImageWithFallback';

interface AdminDashboardProps {
  user: User | null;
  products: Product[];
  storeSettings: StoreSettings;
  onBackToShop: () => void;
}

type AdminTab = 'products' | 'orders' | 'settings';

const ORDER_STATUS_OPTIONS: { value: OrderStatus; label: string }[] = [
  { value: 'pending_payment', label: 'Menunggu Pembayaran' },
  { value: 'packed', label: 'Dikemas' },
  { value: 'shipped', label: 'Dikirim' },
  { value: 'completed', label: 'Selesai' },
  { value: 'cancelled', label: 'Dibatalkan' },
];

const PAYMENT_STATUS_OPTIONS: { value: PaymentStatus; label: string }[] = [
  { value: 'unpaid', label: 'Belum Dibayar' },
  { value: 'paid', label: 'Lunas' },
  { value: 'cod_pending', label: 'Bayar COD' },
  { value: 'refunded', label: 'Refund' },
];

export function AdminDashboard({
  user,
  products,
  storeSettings,
  onBackToShop,
}: AdminDashboardProps) {
  const [tab, setTab] = useState<AdminTab>('products');
  const [authError, setAuthError] = useState('');
  const [orders, setOrders] = useState<Order[]>([]);
  const [promos, setPromos] = useState<Promo[]>([]);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [toastMsg, setToastMsg] = useState('');
  const [biteshipHealth, setBiteshipHealth] = useState<{
    biteshipEnv: 'test' | 'live' | 'custom' | 'none';
    lastBiteshipError: string | null;
  }>({ biteshipEnv: 'none', lastBiteshipError: null });
  const [biteshipBusyOrder, setBiteshipBusyOrder] = useState<string | null>(
    null,
  );

  // Product Form Modal State
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);
  const [showProductForm, setShowProductForm] = useState(false);
  const [pTitle, setPTitle] = useState('');
  const [pSlug, setPSlug] = useState('');
  const [pCategories, setPCategories] = useState<string[]>([CATEGORIES[1]]);
  const [pDescription, setPDescription] = useState('');
  const [pNotesTop, setPNotesTop] = useState('');
  const [pNotesMiddle, setPNotesMiddle] = useState('');
  const [pNotesBase, setPNotesBase] = useState('');
  const [pImageUrl, setPImageUrl] = useState(STUDIO_IMAGE_PRESETS[0].url);
  const [pFeatured, setPFeatured] = useState(true);
  const [pActive, setPActive] = useState(true);
  const [pBadgeText, setPBadgeText] = useState('Mall | ORI');
  const [pOriginalPrice, setPOriginalPrice] = useState('0');
  const [pPromoLabel, setPPromoLabel] = useState('');
  const [pRating, setPRating] = useState('5.0');
  const [pShippingEstimate, setPShippingEstimate] = useState('1-3 Hari');
  const [pLocationLabel, setPLocationLabel] = useState('Kartasura, Solo');
  const [pVariants, setPVariants] = useState<ProductVariant[]>([
    { id: 'v-30', label: '30 ml Bottle', price: 45000, stock: 25, weightGrams: 160 },
  ]);
  const [savingProduct, setSavingProduct] = useState(false);

  // Order Edit Map
  const [orderEdits, setOrderEdits] = useState<
    Record<
      string,
      {
        status: OrderStatus;
        paymentStatus: PaymentStatus;
        trackingNumber: string;
        adminNote: string;
      }
    >
  >({});

  // Store Settings Form
  const [sStoreName, setSStoreName] = useState(storeSettings.storeName);
  const [sOriginPostal, setSOriginPostal] = useState(
    storeSettings.originPostalCode,
  );
  const [sOriginLabel, setSOriginLabel] = useState(storeSettings.originLabel);
  const [sWhatsapp, setSWhatsapp] = useState(storeSettings.whatsappAdmin);
  const [sQrisLabel, setSQrisLabel] = useState(storeSettings.qrisLabel);
  const [sCodNote, setSCodNote] = useState(storeSettings.codNote);
  const [sBankName, setSBankName] = useState(
    storeSettings.bankAccounts[0]?.bank || 'BCA',
  );
  const [sBankNumber, setSBankNumber] = useState(
    storeSettings.bankAccounts[0]?.accountNumber || '',
  );
  const [sBankHolder, setSBankHolder] = useState(
    storeSettings.bankAccounts[0]?.accountHolder || 'Parfum Sarjana Official',
  );
  const [sAvatarUrl, setSAvatarUrl] = useState(
    storeSettings.storeAvatarUrl || '',
  );
  const [sBadgeLabel, setSBadgeLabel] = useState(
    storeSettings.badgeLabel !== undefined
      ? storeSettings.badgeLabel
      : 'Mall | ORI',
  );
  const [sBadgeColor, setSBadgeColor] = useState(
    storeSettings.badgeColor || '#d0011b',
  );
  const [sReviews, setSReviews] = useState<StoreReview[]>(
    storeSettings.reviews || [],
  );

  // Review Form State
  const [editingReviewId, setEditingReviewId] = useState<string | null>(null);
  const [rName, setRName] = useState('');
  const [rRating, setRRating] = useState('5');
  const [rVariantNote, setRVariantNote] = useState('');
  const [rDateLabel, setRDateLabel] = useState('Hari ini');
  const [rComment, setRComment] = useState('');

  // New Promo Form
  const [newPromoCode, setNewPromoCode] = useState('');
  const [newPromoType, setNewPromoType] = useState<'fixed' | 'percent' | 'shipping'>('shipping');
  const [newPromoValue, setNewPromoValue] = useState('15000');
  const [newPromoMinSpend, setNewPromoMinSpend] = useState('50000');

  const isAdmin =
    Boolean(user?.emailVerified) &&
    user?.email?.toLowerCase() === ADMIN_EMAIL.toLowerCase();

  const notify = (msg: string) => {
    setToastMsg(msg);
    window.setTimeout(() => setToastMsg(''), 2600);
  };

  useEffect(() => {
    setSStoreName(storeSettings.storeName);
    setSOriginPostal(storeSettings.originPostalCode);
    setSOriginLabel(storeSettings.originLabel);
    setSWhatsapp(storeSettings.whatsappAdmin);
    setSQrisLabel(storeSettings.qrisLabel);
    setSCodNote(storeSettings.codNote);
    setSAvatarUrl(storeSettings.storeAvatarUrl || '');
    setSBadgeLabel(
      storeSettings.badgeLabel !== undefined
        ? storeSettings.badgeLabel
        : 'Mall | ORI',
    );
    setSBadgeColor(storeSettings.badgeColor || '#d0011b');
    setSReviews(storeSettings.reviews || []);
    if (storeSettings.bankAccounts[0]) {
      setSBankName(storeSettings.bankAccounts[0].bank);
      setSBankNumber(storeSettings.bankAccounts[0].accountNumber);
      setSBankHolder(storeSettings.bankAccounts[0].accountHolder);
    }
  }, [storeSettings]);

  useEffect(() => {
    if (!isAdmin) return;

    const unsubOrders = onSnapshot(
      query(collection(db, 'orders'), orderBy('createdAt', 'desc')),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Order);
        setOrders(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'orders'),
    );

    const unsubPromos = onSnapshot(
      collection(db, 'promos'),
      (snap) => {
        setPromos(snap.docs.map((d) => d.data() as Promo));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'promos'),
    );

    return () => {
      unsubOrders();
      unsubPromos();
    };
  }, [isAdmin]);

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => {
        setBiteshipHealth({
          biteshipEnv: d.biteshipEnv || 'none',
          lastBiteshipError: d.lastBiteshipError || null,
        });
      })
      .catch(() => {});
  }, [tab]);

  const handleLogin = async () => {
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      setAuthError(
        err instanceof Error ? err.message : 'Login Google gagal.',
      );
    }
  };

  const openAddProduct = () => {
    setEditingProduct(null);
    setPTitle('');
    setPSlug('');
    setPCategories([CATEGORIES[1]]);
    setPDescription('');
    setPNotesTop('');
    setPNotesMiddle('');
    setPNotesBase('');
    setPImageUrl(STUDIO_IMAGE_PRESETS[0].url);
    setPFeatured(true);
    setPActive(true);
    setPBadgeText('Mall | ORI');
    setPOriginalPrice('0');
    setPPromoLabel('');
    setPRating('5.0');
    setPShippingEstimate('1-3 Hari');
    setPLocationLabel('Kartasura, Solo');
    setPVariants([
      { id: 'v-10', label: '10 ml Travel', price: 20000, stock: 30, weightGrams: 80 },
      { id: 'v-30', label: '30 ml Bottle', price: 42000, stock: 25, weightGrams: 160 },
    ]);
    setShowProductForm(true);
  };

  const openEditProduct = (product: Product) => {
    setEditingProduct(product);
    setPTitle(product.title);
    setPSlug(product.slug);
    setPCategories(
      Array.isArray(product.categories) && product.categories.length > 0
        ? product.categories
        : [product.category],
    );
    setPDescription(product.description);
    setPNotesTop(product.notesTop);
    setPNotesMiddle(product.notesMiddle);
    setPNotesBase(product.notesBase);
    setPImageUrl(product.imageUrl);
    setPFeatured(product.featured);
    setPActive(product.active);
    setPBadgeText(
      product.badgeText !== undefined ? product.badgeText : 'Mall | ORI',
    );
    setPOriginalPrice(String(product.originalPrice ?? 0));
    setPPromoLabel(
      product.promoLabel &&
        product.promoLabel.trim().toLowerCase() !== 'garansi harga terbaik'
        ? product.promoLabel
        : '',
    );
    setPRating(String(product.rating ?? 5.0));
    setPShippingEstimate(
      product.shippingEstimate !== undefined
        ? product.shippingEstimate
        : '1-3 Hari',
    );
    setPLocationLabel(
      product.locationLabel !== undefined
        ? product.locationLabel
        : 'Kartasura, Solo',
    );
    setPVariants(
      product.variants.length > 0
        ? product.variants.map((v) => ({ ...v }))
        : [{ id: 'v-1', label: '30 ml', price: 35000, stock: 10, weightGrams: 150 }],
    );
    setShowProductForm(true);
  };

  const handleSeedStarterProducts = async () => {
    try {
      const batch = writeBatch(db);
      for (const item of STARTER_PRODUCTS) {
        const itemCategories =
          Array.isArray(item.categories) && item.categories.length > 0
            ? item.categories
            : [item.category];
        batch.set(doc(db, 'products', item.id), {
          title: item.title,
          slug: item.slug,
          category: itemCategories[0],
          categories: itemCategories,
          description: item.description,
          notesTop: item.notesTop,
          notesMiddle: item.notesMiddle,
          notesBase: item.notesBase,
          imageUrl: item.imageUrl,
          variants: item.variants,
          minPrice: item.minPrice,
          maxPrice: item.maxPrice,
          totalStock: item.totalStock,
          soldCount: item.soldCount,
          featured: item.featured,
          active: item.active,
          badgeText: item.badgeText ?? 'Mall | ORI',
          originalPrice: item.originalPrice ?? 0,
          promoLabel: item.promoLabel ?? '',
          rating: item.rating ?? 5.0,
          shippingEstimate: item.shippingEstimate ?? '1-3 Hari',
          locationLabel: item.locationLabel ?? 'Kartasura, Solo',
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
        badgeLabel:
          storeSettings.badgeLabel !== undefined
            ? storeSettings.badgeLabel
            : 'Mall | ORI',
        badgeColor: storeSettings.badgeColor || '#d0011b',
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
      notify('5 produk awal & pengaturan toko berhasil disimpan ke Firebase.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'products');
    }
  };

  const handleSaveProduct = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = pTitle.trim().slice(0, 120);
    const cleanSlug = slugify(pSlug || title).slice(0, 140);
    if (!title || !cleanSlug || pVariants.length === 0) return;

    const cleanCategories = (
      pCategories.length > 0 ? pCategories : [CATEGORIES[1]]
    )
      .map((c) => c.trim().slice(0, 60))
      .filter(Boolean)
      .slice(0, 10);

    const cleanVariants = pVariants
      .slice(0, 10)
      .map((v, idx) => ({
        id: v.id || `v-${idx + 1}`,
        label: v.label.trim().slice(0, 50) || `Varian ${idx + 1}`,
        price: Math.max(0, Math.round(Number(v.price) || 0)),
        stock: Math.max(0, Math.round(Number(v.stock) || 0)),
        weightGrams: Math.max(10, Math.round(Number(v.weightGrams) || 150)),
      }));

    const prices = cleanVariants.map((v) => v.price);
    const minPrice = Math.min(...prices);
    const maxPrice = Math.max(...prices);
    const totalStock = cleanVariants.reduce((sum, v) => sum + v.stock, 0);
    const docId = editingProduct ? editingProduct.id : cleanSlug;

    setSavingProduct(true);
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
          imageUrl: pImageUrl.trim().slice(0, 500) || STUDIO_IMAGE_PRESETS[0].url,
          variants: cleanVariants,
          minPrice,
          maxPrice,
          totalStock,
          soldCount: editingProduct ? editingProduct.soldCount : 0,
          featured: pFeatured,
          active: pActive,
          badgeText: pBadgeText.trim().slice(0, 30),
          originalPrice: Math.max(0, Math.round(Number(pOriginalPrice) || 0)),
          promoLabel: pPromoLabel.trim().slice(0, 40),
          rating: Math.min(5, Math.max(0, Number(Number(pRating || 5).toFixed(1)))),
          shippingEstimate: pShippingEstimate.trim().slice(0, 30),
          locationLabel: pLocationLabel.trim().slice(0, 40),
          createdAt: editingProduct?.createdAt || serverTimestamp(),
          updatedAt: serverTimestamp(),
        },
        { merge: Boolean(editingProduct) },
      );
      setShowProductForm(false);
      notify(editingProduct ? 'Produk diperbarui.' : 'Produk baru ditambahkan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `products/${docId}`);
    } finally {
      setSavingProduct(false);
    }
  };

  const handleDeleteProduct = async (productId: string) => {
    try {
      await deleteDoc(doc(db, 'products', productId));
      notify('Produk dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `products/${productId}`);
    }
  };

  const handleUpdateOrder = async (order: Order) => {
    const draft = orderEdits[order.orderCode] || {
      status: order.status,
      paymentStatus: order.paymentStatus,
      trackingNumber: order.trackingNumber,
      adminNote: order.adminNote,
    };

    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'orders', order.orderCode), {
        status: draft.status,
        paymentStatus: draft.paymentStatus,
        trackingNumber: draft.trackingNumber.trim().slice(0, 64),
        adminNote: draft.adminNote.trim().slice(0, 300),
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'orderTracking', order.orderCode), {
        status: draft.status,
        paymentStatus: draft.paymentStatus,
        trackingNumber: draft.trackingNumber.trim().slice(0, 64),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      notify(`Pesanan ${order.orderCode} diperbarui.`);
    } catch (err) {
      handleFirestoreError(
        err,
        OperationType.UPDATE,
        `orders/${order.orderCode}`,
      );
    }
  };

  const extractBiteshipId = (adminNote?: string): string => {
    const match = (adminNote || '').match(/Biteship ID:\s*([a-zA-Z0-9_-]+)/i);
    return match ? match[1] : '';
  };

  const handleDispatchBiteship = async (order: Order) => {
    setBiteshipBusyOrder(order.orderCode);
    try {
      const res = await fetch('/api/shipping/orders', {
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
          items: order.items.map((it) => ({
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
        notify(`Gagal ke Biteship: ${data.error || 'Error server'}`);
        return;
      }

      const nextTracking = (data.waybillId || order.trackingNumber || '').slice(
        0,
        64,
      );
      const nextNote = `Biteship ID: ${data.biteshipOrderId}`.slice(0, 300);
      const nextStatus: OrderStatus =
        order.status === 'pending_payment' ? 'packed' : order.status;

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

      setOrderEdits((prev) => ({
        ...prev,
        [order.orderCode]: {
          status: nextStatus,
          paymentStatus: order.paymentStatus,
          trackingNumber: nextTracking,
          adminNote: nextNote,
        },
      }));
      notify(`Order masuk Biteship! ID: ${data.biteshipOrderId}`);
    } catch {
      notify('Gagal menghubungi endpoint Biteship.');
    } finally {
      setBiteshipBusyOrder(null);
    }
  };

  const handleSyncBiteship = async (order: Order, biteshipId: string) => {
    setBiteshipBusyOrder(order.orderCode);
    try {
      const res = await fetch(
        `/api/shipping/orders/${encodeURIComponent(biteshipId)}`,
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(`Gagal cek Biteship: ${data.error || 'Error'}`);
        return;
      }
      const nextTracking = (data.waybillId || order.trackingNumber || '').slice(
        0,
        64,
      );
      let nextStatus = order.status;
      if (data.status === 'delivered') nextStatus = 'completed';
      else if (data.status === 'cancelled') nextStatus = 'cancelled';
      else if (data.waybillId && order.status === 'packed')
        nextStatus = 'shipped';

      if (
        nextTracking !== order.trackingNumber ||
        nextStatus !== order.status
      ) {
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
      }
      notify(
        `Status Biteship: ${data.status || 'aktif'}${data.waybillId ? ` · Resi ${data.waybillId}` : ''}`,
      );
    } catch {
      notify('Gagal sinkronisasi Biteship.');
    } finally {
      setBiteshipBusyOrder(null);
    }
  };

  const handleCancelBiteship = async (order: Order, biteshipId: string) => {
    setBiteshipBusyOrder(order.orderCode);
    try {
      const res = await fetch(
        `/api/shipping/orders/${encodeURIComponent(biteshipId)}/cancel`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            reasonCode: 'change_courier',
            reason: 'Dibatalkan melalui admin toko',
          }),
        },
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        notify(`Gagal batalkan di Biteship: ${data.error || 'Error'}`);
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
      notify(`Order Biteship ${biteshipId} dibatalkan (cancelled).`);
    } catch {
      notify('Gagal membatalkan order Biteship.');
    } finally {
      setBiteshipBusyOrder(null);
    }
  };

  const syncStoreSettingsDoc = async (
    nextPromos: Promo[],
    nextReviews: StoreReview[] = sReviews,
  ) => {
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
      reviewerName: r.reviewerName.trim().slice(0, 60) || 'Pembeli',
      rating: Math.min(5, Math.max(1, Number(r.rating) || 5)),
      comment: r.comment.trim().slice(0, 500),
      variantNote: (r.variantNote || '').trim().slice(0, 80),
      dateLabel: r.dateLabel.trim().slice(0, 40) || 'Hari ini',
    }));

    await setDoc(doc(db, 'storeSettings', 'main'), {
      storeName:
        sStoreName.trim().slice(0, 80) ||
        storeSettings.storeName ||
        'Parfum Sarjana',
      originPostalCode:
        sOriginPostal.replace(/\D/g, '').slice(0, 5) ||
        storeSettings.originPostalCode ||
        '57169',
      originLabel:
        sOriginLabel.trim().slice(0, 140) ||
        storeSettings.originLabel ||
        'Kartasura, Sukoharjo',
      whatsappAdmin:
        sWhatsapp.trim().slice(0, 24) ||
        storeSettings.whatsappAdmin ||
        '6285156860437',
      bankAccounts: [
        {
          bank: sBankName.trim() || 'BCA',
          accountNumber: sBankNumber.trim() || '0154829104',
          accountHolder: sBankHolder.trim() || 'Parfum Sarjana Official',
        },
      ],
      qrisLabel: sQrisLabel.trim().slice(0, 120),
      codNote: sCodNote.trim().slice(0, 300),
      storeAvatarUrl: sAvatarUrl.trim().slice(0, 200000),
      badgeLabel: sBadgeLabel.trim().slice(0, 30),
      badgeColor: sBadgeColor.trim().slice(0, 20) || '#d0011b',
      reviews: cleanReviews,
      publicVouchers: cleanVouchers,
      updatedAt: serverTimestamp(),
    });
  };

  const syncPublicVouchers = async (nextPromos: Promo[]) => {
    await syncStoreSettingsDoc(nextPromos, sReviews);
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await syncStoreSettingsDoc(promos, sReviews);
      notify('Pengaturan toko disimpan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
    }
  };

  const handleAvatarFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const size = 200;
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) return;
        const minDim = Math.min(img.width, img.height);
        const sx = (img.width - minDim) / 2;
        const sy = (img.height - minDim) / 2;
        ctx.drawImage(img, sx, sy, minDim, minDim, 0, 0, size, size);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
        setSAvatarUrl(dataUrl);
        notify('Foto profil siap. Klik Simpan Pengaturan untuk menyimpan.');
      };
      img.src = String(reader.result || '');
    };
    reader.readAsDataURL(file);
  };

  const handleSaveReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rName.trim() || !rComment.trim()) return;
    const entry: StoreReview = {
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
    setSReviews(nextReviews);
    try {
      await syncStoreSettingsDoc(promos, nextReviews);
      setEditingReviewId(null);
      setRName('');
      setRRating('5');
      setRVariantNote('');
      setRDateLabel('Hari ini');
      setRComment('');
      notify(editingReviewId ? 'Ulasan diperbarui.' : 'Ulasan baru ditambahkan.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
    }
  };

  const handleDeleteReview = async (reviewId: string) => {
    const nextReviews = sReviews.filter((r) => r.id !== reviewId);
    setSReviews(nextReviews);
    try {
      await syncStoreSettingsDoc(promos, nextReviews);
      if (editingReviewId === reviewId) {
        setEditingReviewId(null);
        setRName('');
        setRComment('');
      }
      notify('Ulasan dihapus.');
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, 'storeSettings/main');
    }
  };

  const handleCreatePromo = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = newPromoCode.trim().toUpperCase().replace(/[^A-Z0-9_-]/g, '');
    if (code.length < 2) return;
    const valueNum = Math.max(1, Math.round(Number(newPromoValue) || 0));
    const minSpendNum = Math.max(0, Math.round(Number(newPromoMinSpend) || 0));
    try {
      const nextPromo: Promo = {
        code,
        type: newPromoType,
        value: valueNum,
        minSpend: minSpendNum,
        active: true,
      };
      await setDoc(doc(db, 'promos', code), {
        ...nextPromo,
        updatedAt: serverTimestamp(),
      });
      const updatedList = [
        ...promos.filter((p) => p.code !== code),
        nextPromo,
      ];
      await syncPublicVouchers(updatedList);
      setNewPromoCode('');
      notify(`Voucher ${code} dibuat & tersedia untuk pembeli.`);
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `promos/${code}`);
    }
  };

  if (!user) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <h1 className="font-display text-2xl font-semibold text-slate-900">
            Login Admin Toko
          </h1>
          <p className="mt-2.5 text-sm text-slate-600 leading-relaxed">
            Masuk dengan akun Google admin untuk menambah produk, mengubah stok
            varian, serta memproses pesanan masuk.
          </p>
          {authError && (
            <p className="mt-4 text-xs text-red-600 bg-red-50 border border-red-200 rounded-lg p-3">
              {authError}
            </p>
          )}
          <button
            type="button"
            onClick={handleLogin}
            className="mt-6 w-full py-3 px-4 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Masuk dengan Google
          </button>
          <button
            type="button"
            onClick={onBackToShop}
            className="mt-3 w-full py-2.5 px-4 rounded-lg border border-slate-200 text-sm font-medium text-slate-700 hover:border-slate-400 transition-colors cursor-pointer"
          >
            Kembali ke Katalog
          </button>
        </div>
      </div>
    );
  }

  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto px-4 py-16">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
          <ShieldAlert className="w-10 h-10 text-amber-600 mx-auto mb-3" />
          <h1 className="font-display text-xl font-semibold text-slate-900">
            Akses Terbatas
          </h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Akun <strong>{user.email}</strong> tidak terdaftar sebagai admin
            marketplace. Silakan masuk menggunakan akun admin toko.
          </p>
          <button
            type="button"
            onClick={() => signOutAccount()}
            className="mt-6 w-full py-2.5 px-4 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Keluar Akun
          </button>
        </div>
      </div>
    );
  }

  const filteredOrders =
    statusFilter === 'all'
      ? orders
      : orders.filter((o) => o.status === statusFilter);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8">
      <div className="flex flex-wrap items-center justify-between gap-4 pb-6 border-b border-slate-200">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-slate-900">
            Panel Admin Toko
          </h1>
          <p className="text-xs text-slate-500 mt-1">
            Masuk sebagai {user.email}
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBackToShop}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:border-slate-900 cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Lihat Toko</span>
          </button>
          <button
            type="button"
            onClick={() => signOutAccount()}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:border-slate-900 cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Keluar</span>
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="mt-4 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium inline-block">
          {toastMsg}
        </div>
      )}

      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg w-fit mt-6">
        {(
          [
            ['products', `Produk (${products.length})`],
            ['orders', `Pesanan (${orders.length})`],
            ['settings', 'Pengaturan & Promo'],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`px-4 py-2 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              tab === key
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'products' && (
        <div className="mt-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
            <p className="text-sm text-slate-600">
              Kelola katalog parfum, varian ukuran ml, harga, stok, dan berat
              pengiriman.
            </p>
            <div className="flex flex-wrap gap-2.5">
              <button
                type="button"
                onClick={handleSeedStarterProducts}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:border-slate-900 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                <span>Simpan Katalog Awal ke Firebase</span>
              </button>
              <button
                type="button"
                onClick={openAddProduct}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Tambah Produk</span>
              </button>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 uppercase">
                  <th className="py-3 px-4 font-semibold">Produk</th>
                  <th className="py-3 px-4 font-semibold">Kategori</th>
                  <th className="py-3 px-4 font-semibold">Harga</th>
                  <th className="py-3 px-4 font-semibold">Stok Total</th>
                  <th className="py-3 px-4 font-semibold">Status</th>
                  <th className="py-3 px-4 font-semibold text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {products.map((product) => (
                  <tr key={product.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <div className="w-12 aspect-[4/3] rounded-md overflow-hidden border border-slate-200 bg-slate-50 shrink-0">
                          <ImageWithFallback
                            src={product.imageUrl}
                            alt={product.title}
                            className="w-full h-full object-cover"
                          />
                        </div>
                        <div>
                          <p className="font-semibold text-slate-900">
                            {product.title}
                          </p>
                          <p className="text-xs text-slate-500">
                            {product.variants.length} varian · Terjual{' '}
                            <span className="tabular-nums">
                              {product.soldCount}
                            </span>
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4 text-slate-600">
                      {(Array.isArray(product.categories) &&
                      product.categories.length > 0
                        ? product.categories
                        : [product.category]
                      ).join(', ')}
                    </td>
                    <td className="py-3 px-4 tabular-nums font-medium text-slate-900">
                      {product.minPrice === product.maxPrice
                        ? formatIdr(product.minPrice)
                        : `${formatIdr(product.minPrice)} - ${formatIdr(product.maxPrice)}`}
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-700">
                      {product.totalStock}
                    </td>
                    <td className="py-3 px-4 text-xs">
                      <span
                        className={
                          product.active
                            ? 'text-emerald-700 font-semibold'
                            : 'text-slate-400 font-medium'
                        }
                      >
                        {product.active ? 'Aktif' : 'Draft'}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => openEditProduct(product)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-200 text-xs font-medium text-slate-700 hover:border-slate-900 mr-2 cursor-pointer"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteProduct(product.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-md border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Hapus</span>
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'orders' && (
        <div className="mt-6 space-y-4">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <Truck className="w-4 h-4 text-slate-700 mt-0.5 shrink-0" />
              <div className="text-xs">
                <p className="font-semibold text-slate-900">
                  Integrasi Biteship Order API:{' '}
                  {biteshipHealth.biteshipEnv === 'test' ? (
                    <span className="text-amber-700">Mode Testing (Sandbox)</span>
                  ) : biteshipHealth.biteshipEnv === 'live' ? (
                    <span className="text-emerald-700">Mode Live</span>
                  ) : (
                    <span className="text-red-600">API Key Belum Terpasang</span>
                  )}
                </p>
                {biteshipHealth.biteshipEnv === 'live' && (
                  <p className="text-slate-600 mt-0.5">
                    Untuk membuat Test Order Aktivasi (status delivered / cancelled), pastikan secret{' '}
                    <code className="bg-white px-1 py-0.5 rounded border border-slate-200">
                      BITESHIP_API_KEY
                    </code>{' '}
                    diisi key Sandbox (<code className="bg-white px-1 rounded">biteship_test...</code>) terlebih dahulu.
                  </p>
                )}
                {biteshipHealth.lastBiteshipError && (
                  <p className="text-red-600 mt-1">
                    Respons terakhir Biteship: {biteshipHealth.lastBiteshipError}
                  </p>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                statusFilter === 'all'
                  ? 'bg-slate-900 text-white border-slate-900'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              Semua ({orders.length})
            </button>
            {ORDER_STATUS_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setStatusFilter(opt.value)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
                  statusFilter === opt.value
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-700 border-slate-200'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {filteredOrders.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Belum ada pesanan pada filter status ini.
            </div>
          ) : (
            <div className="space-y-4">
              {filteredOrders.map((order) => {
                const draft = orderEdits[order.orderCode] || {
                  status: order.status,
                  paymentStatus: order.paymentStatus,
                  trackingNumber: order.trackingNumber,
                  adminNote: order.adminNote,
                };
                return (
                  <div
                    key={order.orderCode}
                    className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                      <div>
                        <p className="text-sm font-bold text-slate-900 tabular-nums">
                          {order.orderCode}
                        </p>
                        <p className="text-xs text-slate-600 mt-1">
                          {order.customerName} · {order.customerWhatsapp}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {order.address}, {order.areaName} ({order.postalCode})
                        </p>
                      </div>
                      <div className="text-left sm:text-right">
                        <p className="text-base font-bold text-slate-900 tabular-nums">
                          {formatIdr(order.total)}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {order.paymentMethod.toUpperCase()} ·{' '}
                          {order.shippingCourier} ({order.shippingService})
                        </p>
                      </div>
                    </div>

                    <div className="text-xs text-slate-700 space-y-1">
                      {order.items.map((item, idx) => (
                        <p key={`${order.orderCode}-${idx}`}>
                          {item.title} ({item.variantLabel}) x{item.quantity} —{' '}
                          <span className="tabular-nums font-medium">
                            {formatIdr(item.price * item.quantity)}
                          </span>
                        </p>
                      ))}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-3 border-t border-slate-100">
                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Status Pesanan
                        </label>
                        <select
                          value={draft.status}
                          onChange={(e) =>
                            setOrderEdits((prev) => ({
                              ...prev,
                              [order.orderCode]: {
                                ...draft,
                                status: e.target.value as OrderStatus,
                              },
                            }))
                          }
                          className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 bg-white"
                        >
                          {ORDER_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Status Pembayaran
                        </label>
                        <select
                          value={draft.paymentStatus}
                          onChange={(e) =>
                            setOrderEdits((prev) => ({
                              ...prev,
                              [order.orderCode]: {
                                ...draft,
                                paymentStatus: e.target.value as PaymentStatus,
                              },
                            }))
                          }
                          className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 bg-white"
                        >
                          {PAYMENT_STATUS_OPTIONS.map((opt) => (
                            <option key={opt.value} value={opt.value}>
                              {opt.label}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label className="block text-[11px] font-medium text-slate-500 mb-1">
                          Nomor Resi
                        </label>
                        <input
                          type="text"
                          value={draft.trackingNumber}
                          onChange={(e) =>
                            setOrderEdits((prev) => ({
                              ...prev,
                              [order.orderCode]: {
                                ...draft,
                                trackingNumber: e.target.value,
                              },
                            }))
                          }
                          placeholder="Masukkan no. resi"
                          className="w-full px-2.5 py-2 text-xs rounded-lg border border-slate-200 tabular-nums"
                        />
                      </div>

                      <div className="flex items-end">
                        <button
                          type="button"
                          onClick={() => handleUpdateOrder(order)}
                          className="w-full py-2 px-3 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                        >
                          Simpan Update
                        </button>
                      </div>
                    </div>

                    {!order.shippingCourier.toLowerCase().includes('ambil') && (
                      <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
                        {(() => {
                          const bId = extractBiteshipId(order.adminNote);
                          const busy = biteshipBusyOrder === order.orderCode;
                          if (!bId) {
                            return (
                              <>
                                <span className="text-xs text-slate-500">
                                  Belum dikirim ke sistem Biteship
                                </span>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleDispatchBiteship(order)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#00bfa5] text-white text-xs font-semibold hover:bg-[#00a892] disabled:opacity-50 cursor-pointer"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                  <span>
                                    {busy ? 'Mengirim...' : 'Kirim ke Biteship'}
                                  </span>
                                </button>
                              </>
                            );
                          }
                          return (
                            <>
                              <div className="flex items-center gap-2 text-xs">
                                <span className="font-semibold text-slate-800 tabular-nums">
                                  Biteship ID: {bId}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => {
                                    navigator.clipboard?.writeText(bId);
                                    notify('Biteship ID disalin.');
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded border border-slate-200 text-[11px] text-slate-600 hover:border-slate-900 cursor-pointer"
                                >
                                  <Copy className="w-3 h-3" />
                                  <span>Salin</span>
                                </button>
                              </div>
                              <div className="flex flex-wrap gap-2">
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleSyncBiteship(order, bId)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:border-slate-900 disabled:opacity-50 cursor-pointer"
                                >
                                  <RefreshCw className="w-3.5 h-3.5" />
                                  <span>Cek Status Biteship</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => handleCancelBiteship(order, bId)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50 disabled:opacity-50 cursor-pointer"
                                >
                                  <XCircle className="w-3.5 h-3.5" />
                                  <span>Batalkan di Biteship</span>
                                </button>
                              </div>
                            </>
                          );
                        })()}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {tab === 'settings' && (
        <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-8 items-start">
          <form
            onSubmit={handleSaveSettings}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-slate-900">
              Pengaturan Pengiriman & Pembayaran
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Toko
                </label>
                <input
                  type="text"
                  value={sStoreName}
                  onChange={(e) => setSStoreName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kode Pos Asal Pengiriman
                </label>
                <input
                  type="text"
                  maxLength={5}
                  value={sOriginPostal}
                  onChange={(e) =>
                    setSOriginPostal(e.target.value.replace(/\D/g, '').slice(0, 5))
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 tabular-nums"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Lokasi Asal Toko
              </label>
              <input
                type="text"
                value={sOriginLabel}
                onChange={(e) => setSOriginLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Nomor WhatsApp Admin (format 628...)
              </label>
              <input
                type="text"
                value={sWhatsapp}
                onChange={(e) => setSWhatsapp(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 tabular-nums"
              />
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Bank
                </label>
                <input
                  type="text"
                  value={sBankName}
                  onChange={(e) => setSBankName(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  No. Rekening
                </label>
                <input
                  type="text"
                  value={sBankNumber}
                  onChange={(e) => setSBankNumber(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Atas Nama
                </label>
                <input
                  type="text"
                  value={sBankHolder}
                  onChange={(e) => setSBankHolder(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Label QRIS Merchant
              </label>
              <input
                type="text"
                value={sQrisLabel}
                onChange={(e) => setSQrisLabel(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Ketentuan COD
              </label>
              <textarea
                rows={2}
                value={sCodNote}
                onChange={(e) => setSCodNote(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-3">
              <p className="text-xs font-semibold text-slate-900">
                Foto Profil Toko (tampil di Info Produk)
              </p>
              <div className="flex items-center gap-3">
                <div className="w-12 h-12 rounded-full bg-black text-white flex items-center justify-center font-bold text-xs overflow-hidden border border-slate-200 shrink-0">
                  {sAvatarUrl ? (
                    <ImageWithFallback
                      src={sAvatarUrl}
                      alt="Foto Profil Toko"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <span>PS</span>
                  )}
                </div>
                <div className="flex-1 min-w-0 space-y-2">
                  <input
                    type="text"
                    value={sAvatarUrl.startsWith('data:') ? '' : sAvatarUrl}
                    onChange={(e) => setSAvatarUrl(e.target.value)}
                    placeholder="Tempel URL foto atau unggah gambar di bawah"
                    className="w-full px-3 py-1.5 text-xs rounded-lg border border-slate-200"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:border-slate-900 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>Unggah Foto</span>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handleAvatarFileUpload}
                        className="hidden"
                      />
                    </label>
                    {sAvatarUrl && (
                      <button
                        type="button"
                        onClick={() => setSAvatarUrl('')}
                        className="px-2.5 py-1.5 rounded-lg text-xs text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        Hapus Foto
                      </button>
                    )}
                  </div>
                </div>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-slate-900">
                  Label Toko (Pengganti Mall | ORI)
                </p>
                {sBadgeLabel.trim() && (
                  <span
                    style={{ backgroundColor: sBadgeColor || '#d0011b' }}
                    className="inline-flex items-center text-white text-[10px] font-bold px-1.5 py-[1px] rounded-[3px]"
                  >
                    {sBadgeLabel.trim()}
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tulisan Label
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={sBadgeLabel}
                    onChange={(e) => setSBadgeLabel(e.target.value)}
                    placeholder="Mall | ORI (kosongkan untuk sembunyi)"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Warna Label
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={sBadgeColor || '#d0011b'}
                      onChange={(e) => setSBadgeColor(e.target.value)}
                      className="w-10 h-9 rounded border border-slate-200 p-0.5 cursor-pointer bg-white shrink-0"
                    />
                    <input
                      type="text"
                      maxLength={20}
                      value={sBadgeColor}
                      onChange={(e) => setSBadgeColor(e.target.value)}
                      className="flex-1 px-2.5 py-2 text-xs rounded-lg border border-slate-200 tabular-nums"
                    />
                  </div>
                  <div className="flex items-center gap-1.5 mt-1.5">
                    {['#d0011b', '#111827', '#ee4d2d', '#059669', '#b45309'].map(
                      (clr) => (
                        <button
                          key={clr}
                          type="button"
                          onClick={() => setSBadgeColor(clr)}
                          style={{ backgroundColor: clr }}
                          aria-label={`Pilih warna ${clr}`}
                          className="w-5 h-5 rounded-full border border-slate-300 cursor-pointer"
                        />
                      ),
                    )}
                  </div>
                </div>
              </div>
            </div>

            <button
              type="submit"
              className="px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 cursor-pointer"
            >
              Simpan Pengaturan
            </button>
          </form>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <h2 className="text-base font-semibold text-slate-900">
              Kode Voucher / Promo
            </h2>
            <form
              onSubmit={handleCreatePromo}
              className="grid grid-cols-2 sm:grid-cols-4 gap-3 items-end"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Kode
                </label>
                <input
                  type="text"
                  required
                  value={newPromoCode}
                  onChange={(e) => setNewPromoCode(e.target.value.toUpperCase())}
                  placeholder="GRATISONGKIR"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 uppercase"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Tipe Voucher
                </label>
                <select
                  value={newPromoType}
                  onChange={(e) =>
                    setNewPromoType(
                      e.target.value as 'fixed' | 'percent' | 'shipping',
                    )
                  }
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                >
                  <option value="shipping">Gratis Ongkir (Maks. Rp)</option>
                  <option value="fixed">Potongan Produk (Rp)</option>
                  <option value="percent">Diskon Produk (%)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  {newPromoType === 'shipping'
                    ? 'Maks. Potongan (Rp)'
                    : newPromoType === 'percent'
                      ? 'Diskon (%)'
                      : 'Potongan (Rp)'}
                </label>
                <input
                  type="number"
                  min={1}
                  value={newPromoValue}
                  onChange={(e) => setNewPromoValue(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 tabular-nums"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Min. Belanja (Rp)
                </label>
                <input
                  type="number"
                  min={0}
                  value={newPromoMinSpend}
                  onChange={(e) => setNewPromoMinSpend(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 tabular-nums"
                />
              </div>
              <div className="col-span-2 sm:col-span-4">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  Tambah Voucher
                </button>
              </div>
            </form>

            <div className="divide-y divide-slate-100">
              {promos.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  Belum ada kode voucher aktif.
                </p>
              ) : (
                promos.map((promo) => (
                  <div
                    key={promo.code}
                    className="py-3 flex items-center justify-between gap-3 text-sm"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {promo.code}
                      </p>
                      <p className="text-xs text-slate-500 tabular-nums">
                        {promo.type === 'shipping'
                          ? `Gratis Ongkir maks. ${formatIdr(promo.value)}`
                          : promo.type === 'percent'
                            ? `Diskon Produk ${promo.value}%`
                            : `Potongan Produk ${formatIdr(promo.value)}`}{' '}
                        · Min. {formatIdr(promo.minSpend)}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        await deleteDoc(doc(db, 'promos', promo.code));
                        await syncPublicVouchers(
                          promos.filter((p) => p.code !== promo.code),
                        );
                        notify(`Voucher ${promo.code} dihapus.`);
                      }}
                      className="text-xs text-red-600 hover:underline cursor-pointer"
                    >
                      Hapus
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  Kelola Penilaian &amp; Ulasan Toko
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Tampil saat pembeli menekan Penilaian Toko di halaman Info Produk.
                </p>
              </div>
              <span className="text-xs font-medium text-slate-500 tabular-nums">
                {sReviews.length} ulasan
              </span>
            </div>

            <form
              onSubmit={handleSaveReview}
              className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-xl bg-slate-50 border border-slate-200"
            >
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Pembeli
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={rName}
                  onChange={(e) => setRName(e.target.value)}
                  placeholder="Contoh: Nadia Pratama"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                />
              </div>
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rating (1-5)
                  </label>
                  <select
                    value={rRating}
                    onChange={(e) => setRRating(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                  >
                    {[5, 4, 3, 2, 1].map((n) => (
                      <option key={n} value={String(n)}>
                        {n} Bintang
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Tanggal / Label
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={rDateLabel}
                    onChange={(e) => setRDateLabel(e.target.value)}
                    placeholder="Hari ini"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                  />
                </div>
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Produk / Varian Dibeli (opsional)
                </label>
                <input
                  type="text"
                  maxLength={80}
                  value={rVariantNote}
                  onChange={(e) => setRVariantNote(e.target.value)}
                  placeholder="Contoh: Vanilla Sky 30 ml"
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Isi Ulasan
                </label>
                <textarea
                  rows={2}
                  required
                  maxLength={500}
                  value={rComment}
                  onChange={(e) => setRComment(e.target.value)}
                  placeholder="Tulis ulasan pelanggan..."
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 bg-white"
                />
              </div>
              <div className="sm:col-span-2 flex flex-wrap items-center gap-2">
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 cursor-pointer"
                >
                  {editingReviewId ? 'Simpan Perubahan Ulasan' : 'Tambah Ulasan'}
                </button>
                {editingReviewId && (
                  <button
                    type="button"
                    onClick={() => {
                      setEditingReviewId(null);
                      setRName('');
                      setRRating('5');
                      setRVariantNote('');
                      setRDateLabel('Hari ini');
                      setRComment('');
                    }}
                    className="px-3 py-2 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 bg-white hover:border-slate-400 cursor-pointer"
                  >
                    Batal Edit
                  </button>
                )}
              </div>
            </form>

            <div className="divide-y divide-slate-100">
              {sReviews.length === 0 ? (
                <p className="text-xs text-slate-500 py-4">
                  Belum ada ulasan toko. Tambahkan ulasan pertama di atas.
                </p>
              ) : (
                sReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-slate-900">
                          {rev.reviewerName}
                        </span>
                        <span className="inline-flex items-center gap-0.5 text-amber-500 text-xs font-semibold">
                          <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                          {rev.rating}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {rev.dateLabel}
                        </span>
                      </div>
                      {rev.variantNote && (
                        <p className="text-[11px] text-slate-500">
                          Varian: {rev.variantNote}
                        </p>
                      )}
                      <p className="text-xs text-slate-700 leading-relaxed">
                        {rev.comment}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingReviewId(rev.id);
                          setRName(rev.reviewerName);
                          setRRating(String(rev.rating));
                          setRVariantNote(rev.variantNote || '');
                          setRDateLabel(rev.dateLabel || 'Hari ini');
                          setRComment(rev.comment);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:border-slate-900 cursor-pointer"
                      >
                        <Edit3 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteReview(rev.id)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-red-200 text-xs font-medium text-red-600 hover:bg-red-50 cursor-pointer"
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>Hapus</span>
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {showProductForm && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4"
          role="dialog"
          aria-modal="true"
          onClick={() => setShowProductForm(false)}
        >
          <form
            onSubmit={handleSaveProduct}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
          >
            <h2 className="font-display text-xl font-semibold text-slate-900">
              {editingProduct ? 'Edit Produk' : 'Tambah Produk Baru'}
            </h2>

            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Nama Produk
                </label>
                <input
                  type="text"
                  required
                  value={pTitle}
                  onChange={(e) => {
                    setPTitle(e.target.value);
                    if (!editingProduct) setPSlug(slugify(e.target.value));
                  }}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Kategori Produk (bisa pilih lebih dari satu)
                </label>
                <div className="flex flex-wrap gap-2">
                  {CATEGORIES.filter((c) => c !== 'Semua').map((cat) => {
                    const selected = pCategories.includes(cat);
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => {
                          setPCategories((prev) => {
                            if (prev.includes(cat)) {
                              if (prev.length <= 1) return prev;
                              return prev.filter((item) => item !== cat);
                            }
                            return [...prev, cat];
                          });
                        }}
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                          selected
                            ? 'bg-slate-900 text-white border-slate-900'
                            : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                        }`}
                      >
                        {selected ? `✓ ${cat}` : cat}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                URL Gambar Produk (atau pilih preset studio)
              </label>
              <input
                type="text"
                required
                value={pImageUrl}
                onChange={(e) => setPImageUrl(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
              <div className="flex flex-wrap gap-1.5 mt-2">
                {STUDIO_IMAGE_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    onClick={() => setPImageUrl(preset.url)}
                    className={`px-2.5 py-1 rounded text-[11px] font-medium border cursor-pointer ${
                      pImageUrl === preset.url
                        ? 'border-slate-900 bg-slate-900 text-white'
                        : 'border-slate-200 text-slate-600'
                    }`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Deskripsi
              </label>
              <textarea
                rows={3}
                value={pDescription}
                onChange={(e) => setPDescription(e.target.value)}
                className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Top Notes
                </label>
                <input
                  type="text"
                  value={pNotesTop}
                  onChange={(e) => setPNotesTop(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Middle Notes
                </label>
                <input
                  type="text"
                  value={pNotesMiddle}
                  onChange={(e) => setPNotesMiddle(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Base Notes
                </label>
                <input
                  type="text"
                  value={pNotesBase}
                  onChange={(e) => setPNotesBase(e.target.value)}
                  className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                />
              </div>
            </div>

            <div className="pt-3 border-t border-slate-200 space-y-3">
              <p className="text-xs font-semibold text-slate-800">
                Tampilan Kartu Marketplace
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Badge Kartu (mis. Mall | ORI)
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={pBadgeText}
                    onChange={(e) => setPBadgeText(e.target.value)}
                    placeholder="Kosongkan untuk sembunyikan"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Label Promo Oranye
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={pPromoLabel}
                    onChange={(e) => setPPromoLabel(e.target.value)}
                    placeholder="Opsional (mis. Promo Terbatas)"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Harga Coret Sebelum Diskon (Rp)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={pOriginalPrice}
                    onChange={(e) => setPOriginalPrice(e.target.value)}
                    placeholder="0"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 tabular-nums"
                  />
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Rating (0 - 5.0)
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={5}
                    step="0.1"
                    value={pRating}
                    onChange={(e) => setPRating(e.target.value)}
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200 tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Estimasi Kirim
                  </label>
                  <input
                    type="text"
                    maxLength={30}
                    value={pShippingEstimate}
                    onChange={(e) => setPShippingEstimate(e.target.value)}
                    placeholder="1-3 Hari"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">
                    Lokasi Pengiriman
                  </label>
                  <input
                    type="text"
                    maxLength={40}
                    value={pLocationLabel}
                    onChange={(e) => setPLocationLabel(e.target.value)}
                    placeholder="Kartasura, Solo"
                    className="w-full px-3 py-2 text-sm rounded-lg border border-slate-200"
                  />
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-200">
              <div className="flex items-center justify-between mb-2">
                <p className="text-xs font-semibold text-slate-800">
                  Varian Produk (Ukuran, Harga, Stok, Berat gram)
                </p>
                <button
                  type="button"
                  onClick={() =>
                    setPVariants((prev) => [
                      ...prev,
                      {
                        id: `v-${Date.now()}`,
                        label: '50 ml',
                        price: 65000,
                        stock: 20,
                        weightGrams: 220,
                      },
                    ])
                  }
                  className="text-xs font-semibold text-slate-900 hover:underline cursor-pointer"
                >
                  + Tambah Varian
                </button>
              </div>
              <div className="space-y-2">
                {pVariants.map((variant, idx) => (
                  <div
                    key={variant.id}
                    className="grid grid-cols-12 gap-2 items-center"
                  >
                    <input
                      type="text"
                      value={variant.label}
                      onChange={(e) => {
                        const val = e.target.value;
                        setPVariants((prev) =>
                          prev.map((v, i) =>
                            i === idx ? { ...v, label: val } : v,
                          ),
                        );
                      }}
                      placeholder="30 ml"
                      className="col-span-4 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200"
                    />
                    <input
                      type="number"
                      min={0}
                      value={variant.price}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPVariants((prev) =>
                          prev.map((v, i) =>
                            i === idx ? { ...v, price: val } : v,
                          ),
                        );
                      }}
                      placeholder="Harga"
                      className="col-span-3 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 tabular-nums"
                    />
                    <input
                      type="number"
                      min={0}
                      value={variant.stock}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPVariants((prev) =>
                          prev.map((v, i) =>
                            i === idx ? { ...v, stock: val } : v,
                          ),
                        );
                      }}
                      placeholder="Stok"
                      className="col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 tabular-nums"
                    />
                    <input
                      type="number"
                      min={10}
                      value={variant.weightGrams}
                      onChange={(e) => {
                        const val = Number(e.target.value);
                        setPVariants((prev) =>
                          prev.map((v, i) =>
                            i === idx ? { ...v, weightGrams: val } : v,
                          ),
                        );
                      }}
                      placeholder="Gram"
                      className="col-span-2 px-2.5 py-1.5 text-xs rounded-lg border border-slate-200 tabular-nums"
                    />
                    <button
                      type="button"
                      disabled={pVariants.length <= 1}
                      onClick={() =>
                        setPVariants((prev) => prev.filter((_, i) => i !== idx))
                      }
                      className="col-span-1 text-slate-400 hover:text-red-600 disabled:opacity-30 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4 mx-auto" />
                    </button>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex items-center gap-6 pt-2">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pFeatured}
                  onChange={(e) => setPFeatured(e.target.checked)}
                  className="accent-slate-900"
                />
                <span>Tampilkan sebagai Unggulan</span>
              </label>
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={pActive}
                  onChange={(e) => setPActive(e.target.checked)}
                  className="accent-slate-900"
                />
                <span>Produk Aktif di Katalog</span>
              </label>
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShowProductForm(false)}
                className="px-4 py-2 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingProduct}
                className="px-5 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
              >
                {savingProduct ? 'Menyimpan...' : 'Simpan Produk'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
