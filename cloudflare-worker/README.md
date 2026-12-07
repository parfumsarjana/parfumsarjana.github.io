# Cloudflare Worker — Parfum Sarjana `/shop` Backend API

File `worker.js` adalah **Cloudflare Worker** (bukan file web statis HTML), sehingga tidak bisa di-upload lewat menu *"Upload and deploy static files"* di Dashboard Cloudflare.

## Cara 1 — Langsung lewat Browser Dashboard Cloudflare (Gratis, Tanpa Install CLI)

1. Login ke [Cloudflare Dashboard](https://dash.cloudflare.com/) → buka menu **Workers & Pages**.
2. Klik **Create** → pilih **Create a Worker** (atau **Start with Hello World!**), **JANGAN** pilih *Upload static files*.
3. Beri nama worker (misalnya `parfum-sarjana-api`) → klik **Deploy**.
4. Setelah aktif, klik tombol **Edit code** di pojok kanan atas.
5. Hapus seluruh isi editor bawaan (`Hello World`), lalu copy-paste seluruh isi file `cloudflare-worker/worker.js`.
6. Klik **Deploy** di pojok kanan atas untuk menyimpan.
7. Buka tab **Settings → Variables and Secrets**, lalu tambahkan variabel berikut:
   - `MIDTRANS_SERVER_KEY` (**Secret** dicentang): Server Key dari Midtrans Dashboard (`SB-Mid-server-...` atau `Mid-server-...`)
   - `MIDTRANS_CLIENT_KEY` (**Secret** tidak perlu dicentang): Client Key dari Midtrans Dashboard (`SB-Mid-client-...` atau `Mid-client-...`)
   - `MIDTRANS_ENV` (opsional, **Secret** tidak dicentang): `sandbox` atau `production`
   - `BITESHIP_API_KEY` (**Secret** dicentang): API Key dari Biteship (`biteship_test....` atau `biteship_live....`)
   - `ALLOWED_ORIGINS` (opsional, **Secret** tidak dicentang): `https://parfumsarjana.github.io` (pisahkan koma jika ada domain tambahan)
8. Salin URL Worker Anda (contoh: `https://parfum-sarjana-api.namaakun.workers.dev`) dan masukkan ke `WORKER_URL` pada `/shop/config.js`.

## Cara 2 — Lewat Terminal (`wrangler deploy`)

Jika sudah punya Node.js di komputer:

```bash
cd cloudflare-worker
npx wrangler login
npx wrangler deploy
```

Lalu tambahkan secrets lewat CLI:

```bash
npx wrangler secret put MIDTRANS_SERVER_KEY
npx wrangler secret put BITESHIP_API_KEY
```
