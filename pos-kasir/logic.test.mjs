import test from "node:test";
import assert from "node:assert/strict";
import {
  calcStaffPoints,
  calcStaffPointsFromDailyProd,
  validateKasirCheckout,
  sumDenomCounts,
  calcCashAudit,
  isBackdropOutsideClick,
  withTimeout,
  resolveInitialAuth,
  roundPts,
  parsePtsInput,
  resolveLoginBranchSelection,
  calcStaffPerformance,
  getNavSubTabs,
  evalPromoBonus,
  calcPromo
} from "./logic.js";

test("calcStaffPoints calculates product and category rules accurately", () => {
  const products = [
    { id: "p1", category: "Botol" },
    { id: "p2", category: "Bibit" },
    { id: "p3", category: "Bibit" }
  ];
  const cfg = {
    on: true,
    target: 100,
    rules: [
      { id: "r1", type: "produk", pid: "p1", every: 2, points: 5, multiple: true },
      { id: "r2", type: "kategori", category: "Bibit", every: 10, points: 2, multiple: true },
      { id: "r3", type: "kategori", category: "Botol", every: 1, points: 3, multiple: false }
    ]
  };
  const items = [
    { id: "p1", c: "Botol", qty: 5, free: false },
    { id: "p2", c: "Bibit", qty: 15, free: false },
    { id: "p3", c: "Bibit", qty: 10, free: false },
    { id: "p1", c: "Botol", qty: 2, free: true }
  ];
  // p1 paid qty 5 -> floor(5/2)*5 = 10; Bibit total paid qty 25 -> floor(25/10)*2 = 4; Botol single -> 3; total = 17
  assert.equal(calcStaffPoints(items, cfg, products), 17);
  assert.equal(calcStaffPoints(items, { ...cfg, on: false }, products), 0);
});

test("calcStaffPointsFromDailyProd computes points from daily prod summary", () => {
  const cfg = {
    on: true,
    target: 50,
    rules: [{ id: "r1", type: "kategori", category: "Parfum", every: 1, points: 2, multiple: true }]
  };
  const prodMap = {
    a: { n: "A", c: "Parfum", q: 3, r: 150000 },
    b: { n: "B", c: "Aksesoris", q: 4, r: 40000 }
  };
  assert.equal(calcStaffPointsFromDailyProd(prodMap, cfg), 6);
});

test("calcStaffPoints supports decimal points like 0.1 without float noise", () => {
  const cfg = {
    on: true,
    target: 10,
    rules: [{ id: "r1", type: "produk", pid: "p1", every: 1, points: 0.1, multiple: true }]
  };
  assert.equal(calcStaffPoints([{ id: "p1", qty: 1, free: false }], cfg), 0.1);
  assert.equal(calcStaffPoints([{ id: "p1", qty: 3, free: false }], cfg), 0.3);
  assert.equal(parsePtsInput("0.1"), 0.1);
  assert.equal(parsePtsInput("0,25"), 0.25);
  assert.equal(roundPts(0.1 + 0.2), 0.3);
});

test("validateKasirCheckout requires non-empty cart, customer, and sufficient cash", () => {
  assert.deepEqual(validateKasirCheckout({ lines: [], member: { id: "1" }, method: "Tunai", paid: 0, total: 0 }), {
    ok: false,
    error: "Keranjang kosong!"
  });
  assert.deepEqual(validateKasirCheckout({ lines: [{ id: "p1", qty: 1 }], member: null, method: "Tunai", paid: 50000, total: 50000 }), {
    ok: false,
    error: "Pilih customer terlebih dahulu!"
  });
  assert.deepEqual(validateKasirCheckout({ lines: [{ id: "p1", qty: 1 }], member: { id: "0812" }, method: "Tunai", paid: 40000, total: 50000 }), {
    ok: false,
    error: "Uang diterima kurang!"
  });
  assert.deepEqual(validateKasirCheckout({ lines: [{ id: "p1", qty: 1 }], member: { id: "0812" }, method: "QRIS", paid: 0, total: 50000 }), {
    ok: true,
    error: ""
  });
});

test("sumDenomCounts and calcCashAudit compute balances and diffs", () => {
  const realCash = sumDenomCounts({ 100000: 2, 50000: 1, 1000: 3 });
  assert.equal(realCash, 253000);
  assert.deepEqual(calcCashAudit({ sysCash: 250000, realCash }), {
    sys: 250000,
    real: 253000,
    diff: 3000,
    status: "Lebih"
  });
  assert.deepEqual(calcCashAudit({ sysCash: 250000, realCash: 250000 }), {
    sys: 250000,
    real: 250000,
    diff: 0,
    status: "Sesuai"
  });
  assert.deepEqual(calcCashAudit({ sysCash: 250000, realCash: 240000 }), {
    sys: 250000,
    real: 240000,
    diff: -10000,
    status: "Kurang"
  });
  assert.deepEqual(calcCashAudit({ sysCash: 250000, realCash: "" }), {
    sys: 250000,
    real: null,
    diff: null,
    status: "Belum diisi"
  });
});

test("isBackdropOutsideClick detects clicks outside dialog rect", () => {
  const rect = { left: 100, right: 500, top: 100, bottom: 400 };
  assert.equal(isBackdropOutsideClick(rect, 50, 200), true);
  assert.equal(isBackdropOutsideClick(rect, 550, 200), true);
  assert.equal(isBackdropOutsideClick(rect, 200, 50), true);
  assert.equal(isBackdropOutsideClick(rect, 200, 450), true);
  assert.equal(isBackdropOutsideClick(rect, 250, 250), false);
});

test("resolveInitialAuth settles on auth callback, error callback, or timeout", async () => {
  const okRes = await resolveInitialAuth({}, (_auth, cb) => {
    setTimeout(() => cb({ uid: "u1" }), 5);
    return () => {};
  }, 100);
  assert.equal(okRes.user.uid, "u1");
  assert.equal(okRes.timedOut, false);
  assert.equal(okRes.error, null);

  const errRes = await resolveInitialAuth({}, (_auth, _cb, onErr) => {
    setTimeout(() => onErr(new Error("idb blocked")), 5);
    return () => {};
  }, 100);
  assert.equal(errRes.user, null);
  assert.equal(errRes.timedOut, false);
  assert.equal(errRes.error.message, "idb blocked");

  let unsubscribed = false;
  const toRes = await resolveInitialAuth({ currentUser: null }, () => () => { unsubscribed = true; }, 20);
  assert.equal(toRes.user, null);
  assert.equal(toRes.timedOut, true);
  assert.equal(unsubscribed, true);

  await assert.rejects(() => withTimeout(new Promise(() => {}), 20, "Timeout uji"), /Timeout uji/);
});

test("resolveLoginBranchSelection gives admin Akses Penuh option and restores it", () => {
  const branches = [{ key: "ums", name: "UMS", active: true }];
  const freshAdmin = resolveLoginBranchSelection({ branches, me: { role: "admin" }, restore: false });
  assert.equal(freshAdmin.fullOpt.key, "__all__");
  assert.equal(freshAdmin.autoPick, null); // even with 1 branch, admin picks between Akses Penuh and branch

  const restoredFull = resolveLoginBranchSelection({ branches, me: { role: "admin" }, restore: true, savedKey: "__all__" });
  assert.equal(restoredFull.autoPick.key, "__all__");
  assert.equal(restoredFull.autoPick.full, true);

  const freshStaffSingle = resolveLoginBranchSelection({ branches, me: { role: "kasir", branches: ["ums"] }, restore: false });
  assert.equal(freshStaffSingle.fullOpt, null);
  assert.equal(freshStaffSingle.autoPick.key, "ums");
});

test("calcStaffPerformance aggregates transactions, revenue, qty, avg, and points per staff", () => {
  const staffList = [
    { username: "rina", nama: "Rina S", role: "kasir", branches: ["ums"], active: true },
    { username: "budi", nama: "Budi A", role: "kasir", branches: ["uns"], active: true },
    { username: "non", nama: "Nonaktif", role: "kasir", branches: ["ums"], active: false }
  ];
  const dailyDocs = [
    { bk: "ums", by: "rina", byName: "Rina S", count: 4, qty: 10, revenue: 400000, staffPoints: 2.5 },
    { bk: "ums", by: "rina", byName: "Rina S", count: 2, qty: 5, revenue: 200000, prod: { p1: { c: "Parfum", q: 5 } } },
    { bk: "uns", by: "budi", byName: "Budi A", count: 3, qty: 6, revenue: 300000, staffPoints: 1.2 }
  ];
  const cfg = { on: true, target: 10, rules: [{ type: "kategori", category: "Parfum", every: 1, points: 0.1 }] };

  const allRes = calcStaffPerformance(dailyDocs, staffList, cfg, [], { branchKey: "Semua" });
  assert.equal(allRes.rows.length, 2); // inactive with 0 activity excluded
  assert.equal(allRes.rows[0].by, "rina");
  assert.equal(allRes.rows[0].count, 6);
  assert.equal(allRes.rows[0].rev, 600000);
  assert.equal(allRes.rows[0].avg, 100000);
  assert.equal(allRes.rows[0].pts, 3); // 2.5 + 0.5
  assert.equal(allRes.totals.rev, 900000);
  assert.equal(allRes.totals.pts, 4.2);

  const umsOnly = calcStaffPerformance(dailyDocs, staffList, cfg, [], { branchKey: "ums" });
  assert.equal(umsOnly.rows.length, 1);
  assert.equal(umsOnly.rows[0].by, "rina");

  const searchBudi = calcStaffPerformance(dailyDocs, staffList, cfg, [], { q: "budi" });
  assert.equal(searchBudi.rows.length, 1);
  assert.equal(searchBudi.rows[0].by, "budi");
});

test("getNavSubTabs returns expected left-panel dropdown sub-tabs and labels", () => {
  assert.deepEqual(getNavSubTabs("stok"), [
    ["produk", "List Produk"],
    ["riwayat", "Riwayat"]
  ]);
  assert.deepEqual(getNavSubTabs("staff", { admin: true }), [
    ["akun", "Akun Staff"],
    ["poin", "Poin Staff"],
    ["performa", "Performa"],
    ["role", "Role & Akses"]
  ]);
  assert.deepEqual(getNavSubTabs("pengaturan", { admin: true }), [
    ["produk", "Produk"],
    ["diskon", "Diskon"],
    ["cabang", "Cabang"],
    ["struk", "Template Struk"],
    ["profil", "Profil Toko"]
  ]);
  assert.deepEqual(getNavSubTabs("laporan", { admin: true }), [
    ["summary", "Summary"],
    ["riwayat", "Riwayat"]
  ]);
  assert.deepEqual(getNavSubTabs("laporan", { admin: false, perms: { laporan: true } }), []);
  assert.deepEqual(getNavSubTabs("pelanggan", { admin: true }), [
    ["list", "List Customer"],
    ["poin", "Poin Customer"]
  ]);
  assert.deepEqual(getNavSubTabs("pelanggan", { admin: false }), []);
});

test("calcPromo supports Semua Produk (__all__) for persen_produk and nominal_produk", () => {
  const lines = [
    { id: "p1", price: 100000, qty: 2 },
    { id: "p2", price: 50000, qty: 3 }
  ];
  const sub = 350000;

  assert.equal(
    calcPromo({ type: "persen_produk", items: [{ id: "__all__", value: 10 }] }, lines, sub),
    35000
  );
  assert.equal(
    calcPromo({ type: "nominal_produk", multiple: true, items: [{ id: "__all__", value: 5000 }] }, lines, sub),
    25000 // (2 + 3) * 5000
  );
  assert.equal(
    calcPromo({ type: "nominal_produk", multiple: false, items: [{ id: "__all__", value: 5000 }] }, lines, sub),
    10000 // once per distinct product
  );
  // Specific product overrides __all__ without double-counting
  assert.equal(
    calcPromo({ type: "persen_produk", items: [{ id: "__all__", value: 10 }, { id: "p1", value: 20 }] }, lines, sub),
    55000 // 20% of 200k (40k) + 10% of 150k (15k)
  );
  // Capped at line total
  assert.equal(
    calcPromo({ type: "nominal_produk", multiple: true, items: [{ id: "__all__", value: 80000 }] }, [{ id: "p2", price: 50000, qty: 1 }], 50000),
    50000
  );
});

test("evalPromoBonus and calcPromo handle tiered gratis_produk requiring tester in cart", () => {
  const promo = {
    id: "P_TESTER",
    name: "Gratis Tester Bibit Premium",
    type: "gratis_produk",
    targetType: "kategori",
    category: "Bibit Premium",
    multiple: false,
    tiers: [
      { minQty: 15, bonuses: [{ id: "t10", qty: 1 }] },
      { minQty: 25, bonuses: [{ id: "t30", qty: 1 }] },
      { minQty: 50, bonuses: [{ id: "t10", qty: 1 }, { id: "t30", qty: 1 }] }
    ]
  };

  // Below 15ml combined -> no tier matched
  const under = evalPromoBonus(promo, [{ id: "b1", category: "Bibit Premium", price: 5000, qty: 14 }, { id: "t10", category: "Tester", price: 15000, qty: 1 }], 85000);
  assert.equal(under.matchedTier, null);
  assert.equal(under.discount, 0);

  // 15ml combined across 2 Bibit Premium products, WITHOUT tester in cart -> discount 0, missing t10
  const lines15NoTester = [
    { id: "b1", category: "Bibit Premium", price: 5000, qty: 10 },
    { id: "b2", category: "Bibit Premium", price: 6000, qty: 5 }
  ];
  const res15Miss = evalPromoBonus(promo, lines15NoTester, 80000);
  assert.equal(res15Miss.qualQty, 15);
  assert.equal(res15Miss.matchedTier.minQty, 15);
  assert.equal(res15Miss.discount, 0);
  assert.deepEqual(res15Miss.missing, [{ id: "t10", needQty: 1, haveQty: 0, remainingQty: 1 }]);

  // 15ml combined WITH 1x Tester 10ml in cart -> discounts Tester 10ml price
  const lines15WithT10 = [...lines15NoTester, { id: "t10", category: "Tester", price: 15000, qty: 1 }];
  assert.equal(calcPromo(promo, lines15WithT10, 95000), 15000);
  assert.deepEqual(evalPromoBonus(promo, lines15WithT10, 95000).missing, []);

  // 25ml combined -> switches to highest tier (t30 only, NOT t10)
  const lines25Both = [
    { id: "b1", category: "Bibit Premium", price: 5000, qty: 15 },
    { id: "b2", category: "Bibit Premium", price: 6000, qty: 10 },
    { id: "t10", category: "Tester", price: 15000, qty: 1 },
    { id: "t30", category: "Tester", price: 30000, qty: 1 }
  ];
  assert.equal(calcPromo(promo, lines25Both, 180000), 30000);

  // 50ml combined -> grants 1x t10 and 1x t30
  const lines50Partial = [
    { id: "b1", category: "Bibit Premium", price: 5000, qty: 50 },
    { id: "t30", category: "Tester", price: 30000, qty: 1 }
  ];
  const res50Part = evalPromoBonus(promo, lines50Partial, 280000);
  assert.equal(res50Part.discount, 30000);
  assert.deepEqual(res50Part.missing, [{ id: "t10", needQty: 1, haveQty: 0, remainingQty: 1 }]);

  // 100ml combined with 2x t10 and 2x t30 -> non-multiple caps free qty to 1x t10 + 1x t30
  const lines100 = [
    { id: "b1", category: "Bibit Premium", price: 5000, qty: 100 },
    { id: "t10", category: "Tester", price: 15000, qty: 2 },
    { id: "t30", category: "Tester", price: 30000, qty: 2 }
  ];
  assert.equal(calcPromo(promo, lines100, 590000), 45000);

  // targetType: "produk" combines only selected product IDs and ignores free loyalty items
  const prodPromo = {
    type: "gratis_produk",
    targetType: "produk",
    reqIds: ["b1", "b2"],
    tiers: [{ minQty: 20, bonuses: [{ id: "t10", qty: 1 }] }]
  };
  const prodLines = [
    { id: "b1", price: 5000, qty: 12 },
    { id: "b2", price: 5000, qty: 8 },
    { id: "b1", price: 0, qty: 5, free: true },
    { id: "t10", price: 15000, qty: 1 }
  ];
  assert.equal(calcPromo(prodPromo, prodLines, 115000), 15000);
});

test("evalPromoBonus and calcPromo support paket_gratis multi-condition BOGO + samePrice + fixed bonus", () => {
  const bogo15 = {
    id: "P_BOGO_15_30",
    name: "15ml + Botol 30ml 2x",
    type: "paket_gratis",
    multiple: false,
    auto: false,
    conditions: [
      { targetType: "kategori", category: "Bibit Premium", minQty: 45, samePrice: true },
      { targetType: "produk", reqIds: ["bot_dior30", "bot_hermes30"], minQty: 3, samePrice: false }
    ],
    bonuses: [
      { source: "condition", condIdx: 0, qty: 15 },
      { source: "product", id: "bot_hermes30", qty: 1 },
      { source: "product", id: "t10", qty: 2 }
    ]
  };

  // Valid cart: 15ml A + 30ml B (45ml total @ 5000/ml) + 2x Dior 30ml (10k) + 1x Hermes 30ml (15k) + 2x Tester 10ml (15k)
  const validLines = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 15 },
    { id: "bib_b", category: "Bibit Premium", price: 5000, qty: 30 },
    { id: "bot_dior30", category: "Botol", price: 10000, qty: 2 },
    { id: "bot_hermes30", category: "Botol", price: 15000, qty: 1 },
    { id: "t10", category: "Tester", price: 15000, qty: 2 }
  ];
  const validSub = 15 * 5000 + 30 * 5000 + 2 * 10000 + 15000 + 2 * 15000; // 290,000
  // Discount: 15*5000 (75,000) + 1*15000 (Hermes) + 2*15000 (Tester) = 120,000 -> customer pays 170,000
  const evValid = evalPromoBonus(bogo15, validLines, validSub);
  assert.equal(evValid.matched, true);
  assert.equal(evValid.discount, 120000);
  assert.equal(calcPromo(bogo15, validLines, validSub), 120000);

  // Mixed prices on Bibit Premium (30ml @ 5000 + 15ml @ 7000 = 45ml) -> fails samePrice check!
  const mixedPriceLines = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 30 },
    { id: "bib_c", category: "Bibit Premium", price: 7000, qty: 15 },
    { id: "bot_dior30", category: "Botol", price: 10000, qty: 2 },
    { id: "bot_hermes30", category: "Botol", price: 15000, qty: 1 },
    { id: "t10", category: "Tester", price: 15000, qty: 2 }
  ];
  assert.equal(calcPromo(bogo15, mixedPriceLines, 320000), 0);

  // Only 2 bottles instead of 3 (missing Hermes 30ml) -> fails condition 2 -> 0
  const underBottles = validLines.filter(l => l.id !== "bot_hermes30");
  assert.equal(calcPromo(bogo15, underBottles, 275000), 0);

  // When usedBonusMap already claimed 2x t10 from manual BOGO, auto gratis_produk does NOT double-discount t10
  const autoTier = {
    id: "P_AUTO",
    name: "Auto Tester",
    type: "gratis_produk",
    targetType: "kategori",
    category: "Bibit Premium",
    multiple: false,
    tiers: [{ minQty: 15, bonuses: [{ id: "t10", qty: 1 }] }]
  };
  assert.equal(calcPromo(autoTier, validLines, validSub, evValid.claimedById), 0);
});




