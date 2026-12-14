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
      const targetCat = String(r.category || "").trim();
      qty = paid.filter(i => {
        const c = String((i.c !== undefined && i.c !== "") ? i.c : (prodCat.get(i.id) || "")).trim();
        return c === targetCat;
      }).reduce((a, i) => a + (+i.qty || 0), 0);
    } else if (r.type === "produk") {
      qty = paid.filter(i => i.id === r.pid).reduce((a, i) => a + (+i.qty || 0), 0);
    }
    if (qty <= 0) continue;
    const mult = r.multiple === false ? (qty >= every ? 1 : 0) : (every === 1 ? qty : Math.floor(qty / every));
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

export function calcDailyStaffPoints(dailyDoc, cfg, products = []) {
  if (!dailyDoc || !cfg || cfg.on === false) return 0;
  const rules = Array.isArray(cfg.rules) ? cfg.rules : [];
  if (!rules.length) return 0;
  if (dailyDoc.prod && typeof dailyDoc.prod === "object") {
    return calcStaffPointsFromDailyProd(dailyDoc.prod, cfg, products);
  }
  return typeof dailyDoc.staffPoints === "number" ? Math.max(0, roundPts(dailyDoc.staffPoints)) : 0;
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

export function staffDisplayName(u, fallback = "") {
  if (!u || typeof u !== "object") return String(u || fallback || "").trim();
  const nick = String(u.panggilan || "").trim();
  const full = String(u.nama || "").trim();
  const user = String(u.username || "").trim();
  return nick || full || user || String(fallback || "").trim();
}

export function calcStaffPerformance(dailyDocs = [], staffList = [], cfg = null, products = [], opts = {}) {
  const branchKey = opts.branchKey || "Semua";
  const q = String(opts.q || "").trim().toLowerCase();
  const prodMap = new Map((products || []).map(p => [p.id, p]));
  const byMap = new Map();
  const addUser = (by, seed = {}) => {
    const key = String(by || "").trim();
    if (!key) return null;
    let cur = byMap.get(key);
    if (!cur) {
      cur = {
        by: key,
        nama: seed.nama || key,
        namaLengkap: seed.namaLengkap || "",
        panggilan: seed.panggilan || "",
        role: seed.role || "",
        active: seed.active !== false,
        branchKeys: Array.isArray(seed.branches) ? seed.branches.slice() : [],
        docBranches: new Set(),
        catMap: new Map(),
        count: 0,
        qty: 0,
        rev: 0,
        pts: 0
      };
      byMap.set(key, cur);
    } else {
      if (seed.nama && cur.nama === cur.by) cur.nama = seed.nama;
      if (seed.namaLengkap && !cur.namaLengkap) cur.namaLengkap = seed.namaLengkap;
      if (seed.panggilan && !cur.panggilan) cur.panggilan = seed.panggilan;
      if (seed.role && !cur.role) cur.role = seed.role;
      if (seed.active === false) cur.active = false;
      if (Array.isArray(seed.branches) && !cur.branchKeys.length) cur.branchKeys = seed.branches.slice();
    }
    return cur;
  };

  (staffList || []).forEach(u => addUser(u.username, {
    nama: staffDisplayName(u, u.username),
    namaLengkap: String(u.nama || "").trim(),
    panggilan: String(u.panggilan || "").trim(),
    role: u.role || "",
    active: u.active !== false,
    branches: u.branches || []
  }));

  (dailyDocs || []).forEach(d => {
    if (!d || !d.by) return;
    if (branchKey !== "Semua" && d.bk && d.bk !== branchKey) return;
    const row = addUser(d.by, { nama: d.byName || d.by });
    if (!row) return;
    if (d.byName && row.nama === row.by) row.nama = d.byName;
    if (d.bk) row.docBranches.add(d.bk);
    const cnt = +d.count || 0, qt = +d.qty || 0, rv = +d.revenue || 0;
    const pt = calcDailyStaffPoints(d, cfg, products);
    row.count += cnt;
    row.qty = roundPts(row.qty + qt);
    row.rev += rv;
    row.pts = roundPts(row.pts + pt);
    Object.entries(d.prod || {}).forEach(([pid, p]) => {
      if (!p) return;
      const pq = +p.q || 0, pr = +p.r || 0;
      if (!pq && !pr) return;
      const cat = String(p.c || (prodMap.get(pid) && prodMap.get(pid).category) || "").trim() || "Tanpa Kategori";
      const curCat = row.catMap.get(cat) || { category: cat, qty: 0, rev: 0 };
      curCat.qty = roundPts(curCat.qty + pq);
      curCat.rev = Math.round(curCat.rev + pr);
      row.catMap.set(cat, curCat);
    });
  });

  const rows = [...byMap.values()]
    .filter(r => r.active || r.count > 0 || r.rev > 0 || r.qty > 0 || r.pts > 0)
    .filter(r => {
      if (branchKey === "Semua") return true;
      return r.role === "admin" || r.branchKeys.includes(branchKey) || r.docBranches.has(branchKey);
    })
    .map(r => {
      const categories = [...r.catMap.values()]
        .filter(c => c.qty > 0 || c.rev > 0)
        .sort((a, b) => (b.rev - a.rev) || (b.qty - a.qty) || a.category.localeCompare(b.category));
      return {
        by: r.by,
        nama: r.nama,
        namaLengkap: r.namaLengkap,
        panggilan: r.panggilan,
        role: r.role,
        active: r.active,
        branchKeys: [...new Set([...r.branchKeys, ...r.docBranches])],
        categories,
        count: r.count,
        qty: r.qty,
        rev: r.rev,
        pts: r.pts,
        avg: r.count > 0 ? Math.round(r.rev / r.count) : 0
      };
    })
    .filter(r => !q || (r.nama + " " + r.namaLengkap + " " + r.panggilan + " " + r.by + " " + r.role).toLowerCase().includes(q))
    .sort((a, b) => (b.rev - a.rev) || (b.count - a.count) || a.nama.localeCompare(b.nama));

  const catTotals = new Map();
  rows.forEach(r => {
    r.categories.forEach(c => {
      const cur = catTotals.get(c.category) || { category: c.category, qty: 0, rev: 0 };
      cur.qty = roundPts(cur.qty + c.qty);
      cur.rev = Math.round(cur.rev + c.rev);
      catTotals.set(c.category, cur);
    });
  });
  const catRevSum = [...catTotals.values()].reduce((a, c) => a + Math.max(0, c.rev), 0);
  const categorySummary = [...catTotals.values()]
    .filter(c => c.qty > 0 || c.rev > 0)
    .sort((a, b) => (b.rev - a.rev) || (b.qty - a.qty) || a.category.localeCompare(b.category))
    .map(c => ({
      ...c,
      share: catRevSum > 0 ? Math.round((Math.max(0, c.rev) / catRevSum) * 1000) / 10 : 0
    }));

  const totals = rows.reduce((acc, r) => ({
    count: acc.count + r.count,
    qty: roundPts(acc.qty + r.qty),
    rev: acc.rev + r.rev,
    pts: roundPts(acc.pts + r.pts),
    activeStaff: acc.activeStaff + (r.count > 0 || r.rev > 0 ? 1 : 0)
  }), { count: 0, qty: 0, rev: 0, pts: 0, activeStaff: 0 });
  totals.avgRevPerStaff = rows.length ? Math.round(totals.rev / rows.length) : 0;
  return { rows, totals, categorySummary };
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

function evalPaketSingle(conds, bonuses, multiple, paid, usedBonusMap = null) {
  if (!Array.isArray(conds) || !conds.length || !Array.isArray(bonuses) || !bonuses.length) return null;
  const round3 = n => Math.round((+n || 0) * 1000) / 1000;
  const lineCat = l => String(l.category !== undefined && l.category !== "" ? l.category : (l.c || "")).trim();
  const baseAvail = paid.map(l => Math.max(0, +l.qty || 0));
  if (usedBonusMap) {
    const usedRem = new Map(usedBonusMap);
    for (let i = 0; i < paid.length; i++) {
      const id = paid[i].id, u = usedRem.get(id) || 0;
      if (u > 0 && baseAvail[i] > 0) {
        const take = Math.min(baseAvail[i], u);
        baseAvail[i] = round3(baseAvail[i] - take);
        usedRem.set(id, round3(u - take));
      }
    }
  }
  const matchCondIdx = c => {
    const targetType = c.targetType || "kategori";
    const reqSet = targetType === "produk" ? new Set(Array.isArray(c.reqIds) ? c.reqIds : []) : null;
    const targetCat = c.category || "";
    const out = [];
    for (let i = 0; i < paid.length; i++) {
      const l = paid[i];
      if (targetType === "semua" || (targetType === "produk" ? reqSet.has(l.id) : lineCat(l) === targetCat)) out.push(i);
    }
    return out;
  };
  const fixedProdIds = new Set();
  for (const b of bonuses) {
    if (!b || b.source === "condition" || b.source === "category") continue;
    if (b.id) fixedProdIds.add(b.id);
    if (Array.isArray(b.ids)) b.ids.forEach(id => { if (id) fixedProdIds.add(id); });
  }
  const bonusCats = new Set(bonuses.filter(b => b && b.source === "category" && b.category).map(b => String(b.category).trim()));

  const runAtMult = m => {
    const avail = baseAvail.slice();
    const condMeta = [];
    for (let ci = 0; ci < conds.length; ci++) {
      const c = conds[ci], minQty = +c.minQty || 0;
      if (!(minQty > 0)) return null;
      const needPaid = round3(minQty * m);
      const candIdx = matchCondIdx(c).filter(i => avail[i] > 0);
      let poolIdx = candIdx, matchedPrice = null;
      if (c.samePrice) {
        const byPrice = new Map();
        for (const i of candIdx) {
          const pr = Math.round(+paid[i].price || 0);
          if (!byPrice.has(pr)) byPrice.set(pr, { qty: 0, idxs: [] });
          const g = byPrice.get(pr);
          g.qty = round3(g.qty + avail[i]);
          g.idxs.push(i);
        }
        const condBonusNeed = round3(bonuses.filter(b => b && b.source === "condition" && +b.condIdx === ci).reduce((a, b) => a + (+b.qty || 0) * m, 0));
        const catBonusNeed = c.targetType === "kategori"
          ? round3(bonuses.filter(b => b && b.source === "category" && b.category === c.category).reduce((a, b) => a + (+b.qty || 0) * m, 0))
          : 0;
        const extraNeed = round3(condBonusNeed + catBonusNeed);
        const passing = [...byPrice.entries()]
          .map(([pr, g]) => ({ pr, qty: g.qty, idxs: g.idxs }))
          .filter(g => g.qty >= needPaid)
          .sort((a, b) => ((b.qty >= round3(needPaid + extraNeed) ? 1 : 0) - (a.qty >= round3(needPaid + extraNeed) ? 1 : 0)) || ((b.qty - needPaid) - (a.qty - needPaid)) || (a.pr - b.pr));
        if (!passing.length) return null;
        poolIdx = passing[0].idxs;
        matchedPrice = passing[0].pr;
      } else {
        const tot = round3(candIdx.reduce((a, i) => a + avail[i], 0));
        if (tot < needPaid) return null;
      }
      const qualQty = round3(poolIdx.reduce((a, i) => a + baseAvail[i], 0));
      const sortedPaid = poolIdx.slice().sort((ia, ib) => {
        const fa = fixedProdIds.has(paid[ia].id) ? 1 : 0, fb = fixedProdIds.has(paid[ib].id) ? 1 : 0;
        if (fa !== fb) return fa - fb;
        const ca = bonusCats.has(lineCat(paid[ia])) ? 1 : 0, cb = bonusCats.has(lineCat(paid[ib])) ? 1 : 0;
        if (ca !== cb) return ca - cb;
        return (+paid[ib].price || 0) - (+paid[ia].price || 0);
      });
      let remPaid = needPaid;
      for (const i of sortedPaid) {
        if (remPaid <= 0) break;
        const take = Math.min(avail[i], remPaid);
        avail[i] = round3(avail[i] - take);
        remPaid = round3(remPaid - take);
      }
      condMeta.push({ cond: c, minQty, qualQty, poolIdx, matchedPrice });
    }

    const claimedById = new Map(), granted = [], applied = [], missing = [];
    let discount = 0;
    const takeFromIdxs = (idxs, needQty) => {
      const sorted = idxs.slice().sort((ia, ib) => (+paid[ia].price || 0) - (+paid[ib].price || 0));
      const haveQty = round3(sorted.reduce((a, i) => a + avail[i], 0));
      const freeQty = Math.min(haveQty, needQty);
      let rem = freeQty, itemDisc = 0;
      for (const i of sorted) {
        if (rem <= 0) break;
        const take = Math.min(avail[i], rem);
        if (take > 0) {
          avail[i] = round3(avail[i] - take);
          itemDisc += Math.round((+paid[i].price || 0) * take);
          const id = paid[i].id;
          claimedById.set(id, round3((claimedById.get(id) || 0) + take));
          rem = round3(rem - take);
        }
      }
      discount += itemDisc;
      return { haveQty, freeQty, itemDisc };
    };

    for (const b of bonuses) {
      if (!b || b.source !== "condition") continue;
      const cm = condMeta[+b.condIdx], needQty = round3((+b.qty || 0) * m);
      if (!cm || !(needQty > 0)) continue;
      const { haveQty, freeQty, itemDisc } = takeFromIdxs(cm.poolIdx, needQty);
      if (freeQty > 0) applied.push({ source: "condition", condIdx: +b.condIdx, needQty, freeQty, discount: itemDisc });
      if (haveQty < needQty) missing.push({ source: "condition", condIdx: +b.condIdx, needQty, haveQty, remainingQty: round3(needQty - haveQty) });
    }

    const prodNeed = new Map();
    const prodMultiBonuses = [];
    for (const b of bonuses) {
      if (!b || b.source === "condition" || b.source === "category") continue;
      const bq = round3((+b.qty || 0) * m);
      if (!(bq > 0)) continue;
      const bIds = Array.isArray(b.ids) && b.ids.length ? [...new Set(b.ids.filter(Boolean))] : (b.id ? [b.id] : []);
      if (!bIds.length) continue;
      if (bIds.length === 1) prodNeed.set(bIds[0], round3((prodNeed.get(bIds[0]) || 0) + bq));
      else prodMultiBonuses.push({ ids: bIds, needQty: bq });
    }
    for (const [id, needQty] of prodNeed.entries()) {
      granted.push({ id, qty: needQty });
      const idxs = [];
      for (let i = 0; i < paid.length; i++) if (paid[i].id === id) idxs.push(i);
      const { haveQty, freeQty, itemDisc } = takeFromIdxs(idxs, needQty);
      if (freeQty > 0) applied.push({ id, needQty, freeQty, discount: itemDisc });
      if (haveQty < needQty) missing.push({ id, needQty, haveQty, remainingQty: round3(needQty - haveQty) });
    }
    for (const mb of prodMultiBonuses) {
      const idSet = new Set(mb.ids);
      granted.push({ source: "product", ids: mb.ids, qty: mb.needQty });
      const idxs = [];
      for (let i = 0; i < paid.length; i++) if (idSet.has(paid[i].id)) idxs.push(i);
      const { haveQty, freeQty, itemDisc } = takeFromIdxs(idxs, mb.needQty);
      if (freeQty > 0) applied.push({ source: "product", ids: mb.ids, needQty: mb.needQty, freeQty, discount: itemDisc });
      if (haveQty < mb.needQty) missing.push({ source: "product", ids: mb.ids, needQty: mb.needQty, haveQty, remainingQty: round3(mb.needQty - haveQty) });
    }

    const catNeed = new Map();
    for (const b of bonuses) {
      if (!b || b.source !== "category" || !b.category) continue;
      const cat = String(b.category).trim(), bq = round3((+b.qty || 0) * m);
      if (cat && bq > 0) catNeed.set(cat, round3((catNeed.get(cat) || 0) + bq));
    }
    for (const [cat, needQty] of catNeed.entries()) {
      granted.push({ source: "category", category: cat, qty: needQty });
      const idxs = [];
      for (let i = 0; i < paid.length; i++) if (lineCat(paid[i]) === cat) idxs.push(i);
      const { haveQty, freeQty, itemDisc } = takeFromIdxs(idxs, needQty);
      if (freeQty > 0) applied.push({ source: "category", category: cat, needQty, freeQty, discount: itemDisc });
      if (haveQty < needQty) missing.push({ source: "category", category: cat, needQty, haveQty, remainingQty: round3(needQty - haveQty) });
    }

    const condSum = round3(condMeta.reduce((a, r) => a + r.minQty, 0));
    return {
      condSum,
      result: { qualQty: condMeta[0].qualQty, matchedTier: { minQty: condMeta[0].minQty }, matched: true, mult: m, granted, applied, missing, discount, claimedById }
    };
  };

  const base = runAtMult(1);
  if (!base) return null;
  if (multiple !== true) return base;
  const maxMult = Math.max(1, Math.min(100, ...conds.map(c => {
    const mq = +c.minQty || 0;
    if (!(mq > 0)) return 1;
    const tot = round3(matchCondIdx(c).reduce((a, i) => a + baseAvail[i], 0));
    return Math.floor(tot / mq);
  })));
  let best = base;
  for (let m = 2; m <= maxMult; m++) {
    const cur = runAtMult(m);
    if (!cur) break;
    if (cur.result.discount > best.result.discount || (cur.result.discount === best.result.discount && m > best.result.mult)) best = cur;
  }
  return best;
}

export function evalPromoBonus(p, lines = [], sub = 0, usedBonusMap = null) {
  const empty = { qualQty: 0, matchedTier: null, matched: false, mult: 0, granted: [], applied: [], missing: [], discount: 0, claimedById: new Map() };
  if (!p || (p.type !== "gratis_produk" && p.type !== "paket_gratis" && p.type !== "paket_gratis_bertingkat")) return empty;
  if (sub < (p.min || 0)) return empty;
  const paid = (lines || []).filter(l => l && !l.free && (+l.qty || 0) > 0);
  if (!paid.length) return empty;

  if (p.type === "paket_gratis") {
    const res = evalPaketSingle(p.conditions, p.bonuses, p.multiple, paid, usedBonusMap);
    return res ? res.result : empty;
  }

  if (p.type === "paket_gratis_bertingkat") {
    const tiers = Array.isArray(p.tiers) ? p.tiers : [];
    const candidates = [];
    tiers.forEach((tier, idx) => {
      if (!tier) return;
      const ev = evalPaketSingle(tier.conditions, tier.bonuses, p.multiple, paid, usedBonusMap);
      if (ev) candidates.push({ idx, tier, condSum: ev.condSum, res: ev.result });
    });
    if (!candidates.length) return empty;
    candidates.sort((a, b) => (b.res.discount - a.res.discount) || (b.idx - a.idx) || (b.condSum - a.condSum));
    const win = candidates[0];
    return { ...win.res, matchedTier: win.tier };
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
  if (p.type === "gratis_produk" || p.type === "paket_gratis" || p.type === "paket_gratis_bertingkat") return evalPromoBonus(p, lines, sub, usedBonusMap).discount;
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

export function bottleWeightOf(p, bk = "") {
  if (!p) return 0;
  if (bk && p.bottleBy && typeof p.bottleBy === "object" && Object.prototype.hasOwnProperty.call(p.bottleBy, bk)) {
    const v = p.bottleBy[bk];
    if (typeof v === "number" && Number.isFinite(v)) return Math.max(0, v);
  }
  return typeof p.bottleG === "number" && Number.isFinite(p.bottleG) ? Math.max(0, p.bottleG) : 0;
}

export function calcBibitMlFromWeight(grossG, bottleG, gPerMl) {
  const gml = +gPerMl || 0;
  if (!(gml > 0)) return null;
  return Math.max(0, Math.round((((+grossG || 0) - (+bottleG || 0)) / gml) * 10) / 10);
}

export function parseImportDecimal(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  const raw = String(v).trim();
  if (!raw) return null;
  let c = raw.replace(/[^\d.,-]/g, "");
  if (!c || c === "-" || c === "." || c === ",") return null;
  const hasDot = c.includes(".");
  const hasComma = c.includes(",");
  if (hasDot && hasComma) {
    if (c.lastIndexOf(",") > c.lastIndexOf(".")) c = c.replace(/\./g, "").replace(/,/g, ".");
    else c = c.replace(/,/g, "");
  } else if (hasComma) {
    const commas = (c.match(/,/g) || []).length;
    c = commas > 1 ? c.replace(/,/g, "") : c.replace(/,/g, ".");
  } else if (hasDot) {
    const dots = (c.match(/\./g) || []).length;
    if (dots > 1) c = c.replace(/\./g, "");
  }
  const n = parseFloat(c);
  return Number.isFinite(n) ? n : null;
}

export function parseImportPrice(v) {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return Number.isFinite(v) ? Math.round(v) : null;
  const raw = String(v).trim();
  if (!raw) return null;
  const cleaned = raw.replace(/rp/gi, "").trim();
  if (/^-?\d{1,3}(\.\d{3})+$/.test(cleaned)) return parseInt(cleaned.replace(/\./g, ""), 10);
  if (/^-?\d{1,3}(,\d{3})+$/.test(cleaned)) return parseInt(cleaned.replace(/,/g, ""), 10);
  const dec = parseImportDecimal(raw);
  return dec === null ? null : Math.round(dec);
}

export function parseProductImportRows(rawRows = [], { products = [], branches = [] } = {}) {
  const brShort = b => String((b && (b.name || b.key)) || "").replace(/^parfum sarjana\s*/i, "") || (b && b.name) || "";
  const normHdr = s => String(s || "").toLowerCase().replace(/\((g|gr|gram|ml|pcs|info)\)/gi, "").replace(/[^a-z0-9]/g, "");
  const normVal = s => String(s || "").toLowerCase().replace(/[^a-z0-9]/g, "");

  const brIndex = (branches || []).map(b => ({
    key: b.key,
    tokens: [...new Set([normVal(b.key), normVal(brShort(b)), normVal(b.name)].filter(Boolean))]
  }));
  const findBranch = tok => {
    if (!tok) return null;
    return brIndex.find(b => b.tokens.includes(tok)) || null;
  };

  const alias = {
    id: ["id", "idproduk"],
    sku: ["sku", "kode", "kodesku", "kodeproduk"],
    name: ["nama", "namaproduk", "name", "produk", "namaparfum", "aroma"],
    category: ["kategori", "category", "kat"],
    price: ["harga", "price", "hargajual"],
    gPerMl: ["grml", "gperml", "gml", "gramperml", "beratjenis", "densitas", "1mlberapagram", "1mlgram"],
    cabang: ["cabang", "branch", "namacabang", "kodecabang"],
    genericBottle: ["beratbotol", "beratbotolbibit", "beratbotolkosong", "bottleg", "botol", "tare"],
    genericStock: ["stok", "stock", "qty", "jumlah"]
  };
  const botPrefixes = ["beratbotol", "botolkosong", "bottleg", "botol", "tare"];
  const stkPrefixes = ["stok", "stock", "qty"];

  const byId = new Map((products || []).map(p => [p.id, p]));
  const bySku = new Map((products || []).filter(p => p.sku).map(p => [String(p.sku).toLowerCase(), p]));

  const rows = new Map();
  const errs = [];

  (rawRows || []).forEach((r, i) => {
    if (!r || typeof r !== "object") return;
    const o = {};
    const rowBot = {};
    const rowBotPresent = new Set();
    const rowStk = {};
    let hasGmlCol = false;
    let hasCabangCol = false;
    let hasCatCol = false;

    Object.entries(r).forEach(([k, v]) => {
      const nk = normHdr(k);
      if (!nk) return;
      let matched = false;
      for (const f in alias) {
        if (alias[f].includes(nk)) {
          o[f] = v;
          if (f === "gPerMl") hasGmlCol = true;
          if (f === "cabang") hasCabangCol = true;
          if (f === "category") hasCatCol = true;
          matched = true;
          break;
        }
      }
      if (matched) return;
      for (const pref of botPrefixes) {
        if (nk.startsWith(pref)) {
          const br = findBranch(nk.slice(pref.length));
          if (br) {
            rowBotPresent.add(br.key);
            rowBot[br.key] = v;
            matched = true;
            break;
          }
        }
      }
      if (matched) return;
      for (const pref of stkPrefixes) {
        if (nk.startsWith(pref)) {
          const br = findBranch(nk.slice(pref.length));
          if (br) {
            rowStk[br.key] = v;
            matched = true;
            break;
          }
        }
      }
    });

    const name = String(o.name || "").trim();
    const sku = String(o.sku || "").trim();
    const id = String(o.id || "").trim();
    const rowLine = i + 2;

    if (!name && !sku && !id && (o.price === undefined || o.price === "")) return;
    if (!name) return errs.push(`Baris ${rowLine}: nama kosong`);

    const parsedPrice = o.price === undefined || o.price === "" ? null : parseImportPrice(o.price);
    if (o.price !== undefined && o.price !== "" && parsedPrice === null) {
      return errs.push(`Baris ${rowLine} (${name}): harga tidak valid`);
    }
    if (parsedPrice !== null && parsedPrice < 0) {
      return errs.push(`Baris ${rowLine} (${name}): harga negatif`);
    }

    let gml = null;
    if (hasGmlCol) {
      const rawGml = String(o.gPerMl ?? "").trim();
      if (rawGml === "") gml = 0;
      else {
        gml = parseImportDecimal(o.gPerMl);
        if (gml === null || gml < 0) return errs.push(`Baris ${rowLine} (${name}): gr/ml tidak valid`);
      }
    }

    const rowBotParsed = {};
    const rowBotCols = new Set(rowBotPresent);
    for (const [bk, val] of Object.entries(rowBot)) {
      const s = String(val ?? "").trim();
      if (s === "") {
        rowBotParsed[bk] = null;
      } else {
        const d = parseImportDecimal(val);
        if (d === null || d < 0) return errs.push(`Baris ${rowLine} (${name}): berat botol tidak valid`);
        rowBotParsed[bk] = Math.round(d * 100) / 100;
      }
    }

    const rowStkParsed = {};
    for (const [bk, val] of Object.entries(rowStk)) {
      const s = String(val ?? "").trim();
      if (s === "") continue;
      const d = parseImportDecimal(val);
      if (d === null) return errs.push(`Baris ${rowLine} (${name}): stok tidak valid`);
      rowStkParsed[bk] = d;
    }

    const cabRaw = String(o.cabang || "").trim();
    if (hasCabangCol && cabRaw) {
      const br = findBranch(normVal(cabRaw));
      if (!br) return errs.push(`Baris ${rowLine} (${name}): cabang "${cabRaw}" tidak dikenal`);
      if (o.genericBottle !== undefined) {
        rowBotCols.add(br.key);
        const s = String(o.genericBottle ?? "").trim();
        if (s === "") rowBotParsed[br.key] = null;
        else {
          const d = parseImportDecimal(o.genericBottle);
          if (d === null || d < 0) return errs.push(`Baris ${rowLine} (${name}): berat botol tidak valid`);
          rowBotParsed[br.key] = Math.round(d * 100) / 100;
        }
      }
      if (o.genericStock !== undefined && String(o.genericStock ?? "").trim() !== "") {
        const d = parseImportDecimal(o.genericStock);
        if (d === null) return errs.push(`Baris ${rowLine} (${name}): stok tidak valid`);
        rowStkParsed[br.key] = d;
      }
    } else if (!hasCabangCol && o.genericBottle !== undefined && String(o.genericBottle ?? "").trim() !== "") {
      const d = parseImportDecimal(o.genericBottle);
      if (d === null || d < 0) return errs.push(`Baris ${rowLine} (${name}): berat botol tidak valid`);
      const rounded = Math.round(d * 100) / 100;
      (branches || []).forEach(b => {
        if (!rowBotCols.has(b.key)) {
          rowBotCols.add(b.key);
          rowBotParsed[b.key] = rounded;
        }
      });
    }

    const mergeKey = id || (sku ? "sku:" + sku.toLowerCase() : (hasCabangCol ? "name:" + name.toLowerCase() : "row" + i));
    let entry = rows.get(mergeKey);
    if (!entry) {
      entry = {
        rowLine,
        id,
        sku,
        name,
        category: hasCatCol ? String(o.category || "").trim() : undefined,
        price: parsedPrice,
        hasGmlCol,
        gPerMl: gml,
        bottleBy: {},
        bottleCols: new Set(),
        stockBy: {}
      };
      rows.set(mergeKey, entry);
    } else {
      if (parsedPrice !== null) entry.price = parsedPrice;
      if (hasCatCol && entry.category === undefined) entry.category = String(o.category || "").trim();
      if (hasGmlCol) {
        entry.hasGmlCol = true;
        if (gml !== null) entry.gPerMl = gml;
      }
    }

    rowBotCols.forEach(bk => entry.bottleCols.add(bk));
    for (const [bk, val] of Object.entries(rowBotParsed)) {
      entry.bottleBy[bk] = val;
    }
    for (const [bk, val] of Object.entries(rowStkParsed)) {
      entry.stockBy[bk] = val;
    }
  });

  const list = [];
  for (const r of rows.values()) {
    const ex = byId.get(r.id) || (r.sku && bySku.get(r.sku.toLowerCase())) || null;
    if (r.price === null) {
      if (ex && typeof ex.price === "number") r.price = ex.price;
      else { errs.push(`Baris ${r.rowLine} (${r.name}): harga kosong`); continue; }
    }
    const effGml = r.hasGmlCol ? (r.gPerMl || 0) : (ex ? (+ex.gPerMl || 0) : 0);
    const hasPositiveBottle = Object.values(r.bottleBy).some(v => typeof v === "number" && v > 0);
    if (hasPositiveBottle && !(effGml > 0)) {
      errs.push(`Baris ${r.rowLine} (${r.name}): isi 'gr/ml' jika berat botol diisi`);
      continue;
    }
    const cleanBot = {};
    for (const bk of r.bottleCols) {
      const v = r.bottleBy[bk];
      if (effGml > 0) cleanBot[bk] = typeof v === "number" ? v : 0;
    }
    const cleanStk = {};
    for (const [bk, v] of Object.entries(r.stockBy)) {
      cleanStk[bk] = effGml > 0 ? Math.round(v * 10) / 10 : Math.round(v);
    }
    list.push({
      id: r.id,
      sku: r.sku,
      name: r.name,
      category: r.category !== undefined ? r.category : (ex ? (ex.category || "") : ""),
      price: r.price,
      hasGmlCol: r.hasGmlCol,
      gPerMl: r.hasGmlCol ? (r.gPerMl || 0) : null,
      bottleBy: cleanBot,
      bottleCols: [...r.bottleCols],
      stockBy: cleanStk,
      ex
    });
  }

  return { list, errs };
}

export function calcStaffOwnSummary(dailyDocs = [], { username = "", cat = "Semua", prod = "" } = {}) {
  const u = String(username || "").trim();
  const pq = String(prod || "").trim().toLowerCase();
  const itemFilter = cat !== "Semua" || !!pq;
  let rev = 0, qty = 0, count = 0, tunai = 0, qris = 0, transfer = 0, other = 0;

  (dailyDocs || []).forEach(x => {
    if (!x || !u || x.by !== u) return;
    if (itemFilter) {
      Object.values(x.prod || {}).forEach(p => {
        if (!p) return;
        const okCat = cat === "Semua" || p.c === cat;
        const okProd = !pq || String(p.n || "").toLowerCase().includes(pq);
        if (okCat && okProd) {
          rev += (+p.r || 0);
          qty = roundPts(qty + (+p.q || 0));
        }
      });
    } else {
      rev += (+x.revenue || 0);
      qty = roundPts(qty + (+x.qty || 0));
      count += (+x.count || 0);
      Object.entries(x.methods || {}).forEach(([m, v]) => {
        const amt = +v || 0;
        if (!amt) return;
        const ml = String(m || "").trim().toLowerCase();
        if (ml === "tunai") tunai += amt;
        else if (ml === "qris") qris += amt;
        else if (ml === "transfer") transfer += amt;
        else other += amt;
      });
    }
  });

  return { itemFilter, rev: Math.round(rev), qty, count, tunai: Math.round(tunai), qris: Math.round(qris), transfer: Math.round(transfer), other: Math.round(other) };
}

export function filterStaffOwnSales(sales = [], { username = "", dayStart = 0, dayEnd = Infinity, q = "" } = {}) {
  const u = String(username || "").trim();
  const qs = String(q || "").trim().toLowerCase();
  return (sales || []).filter(x => {
    if (!x || !u || x.by !== u) return false;
    const t = +x.ts || 0;
    if (t < dayStart || t >= dayEnd) return false;
    if (!qs) return true;
    const mName = x.member ? String(x.member.name || "").toLowerCase() : "";
    const mPhone = x.member ? String(x.member.phone || "").toLowerCase() : "";
    const hasItem = Array.isArray(x.items) && x.items.some(i => String(i.name || "").toLowerCase().includes(qs));
    return String(x.id || "").toLowerCase().includes(qs) || mName.includes(qs) || mPhone.includes(qs) || hasItem;
  });
}

export function formatThousandDots(val, { allowDecimal = false, allowNegative = false } = {}) {
  if (val === null || val === undefined || val === "") return "";
  if (typeof val === "number") {
    if (!Number.isFinite(val)) return "";
    const neg = allowNegative && val < 0;
    const abs = Math.abs(val);
    if (allowDecimal) {
      const [intPart, decPart] = String(abs).split(".");
      const grouped = intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
      return (neg ? "-" : "") + grouped + (decPart ? "," + decPart : "");
    }
    const grouped = String(Math.round(abs)).replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    return (neg ? "-" : "") + grouped;
  }
  const s = String(val).trim();
  if (!s) return "";
  const neg = allowNegative && s.startsWith("-");
  const body = s.startsWith("-") ? s.slice(1) : s;
  if (allowDecimal) {
    const commaIdx = body.indexOf(",");
    const hasComma = commaIdx >= 0;
    const rawInt = (hasComma ? body.slice(0, commaIdx) : body).replace(/\D/g, "");
    const rawDec = hasComma ? body.slice(commaIdx + 1).replace(/\D/g, "") : "";
    const normInt = rawInt ? rawInt.replace(/^0+(?=\d)/, "") : (hasComma ? "0" : "");
    const grouped = normInt.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
    if (!grouped && !hasComma) return neg ? "-" : "";
    return (neg ? "-" : "") + grouped + (hasComma ? "," + rawDec : "");
  }
  const digits = body.replace(/\D/g, "");
  if (!digits) return neg ? "-" : "";
  const normInt = digits.replace(/^0+(?=\d)/, "");
  return (neg ? "-" : "") + normInt.replace(/\B(?=(\d{3})+(?!\d))/g, ".");
}

export function parseFormattedNumber(val, { allowDecimal = false, allowNegative = false } = {}) {
  if (val === null || val === undefined) return null;
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  const s = String(val).trim();
  if (!s) return null;
  const neg = allowNegative && s.startsWith("-");
  const body = s.startsWith("-") ? s.slice(1) : s;
  if (allowDecimal) {
    const cleaned = body.replace(/\./g, "").replace(",", ".").replace(/[^0-9.]/g, "");
    if (!cleaned || cleaned === ".") return null;
    const firstDot = cleaned.indexOf(".");
    const normalized = firstDot >= 0
      ? cleaned.slice(0, firstDot + 1) + cleaned.slice(firstDot + 1).replace(/\./g, "")
      : cleaned;
    const num = parseFloat((neg ? "-" : "") + normalized);
    return Number.isFinite(num) ? num : null;
  }
  const digits = body.replace(/\D/g, "");
  if (!digits) return null;
  const num = Number((neg ? "-" : "") + digits);
  return Number.isFinite(num) ? num : null;
}

export const APPROVAL_OPS = ["stok_masuk", "stok_keluar", "opname", "cash_masuk", "cash_keluar", "audit_cash"];
export const OP_LABELS = {
  stok_masuk: "Stok Masuk",
  stok_keluar: "Stok Keluar",
  opname: "Stok Opname",
  cash_masuk: "Cash Masuk",
  cash_keluar: "Cash Keluar",
  audit_cash: "Audit Cash"
};

export function requiresAdminApproval(isAdmin, opKind) {
  return !isAdmin && APPROVAL_OPS.includes(opKind);
}

export function calcNotifStockDelta(item) {
  if (!item) return 0;
  if (typeof item.diff === "number" && Number.isFinite(item.diff)) {
    return roundPts(item.diff);
  }
  const hasBefore = typeof item.before === "number" && Number.isFinite(item.before);
  const hasAfter = typeof item.after === "number" && Number.isFinite(item.after);
  if (item.opType === "in") {
    const q = Math.abs(+item.qty || (hasBefore && hasAfter ? item.after - item.before : 0) || 0);
    return roundPts(q);
  }
  if (item.opType === "out") {
    const q = Math.abs(+item.qty || (hasBefore && hasAfter ? item.before - item.after : 0) || 0);
    return roundPts(-q);
  }
  if (hasBefore && hasAfter) {
    return roundPts(item.after - item.before);
  }
  return roundPts(+item.qty || 0);
}

export function filterNotificationsForUser(notifs = [], { isAdmin = false, branchKey = "", allowedBranches = [], status = "all", kind = "all", q = "" } = {}) {
  const qs = String(q || "").trim().toLowerCase();
  const branchSet = new Set((allowedBranches || []).filter(Boolean));
  const resolvedReqIds = new Set();
  (notifs || []).forEach(n => {
    if (n && n.reqId && ["approved", "rejected", "applied"].includes(n.status)) {
      resolvedReqIds.add(n.reqId);
    }
  });
  return (notifs || []).filter(n => {
    if (!n || !APPROVAL_OPS.includes(n.kind)) return false;
    if (n.kind === "penjualan" || n.src === "penjualan" || n.cat === "penjualan") return false;
    if (n.status === "pending" && n.reqId && resolvedReqIds.has(n.reqId)) return false;
    if (!isAdmin) {
      if (branchKey) {
        if (n.bk !== branchKey) return false;
      } else if (branchSet.size) {
        if (!branchSet.has(n.bk)) return false;
      } else {
        return false;
      }
      if (n.status === "pending") return false;
    }
    if (status && status !== "all") {
      if (status === "changes") {
        if (!["approved", "rejected", "applied"].includes(n.status)) return false;
      } else if (n.status !== status) {
        return false;
      }
    }
    if (kind && kind !== "all") {
      if (kind === "stok") {
        if (!["stok_masuk", "stok_keluar", "opname"].includes(n.kind)) return false;
      } else if (kind === "cash") {
        if (!["cash_masuk", "cash_keluar", "audit_cash"].includes(n.kind)) return false;
      } else if (n.kind !== kind) {
        return false;
      }
    }
    if (!qs) return true;
    const hay = [
      OP_LABELS[n.kind] || n.kind,
      n.branch,
      n.bk,
      n.byName,
      n.by,
      n.actorName,
      n.summary,
      n.note,
      n.reviewNote
    ].filter(Boolean).join(" ").toLowerCase();
    return hay.includes(qs);
  });
}


