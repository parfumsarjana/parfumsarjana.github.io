import crypto from 'crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = '0.0.0.0';

app.use(express.json({ limit: '1mb' }));

interface AreaOption {
  id: string;
  name: string;
  postal_code: number;
  province: string;
  city: string;
  district: string;
}

const FALLBACK_AREAS: AreaOption[] = [
  {
    id: 'IDNP10IDNC378IDND4518',
    name: 'Kartasura, Sukoharjo, Jawa Tengah. 57169',
    postal_code: 57169,
    province: 'Jawa Tengah',
    city: 'Sukoharjo',
    district: 'Kartasura',
  },
  {
    id: 'IDNP10IDNC380IDND4540',
    name: 'Jebres, Surakarta (Solo), Jawa Tengah. 57126',
    postal_code: 57126,
    province: 'Jawa Tengah',
    city: 'Surakarta (Solo)',
    district: 'Jebres',
  },
  {
    id: 'IDNP10IDNC380IDND4539',
    name: 'Laweyan, Surakarta (Solo), Jawa Tengah. 57141',
    postal_code: 57141,
    province: 'Jawa Tengah',
    city: 'Surakarta (Solo)',
    district: 'Laweyan',
  },
  {
    id: 'IDNP10IDNC380IDND4538',
    name: 'Banjarsari, Surakarta (Solo), Jawa Tengah. 57131',
    postal_code: 57131,
    province: 'Jawa Tengah',
    city: 'Surakarta (Solo)',
    district: 'Banjarsari',
  },
  {
    id: 'IDNP34IDNC419IDND5010',
    name: 'Depok, Sleman, DI Yogyakarta. 55281',
    postal_code: 55281,
    province: 'DI Yogyakarta',
    city: 'Sleman',
    district: 'Depok',
  },
  {
    id: 'IDNP10IDNC373IDND4450',
    name: 'Tembalang, Semarang, Jawa Tengah. 50275',
    postal_code: 50275,
    province: 'Jawa Tengah',
    city: 'Semarang',
    district: 'Tembalang',
  },
  {
    id: 'IDNP6IDNC151IDND1821',
    name: 'Kebayoran Baru, Jakarta Selatan, DKI Jakarta. 12110',
    postal_code: 12110,
    province: 'DKI Jakarta',
    city: 'Jakarta Selatan',
    district: 'Kebayoran Baru',
  },
  {
    id: 'IDNP6IDNC152IDND1831',
    name: 'Beji, Depok, Jawa Barat. 16424',
    postal_code: 16424,
    province: 'Jawa Barat',
    city: 'Depok',
    district: 'Beji',
  },
  {
    id: 'IDNP9IDNC23IDND291',
    name: 'Coblong, Bandung, Jawa Barat. 40132',
    postal_code: 40132,
    province: 'Jawa Barat',
    city: 'Bandung',
    district: 'Coblong',
  },
  {
    id: 'IDNP11IDNC444IDND5280',
    name: 'Gubeng, Surabaya, Jawa Timur. 60281',
    postal_code: 60281,
    province: 'Jawa Timur',
    city: 'Surabaya',
    district: 'Gubeng',
  },
  {
    id: 'IDNP11IDNC256IDND3110',
    name: 'Lowokwaru, Malang, Jawa Timur. 65141',
    postal_code: 65141,
    province: 'Jawa Timur',
    city: 'Malang',
    district: 'Lowokwaru',
  },
  {
    id: 'IDNP1IDNC278IDND3390',
    name: 'Medan Baru, Medan, Sumatera Utara. 20153',
    postal_code: 20153,
    province: 'Sumatera Utara',
    city: 'Medan',
    district: 'Medan Baru',
  },
  {
    id: 'IDNP27IDNC254IDND3080',
    name: 'Tamalanrea, Makassar, Sulawesi Selatan. 90245',
    postal_code: 90245,
    province: 'Sulawesi Selatan',
    city: 'Makassar',
    district: 'Tamalanrea',
  },
];

interface CourierRate {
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

const PICKUP_RATES: CourierRate[] = [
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

let lastBiteshipError = '';

function getBiteshipConfig() {
  const cleaned = (process.env.BITESHIP_API_KEY || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  const rawToken = cleaned.replace(/^bearer\s+/i, '').trim();
  const authHeader = rawToken ? `Bearer ${rawToken}` : '';
  const envMode: 'test' | 'live' | 'custom' | 'none' = !rawToken
    ? 'none'
    : rawToken.startsWith('biteship_test.')
      ? 'test'
      : rawToken.startsWith('biteship_live.')
        ? 'live'
        : 'custom';
  return { rawKey: rawToken, authHeader, envMode };
}

async function fetchBiteship(
  url: string,
  options: RequestInit,
  biteship: ReturnType<typeof getBiteshipConfig>,
) {
  const firstRes = await fetch(url, {
    ...options,
    headers: {
      ...(options.headers || {}),
      Authorization: biteship.authHeader,
      'Content-Type': 'application/json',
    },
  });
  if (firstRes.status === 401 && biteship.rawKey) {
    return fetch(url, {
      ...options,
      headers: {
        ...(options.headers || {}),
        Authorization: biteship.rawKey,
        'Content-Type': 'application/json',
      },
    });
  }
  return firstRes;
}

function cleanEnvValue(val: string | undefined): string {
  return (val || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function getDokuConfig() {
  const clientId = cleanEnvValue(process.env.DOKU_CLIENT_ID).replace(
    /^client[\s_-]*id\s*[:=]\s*/i,
    '',
  ).trim();
  const secretKey = cleanEnvValue(process.env.DOKU_SECRET_KEY);
  const explicitEnv = cleanEnvValue(process.env.DOKU_ENV).toLowerCase();
  const dokuEnv: 'sandbox' | 'production' = explicitEnv === 'production' ? 'production' : 'sandbox';
  const baseUrl = dokuEnv === 'production' ? 'https://api.doku.com' : 'https://api-sandbox.doku.com';
  const requestTarget = '/checkout/v1/payment';
  const apiUrl = `${baseUrl}${requestTarget}`;
  const dokuScriptUrl =
    dokuEnv === 'production'
      ? 'https://jokul.doku.com/jokul-checkout-js/v1/jokul-checkout-1.0.0.js'
      : 'https://sandbox.doku.com/jokul-checkout-js/v1/jokul-checkout-1.0.0.js';
  return {
    configured: Boolean(clientId && secretKey),
    clientId,
    secretKey,
    dokuEnv,
    requestTarget,
    apiUrl,
    dokuScriptUrl,
  };
}

function getMidtransConfig() {
  const serverKey = cleanEnvValue(
    process.env.MIDTRANS_SERVER_KEY || process.env.PAYMENT_GATEWAY_SERVER_KEY,
  );
  const clientKey = cleanEnvValue(
    process.env.MIDTRANS_CLIENT_KEY || process.env.PAYMENT_GATEWAY_CLIENT_KEY,
  );
  const explicitEnv = cleanEnvValue(process.env.MIDTRANS_ENV).toLowerCase();
  const midtransEnv: 'sandbox' | 'production' =
    explicitEnv === 'production' || explicitEnv === 'sandbox'
      ? explicitEnv
      : serverKey.startsWith('SB-')
        ? 'sandbox'
        : serverKey
          ? 'production'
          : 'sandbox';
  const apiUrl =
    midtransEnv === 'production'
      ? 'https://app.midtrans.com/snap/v1/transactions'
      : 'https://app.sandbox.midtrans.com/snap/v1/transactions';
  const snapScriptUrl =
    midtransEnv === 'production'
      ? 'https://app.midtrans.com/snap/snap.js'
      : 'https://app.sandbox.midtrans.com/snap/snap.js';
  return { serverKey, clientKey, midtransEnv, apiUrl, snapScriptUrl };
}

function resolvePaymentProvider(
  doku: ReturnType<typeof getDokuConfig>,
  midtrans: ReturnType<typeof getMidtransConfig>,
): 'doku' | 'midtrans' {
  const explicit = cleanEnvValue(process.env.PAYMENT_GATEWAY_PROVIDER).toLowerCase();
  if (explicit === 'midtrans') return 'midtrans';
  if (doku.configured) return 'doku';
  if (explicit === 'doku') return 'doku';
  if (midtrans.serverKey) return 'midtrans';
  return 'doku';
}

function computeEstimatorZoneMultiplier(postalCode: string): { label: string; factor: number; extraDay: number } {
  if (/^57/.test(postalCode)) {
    return { label: 'Solo Raya', factor: 1, extraDay: 0 };
  }
  if (/^(5|6|4|1)/.test(postalCode)) {
    return { label: 'Pulau Jawa', factor: 1.6, extraDay: 1 };
  }
  return { label: 'Luar Pulau Jawa', factor: 3.1, extraDay: 3 };
}

app.get('/api/health', (_req: Request, res: Response) => {
  const biteship = getBiteshipConfig();
  const doku = getDokuConfig();
  const midtrans = getMidtransConfig();
  const paymentProvider = resolvePaymentProvider(doku, midtrans);
  const paymentGatewayConfigured =
    paymentProvider === 'doku' ? doku.configured : Boolean(midtrans.serverKey);

  res.json({
    ok: true,
    shippingMode: biteship.authHeader ? 'biteship' : 'estimator',
    biteshipEnv: biteship.envMode,
    lastBiteshipError: lastBiteshipError || null,
    paymentGatewayConfigured,
    paymentProvider,
    dokuConfigured: doku.configured,
    dokuEnv: doku.dokuEnv,
    dokuScriptUrl: doku.dokuScriptUrl,
    midtransEnv: midtrans.midtransEnv,
    midtransClientKey: midtrans.clientKey,
    snapScriptUrl: midtrans.snapScriptUrl,
  });
});

app.get('/api/shipping/areas', async (req: Request, res: Response) => {
  const rawQuery = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const biteship = getBiteshipConfig();
  if (rawQuery.length < 2 || rawQuery.length > 80) {
    return res.json({ mode: biteship.authHeader ? 'biteship' : 'estimator', areas: [] });
  }

  if (biteship.authHeader) {
    try {
      const url = `https://api.biteship.com/v1/maps/areas?countries=ID&input=${encodeURIComponent(rawQuery)}&type=single`;
      const upstream = await fetchBiteship(url, { method: 'GET' }, biteship);
      if (upstream.ok) {
        lastBiteshipError = '';
        const data = (await upstream.json()) as {
          areas?: Array<{
            id: string;
            name: string;
            postal_code: number;
            administrative_division_level_1_name?: string;
            administrative_division_level_2_name?: string;
            administrative_division_level_3_name?: string;
          }>;
        };
        const areas: AreaOption[] = (data.areas || []).slice(0, 10).map((a) => ({
          id: String(a.id),
          name: String(a.name),
          postal_code: Number(a.postal_code) || 0,
          province: String(a.administrative_division_level_1_name || ''),
          city: String(a.administrative_division_level_2_name || ''),
          district: String(a.administrative_division_level_3_name || ''),
        }));
        return res.json({ mode: 'biteship', areas });
      }
      const errText = await upstream.text().catch(() => '');
      lastBiteshipError = `Areas HTTP ${upstream.status}: ${errText.slice(0, 200)}`;
      console.warn(`Biteship areas HTTP ${upstream.status}:`, errText.slice(0, 240));
    } catch (err) {
      lastBiteshipError = err instanceof Error ? err.message : 'Network error';
      console.warn('Biteship area lookup error, falling back to estimator:', err);
    }
  }

  const lower = rawQuery.toLowerCase();
  const matched = FALLBACK_AREAS.filter(
    (a) =>
      a.name.toLowerCase().includes(lower) ||
      String(a.postal_code).includes(lower) ||
      a.city.toLowerCase().includes(lower) ||
      a.district.toLowerCase().includes(lower),
  );
  return res.json({
    mode: 'estimator',
    areas: matched.length > 0 ? matched : FALLBACK_AREAS.slice(0, 6),
  });
});

app.post('/api/shipping/rates', async (req: Request, res: Response) => {
  const body = (req.body || {}) as {
    originPostalCode?: string | number;
    destinationPostalCode?: string | number;
    destinationAreaId?: string;
    weightGrams?: number;
    subtotal?: number;
  };

  const originPostal = String(body.originPostalCode || '57169').replace(/\D/g, '').slice(0, 5) || '57169';
  const destPostal = String(body.destinationPostalCode || '').replace(/\D/g, '').slice(0, 5);
  const weightGrams = Math.max(100, Math.min(50000, Math.round(Number(body.weightGrams) || 250)));
  const subtotal = Math.max(0, Math.min(100000000, Math.round(Number(body.subtotal) || 0)));
  const biteship = getBiteshipConfig();

  if (!/^\d{5}$/.test(destPostal)) {
    return res.json({
      mode: biteship.authHeader ? 'biteship' : 'estimator',
      rates: PICKUP_RATES,
    });
  }

  if (biteship.authHeader) {
    try {
      const payload: Record<string, unknown> = {
        origin_postal_code: Number(originPostal),
        destination_postal_code: Number(destPostal),
        couriers: 'jne,jnt,sicepat,anteraja,pos',
        items: [
          {
            name: 'Parfum Sarjana',
            description: 'Fragrance Order',
            value: subtotal || 50000,
            weight: weightGrams,
            quantity: 1,
          },
        ],
      };
      if (typeof body.destinationAreaId === 'string' && /^[a-zA-Z0-9_-]{4,80}$/.test(body.destinationAreaId)) {
        payload.destination_area_id = body.destinationAreaId;
      }

      const upstream = await fetchBiteship(
        'https://api.biteship.com/v1/rates/couriers',
        {
          method: 'POST',
          body: JSON.stringify(payload),
        },
        biteship,
      );

      if (upstream.ok) {
        lastBiteshipError = '';
        const data = (await upstream.json()) as {
          pricing?: Array<{
            courier_code?: string;
            courier_name?: string;
            courier_service_code?: string;
            courier_service_name?: string;
            description?: string;
            duration?: string;
            price?: number;
          }>;
        };
        const courierRates: CourierRate[] = (data.pricing || [])
          .map((p, idx) => ({
            id: `${p.courier_code || 'courier'}_${p.courier_service_code || idx}_${idx}`,
            courierCode: String(p.courier_code || 'courier'),
            courierName: String(p.courier_name || 'Ekspedisi'),
            serviceCode: String(p.courier_service_code || 'reg'),
            serviceName: String(p.courier_service_name || 'Reguler'),
            description: String(p.description || 'Pengiriman standar'),
            duration: String(p.duration || '2-4 hari'),
            price: Math.max(0, Math.round(Number(p.price) || 0)),
            type: 'courier' as const,
          }))
          .sort((a, b) => a.price - b.price);

        return res.json({
          mode: 'biteship',
          rates: [...courierRates, ...PICKUP_RATES],
        });
      }
      const errText = await upstream.text().catch(() => '');
      lastBiteshipError = `Rates HTTP ${upstream.status}: ${errText.slice(0, 200)}`;
      console.warn(`Biteship rates HTTP ${upstream.status}:`, errText.slice(0, 240));
    } catch (err) {
      lastBiteshipError = err instanceof Error ? err.message : 'Network error';
      console.warn('Biteship rates lookup error, falling back to estimator:', err);
    }
  }

  const kg = Math.max(1, Math.ceil(weightGrams / 1000));
  const zone = computeEstimatorZoneMultiplier(destPostal);
  const estimatedCouriers: CourierRate[] = [
    {
      id: 'anteraja_reg',
      courierCode: 'anteraja',
      courierName: 'AnterAja',
      serviceCode: 'reg',
      serviceName: 'Reguler',
      description: `Estimasi tarif ${zone.label} (${kg} kg)`,
      duration: `${2 + zone.extraDay}-${4 + zone.extraDay} hari`,
      price: Math.round(8000 * zone.factor * kg),
      type: 'courier',
    },
    {
      id: 'sicepat_reg',
      courierCode: 'sicepat',
      courierName: 'SiCepat',
      serviceCode: 'reg',
      serviceName: 'REG (Cepat & Hemat)',
      description: `Estimasi tarif ${zone.label} (${kg} kg)`,
      duration: `${1 + zone.extraDay}-${2 + zone.extraDay} hari`,
      price: Math.round(8500 * zone.factor * kg),
      type: 'courier',
    },
    {
      id: 'jne_reg',
      courierCode: 'jne',
      courierName: 'JNE',
      serviceCode: 'reg',
      serviceName: 'REG (Reguler)',
      description: `Estimasi tarif ${zone.label} (${kg} kg)`,
      duration: `${1 + zone.extraDay}-${3 + zone.extraDay} hari`,
      price: Math.round(9000 * zone.factor * kg),
      type: 'courier',
    },
    {
      id: 'jnt_ez',
      courierCode: 'jnt',
      courierName: 'J&T Express',
      serviceCode: 'ez',
      serviceName: 'EZ (Reguler)',
      description: `Estimasi tarif ${zone.label} (${kg} kg)`,
      duration: `${1 + zone.extraDay}-${3 + zone.extraDay} hari`,
      price: Math.round(9500 * zone.factor * kg),
      type: 'courier',
    },
  ];

  return res.json({
    mode: 'estimator',
    rates: [...estimatedCouriers, ...PICKUP_RATES],
  });
});

function mapCourierCompany(rawCourier: string): string {
  const lower = rawCourier.trim().toLowerCase();
  if (lower.includes('j&t') || lower.includes('jnt')) return 'jnt';
  if (lower.includes('sicepat')) return 'sicepat';
  if (lower.includes('anteraja')) return 'anteraja';
  if (lower.includes('pos')) return 'pos';
  if (lower.includes('jne')) return 'jne';
  return lower.replace(/[^a-z0-9]/g, '') || 'jne';
}

function mapCourierType(rawService: string, explicitCode?: string): string {
  if (explicitCode && /^[a-z0-9_-]{2,24}$/i.test(explicitCode)) {
    return explicitCode.toLowerCase();
  }
  const lower = rawService.trim().toLowerCase();
  if (lower.includes('ez')) return 'ez';
  if (lower.includes('yes')) return 'yes';
  if (lower.includes('oke')) return 'oke';
  if (lower.includes('sameday') || lower.includes('same day')) return 'same_day';
  if (lower.includes('instant')) return 'instant';
  if (lower.includes('best')) return 'best';
  return 'reg';
}

app.post('/api/shipping/orders', async (req: Request, res: Response) => {
  const biteship = getBiteshipConfig();
  if (!biteship.authHeader) {
    return res.status(400).json({
      ok: false,
      error: 'BITESHIP_API_KEY belum terpasang di server environment.',
    });
  }

  const body = (req.body || {}) as {
    orderCode?: string;
    originContactName?: string;
    originContactPhone?: string;
    originAddress?: string;
    originPostalCode?: string | number;
    destinationContactName?: string;
    destinationContactPhone?: string;
    destinationAddress?: string;
    destinationPostalCode?: string | number;
    destinationNote?: string;
    courierCompany?: string;
    courierType?: string;
    courierName?: string;
    serviceName?: string;
    codAmount?: number;
    items?: Array<{
      name?: string;
      title?: string;
      description?: string;
      variantLabel?: string;
      value?: number;
      price?: number;
      quantity?: number;
      weight?: number;
      weightGrams?: number;
    }>;
  };

  const originPostal = Number(String(body.originPostalCode || '57169').replace(/\D/g, '').slice(0, 5)) || 57169;
  const destPostal = Number(String(body.destinationPostalCode || '').replace(/\D/g, '').slice(0, 5));
  if (!destPostal || String(destPostal).length !== 5) {
    return res.status(400).json({
      ok: false,
      error: 'Kode pos tujuan (5 digit) wajib diisi untuk membuat order Biteship.',
    });
  }

  const courierCompany = body.courierCompany
    ? mapCourierCompany(body.courierCompany)
    : mapCourierCompany(body.courierName || 'jne');
  const courierType = mapCourierType(body.serviceName || 'reg', body.courierType);

  const items = Array.isArray(body.items) && body.items.length > 0
    ? body.items.slice(0, 20).map((it) => ({
        name: String(it.name || it.title || 'Parfum Sarjana').slice(0, 100),
        description: String(it.description || it.variantLabel || 'Parfum').slice(0, 160),
        category: 'fashion',
        value: Math.max(1000, Math.round(Number(it.value ?? it.price) || 50000)),
        quantity: Math.max(1, Math.round(Number(it.quantity) || 1)),
        weight: Math.max(50, Math.round(Number(it.weight ?? it.weightGrams) || 150)),
      }))
    : [
        {
          name: 'Parfum Sarjana',
          description: 'Pesanan Parfum',
          category: 'fashion',
          value: 50000,
          quantity: 1,
          weight: 200,
        },
      ];

  const originPhone = String(body.originContactPhone || '085156860437').replace(/\D/g, '') || '085156860437';
  const destPhone = String(body.destinationContactPhone || '').replace(/\D/g, '');
  if (destPhone.length < 8) {
    return res.status(400).json({
      ok: false,
      error: 'Nomor telepon penerima tidak valid.',
    });
  }

  const payload: Record<string, unknown> = {
    shipper_contact_name: String(body.originContactName || 'Parfum Sarjana').slice(0, 80),
    shipper_contact_phone: originPhone.slice(0, 20),
    shipper_organization: 'Parfum Sarjana',
    origin_contact_name: String(body.originContactName || 'Parfum Sarjana').slice(0, 80),
    origin_contact_phone: originPhone.slice(0, 20),
    origin_address: String(body.originAddress || 'Jl. Gatak 1, Pabelan, Kartasura, Sukoharjo').slice(0, 250),
    origin_postal_code: originPostal,
    destination_contact_name: String(body.destinationContactName || 'Pelanggan').slice(0, 80),
    destination_contact_phone: destPhone.slice(0, 20),
    destination_address: String(body.destinationAddress || 'Alamat Penerima').slice(0, 300),
    destination_postal_code: destPostal,
    destination_note: String(body.destinationNote || '').slice(0, 200),
    courier_company: courierCompany,
    courier_type: courierType,
    delivery_type: 'now',
    order_note: body.orderCode ? `Order ${body.orderCode}` : undefined,
    reference_id: body.orderCode || undefined,
    items,
  };

  if (body.codAmount && Number(body.codAmount) > 0) {
    payload.destination_cash_on_delivery = Math.round(Number(body.codAmount));
    payload.destination_cash_on_delivery_type = '7_days';
  }

  try {
    const upstream = await fetchBiteship(
      'https://api.biteship.com/v1/orders',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      biteship,
    );

    const data = (await upstream.json().catch(() => ({}))) as {
      success?: boolean;
      id?: string;
      status?: string;
      error?: string;
      message?: string;
      courier?: {
        company?: string;
        type?: string;
        waybill_id?: string;
        tracking_id?: string;
        link?: string;
      };
    };

    if (!upstream.ok || !data.id) {
      console.warn(`Biteship create order failed (${upstream.status}):`, JSON.stringify(data).slice(0, 300));
      return res.status(upstream.status >= 400 ? upstream.status : 502).json({
        ok: false,
        error: data.error || data.message || `Biteship mengembalikan status ${upstream.status}`,
      });
    }

    return res.json({
      ok: true,
      envMode: biteship.envMode,
      biteshipOrderId: data.id,
      status: data.status || 'confirmed',
      waybillId: data.courier?.waybill_id || '',
      trackingUrl: data.courier?.link || '',
    });
  } catch (err) {
    console.warn('Biteship create order network error:', err);
    return res.status(502).json({
      ok: false,
      error: 'Gagal menghubungi server Biteship.',
    });
  }
});

app.get('/api/shipping/orders/:id', async (req: Request, res: Response) => {
  const biteship = getBiteshipConfig();
  if (!biteship.authHeader) {
    return res.status(400).json({ ok: false, error: 'BITESHIP_API_KEY belum terpasang.' });
  }
  const orderId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{4,80}$/.test(orderId)) {
    return res.status(400).json({ ok: false, error: 'ID order Biteship tidak valid.' });
  }

  try {
    const upstream = await fetchBiteship(
      `https://api.biteship.com/v1/orders/${encodeURIComponent(orderId)}`,
      { method: 'GET' },
      biteship,
    );
    const data = (await upstream.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      error?: string;
      message?: string;
      courier?: {
        waybill_id?: string;
        link?: string;
      };
    };
    if (!upstream.ok) {
      return res.status(upstream.status).json({
        ok: false,
        error: data.error || data.message || `HTTP ${upstream.status}`,
      });
    }
    return res.json({
      ok: true,
      biteshipOrderId: data.id || orderId,
      status: data.status || '',
      waybillId: data.courier?.waybill_id || '',
      trackingUrl: data.courier?.link || '',
    });
  } catch {
    return res.status(502).json({ ok: false, error: 'Gagal menghubungi server Biteship.' });
  }
});

app.post('/api/shipping/orders/:id/cancel', async (req: Request, res: Response) => {
  const biteship = getBiteshipConfig();
  if (!biteship.authHeader) {
    return res.status(400).json({ ok: false, error: 'BITESHIP_API_KEY belum terpasang.' });
  }
  const orderId = String(req.params.id || '').trim();
  if (!/^[a-zA-Z0-9_-]{4,80}$/.test(orderId)) {
    return res.status(400).json({ ok: false, error: 'ID order Biteship tidak valid.' });
  }

  const body = (req.body || {}) as { reasonCode?: string; reason?: string };

  try {
    const upstream = await fetchBiteship(
      `https://api.biteship.com/v1/orders/${encodeURIComponent(orderId)}/cancel`,
      {
        method: 'POST',
        body: JSON.stringify({
          cancellation_reason_code: body.reasonCode || 'change_courier',
          cancellation_reason: body.reason || 'Dibatalkan oleh admin toko',
        }),
      },
      biteship,
    );
    const data = (await upstream.json().catch(() => ({}))) as {
      id?: string;
      status?: string;
      error?: string;
      message?: string;
    };
    if (!upstream.ok) {
      console.warn(`Biteship cancel HTTP ${upstream.status}:`, JSON.stringify(data).slice(0, 240));
      return res.status(upstream.status).json({
        ok: false,
        error: data.error || data.message || `HTTP ${upstream.status}`,
      });
    }
    return res.json({
      ok: true,
      biteshipOrderId: data.id || orderId,
      status: data.status || 'cancelled',
    });
  } catch {
    return res.status(502).json({ ok: false, error: 'Gagal menghubungi server Biteship.' });
  }
});

const ALLOWED_MIDTRANS_CHANNELS = new Set([
  'credit_card',
  'cimb_clicks',
  'bca_klikbca',
  'bca_klikpay',
  'bri_epay',
  'echannel',
  'permata_va',
  'bca_va',
  'bni_va',
  'bri_va',
  'cimb_va',
  'other_va',
  'gopay',
  'indomaret',
  'alfamart',
  'danamon_online',
  'akulaku',
  'shopeepay',
  'kredivo',
  'uob_ezpay',
  'qris',
  'other_qris',
]);

const ALLOWED_DOKU_CHANNELS = new Set([
  'QRIS',
  'VIRTUAL_ACCOUNT_BCA',
  'VIRTUAL_ACCOUNT_BANK_MANDIRI',
  'VIRTUAL_ACCOUNT_BNI',
  'VIRTUAL_ACCOUNT_BRI',
  'VIRTUAL_ACCOUNT_PERMATA',
  'VIRTUAL_ACCOUNT_BANK_PERMATA',
  'VIRTUAL_ACCOUNT_BANK_CIMB',
  'VIRTUAL_ACCOUNT_BANK_DANAMON',
  'VIRTUAL_ACCOUNT_BSI',
  'VIRTUAL_ACCOUNT_DOKU',
  'EMONEY_OVO',
  'EMONEY_SHOPEE_PAY',
  'EMONEY_DANA',
  'EMONEY_LINKAJA',
  'EMONEY_GOPAY',
  'CREDIT_CARD',
  'ONLINE_TO_OFFLINE_ALFA',
  'ONLINE_TO_OFFLINE_INDOMARET',
]);

function sanitizeEnabledPayments(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().toLowerCase();
    if (!ALLOWED_MIDTRANS_CHANNELS.has(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 15) break;
  }
  return out;
}

function sanitizeDokuMethodTypes(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = item.trim().toUpperCase();
    if (!ALLOWED_DOKU_CHANNELS.has(clean) || seen.has(clean)) continue;
    seen.add(clean);
    out.push(clean);
    if (out.length >= 15) break;
  }
  return out;
}

function sanitizeHttpsCallbackUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid URL
  }
  return null;
}

function isAllowedDokuPaymentUrl(rawUrl: unknown): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'doku.com' || parsed.hostname.endsWith('.doku.com'))
    );
  } catch {
    return false;
  }
}

function buildDokuSignature(
  clientId: string,
  secretKey: string,
  requestId: string,
  requestTimestamp: string,
  requestTarget: string,
  rawBody: string,
): string {
  const digest = crypto.createHash('sha256').update(rawBody, 'utf8').digest('base64');
  const componentSignature = [
    `Client-Id:${clientId}`,
    `Request-Id:${requestId}`,
    `Request-Timestamp:${requestTimestamp}`,
    `Request-Target:${requestTarget}`,
    `Digest:${digest}`,
  ].join('\n');
  const hmac = crypto
    .createHmac('sha256', secretKey)
    .update(componentSignature, 'utf8')
    .digest('base64');
  return `HMACSHA256=${hmac}`;
}

function extractDokuError(data: unknown, status: number): string {
  if (data && typeof data === 'object') {
    const obj = data as Record<string, unknown>;
    if (obj.error && typeof obj.error === 'object') {
      const errObj = obj.error as Record<string, unknown>;
      if (typeof errObj.message === 'string' && errObj.message) return errObj.message;
    }
    if (Array.isArray(obj.error_messages) && typeof obj.error_messages[0] === 'string') {
      return obj.error_messages[0];
    }
    if (Array.isArray(obj.message) && typeof obj.message[0] === 'string') {
      return obj.message[0];
    }
    if (typeof obj.message === 'string' && obj.message) {
      return obj.message;
    }
  }
  return `DOKU HTTP ${status}`;
}

async function postDokuCheckout(
  doku: ReturnType<typeof getDokuConfig>,
  payload: Record<string, unknown>,
) {
  const requestId = crypto.randomUUID();
  const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const rawBody = JSON.stringify(payload);
  const signature = buildDokuSignature(
    doku.clientId,
    doku.secretKey,
    requestId,
    requestTimestamp,
    doku.requestTarget,
    rawBody,
  );
  const upstream = await fetch(doku.apiUrl, {
    method: 'POST',
    headers: {
      'Client-Id': doku.clientId,
      'Request-Id': requestId,
      'Request-Timestamp': requestTimestamp,
      Signature: signature,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: rawBody,
  });
  const data = (await upstream.json().catch(() => ({}))) as {
    response?: {
      order?: { invoice_number?: string };
      payment?: { url?: string; token_id?: string; expired_date?: string };
    };
    error?: { message?: string };
    error_messages?: string[];
    message?: string | string[];
  };
  return { upstream, data };
}

app.post('/api/payments/create', async (req: Request, res: Response) => {
  const body = (req.body || {}) as {
    orderCode?: string;
    method?: string;
    amount?: number;
    customerName?: string;
    customerWhatsapp?: string;
    customerEmail?: string;
    enabledPayments?: unknown;
    dokuMethodTypes?: unknown;
    callbackUrl?: unknown;
  };

  const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim() : '';
  const method = typeof body.method === 'string' ? body.method.trim() : '';
  const amount = Math.round(Number(body.amount) || 0);
  const enabledPayments = sanitizeEnabledPayments(body.enabledPayments);
  const dokuMethodTypes = sanitizeDokuMethodTypes(body.dokuMethodTypes);
  const callbackUrl = sanitizeHttpsCallbackUrl(body.callbackUrl);
  const rawEmail = typeof body.customerEmail === 'string' ? body.customerEmail.replace(/[\r\n\t]+/g, '').trim().toLowerCase() : '';
  const cleanEmail = rawEmail && rawEmail.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail) ? rawEmail : '';

  if (
    !/^[a-zA-Z0-9_-]{4,64}$/.test(orderCode) ||
    !['qris', 'bank_transfer', 'cod', 'gateway'].includes(method) ||
    amount <= 0 ||
    amount > 100000000
  ) {
    return res.status(400).json({ error: 'Data pesanan tidak valid.' });
  }

  const doku = getDokuConfig();
  const midtrans = getMidtransConfig();
  const provider = resolvePaymentProvider(doku, midtrans);

  if (method === 'gateway' && provider === 'doku' && doku.configured) {
    try {
      const cleanName = String(body.customerName || 'Pelanggan')
        .replace(/[\r\n\t]+/g, ' ')
        .trim()
        .slice(0, 60) || 'Pelanggan';
      const cleanPhone = String(body.customerWhatsapp || '')
        .replace(/[^0-9]/g, '')
        .slice(0, 20);

      const orderObj: Record<string, unknown> = {
        amount,
        invoice_number: orderCode,
        currency: 'IDR',
      };
      if (callbackUrl) {
        orderObj.callback_url = callbackUrl;
        orderObj.callback_url_result = callbackUrl;
      }

      const customerObj: Record<string, unknown> = {
        name: cleanName,
      };
      if (cleanEmail) {
        customerObj.email = cleanEmail;
      }
      if (cleanPhone) {
        customerObj.phone = cleanPhone;
      }

      const baseDokuPayload: Record<string, unknown> = {
        order: orderObj,
        payment: {
          payment_due_date: 60,
        },
        customer: customerObj,
      };

      const firstPayload: Record<string, unknown> =
        dokuMethodTypes.length > 0
          ? {
              ...baseDokuPayload,
              payment: {
                payment_due_date: 60,
                payment_method_types: dokuMethodTypes,
              },
            }
          : baseDokuPayload;

      let { upstream: dokuRes, data: dokuData } = await postDokuCheckout(doku, firstPayload);

      // If DOKU rejects a specific payment_method_types array (e.g., channel not yet enabled in merchant Back Office),
      // regenerate signature and retry once with all merchant-enabled channels.
      if (!dokuRes.ok && dokuMethodTypes.length > 0) {
        console.warn(
          `DOKU Checkout rejected payment_method_types [${dokuMethodTypes.join(',')}], retrying all channels:`,
          extractDokuError(dokuData, dokuRes.status),
        );
        ({ upstream: dokuRes, data: dokuData } = await postDokuCheckout(doku, baseDokuPayload));
      }

      const paymentUrl = dokuData?.response?.payment?.url;
      if (dokuRes.ok && isAllowedDokuPaymentUrl(paymentUrl)) {
        return res.json({
          mode: 'gateway',
          provider: 'doku',
          dokuEnv: doku.dokuEnv,
          orderCode,
          paymentUrl,
          redirectUrl: paymentUrl,
          dokuScriptUrl: doku.dokuScriptUrl,
        });
      }

      const errMsg = extractDokuError(dokuData, dokuRes.status);
      console.warn(`DOKU Checkout error (${dokuRes.status}):`, errMsg);
      return res.status(502).json({
        mode: 'manual',
        provider: 'doku',
        error: errMsg,
      });
    } catch (err) {
      console.warn('DOKU payment gateway error:', err);
      return res.status(502).json({
        mode: 'manual',
        provider: 'doku',
        error: 'Gagal menghubungi server DOKU.',
      });
    }
  }

  if (midtrans.serverKey && method === 'gateway' && provider === 'midtrans') {
    try {
      const authHeader = Buffer.from(`${midtrans.serverKey}:`).toString('base64');
      const customerDetails: Record<string, unknown> = {
        first_name: String(body.customerName || 'Pelanggan').slice(0, 60),
        phone: String(body.customerWhatsapp || '').slice(0, 25),
      };
      if (cleanEmail) {
        customerDetails.email = cleanEmail;
      }
      const baseSnapPayload: Record<string, unknown> = {
        transaction_details: {
          order_id: orderCode,
          gross_amount: amount,
        },
        customer_details: customerDetails,
      };
      const firstPayload =
        enabledPayments.length > 0
          ? { ...baseSnapPayload, enabled_payments: enabledPayments }
          : baseSnapPayload;

      let snapRes = await fetch(midtrans.apiUrl, {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authHeader}`,
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(firstPayload),
      });
      let snapData = (await snapRes.json().catch(() => ({}))) as {
        token?: string;
        redirect_url?: string;
        error_messages?: string[];
        status_message?: string;
      };

      // If Midtrans rejects a specific enabled_payments channel (e.g. unactivated on merchant account),
      // retry once without enabled_payments so checkout never fails.
      if (!snapRes.ok && enabledPayments.length > 0) {
        console.warn(
          `Midtrans Snap rejected enabled_payments [${enabledPayments.join(',')}], retrying all channels:`,
          snapData.error_messages?.[0] || snapRes.status,
        );
        snapRes = await fetch(midtrans.apiUrl, {
          method: 'POST',
          headers: {
            Authorization: `Basic ${authHeader}`,
            'Content-Type': 'application/json',
            Accept: 'application/json',
          },
          body: JSON.stringify(baseSnapPayload),
        });
        snapData = (await snapRes.json().catch(() => ({}))) as {
          token?: string;
          redirect_url?: string;
          error_messages?: string[];
          status_message?: string;
        };
      }

      if (snapRes.ok && (snapData.token || snapData.redirect_url)) {
        return res.json({
          mode: 'gateway',
          provider: 'midtrans',
          midtransEnv: midtrans.midtransEnv,
          orderCode,
          snapToken: snapData.token || null,
          redirectUrl: snapData.redirect_url || null,
          clientKey: midtrans.clientKey,
          snapScriptUrl: midtrans.snapScriptUrl,
        });
      }
      const errMsg =
        (Array.isArray(snapData.error_messages) && snapData.error_messages[0]) ||
        snapData.status_message ||
        `Midtrans HTTP ${snapRes.status}`;
      console.warn(`Midtrans Snap error (${snapRes.status}):`, errMsg);
      return res.status(502).json({
        mode: 'manual',
        provider: 'midtrans',
        error: errMsg,
      });
    } catch (err) {
      console.warn('Payment gateway error:', err);
      return res.status(502).json({
        mode: 'manual',
        provider: 'midtrans',
        error: 'Gagal menghubungi server Midtrans.',
      });
    }
  }

  return res.json({
    mode: 'manual',
    provider: provider === 'doku' ? (doku.configured ? 'doku' : 'direct') : midtrans.serverKey ? 'midtrans' : 'direct',
    orderCode,
    amount,
    method,
    status: method === 'cod' ? 'cod_confirmed' : 'awaiting_payment',
  });
});

app.use((req: Request, res: Response, next: NextFunction) => {
  let pathname = req.path;
  try {
    pathname = decodeURIComponent(req.path);
  } catch {
    return res.status(400).send('Bad request');
  }
  if (
    pathname.startsWith('/.') ||
    pathname.startsWith('/cloudflare-worker') ||
    pathname === '/server.ts' ||
    pathname === '/server.js' ||
    pathname === '/package.json' ||
    pathname === '/package-lock.json' ||
    pathname === '/tsconfig.json' ||
    pathname === '/eslint.config.mjs' ||
    pathname === '/metadata.json' ||
    pathname === '/firebase-blueprint.json' ||
    pathname === '/firebase-applet-config.json' ||
    pathname === '/firestore.rules' ||
    pathname === '/DRAFT_firestore.rules' ||
    pathname.endsWith('.bsdesign')
  ) {
    return res.status(404).send('Not found');
  }
  next();
});

app.use((req: Request, res: Response, next: NextFunction) => {
  const qs = req.originalUrl.includes('?') ? req.originalUrl.slice(req.originalUrl.indexOf('?')) : '';
  if (req.path === '/shop') {
    return res.redirect(301, `/shop/${qs}`);
  }
  if (req.path === '/shop/admin') {
    return res.redirect(301, `/shop/admin/${qs}`);
  }
  if (req.path === '/shop/produk') {
    return res.redirect(301, `/shop/produk/${qs}`);
  }
  if (req.path === '/shop/keranjang') {
    return res.redirect(301, `/shop/keranjang/${qs}`);
  }
  if (req.path === '/shop/checkout') {
    return res.redirect(301, `/shop/checkout/${qs}`);
  }
  if (req.path === '/shop/cek-pesanan') {
    return res.redirect(301, `/shop/cek-pesanan/${qs}`);
  }
  next();
});

async function startServer() {
  const shopDir = path.join(__dirname, 'shop');
  app.use('/shop', express.static(shopDir));
  app.get('/shop/admin/', (_req: Request, res: Response) => {
    res.sendFile(path.join(shopDir, 'admin', 'index.html'));
  });
  app.get('/shop/produk/', (_req: Request, res: Response) => {
    res.sendFile(path.join(shopDir, 'produk', 'index.html'));
  });
  app.get('/shop/keranjang/', (_req: Request, res: Response) => {
    res.sendFile(path.join(shopDir, 'keranjang', 'index.html'));
  });
  app.get('/shop/checkout/', (_req: Request, res: Response) => {
    res.sendFile(path.join(shopDir, 'checkout', 'index.html'));
  });
  app.get('/shop/cek-pesanan/', (_req: Request, res: Response) => {
    res.sendFile(path.join(shopDir, 'cek-pesanan', 'index.html'));
  });
  app.get('/shop/', (_req: Request, res: Response) => {
    res.sendFile(path.join(shopDir, 'index.html'));
  });

  app.use(
    express.static(__dirname, {
      extensions: ['html'],
    }),
  );

  app.listen(PORT, HOST, () => {
    console.log(`Server running at http://${HOST}:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
