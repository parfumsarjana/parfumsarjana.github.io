/**
 * Cloudflare Worker API Proxy — Parfum Sarjana
 * Proxy aman (gratis tier Cloudflare Workers) untuk Biteship, DOKU Checkout & Midtrans Snap.
 *
 * Pasang Secret / Variable di Cloudflare Dashboard:
 * Worker -> Settings -> Variables and Secrets:
 *   - DOKU_CLIENT_ID       (Secret / Text)  : BRN-... atau Client ID DOKU
 *   - DOKU_SECRET_KEY      (Secret, Encrypt) : Secret Key DOKU
 *   - DOKU_ENV             (Text, opsional)  : sandbox | production
 *   - PAYMENT_GATEWAY_PROVIDER (Text, ops.)  : doku | midtrans
 *   - MIDTRANS_SERVER_KEY  (Secret, Encrypt) : SB-Mid-server-... atau Mid-server-...
 *   - MIDTRANS_CLIENT_KEY  (Text / Secret)   : SB-Mid-client-... atau Mid-client-...
 *   - MIDTRANS_ENV         (Text, opsional)  : sandbox | production
 *   - BITESHIP_API_KEY     (Secret, Encrypt) : biteship_test.... atau biteship_live....
 *   - ALLOWED_ORIGINS      (Text, opsional)  : https://parfumsarjana.github.io
 */

const DEFAULT_ALLOWED_ORIGINS = [
  'https://parfumsarjana.github.io',
  'http://localhost:3000',
  'http://127.0.0.1:3000',
];

const FALLBACK_AREAS = [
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
];

const PICKUP_RATES = [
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

function getAllowedOrigins(env) {
  const extra = String(env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return new Set([...DEFAULT_ALLOWED_ORIGINS, ...extra]);
}

function isOriginAllowed(origin, env) {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (getAllowedOrigins(env).has(normalized)) return true;
  try {
    const parsed = new URL(normalized);
    if (parsed.protocol === 'https:' && parsed.hostname.endsWith('.run.app')) {
      return true;
    }
  } catch {
    // Ignore invalid URL
  }
  return false;
}

function buildCorsHeaders(request, env) {
  const origin = request.headers.get('Origin') || '';
  const headers = {
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  if (origin && isOriginAllowed(origin, env)) {
    headers['Access-Control-Allow-Origin'] = origin.trim().replace(/\/+$/, '');
  }
  return headers;
}

function jsonResponse(request, env, status, data) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...buildCorsHeaders(request, env),
    },
  });
}

function getBiteshipConfig(env) {
  const cleaned = String(env.BITESHIP_API_KEY || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
  const rawToken = cleaned.replace(/^bearer\s+/i, '').trim();
  const authHeader = rawToken ? `Bearer ${rawToken}` : '';
  const envMode = !rawToken
    ? 'none'
    : rawToken.startsWith('biteship_test.')
      ? 'test'
      : rawToken.startsWith('biteship_live.')
        ? 'live'
        : 'custom';
  return { rawKey: rawToken, authHeader, envMode };
}

async function fetchBiteship(url, options, biteship) {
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

function cleanEnvValue(val) {
  return String(val || '')
    .trim()
    .replace(/^["']|["']$/g, '')
    .trim();
}

function getDokuConfig(env) {
  const clientId = cleanEnvValue(env.DOKU_CLIENT_ID)
    .replace(/^client[\s_-]*id\s*[:=]\s*/i, '')
    .trim();
  const secretKey = cleanEnvValue(env.DOKU_SECRET_KEY);
  const explicitEnv = cleanEnvValue(env.DOKU_ENV).toLowerCase();
  const dokuEnv = explicitEnv === 'production' ? 'production' : 'sandbox';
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

function getMidtransConfig(env) {
  const serverKey = cleanEnvValue(env.MIDTRANS_SERVER_KEY || env.PAYMENT_GATEWAY_SERVER_KEY);
  const clientKey = cleanEnvValue(env.MIDTRANS_CLIENT_KEY || env.PAYMENT_GATEWAY_CLIENT_KEY);
  const explicitEnv = cleanEnvValue(env.MIDTRANS_ENV).toLowerCase();
  const midtransEnv =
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

function resolvePaymentProvider(env, doku, midtrans) {
  const explicit = cleanEnvValue(env.PAYMENT_GATEWAY_PROVIDER).toLowerCase();
  if (explicit === 'midtrans') return 'midtrans';
  if (doku.configured) return 'doku';
  if (explicit === 'doku') return 'doku';
  if (midtrans.serverKey) return 'midtrans';
  return 'doku';
}

function arrayBufferToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function buildDokuSignature(
  clientId,
  secretKey,
  requestId,
  requestTimestamp,
  requestTarget,
  rawBody,
) {
  const enc = new TextEncoder();
  const digestBuffer = await crypto.subtle.digest('SHA-256', enc.encode(rawBody));
  const digest = arrayBufferToBase64(digestBuffer);
  const componentSignature = [
    `Client-Id:${clientId}`,
    `Request-Id:${requestId}`,
    `Request-Timestamp:${requestTimestamp}`,
    `Request-Target:${requestTarget}`,
    `Digest:${digest}`,
  ].join('\n');
  const cryptoKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(secretKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const sigBuffer = await crypto.subtle.sign('HMAC', cryptoKey, enc.encode(componentSignature));
  return `HMACSHA256=${arrayBufferToBase64(sigBuffer)}`;
}

function isAllowedDokuPaymentUrl(rawUrl) {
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

function extractDokuError(data, status) {
  if (data && typeof data === 'object') {
    if (data.error && typeof data.error === 'object' && typeof data.error.message === 'string') {
      return data.error.message;
    }
    if (Array.isArray(data.error_messages) && typeof data.error_messages[0] === 'string') {
      return data.error_messages[0];
    }
    if (Array.isArray(data.message) && typeof data.message[0] === 'string') {
      return data.message[0];
    }
    if (typeof data.message === 'string' && data.message) {
      return data.message;
    }
  }
  return `DOKU HTTP ${status}`;
}

async function postDokuCheckout(doku, payload) {
  const requestId = crypto.randomUUID();
  const requestTimestamp = new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
  const rawBody = JSON.stringify(payload);
  const signature = await buildDokuSignature(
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
  const data = await upstream.json().catch(() => ({}));
  return { upstream, data };
}

function computeEstimatorZoneMultiplier(postalCode) {
  if (/^57/.test(postalCode)) return { label: 'Solo Raya', factor: 1, extraDay: 0 };
  if (/^(5|6|4|1)/.test(postalCode)) return { label: 'Pulau Jawa', factor: 1.6, extraDay: 1 };
  return { label: 'Luar Pulau Jawa', factor: 3.1, extraDay: 3 };
}

function mapCourierCompany(rawCourier) {
  const lower = String(rawCourier || '').trim().toLowerCase();
  if (lower.includes('j&t') || lower.includes('jnt')) return 'jnt';
  if (lower.includes('sicepat')) return 'sicepat';
  if (lower.includes('anteraja')) return 'anteraja';
  if (lower.includes('pos')) return 'pos';
  if (lower.includes('jne')) return 'jne';
  return lower.replace(/[^a-z0-9]/g, '') || 'jne';
}

function mapCourierType(rawService, explicitCode) {
  if (explicitCode && /^[a-z0-9_-]{2,24}$/i.test(explicitCode)) {
    return explicitCode.toLowerCase();
  }
  const lower = String(rawService || '').trim().toLowerCase();
  if (lower.includes('ez')) return 'ez';
  if (lower.includes('yes')) return 'yes';
  if (lower.includes('oke')) return 'oke';
  if (lower.includes('sameday') || lower.includes('same day')) return 'same_day';
  if (lower.includes('instant')) return 'instant';
  if (lower.includes('best')) return 'best';
  return 'reg';
}

async function readJsonBody(request) {
  try {
    const data = await request.json();
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

export default {
  async fetch(request, env) {
    const origin = request.headers.get('Origin') || '';
    if (origin && !isOriginAllowed(origin, env)) {
      return jsonResponse(request, env, 403, { error: 'Origin tidak diizinkan.' });
    }

    if (request.method === 'OPTIONS') {
      return new Response(null, {
        status: 204,
        headers: buildCorsHeaders(request, env),
      });
    }

    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, '') || '/';

    // 1. Health check
    if (request.method === 'GET' && (pathname === '/' || pathname === '/api/health')) {
      const biteship = getBiteshipConfig(env);
      const doku = getDokuConfig(env);
      const midtrans = getMidtransConfig(env);
      const paymentProvider = resolvePaymentProvider(env, doku, midtrans);
      const paymentGatewayConfigured =
        paymentProvider === 'doku' ? doku.configured : Boolean(midtrans.serverKey);

      return jsonResponse(request, env, 200, {
        ok: true,
        service: 'cloudflare-worker',
        shippingMode: biteship.authHeader ? 'biteship' : 'estimator',
        biteshipEnv: biteship.envMode,
        paymentGatewayConfigured,
        paymentProvider,
        dokuConfigured: doku.configured,
        dokuEnv: doku.dokuEnv,
        dokuScriptUrl: doku.dokuScriptUrl,
        midtransEnv: midtrans.midtransEnv,
        midtransClientKey: midtrans.clientKey,
        snapScriptUrl: midtrans.snapScriptUrl,
      });
    }

    // 2. Biteship Area Search
    if (request.method === 'GET' && pathname === '/api/shipping/areas') {
      const rawQuery = (url.searchParams.get('q') || '').trim();
      const biteship = getBiteshipConfig(env);
      if (rawQuery.length < 2 || rawQuery.length > 80) {
        return jsonResponse(request, env, 200, {
          mode: biteship.authHeader ? 'biteship' : 'estimator',
          areas: [],
        });
      }

      let biteshipError = null;
      if (biteship.authHeader) {
        try {
          const upstreamUrl = `https://api.biteship.com/v1/maps/areas?countries=ID&input=${encodeURIComponent(rawQuery)}&type=single`;
          const upstream = await fetchBiteship(upstreamUrl, { method: 'GET' }, biteship);
          if (upstream.ok) {
            const data = await upstream.json();
            const areas = (data.areas || []).slice(0, 12).map((a) => ({
              id: String(a.id),
              name: String(a.name),
              postal_code: Number(a.postal_code) || 0,
              province: String(a.administrative_division_level_1_name || ''),
              city: String(a.administrative_division_level_2_name || ''),
              district: String(a.administrative_division_level_3_name || ''),
            }));
            return jsonResponse(request, env, 200, { mode: 'biteship', areas });
          }
          const errText = await upstream.text().catch(() => '');
          biteshipError = `Biteship HTTP ${upstream.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`;
        } catch (err) {
          biteshipError = err?.message || 'Biteship areas unreachable';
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
      return jsonResponse(request, env, 200, {
        mode: 'estimator',
        areas: matched.length > 0 ? matched : FALLBACK_AREAS.slice(0, 6),
        ...(biteshipError ? { biteshipError } : {}),
      });
    }

    // 3. Biteship Shipping Rates
    if (request.method === 'POST' && pathname === '/api/shipping/rates') {
      const body = await readJsonBody(request);
      const originPostal = String(body.originPostalCode || '57169').replace(/\D/g, '').slice(0, 5) || '57169';
      const destPostal = String(body.destinationPostalCode || '').replace(/\D/g, '').slice(0, 5);
      const weightGrams = Math.max(100, Math.min(50000, Math.round(Number(body.weightGrams) || 250)));
      const subtotal = Math.max(0, Math.min(100000000, Math.round(Number(body.subtotal) || 0)));
      const biteship = getBiteshipConfig(env);

      if (!/^\d{5}$/.test(destPostal)) {
        return jsonResponse(request, env, 200, {
          mode: biteship.authHeader ? 'biteship' : 'estimator',
          rates: PICKUP_RATES,
        });
      }

      let biteshipError = null;
      if (biteship.authHeader) {
        try {
          const payload = {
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
            const data = await upstream.json();
            const courierRates = (data.pricing || [])
              .map((p, idx) => ({
                id: `${p.courier_code || 'courier'}_${p.courier_service_code || idx}_${idx}`,
                courierCode: String(p.courier_code || 'courier'),
                courierName: String(p.courier_name || 'Ekspedisi'),
                serviceCode: String(p.courier_service_code || 'reg'),
                serviceName: String(p.courier_service_name || 'Reguler'),
                description: String(p.description || 'Pengiriman standar'),
                duration: String(p.duration || '2-4 hari'),
                price: Math.max(0, Math.round(Number(p.price) || 0)),
                type: 'courier',
              }))
              .sort((a, b) => a.price - b.price);
            return jsonResponse(request, env, 200, {
              mode: 'biteship',
              rates: [...courierRates, ...PICKUP_RATES],
            });
          }
          const errText = await upstream.text().catch(() => '');
          biteshipError = `Biteship HTTP ${upstream.status}${errText ? `: ${errText.slice(0, 120)}` : ''}`;
        } catch (err) {
          biteshipError = err?.message || 'Biteship rates unreachable';
        }
      }

      const kg = Math.max(1, Math.ceil(weightGrams / 1000));
      const zone = computeEstimatorZoneMultiplier(destPostal);
      const estimatedCouriers = [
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
      return jsonResponse(request, env, 200, {
        mode: 'estimator',
        rates: [...estimatedCouriers, ...PICKUP_RATES],
      });
    }

    // 4. Create Biteship Shipment Order
    if (request.method === 'POST' && pathname === '/api/shipping/orders') {
      const biteship = getBiteshipConfig(env);
      if (!biteship.authHeader) {
        return jsonResponse(request, env, 400, {
          ok: false,
          error: 'BITESHIP_API_KEY belum dipasang di Cloudflare Worker Secrets.',
        });
      }

      const body = await readJsonBody(request);
      const originPostal = Number(String(body.originPostalCode || '57169').replace(/\D/g, '').slice(0, 5)) || 57169;
      const destPostal = Number(String(body.destinationPostalCode || '').replace(/\D/g, '').slice(0, 5));
      if (!destPostal || String(destPostal).length !== 5) {
        return jsonResponse(request, env, 400, {
          ok: false,
          error: 'Kode pos tujuan (5 digit) wajib diisi untuk membuat order Biteship.',
        });
      }

      const destPhone = String(body.destinationContactPhone || '').replace(/\D/g, '');
      if (destPhone.length < 8) {
        return jsonResponse(request, env, 400, {
          ok: false,
          error: 'Nomor telepon penerima tidak valid.',
        });
      }

      const originPhone = String(body.originContactPhone || '085156860437').replace(/\D/g, '') || '085156860437';
      const courierCompany = body.courierCompany
        ? mapCourierCompany(body.courierCompany)
        : mapCourierCompany(body.courierName || 'jne');
      const courierType = mapCourierType(body.serviceName || 'reg', body.courierType);

      const items =
        Array.isArray(body.items) && body.items.length > 0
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

      const payload = {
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
        const upstream = await fetch('https://api.biteship.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: biteship.authHeader,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify(payload),
        });
        const data = await upstream.json().catch(() => ({}));
        if (!upstream.ok || !data.id) {
          return jsonResponse(request, env, upstream.status >= 400 ? upstream.status : 502, {
            ok: false,
            error: data.error || data.message || `Biteship mengembalikan status ${upstream.status}`,
          });
        }
        return jsonResponse(request, env, 200, {
          ok: true,
          envMode: biteship.envMode,
          biteshipOrderId: data.id,
          status: data.status || 'confirmed',
          waybillId: data.courier?.waybill_id || '',
          trackingUrl: data.courier?.link || '',
        });
      } catch {
        return jsonResponse(request, env, 502, {
          ok: false,
          error: 'Gagal menghubungi server Biteship.',
        });
      }
    }

    // 5. Get Biteship Order Status
    const getOrderMatch = pathname.match(/^\/api\/shipping\/orders\/([a-zA-Z0-9_-]{4,80})$/);
    if (request.method === 'GET' && getOrderMatch) {
      const biteship = getBiteshipConfig(env);
      if (!biteship.authHeader) {
        return jsonResponse(request, env, 400, { ok: false, error: 'BITESHIP_API_KEY belum terpasang.' });
      }
      const orderId = getOrderMatch[1];
      try {
        const upstream = await fetch(`https://api.biteship.com/v1/orders/${encodeURIComponent(orderId)}`, {
          headers: {
            Authorization: biteship.authHeader,
            'Content-Type': 'application/json',
          },
        });
        const data = await upstream.json().catch(() => ({}));
        if (!upstream.ok) {
          return jsonResponse(request, env, upstream.status, {
            ok: false,
            error: data.error || data.message || `HTTP ${upstream.status}`,
          });
        }
        return jsonResponse(request, env, 200, {
          ok: true,
          biteshipOrderId: data.id || orderId,
          status: data.status || '',
          waybillId: data.courier?.waybill_id || '',
          trackingUrl: data.courier?.link || '',
        });
      } catch {
        return jsonResponse(request, env, 502, { ok: false, error: 'Gagal menghubungi server Biteship.' });
      }
    }

    // 6. Cancel Biteship Order
    const cancelOrderMatch = pathname.match(/^\/api\/shipping\/orders\/([a-zA-Z0-9_-]{4,80})\/cancel$/);
    if (request.method === 'POST' && cancelOrderMatch) {
      const biteship = getBiteshipConfig(env);
      if (!biteship.authHeader) {
        return jsonResponse(request, env, 400, { ok: false, error: 'BITESHIP_API_KEY belum terpasang.' });
      }
      const orderId = cancelOrderMatch[1];
      const body = await readJsonBody(request);
      try {
        const upstream = await fetch(
          `https://api.biteship.com/v1/orders/${encodeURIComponent(orderId)}/cancel`,
          {
            method: 'POST',
            headers: {
              Authorization: biteship.authHeader,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              cancellation_reason_code: String(body.reasonCode || 'change_courier').slice(0, 40),
              cancellation_reason: String(body.reason || 'Dibatalkan oleh admin toko').slice(0, 200),
            }),
          },
        );
        const data = await upstream.json().catch(() => ({}));
        if (!upstream.ok) {
          return jsonResponse(request, env, upstream.status, {
            ok: false,
            error: data.error || data.message || `HTTP ${upstream.status}`,
          });
        }
        return jsonResponse(request, env, 200, {
          ok: true,
          biteshipOrderId: data.id || orderId,
          status: data.status || 'cancelled',
        });
      } catch {
        return jsonResponse(request, env, 502, { ok: false, error: 'Gagal menghubungi server Biteship.' });
      }
    }

    // 7. Create Payment Gateway Transaction (DOKU Checkout / Midtrans Snap)
    if (request.method === 'POST' && pathname === '/api/payments/create') {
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

      const body = await readJsonBody(request);
      const orderCode = typeof body.orderCode === 'string' ? body.orderCode.trim() : '';
      const method = typeof body.method === 'string' ? body.method.trim() : '';
      const amount = Math.round(Number(body.amount) || 0);
      const rawEmail =
        typeof body.customerEmail === 'string'
          ? body.customerEmail.replace(/[\r\n\t]+/g, '').trim().toLowerCase()
          : '';
      const cleanEmail =
        rawEmail && rawEmail.length <= 120 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
          ? rawEmail
          : '';

      const enabledPayments = [];
      if (Array.isArray(body.enabledPayments)) {
        const seen = new Set();
        for (const item of body.enabledPayments) {
          if (typeof item !== 'string') continue;
          const clean = item.trim().toLowerCase();
          if (!ALLOWED_MIDTRANS_CHANNELS.has(clean) || seen.has(clean)) continue;
          seen.add(clean);
          enabledPayments.push(clean);
          if (enabledPayments.length >= 15) break;
        }
      }

      const dokuMethodTypes = [];
      if (Array.isArray(body.dokuMethodTypes)) {
        const seen = new Set();
        for (const item of body.dokuMethodTypes) {
          if (typeof item !== 'string') continue;
          const clean = item.trim().toUpperCase();
          if (!ALLOWED_DOKU_CHANNELS.has(clean) || seen.has(clean)) continue;
          seen.add(clean);
          dokuMethodTypes.push(clean);
          if (dokuMethodTypes.length >= 15) break;
        }
      }

      let callbackUrl = null;
      if (typeof body.callbackUrl === 'string' && body.callbackUrl.trim().length <= 500) {
        try {
          const parsedCb = new URL(body.callbackUrl.trim());
          if (parsedCb.protocol === 'https:') {
            callbackUrl = parsedCb.toString();
          }
        } catch {
          // Ignore invalid URL
        }
      }

      if (
        !/^[a-zA-Z0-9_-]{4,64}$/.test(orderCode) ||
        !['qris', 'bank_transfer', 'cod', 'gateway'].includes(method) ||
        amount <= 0 ||
        amount > 100000000
      ) {
        return jsonResponse(request, env, 400, { error: 'Data pesanan pembayaran tidak valid.' });
      }

      const doku = getDokuConfig(env);
      const midtrans = getMidtransConfig(env);
      const provider = resolvePaymentProvider(env, doku, midtrans);

      if (method === 'gateway' && provider === 'doku' && doku.configured) {
        try {
          const cleanName =
            String(body.customerName || 'Pelanggan')
              .replace(/[\r\n\t]+/g, ' ')
              .trim()
              .slice(0, 60) || 'Pelanggan';
          const cleanPhone = String(body.customerWhatsapp || '')
            .replace(/[^0-9]/g, '')
            .slice(0, 20);

          const orderObj = {
            amount,
            invoice_number: orderCode,
            currency: 'IDR',
          };
          if (callbackUrl) {
            orderObj.callback_url = callbackUrl;
            orderObj.callback_url_result = callbackUrl;
          }

          const customerObj = { name: cleanName };
          if (cleanEmail) {
            customerObj.email = cleanEmail;
          }
          if (cleanPhone) {
            customerObj.phone = cleanPhone;
          }

          const baseDokuPayload = {
            order: orderObj,
            payment: {
              payment_due_date: 60,
            },
            customer: customerObj,
          };

          const firstPayload =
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

          if (!dokuRes.ok && dokuMethodTypes.length > 0) {
            ({ upstream: dokuRes, data: dokuData } = await postDokuCheckout(doku, baseDokuPayload));
          }

          const paymentUrl = dokuData?.response?.payment?.url;
          if (dokuRes.ok && isAllowedDokuPaymentUrl(paymentUrl)) {
            return jsonResponse(request, env, 200, {
              mode: 'gateway',
              provider: 'doku',
              dokuEnv: doku.dokuEnv,
              orderCode,
              paymentUrl,
              redirectUrl: paymentUrl,
              dokuScriptUrl: doku.dokuScriptUrl,
            });
          }

          return jsonResponse(request, env, 502, {
            mode: 'manual',
            provider: 'doku',
            error: extractDokuError(dokuData, dokuRes.status),
          });
        } catch {
          return jsonResponse(request, env, 502, {
            mode: 'manual',
            provider: 'doku',
            error: 'Gagal menghubungi server DOKU.',
          });
        }
      }

      if (midtrans.serverKey && method === 'gateway' && provider === 'midtrans') {
        try {
          const authHeader = btoa(`${midtrans.serverKey}:`);
          const customerDetails = {
            first_name: String(body.customerName || 'Pelanggan').slice(0, 60),
            phone: String(body.customerWhatsapp || '').slice(0, 25),
          };
          if (cleanEmail) {
            customerDetails.email = cleanEmail;
          }
          const baseSnapPayload = {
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
          let snapData = await snapRes.json().catch(() => ({}));

          if (!snapRes.ok && enabledPayments.length > 0) {
            snapRes = await fetch(midtrans.apiUrl, {
              method: 'POST',
              headers: {
                Authorization: `Basic ${authHeader}`,
                'Content-Type': 'application/json',
                Accept: 'application/json',
              },
              body: JSON.stringify(baseSnapPayload),
            });
            snapData = await snapRes.json().catch(() => ({}));
          }

          if (snapRes.ok && (snapData.token || snapData.redirect_url)) {
            return jsonResponse(request, env, 200, {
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
          return jsonResponse(request, env, 502, {
            mode: 'manual',
            provider: 'midtrans',
            error:
              (Array.isArray(snapData.error_messages) && snapData.error_messages[0]) ||
              snapData.status_message ||
              `Midtrans HTTP ${snapRes.status}`,
          });
        } catch {
          return jsonResponse(request, env, 502, {
            mode: 'manual',
            provider: 'midtrans',
            error: 'Gagal menghubungi server Midtrans.',
          });
        }
      }

      return jsonResponse(request, env, 200, {
        mode: 'manual',
        provider: provider === 'doku' ? (doku.configured ? 'doku' : 'direct') : midtrans.serverKey ? 'midtrans' : 'direct',
        orderCode,
        amount,
        method,
        status: method === 'cod' ? 'cod_confirmed' : 'awaiting_payment',
      });
    }

    return jsonResponse(request, env, 404, { error: 'Endpoint tidak ditemukan.' });
  },
};
