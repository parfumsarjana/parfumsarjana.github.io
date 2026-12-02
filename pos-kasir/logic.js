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

export function resolveLoginBranchSelection({ branches = [], me = {}, roles = {}, restore = false, savedKey = "" }) {
  const isAdmin = me.role === "admin";
  const all = isAdmin || !!(roles[me.role] && roles[me.role].perms && roles[me.role].perms.lengkap);
  const list = (branches || []).filter(b => b.active !== false && (all || (me.branches || []).includes(b.key)));
  const fullOpt = isAdmin ? { key: "__all__", name: "Akses Penuh", full: true } : null;
  let pre = null;
  if (restore) {
    if (fullOpt && savedKey === "__all__") pre = fullOpt;
    else if (savedKey) pre = list.find(b => b.key === savedKey) || null;
  }
  const autoPick = pre || (!isAdmin && list.length === 1 ? list[0] : null);
  return { all, list, fullOpt, autoPick };
}

export function calcStaffPerformance(dailyDocs = [], staffList = [], cfg = null, products = [], opts = {}) {
  const branchKey = opts.branchKey || "Semua";
  const q = String(opts.q || "").trim().toLowerCase();
  const byMap = new Map();
  const addUser = (by, seed = {}) => {
    const key = String(by || "").trim();
    if (!key) return null;
    let cur = byMap.get(key);
    if (!cur) {
      cur = {
        by: key,
        nama: seed.nama || key,
        role: seed.role || "",
        active: seed.active !== false,
        branchKeys: Array.isArray(seed.branches) ? seed.branches.slice() : [],
        docBranches: new Set(),
        count: 0,
        qty: 0,
        rev: 0,
        pts: 0
      };
      byMap.set(key, cur);
    } else {
      if (seed.nama && cur.nama === cur.by) cur.nama = seed.nama;
      if (seed.role && !cur.role) cur.role = seed.role;
      if (seed.active === false) cur.active = false;
      if (Array.isArray(seed.branches) && !cur.branchKeys.length) cur.branchKeys = seed.branches.slice();
    }
    return cur;
  };

  (staffList || []).forEach(u => addUser(u.username, { nama: u.nama || u.username, role: u.role || "", active: u.active !== false, branches: u.branches || [] }));

  (dailyDocs || []).forEach(d => {
    if (!d || !d.by) return;
    if (branchKey !== "Semua" && d.bk && d.bk !== branchKey) return;
    const row = addUser(d.by, { nama: d.byName || d.by });
    if (!row) return;
    if (d.byName && row.nama === row.by) row.nama = d.byName;
    if (d.bk) row.docBranches.add(d.bk);
    const cnt = +d.count || 0, qt = +d.qty || 0, rv = +d.revenue || 0;
    const pt = typeof d.staffPoints === "number" ? d.staffPoints : calcStaffPointsFromDailyProd(d.prod, cfg, products);
    row.count += cnt;
    row.qty = roundPts(row.qty + qt);
    row.rev += rv;
    row.pts = roundPts(row.pts + pt);
  });

  const rows = [...byMap.values()]
    .filter(r => r.active || r.count > 0 || r.rev > 0 || r.qty > 0 || r.pts > 0)
    .filter(r => {
      if (branchKey === "Semua") return true;
      return r.role === "admin" || r.branchKeys.includes(branchKey) || r.docBranches.has(branchKey);
    })
    .map(r => ({
      ...r,
      branchKeys: [...new Set([...r.branchKeys, ...r.docBranches])],
      avg: r.count > 0 ? Math.round(r.rev / r.count) : 0
    }))
    .filter(r => !q || (r.nama + " " + r.by + " " + r.role).toLowerCase().includes(q))
    .sort((a, b) => (b.rev - a.rev) || (b.count - a.count) || a.nama.localeCompare(b.nama));

  const totals = rows.reduce((acc, r) => ({
    count: acc.count + r.count,
    qty: roundPts(acc.qty + r.qty),
    rev: acc.rev + r.rev,
    pts: roundPts(acc.pts + r.pts),
    activeStaff: acc.activeStaff + (r.count > 0 || r.rev > 0 ? 1 : 0)
  }), { count: 0, qty: 0, rev: 0, pts: 0, activeStaff: 0 });
  totals.avgRevPerStaff = rows.length ? Math.round(totals.rev / rows.length) : 0;
  return { rows, totals };
}

export function getNavSubTabs(tabKey, { admin = false, perms = {}, hasProd = false, hasCat = false, hasStruk = false } = {}) {
  const allow = p => !!admin || !!(perms && perms[p]);
  if (tabKey === "laporan") {
    const t = [];
    if (allow("laporan")) t.push(["summary", "Summary"]);
    if (allow("riwayat")) t.push(["riwayat", "Riwayat"]);
    return t.length > 1 ? t : [];
  }
  if (tabKey === "pelanggan") {
    return admin ? [["list", "List Customer"], ["poin", "Poin Customer"]] : [];
  }
  if (tabKey === "stok") {
    return [["produk", "List Produk"], ["riwayat", "Riwayat"]];
  }
  if (tabKey === "staff") {
    return admin ? [
      ["akun", "Akun Staff"],
      ["poin", "Poin Staff"],
      ["performa", "Performa"],
      ["role", "Role & Akses"]
    ] : [];
  }
  if (tabKey === "pengaturan") {
    const t = [];
    if (allow("produk_kelola") || allow("kategori_kelola") || hasProd || hasCat) t.push(["produk", "Produk"]);
    if (admin) t.push(["diskon", "Diskon"]);
    if (admin) t.push(["cabang", "Cabang"]);
    if (allow("struk_kelola") || hasStruk) t.push(["struk", "Template Struk"]);
    if (admin) t.push(["profil", "Profil Toko"]);
    return t;
  }
  return [];
}



