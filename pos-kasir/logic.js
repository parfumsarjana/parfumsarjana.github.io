export const DENOMS = [100000, 50000, 20000, 10000, 5000, 2000, 1000, 500, 200, 100];

export function roundPts(n) {
  return Math.round((+n || 0) * 100) / 100;
}

export function parsePtsInput(v) {
  const num = parseFloat(String(v == null ? "" : v).trim().replace(",", "."));
  return Number.isFinite(num) ? Math.max(0, roundPts(num)) : 0;
}

export function calcStaffPoints(items, cfg, products = []) {
  if (!cfg || cfg.on === false) return 0;
  const rules = Array.isArray(cfg.rules) ? cfg.rules : [];
  if (!rules.length) return 0;
  const paid = (items || []).filter(i => !i.free && (+i.qty || 0) > 0);
  if (!paid.length) return 0;
  const prodCat = new Map((products || []).map(p => [p.id, p.category || ""]));
  let pts = 0;
  for (const r of rules) {
    const every = +r.every || 0, points = +r.points || 0;
    if (!(every > 0) || !(points > 0)) continue;
    let qty = 0;
    if (r.type === "kategori") {
      const targetCat = r.category || "";
      qty = paid.filter(i => {
        const c = (i.c !== undefined && i.c !== "") ? i.c : (prodCat.get(i.id) || "");
        return c === targetCat;
      }).reduce((a, i) => a + (+i.qty || 0), 0);
    } else if (r.type === "produk") {
      qty = paid.filter(i => i.id === r.pid).reduce((a, i) => a + (+i.qty || 0), 0);
    }
    if (qty <= 0) continue;
    const mult = r.multiple === false ? (qty >= every ? 1 : 0) : Math.floor(qty / every);
    pts += mult * points;
  }
  return Math.max(0, roundPts(pts));
}

export function calcStaffPointsFromDailyProd(prodMap, cfg, products = []) {
  if (!prodMap || !cfg || cfg.on === false) return 0;
  const items = Object.entries(prodMap).map(([id, p]) => ({
    id,
    c: p && p.c ? p.c : "",
    qty: +(p && p.q) || 0,
    free: false
  }));
  return calcStaffPoints(items, cfg, products);
}

export function validateKasirCheckout({ lines, member, method, paid, total }) {
  if (!lines || !lines.length) return { ok: false, error: "Keranjang kosong!" };
  if (!member) return { ok: false, error: "Pilih customer terlebih dahulu!" };
  const paidAmt = method === "Tunai" ? (+paid || 0) : (+total || 0);
  if (paidAmt < (+total || 0)) return { ok: false, error: "Uang diterima kurang!" };
  return { ok: true, error: "" };
}

export function sumDenomCounts(counts = {}) {
  return DENOMS.reduce((sum, d) => sum + d * Math.max(0, Math.round(+counts[d] || 0)), 0);
}

export function calcCashAudit({ sysCash = 0, realCash = null }) {
  const sys = Math.round(+sysCash || 0);
  if (realCash === null || realCash === "" || isNaN(+realCash)) {
    return { sys, real: null, diff: null, status: "Belum diisi" };
  }
  const real = Math.round(+realCash);
  const diff = real - sys;
  const status = diff === 0 ? "Sesuai" : diff > 0 ? "Lebih" : "Kurang";
  return { sys, real, diff, status };
}

export function isBackdropOutsideClick(rect, clientX, clientY) {
  if (!rect) return false;
  return clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom;
}

export function withTimeout(promise, ms, msg = "Waktu tunggu habis. Coba lagi.") {
  let t;
  const timer = new Promise((_, rej) => {
    t = setTimeout(() => rej(new Error(msg)), ms);
  });
  return Promise.race([Promise.resolve(promise), timer]).finally(() => clearTimeout(t));
}

export function resolveInitialAuth(auth, onAuthStateChangedFn, timeoutMs = 7000) {
  return new Promise(resolve => {
    let settled = false;
    let off = null;
    let t = null;
    const finish = (user, timedOut = false, error = null) => {
      if (settled) return;
      settled = true;
      clearTimeout(t);
      if (typeof off === "function") { try { off(); } catch (_) {} }
      resolve({ user: user || null, timedOut, error });
    };
    t = setTimeout(() => finish(auth && auth.currentUser ? auth.currentUser : null, true, null), timeoutMs);
    try {
      off = onAuthStateChangedFn(
        auth,
        u => finish(u, false, null),
        err => finish(null, false, err || new Error("Gagal memeriksa sesi"))
      );
      if (settled && typeof off === "function") { try { off(); } catch (_) {} }
    } catch (err) {
      finish(null, false, err);
    }
  });
}

