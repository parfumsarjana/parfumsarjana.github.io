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

function matchCondLines(paid, c) {
  const targetType = c.targetType || "kategori";
  const reqSet = targetType === "produk" ? new Set(Array.isArray(c.reqIds) ? c.reqIds : []) : null;
  const targetCat = c.category || "";
  return paid.filter(l => {
    if (targetType === "semua") return true;
    if (targetType === "produk") return reqSet.has(l.id);
    const cat = l.category !== undefined && l.category !== "" ? l.category : (l.c || "");
    return cat === targetCat;
  });
}

function takeCheapestDiscount(lines, needQty) {
  let rem = Math.max(0, +needQty || 0), disc = 0;
  const sorted = lines.slice().sort((a, b) => (+a.price || 0) - (+b.price || 0));
  for (const l of sorted) {
    if (rem <= 0) break;
    const take = Math.min(+l.qty || 0, rem);
    disc += Math.round((+l.price || 0) * take);
    rem = Math.round((rem - take) * 1000) / 1000;
  }
  return disc;
}

export function evalPromoBonus(p, lines = [], sub = 0, usedBonusMap = null) {
  const empty = { qualQty: 0, matchedTier: null, matched: false, mult: 0, granted: [], applied: [], missing: [], discount: 0, claimedById: new Map() };
  if (!p || (p.type !== "gratis_produk" && p.type !== "paket_gratis")) return empty;
  if (sub < (p.min || 0)) return empty;
  const paid = (lines || []).filter(l => l && !l.free && (+l.qty || 0) > 0);
  if (!paid.length) return empty;

  if (p.type === "paket_gratis") {
    const conds = Array.isArray(p.conditions) ? p.conditions : [];
    const bonuses = Array.isArray(p.bonuses) ? p.bonuses : [];
    if (!conds.length || !bonuses.length) return empty;
    const condRes = [];
    for (const c of conds) {
      const minQty = +c.minQty || 0;
      if (!(minQty > 0)) return empty;
      const mLines = matchCondLines(paid, c);
      let qualQty = 0, matchedLines = mLines, matchedPrice = null;
      if (c.samePrice) {
        const byPrice = new Map();
        for (const l of mLines) {
          const pr = Math.round(+l.price || 0);
          if (!byPrice.has(pr)) byPrice.set(pr, { qty: 0, lines: [] });
          const g = byPrice.get(pr);
          g.qty += (+l.qty || 0);
          g.lines.push(l);
        }
        const passing = [...byPrice.entries()]
          .map(([pr, g]) => ({ pr, qty: Math.round(g.qty * 1000) / 1000, lines: g.lines }))
          .filter(g => g.qty >= minQty)
          .sort((a, b) => a.pr - b.pr);
        if (!passing.length) return empty;
        qualQty = passing[0].qty;
        matchedLines = passing[0].lines;
        matchedPrice = passing[0].pr;
      } else {
        qualQty = Math.round(mLines.reduce((a, l) => a + (+l.qty || 0), 0) * 1000) / 1000;
        if (qualQty < minQty) return empty;
      }
      condRes.push({ cond: c, minQty, qualQty, matchedLines, matchedPrice });
    }
    const mult = p.multiple === true ? Math.max(1, Math.min(...condRes.map(r => Math.floor(r.qualQty / r.minQty)))) : 1;
    const claimedById = new Map();
    const granted = [], applied = [], missing = [];
    let discount = 0;

    // 1. Condition-based bonuses first (deducted from qualifying lines)
    for (const b of bonuses) {
      if (!b || b.source !== "condition") continue;
      const cr = condRes[+b.condIdx];
      const qty = Math.round((+b.qty || 0) * mult * 1000) / 1000;
      if (!cr || !(qty > 0)) continue;
      const freeQty = Math.min(cr.qualQty, qty);
      const itemDisc = cr.matchedPrice !== null
        ? Math.round(freeQty * cr.matchedPrice)
        : takeCheapestDiscount(cr.matchedLines, freeQty);
      discount += itemDisc;
      // Track claimed qty against matching lines sorted cheapest first
      let rem = freeQty;
      for (const l of cr.matchedLines.slice().sort((a, x) => (+a.price || 0) - (+x.price || 0))) {
        if (rem <= 0) break;
        const already = (usedBonusMap ? (usedBonusMap.get(l.id) || 0) : 0) + (claimedById.get(l.id) || 0);
        const avail = Math.max(0, (+l.qty || 0) - already);
        const take = Math.min(avail, rem);
        if (take > 0) claimedById.set(l.id, Math.round(((claimedById.get(l.id) || 0) + take) * 1000) / 1000);
        rem = Math.round((rem - take) * 1000) / 1000;
      }
      if (freeQty > 0) applied.push({ source: "condition", condIdx: +b.condIdx, needQty: qty, freeQty, discount: itemDisc });
    }

    // 2. Fixed-product bonuses (must be input to cart by cashier)
    const prodNeed = new Map();
    for (const b of bonuses) {
      if (!b || b.source === "condition" || !b.id) continue;
      const bq = Math.round((+b.qty || 0) * mult * 1000) / 1000;
      if (bq > 0) prodNeed.set(b.id, Math.round(((prodNeed.get(b.id) || 0) + bq) * 1000) / 1000);
    }
    for (const [id, needQty] of prodNeed.entries()) {
      granted.push({ id, qty: needQty });
      const matchLines = paid.filter(l => l.id === id);
      const rawHave = Math.round(matchLines.reduce((a, l) => a + (+l.qty || 0), 0) * 1000) / 1000;
      const usedPrev = (usedBonusMap ? (usedBonusMap.get(id) || 0) : 0) + (claimedById.get(id) || 0);
      const haveQty = Math.max(0, Math.round((rawHave - usedPrev) * 1000) / 1000);
      const freeQty = Math.min(haveQty, needQty);
      const itemDisc = takeCheapestDiscount(matchLines, freeQty);
      discount += itemDisc;
      if (freeQty > 0) {
        claimedById.set(id, Math.round(((claimedById.get(id) || 0) + freeQty) * 1000) / 1000);
        applied.push({ id, needQty, freeQty, discount: itemDisc });
      }
      if (haveQty < needQty) missing.push({ id, needQty, haveQty, remainingQty: Math.round((needQty - haveQty) * 1000) / 1000 });
    }
    return { qualQty: condRes[0].qualQty, matchedTier: { minQty: condRes[0].minQty }, matched: true, mult, granted, applied, missing, discount, claimedById };
  }

  const mLines = matchCondLines(paid, p);
  const qualQty = Math.round(mLines.reduce((a, l) => a + (+l.qty || 0), 0) * 1000) / 1000;
  const validTiers = (Array.isArray(p.tiers) ? p.tiers : [])
    .filter(t => t && (+t.minQty || 0) > 0 && Array.isArray(t.bonuses) && t.bonuses.some(b => b && b.id && (+b.qty || 0) > 0))
    .slice()
    .sort((a, b) => (+b.minQty || 0) - (+a.minQty || 0));
  const matchedTier = validTiers.find(t => qualQty >= (+t.minQty || 0)) || null;
  if (!matchedTier) return { ...empty, qualQty };
  const mult = p.multiple === true ? Math.max(1, Math.floor(qualQty / (+matchedTier.minQty || 1))) : 1;
  const grantedMap = new Map();
  for (const b of matchedTier.bonuses) {
    if (!b || !b.id) continue;
    const bq = Math.round((+b.qty || 0) * mult * 1000) / 1000;
    if (bq > 0) grantedMap.set(b.id, Math.round(((grantedMap.get(b.id) || 0) + bq) * 1000) / 1000);
  }
  const granted = [], applied = [], missing = [], claimedById = new Map();
  let discount = 0;
  for (const [id, needQty] of grantedMap.entries()) {
    granted.push({ id, qty: needQty });
    const matchLines = paid.filter(l => l.id === id);
    const rawHave = Math.round(matchLines.reduce((a, l) => a + (+l.qty || 0), 0) * 1000) / 1000;
    const usedPrev = usedBonusMap ? (usedBonusMap.get(id) || 0) : 0;
    const haveQty = Math.max(0, Math.round((rawHave - usedPrev) * 1000) / 1000);
    const freeQty = Math.min(haveQty, needQty);
    const itemDisc = takeCheapestDiscount(matchLines, freeQty);
    discount += itemDisc;
    if (freeQty > 0) {
      claimedById.set(id, freeQty);
      applied.push({ id, needQty, freeQty, discount: itemDisc });
    }
    if (haveQty < needQty) missing.push({ id, needQty, haveQty, remainingQty: Math.round((needQty - haveQty) * 1000) / 1000 });
  }
  return { qualQty, matchedTier, matched: true, mult, granted, applied, missing, discount, claimedById };
}

export function calcPromo(p, lines = [], sub = 0, usedBonusMap = null) {
  if (!p) return 0;
  if (p.type === "gratis_produk" || p.type === "paket_gratis") return evalPromoBonus(p, lines, sub, usedBonusMap).discount;
  if (p.type === "bundle") {
    if (!p.items || !p.items.length) return 0;
    let n = Infinity, base = 0;
    for (const it of p.items) {
      const l = lines.find(x => x.id === it.id);
      if (!l) return 0;
      n = Math.min(n, Math.floor(l.qty / it.qty));
      base += l.price * it.qty;
    }
    if (!(n > 0 && isFinite(n))) return 0;
    if (p.multiple === false) n = 1;
    return Math.max(0, Math.round((base - p.value) * n));
  }
  if (sub < (p.min || 0)) return 0;
  if (p.type === "persen_produk" || p.type === "nominal_produk") {
    let v = 0;
    const mult = p.multiple !== false;
    const items = Array.isArray(p.items) ? p.items : [];
    const allRule = items.find(it => it && it.id === "__all__") || null;
    const specMap = new Map(items.filter(it => it && it.id && it.id !== "__all__").map(it => [it.id, it]));
    for (const l of (lines || [])) {
      if (!l || l.free || !(l.qty > 0) || !(l.price > 0)) continue;
      const rule = specMap.get(l.id) || allRule;
      if (!rule) continue;
      const lt = Math.round(l.price * l.qty);
      v += p.type === "persen_produk"
        ? Math.round(lt * Math.min(+rule.value || 0, 100) / 100)
        : Math.min(Math.round((+rule.value || 0) * (mult ? l.qty : 1)), lt);
    }
    return v;
  }
  if (p.type === "persen") return Math.round(sub * p.value / 100);
  if (p.multiple === true && (p.min || 0) > 0) return Math.floor(sub / p.min) * p.value;
  return p.value;
}




