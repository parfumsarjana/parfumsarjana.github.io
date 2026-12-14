import test from "node:test";
import assert from "node:assert/strict";
import {
  calcStaffPoints,
  calcStaffPointsFromDailyProd,
  calcDailyStaffPoints,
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
  staffDisplayName,
  getNavSubTabs,
  evalPromoBonus,
  calcPromo,
  bottleWeightOf,
  calcBibitMlFromWeight,
  parseImportDecimal,
  parseImportPrice,
  parseProductImportRows,
  calcStaffOwnSummary,
  filterStaffOwnSales,
  formatThousandDots,
  parseFormattedNumber,
  requiresAdminApproval,
  filterNotificationsForUser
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

test("evalPromoBonus and calcPromo support paket_gratis multi-condition paid syarat + separate product/category bonus", () => {
  const bogo15 = {
    id: "P_BOGO_15_30",
    name: "15ml + Botol 30ml 2x",
    type: "paket_gratis",
    multiple: false,
    auto: false,
    conditions: [
      { targetType: "kategori", category: "Bibit Premium", minQty: 30, samePrice: true },
      { targetType: "produk", reqIds: ["bot_dior30", "bot_hermes30"], minQty: 2, samePrice: false }
    ],
    bonuses: [
      { source: "condition", condIdx: 0, qty: 15 },
      { source: "product", id: "bot_hermes30", qty: 1 },
      { source: "product", id: "t10", qty: 2 }
    ]
  };

  // Paid-only cart (30ml Bibit + 2x Dior 30ml, no bonus items inputted) -> 0 discount
  const paidOnly = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 30 },
    { id: "bot_dior30", category: "Botol", price: 10000, qty: 2 }
  ];
  assert.equal(calcPromo(bogo15, paidOnly, 170000), 0);

  // Full cart: 45ml Bibit (30 paid + 15 bonus) + 2x Dior 30ml (paid) + 1x Hermes 30ml (bonus) + 2x Tester 10ml (bonus)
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

  // Mixed prices on Bibit Premium (20ml @ 5000 + 25ml @ 7000) -> no single price reaches 30ml -> fails samePrice check!
  const mixedPriceLines = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 20 },
    { id: "bib_c", category: "Bibit Premium", price: 7000, qty: 25 },
    { id: "bot_dior30", category: "Botol", price: 10000, qty: 2 },
    { id: "bot_hermes30", category: "Botol", price: 15000, qty: 1 },
    { id: "t10", category: "Tester", price: 15000, qty: 2 }
  ];
  assert.equal(calcPromo(bogo15, mixedPriceLines, 320000), 0);

  // Only 1 Dior + 1 Hermes (2 bottles total = paid req only, 0 left for Hermes bonus) -> Hermes not discounted (75k + 30k = 105k)
  const noExtraBottle = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 45 },
    { id: "bot_dior30", category: "Botol", price: 10000, qty: 1 },
    { id: "bot_hermes30", category: "Botol", price: 15000, qty: 1 },
    { id: "t10", category: "Tester", price: 15000, qty: 2 }
  ];
  assert.equal(calcPromo(bogo15, noExtraBottle, 280000), 105000);

  // Only 1 bottle total (fails paid minQty=2) -> 0
  const underBottles = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 45 },
    { id: "bot_hermes30", category: "Botol", price: 15000, qty: 1 },
    { id: "t10", category: "Tester", price: 15000, qty: 2 }
  ];
  assert.equal(calcPromo(bogo15, underBottles, 270000), 0);

  // Separate bonus category completely outside Syarat (e.g., Syarat: 30ml Bibit + 2pcs Botol -> Bonus: 2pcs Kategori Tester)
  const sepCatBonus = {
    id: "P_SEP_CAT",
    name: "Beli Bibit 30ml + Botol 2pcs Gratis Kategori Tester",
    type: "paket_gratis",
    multiple: false,
    conditions: [
      { targetType: "kategori", category: "Bibit Premium", minQty: 30, samePrice: false },
      { targetType: "kategori", category: "Botol", minQty: 2, samePrice: false }
    ],
    bonuses: [
      { source: "category", category: "Tester", qty: 2 }
    ]
  };
  const sepLines = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 30 },
    { id: "bot_dior30", category: "Botol", price: 10000, qty: 2 },
    { id: "t10", category: "Tester", price: 15000, qty: 1 },
    { id: "t30", category: "Tester", price: 25000, qty: 1 }
  ];
  assert.equal(calcPromo(sepCatBonus, sepLines, 210000), 40000);

  // Bonus shares same category as Syarat (e.g. Syarat 30ml Bibit + 2pcs Botol -> Bonus 15ml Kategori Bibit Premium)
  const sameCatBonus = {
    id: "P_SAME_CAT",
    name: "Bibit 30ml + Botol 2pcs Gratis Bibit 15ml",
    type: "paket_gratis",
    multiple: false,
    conditions: [
      { targetType: "kategori", category: "Bibit Premium", minQty: 30, samePrice: true },
      { targetType: "kategori", category: "Botol", minQty: 2, samePrice: false }
    ],
    bonuses: [
      { source: "category", category: "Bibit Premium", qty: 15 }
    ]
  };
  const sameCatLines = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 45 },
    { id: "bot_dior30", category: "Botol", price: 10000, qty: 2 }
  ];
  assert.equal(calcPromo(sameCatBonus, sameCatLines, 245000), 75000);

  // Combined multi-product bonus (ids: multiple chosen variants pooled together, preserved when overlapping Syarat)
  const multiProdBonus = {
    id: "P_MULTI_PROD_BONUS",
    name: "Bibit 30ml + Botol 30ml 2x Gratis 1 Hermes Pilihan",
    type: "paket_gratis",
    multiple: false,
    conditions: [
      { targetType: "kategori", category: "Bibit Premium", minQty: 30, samePrice: true },
      { targetType: "kategori", category: "Botol 30ml", minQty: 2, samePrice: false }
    ],
    bonuses: [
      { source: "product", ids: ["bot_hermes_bening", "bot_hermes_amber"], qty: 1 },
      { source: "product", ids: ["t10_a", "t10_b"], qty: 2 }
    ]
  };
  const multiProdLines = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 30 },
    { id: "bot_polos", category: "Botol 30ml", price: 10000, qty: 2 },
    { id: "bot_hermes_amber", category: "Botol 30ml", price: 18000, qty: 1 },
    { id: "t10_a", category: "Tester", price: 12000, qty: 1 },
    { id: "t10_b", category: "Tester", price: 15000, qty: 1 }
  ];
  // Hermes Amber (18k) + t10_a (12k) + t10_b (15k) = 45,000
  assert.equal(calcPromo(multiProdBonus, multiProdLines, 215000), 45000);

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

test("evalPromoBonus and calcPromo support paket_gratis_bertingkat (paid syarat + separate tiered bonus)", () => {
  const bogoBertingkat = {
    id: "P_BOGO_TIER",
    name: "BOGO Bibit + Botol Bertingkat",
    type: "paket_gratis_bertingkat",
    multiple: false,
    tiers: [
      {
        conditions: [
          { targetType: "kategori", category: "Bibit Premium", minQty: 30, samePrice: true },
          { targetType: "produk", reqIds: ["bot_dior30", "bot_hermes30"], minQty: 2, samePrice: false }
        ],
        bonuses: [
          { source: "condition", condIdx: 0, qty: 15 },
          { source: "product", id: "bot_hermes30", qty: 1 },
          { source: "category", category: "Tester", qty: 2 }
        ]
      },
      {
        conditions: [
          { targetType: "kategori", category: "Bibit Premium", minQty: 40, samePrice: true },
          { targetType: "produk", reqIds: ["bot_dior30", "bot_hermes30"], minQty: 2, samePrice: false }
        ],
        bonuses: [
          { source: "condition", condIdx: 0, qty: 20 },
          { source: "product", id: "bot_hermes30", qty: 1 },
          { source: "category", category: "Tester", qty: 2 }
        ]
      },
      {
        conditions: [
          { targetType: "kategori", category: "Bibit Premium", minQty: 50, samePrice: true },
          { targetType: "produk", reqIds: ["bot_hermes50"], minQty: 2, samePrice: false }
        ],
        bonuses: [
          { source: "condition", condIdx: 0, qty: 25 },
          { source: "product", id: "bot_hermes50", qty: 1 },
          { source: "category", category: "Tester", qty: 2 }
        ]
      }
    ]
  };

  // Cart with 45ml (30ml paid + 15ml bonus) satisfies Tier 1 completely (120k), whereas Tier 2 (40ml paid) would only have 5ml left (70k) -> Tier 1 wins!
  const lines45 = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 45 },
    { id: "bot_dior30", category: "Botol", price: 10000, qty: 2 },
    { id: "bot_hermes30", category: "Botol", price: 15000, qty: 1 },
    { id: "t10", category: "Tester", price: 15000, qty: 2 }
  ];
  assert.equal(calcPromo(bogoBertingkat, lines45, 290000), 120000);

  // Cart qualifies for Tier 1 (30+2) and Tier 2 (40+2) completely -> wins Tier 2!
  const lines60 = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 60 },
    { id: "bot_dior30", category: "Botol", price: 10000, qty: 2 },
    { id: "bot_hermes30", category: "Botol", price: 15000, qty: 1 },
    { id: "t10", category: "Tester", price: 15000, qty: 2 }
  ];
  // 20*5000 (100,000) + 15,000 + 30,000 = 145,000
  const ev60 = evalPromoBonus(bogoBertingkat, lines60, 365000);
  assert.equal(ev60.matched, true);
  assert.equal(ev60.discount, 145000);
  assert.equal(calcPromo(bogoBertingkat, lines60, 365000), 145000);

  // Cart with 75ml bibit + 3x Botol 50ml -> matches Tier 3 -> 25*5000 + 25000 + 30000 = 180000
  const lines75 = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 75 },
    { id: "bot_hermes50", category: "Botol", price: 25000, qty: 3 },
    { id: "t10", category: "Tester", price: 15000, qty: 2 }
  ];
  assert.equal(calcPromo(bogoBertingkat, lines75, 480000), 180000);

  // With multiple=true on Tier 1 (30+2 -> 15+1+2t): 90ml + 6x 30ml bottles -> mult=2 (60+4 paid, 30+2+4t bonus) -> 240,000
  const bogoMult = { ...bogoBertingkat, multiple: true, tiers: [bogoBertingkat.tiers[0]] };
  const lines90 = [
    { id: "bib_a", category: "Bibit Premium", price: 5000, qty: 90 },
    { id: "bot_dior30", category: "Botol", price: 10000, qty: 4 },
    { id: "bot_hermes30", category: "Botol", price: 15000, qty: 2 },
    { id: "t10", category: "Tester", price: 15000, qty: 4 }
  ];
  assert.equal(calcPromo(bogoMult, lines90, 580000), 240000);
});

test("staffDisplayName prefers panggilan over nama and calcStaffPerformance uses it", () => {
  assert.equal(staffDisplayName({ username: "budi1", nama: "Budi Santoso", panggilan: "Budi" }), "Budi");
  assert.equal(staffDisplayName({ username: "siti1", nama: "Siti Aminah", panggilan: "   " }), "Siti Aminah");
  assert.equal(staffDisplayName({ username: "andi1", nama: "", panggilan: "" }), "andi1");

  const staffList = [
    { username: "budi1", nama: "Budi Santoso", panggilan: "Budi", role: "kasir", branches: ["ums"], active: true },
    { username: "siti1", nama: "Siti Aminah", role: "kasir", branches: ["ums"], active: true }
  ];
  const dailyDocs = [
    { bk: "ums", by: "budi1", byName: "Budi Santoso", count: 2, qty: 4, revenue: 200000 },
    { bk: "ums", by: "siti1", byName: "Siti Aminah", count: 1, qty: 2, revenue: 100000 }
  ];
  const perf = calcStaffPerformance(dailyDocs, staffList, null, [], { branchKey: "ums" });
  assert.equal(perf.rows[0].nama, "Budi");
  assert.equal(perf.rows[1].nama, "Siti Aminah");

  // Search still matches full name even though nickname is displayed
  const byFullName = calcStaffPerformance(dailyDocs, staffList, null, [], { q: "santoso" });
  assert.equal(byFullName.rows.length, 1);
  assert.equal(byFullName.rows[0].by, "budi1");
  assert.equal(byFullName.rows[0].nama, "Budi");

  // Category breakdown (per-staff & overall categorySummary, including product catalog category fallback)
  const catDaily = [
    {
      bk: "ums", by: "budi1", count: 2, qty: 32, revenue: 180000,
      prod: {
        bib1: { n: "Bibit A", c: "Bibit Premium", q: 30, r: 150000 },
        bot1: { n: "Botol 30ml", c: "", q: 2, r: 30000 }
      }
    },
    {
      bk: "uns", by: "siti1", count: 1, qty: 15, revenue: 75000,
      prod: {
        bib1: { n: "Bibit A", c: "Bibit Premium", q: 15, r: 75000 }
      }
    }
  ];
  const products = [{ id: "bot1", category: "Botol 30ml" }];
  const withCat = calcStaffPerformance(catDaily, staffList, null, products);
  assert.equal(withCat.categorySummary.length, 2);
  assert.equal(withCat.categorySummary[0].category, "Bibit Premium");
  assert.equal(withCat.categorySummary[0].qty, 45);
  assert.equal(withCat.categorySummary[0].rev, 225000);
  assert.equal(withCat.categorySummary[1].category, "Botol 30ml");
  assert.equal(withCat.categorySummary[1].qty, 2);
  assert.equal(withCat.categorySummary[1].rev, 30000);
  assert.equal(withCat.rows[0].categories.length, 2);
  assert.equal(withCat.rows[0].categories[0].category, "Bibit Premium");
  assert.equal(withCat.rows[0].categories[1].category, "Botol 30ml");
});

test("bottleWeightOf and calcBibitMlFromWeight handle per-branch bottle weights and legacy fallback", () => {
  const legacyBibit = { id: "b1", gPerMl: 0.85, bottleG: 35 };
  assert.equal(bottleWeightOf(legacyBibit, "ums"), 35);
  assert.equal(bottleWeightOf(legacyBibit, "uns"), 35);

  const perBranchBibit = { id: "b2", gPerMl: 0.85, bottleG: 35, bottleBy: { ums: 38, uns: 46, c3: 0 } };
  assert.equal(bottleWeightOf(perBranchBibit, "ums"), 38);
  assert.equal(bottleWeightOf(perBranchBibit, "uns"), 46);
  assert.equal(bottleWeightOf(perBranchBibit, "c3"), 0);
  assert.equal(bottleWeightOf(perBranchBibit, "unknown"), 35);

  // Same 208g gross weight yields different ml at UMS (38g bottle) vs UNS (46g bottle)
  assert.equal(calcBibitMlFromWeight(208, bottleWeightOf(perBranchBibit, "ums"), perBranchBibit.gPerMl), 200);
  assert.equal(calcBibitMlFromWeight(208, bottleWeightOf(perBranchBibit, "uns"), perBranchBibit.gPerMl), 190.6);
  assert.equal(calcBibitMlFromWeight(30, 38, 0.85), 0);
  assert.equal(calcBibitMlFromWeight(208, 38, 0), null);
});

test("parseImportDecimal and parseImportPrice handle Indonesian and standard formats", () => {
  assert.equal(parseImportDecimal("0.85"), 0.85);
  assert.equal(parseImportDecimal("0,85"), 0.85);
  assert.equal(parseImportDecimal("35,5 g"), 35.5);
  assert.equal(parseImportDecimal("1.250,5"), 1250.5);
  assert.equal(parseImportDecimal(""), null);

  assert.equal(parseImportPrice("Rp 75.000"), 75000);
  assert.equal(parseImportPrice("75,000"), 75000);
  assert.equal(parseImportPrice(3000), 3000);
});

test("parseProductImportRows parses gr/ml, per-branch bottle weights, and branch stocks (wide and long format)", () => {
  const branches = [
    { key: "ums", name: "Parfum Sarjana UMS" },
    { key: "uns", name: "Parfum Sarjana UNS" }
  ];
  const products = [
    { id: "P1", sku: "BBT-01", name: "Baccarat", category: "Bibit", price: 3000, gPerMl: 0.85, bottleBy: { ums: 35, uns: 40 } }
  ];

  // Wide format (same as exportProducts output)
  const wide = parseProductImportRows([
    {
      ID: "P1",
      SKU: "BBT-01",
      Nama: "Baccarat",
      Kategori: "Bibit",
      Harga: 3500,
      "gr/ml": "0,9",
      "Berat Botol UMS (g)": "36,5",
      "Stok UMS": "240,5",
      "Berat Botol UNS (g)": 44,
      "Stok UNS": 180
    },
    {
      SKU: "BTL-30",
      Nama: "Botol Dior 30ml",
      Kategori: "Botol",
      Harga: "15.000",
      "gr/ml": "",
      "Berat Botol UMS (g)": "",
      "Stok UMS": 50,
      "Berat Botol UNS (g)": "",
      "Stok UNS": 30
    }
  ], { products, branches });

  assert.equal(wide.errs.length, 0);
  assert.equal(wide.list.length, 2);
  assert.equal(wide.list[0].ex.id, "P1");
  assert.equal(wide.list[0].gPerMl, 0.9);
  assert.deepEqual(wide.list[0].bottleBy, { ums: 36.5, uns: 44 });
  assert.deepEqual(wide.list[0].stockBy, { ums: 240.5, uns: 180 });
  assert.equal(wide.list[1].ex, null);
  assert.equal(wide.list[1].price, 15000);
  assert.equal(wide.list[1].gPerMl, 0);
  assert.deepEqual(wide.list[1].bottleBy, {});
  assert.deepEqual(wide.list[1].stockBy, { ums: 50, uns: 30 });

  // Long format (one row per product + branch using Cabang column)
  const longFmt = parseProductImportRows([
    { SKU: "BBT-02", Nama: "Aventus", Kategori: "Bibit", Harga: 4000, "gr/ml": 0.88, Cabang: "UMS", "Berat Botol": 33, Stok: 120 },
    { SKU: "BBT-02", Nama: "Aventus", Kategori: "Bibit", Harga: 4000, "gr/ml": 0.88, Cabang: "Parfum Sarjana UNS", "Berat Botol": 41, Stok: 95 }
  ], { products, branches });

  assert.equal(longFmt.errs.length, 0);
  assert.equal(longFmt.list.length, 1);
  assert.equal(longFmt.list[0].gPerMl, 0.88);
  assert.deepEqual(longFmt.list[0].bottleBy, { ums: 33, uns: 41 });
  assert.deepEqual(longFmt.list[0].stockBy, { ums: 120, uns: 95 });

  // Validation error when bottle weight > 0 without gr/ml
  const bad = parseProductImportRows([
    { SKU: "ERR-1", Nama: "Salah", Harga: 5000, "gr/ml": "", "Berat Botol UMS (g)": 35 }
  ], { products, branches });
  assert.equal(bad.list.length, 0);
  assert.equal(bad.errs.length, 1);
});

test("calcDailyStaffPoints and calcStaffPerformance always recalculate from prod using latest rules", () => {
  const staffList = [
    { username: "putriardila", nama: "Putri Ardila", role: "kasir", branches: ["ums"], active: true },
    { username: "lestarianggie", nama: "Lestari Alisea Anggie", role: "kasir", branches: ["ums"], active: true }
  ];
  const dailyDocs = [
    {
      bk: "ums",
      by: "putriardila",
      count: 10,
      qty: 300,
      revenue: 900000,
      staffPoints: 5.2, // stale points from old rules or partial import day
      prod: { bib1: { n: "Bibit A", c: "Bibit Premium", q: 280.5, r: 800000 }, bot1: { n: "Botol", c: "Botol", q: 10, r: 100000 } }
    },
    {
      bk: "ums",
      by: "putriardila",
      count: 4,
      qty: 201.5,
      revenue: 592500,
      staffPoints: 14.6,
      prod: { bib1: { n: "Bibit A", c: "Bibit Premium", q: 195.5, r: 586500 }, bot1: { n: "Botol", c: "Botol", q: 3, r: 66000 } }
    },
    {
      bk: "ums",
      by: "lestarianggie",
      count: 13,
      qty: 250,
      revenue: 803000,
      staffPoints: 15.9,
      prod: { bib1: { n: "Bibit A", c: "Bibit Premium", q: 242, r: 740000 } }
    }
  ];

  const cfg = {
    on: true,
    target: 50,
    rules: [{ id: "r1", type: "kategori", category: "Bibit Premium", every: 1, points: 0.1, multiple: true }]
  };

  const res = calcStaffPerformance(dailyDocs, staffList, cfg, []);
  const putri = res.rows.find(r => r.by === "putriardila");
  const lestari = res.rows.find(r => r.by === "lestarianggie");
  assert.equal(putri.pts, 47.6);
  assert.equal(lestari.pts, 24.2);
  assert.equal(res.totals.pts, 71.8);

  // Updating rule immediately recalculates historical daily docs
  const updatedCfg = {
    on: true,
    target: 50,
    rules: [{ id: "r1", type: "kategori", category: "Bibit Premium", every: 1, points: 0.2, multiple: true }]
  };
  assert.equal(calcDailyStaffPoints(dailyDocs[2], updatedCfg), 48.4);

  // Turning off staff points program zeroes all points
  assert.equal(calcDailyStaffPoints(dailyDocs[2], { ...cfg, on: false }), 0);
  assert.equal(calcStaffPerformance(dailyDocs, staffList, { ...cfg, on: false }, []).totals.pts, 0);
});

test("calcStaffOwnSummary returns only the given staff totals with Tunai/QRIS breakdown", () => {
  const dailyDocs = [
    {
      bk: "uns",
      by: "putriardila",
      count: 4,
      qty: 12,
      revenue: 450000,
      methods: { Tunai: 200000, QRIS: 250000 },
      prod: {
        bib1: { n: "Baccarat", c: "Bibit Premium", q: 10, r: 400000 },
        bot1: { n: "Botol 30ml", c: "Botol", q: 2, r: 50000 }
      }
    },
    {
      bk: "uns",
      by: "putriardila",
      count: 1,
      qty: 2,
      revenue: 100000,
      methods: { Tunai: 40000, Transfer: 60000 },
      prod: {
        bib1: { n: "Baccarat", c: "Bibit Premium", q: 2, r: 100000 }
      }
    },
    {
      bk: "uns",
      by: "stafflain",
      count: 8,
      qty: 30,
      revenue: 900000,
      methods: { Tunai: 500000, QRIS: 400000 },
      prod: {
        bib1: { n: "Baccarat", c: "Bibit Premium", q: 30, r: 900000 }
      }
    }
  ];

  const ownAll = calcStaffOwnSummary(dailyDocs, { username: "putriardila" });
  assert.equal(ownAll.itemFilter, false);
  assert.equal(ownAll.rev, 550000);
  assert.equal(ownAll.tunai, 240000);
  assert.equal(ownAll.qris, 250000);
  assert.equal(ownAll.transfer, 60000);
  assert.equal(ownAll.other, 0);
  assert.equal(ownAll.count, 5);
  assert.equal(ownAll.qty, 14);

  const ownCat = calcStaffOwnSummary(dailyDocs, { username: "putriardila", cat: "Botol" });
  assert.equal(ownCat.itemFilter, true);
  assert.equal(ownCat.rev, 50000);
  assert.equal(ownCat.qty, 2);

  const emptyStaff = calcStaffOwnSummary(dailyDocs, { username: "tidakada" });
  assert.equal(emptyStaff.rev, 0);
  assert.equal(emptyStaff.tunai, 0);
  assert.equal(emptyStaff.qris, 0);
});

test("filterStaffOwnSales restricts history to own transactions within today and supports search", () => {
  const dayStart = new Date("2026-12-04T00:00:00").getTime();
  const dayEnd = new Date("2026-12-05T00:00:00").getTime();
  const sales = [
    { id: "TRX-1", by: "putri", ts: dayStart + 3600_000, member: { name: "Andi", phone: "08123" }, items: [{ name: "Baccarat" }] },
    { id: "TRX-2", by: "budi", ts: dayStart + 7200_000, member: { name: "Citra", phone: "08567" }, items: [{ name: "Aventus" }] },
    { id: "TRX-3", by: "putri", ts: dayStart - 60_000, member: { name: "Dina", phone: "08999" }, items: [{ name: "Dior" }] },
    { id: "TRX-4", by: "putri", ts: dayEnd + 1000, member: { name: "Eko", phone: "08777" }, items: [{ name: "YSL" }] },
    { id: "TRX-5", by: "putri", ts: dayStart + 10800_000, member: { name: "Farah", phone: "08111" }, items: [{ name: "Sauvage" }] }
  ];

  const putriToday = filterStaffOwnSales(sales, { username: "putri", dayStart, dayEnd });
  assert.deepEqual(putriToday.map(x => x.id), ["TRX-1", "TRX-5"]);

  const searchProduct = filterStaffOwnSales(sales, { username: "putri", dayStart, dayEnd, q: "sauvage" });
  assert.deepEqual(searchProduct.map(x => x.id), ["TRX-5"]);

  const searchOtherStaff = filterStaffOwnSales(sales, { username: "putri", dayStart, dayEnd, q: "citra" });
  assert.equal(searchOtherStaff.length, 0);
});

test("formatThousandDots and parseFormattedNumber handle 3-digit dots cleanly", () => {
  assert.equal(formatThousandDots("1000"), "1.000");
  assert.equal(formatThousandDots("100000"), "100.000");
  assert.equal(formatThousandDots(1250000), "1.250.000");
  assert.equal(formatThousandDots("000500"), "500");
  assert.equal(formatThousandDots("0"), "0");
  assert.equal(formatThousandDots(""), "");
  assert.equal(formatThousandDots("-25000", { allowNegative: true }), "-25.000");
  assert.equal(formatThousandDots("1250,5", { allowDecimal: true }), "1.250,5");
  assert.equal(formatThousandDots(1250.75, { allowDecimal: true }), "1.250,75");

  assert.equal(parseFormattedNumber("1.000"), 1000);
  assert.equal(parseFormattedNumber("100.000"), 100000);
  assert.equal(parseFormattedNumber("1.250.000"), 1250000);
  assert.equal(parseFormattedNumber(""), null);
  assert.equal(parseFormattedNumber("-25.000", { allowNegative: true }), -25000);
  assert.equal(parseFormattedNumber("1.250,5", { allowDecimal: true }), 1250.5);
});

test("requiresAdminApproval gates all 6 non-sales operations for staff only", () => {
  const ops = ["stok_masuk", "stok_keluar", "opname", "cash_masuk", "cash_keluar", "audit_cash"];
  for (const op of ops) {
    assert.equal(requiresAdminApproval(false, op), true);
    assert.equal(requiresAdminApproval(true, op), false);
  }
  assert.equal(requiresAdminApproval(false, "penjualan"), false);
  assert.equal(requiresAdminApproval(true, "penjualan"), false);
});

test("filterNotificationsForUser excludes sales and scopes staff strictly to their branch", () => {
  const notifs = [
    { id: "n1", bk: "ums", branch: "UMS", kind: "stok_masuk", status: "pending", by: "andi", byName: "Andi", summary: "+10 Botol 30ml" },
    { id: "n2", bk: "ums", branch: "UMS", kind: "stok_keluar", status: "approved", by: "andi", actorName: "Admin", summary: "-2 Bibit A" },
    { id: "n3", bk: "uns", branch: "UNS", kind: "cash_masuk", status: "applied", by: "admin", actorName: "Admin", summary: "+Rp 100.000" },
    { id: "n4", bk: "ums", branch: "UMS", kind: "penjualan", status: "applied", src: "penjualan", summary: "Penjualan INV-1" },
    { id: "n5", bk: "ums", branch: "UMS", kind: "audit_cash", status: "rejected", by: "andi", actorName: "Admin", summary: "Audit Cash Ditolak", reviewNote: "Hitung ulang" }
  ];

  // Admin sees all non-sales pending requests and changes across branches
  const adminAll = filterNotificationsForUser(notifs, { isAdmin: true });
  assert.deepEqual(adminAll.map(n => n.id), ["n1", "n2", "n3", "n5"]);

  const adminPending = filterNotificationsForUser(notifs, { isAdmin: true, status: "pending" });
  assert.deepEqual(adminPending.map(n => n.id), ["n1"]);

  // Staff at UMS only sees non-sales changes/decisions in UMS (never UNS, never pending, never penjualan)
  const staffUms = filterNotificationsForUser(notifs, { isAdmin: false, branchKey: "ums" });
  assert.deepEqual(staffUms.map(n => n.id), ["n2", "n5"]);

  // Staff at UNS only sees UNS changes
  const staffUns = filterNotificationsForUser(notifs, { isAdmin: false, branchKey: "uns" });
  assert.deepEqual(staffUns.map(n => n.id), ["n3"]);
});

test("filterNotificationsForUser hides duplicate pending notifications once approved or rejected", async () => {
  const { calcNotifStockDelta } = await import("./logic.js");
  const notifs = [
    { id: "n-pend-1", reqId: "RQ1", bk: "ums", branch: "UMS", kind: "stok_masuk", status: "pending", by: "andi", summary: "Stok masuk 1 produk" },
    { id: "n-app-1", reqId: "RQ1", bk: "ums", branch: "UMS", kind: "stok_masuk", status: "approved", by: "andi", actorName: "Admin", summary: "Stok masuk 1 produk" },
    { id: "n-pend-2", reqId: "RQ2", bk: "uns", branch: "UNS", kind: "cash_keluar", status: "pending", by: "budi", summary: "Cash keluar Rp 50.000" },
    { id: "n-rej-2", reqId: "RQ2", bk: "uns", branch: "UNS", kind: "cash_keluar", status: "rejected", by: "budi", actorName: "Admin", summary: "Cash keluar Rp 50.000" },
    { id: "n-pend-3", reqId: "RQ3", bk: "ums", branch: "UMS", kind: "opname", status: "pending", by: "andi", summary: "Opname 2 produk" }
  ];

  const adminAll = filterNotificationsForUser(notifs, { isAdmin: true });
  assert.deepEqual(adminAll.map(n => n.id), ["n-app-1", "n-rej-2", "n-pend-3"]);

  const adminPending = filterNotificationsForUser(notifs, { isAdmin: true, status: "pending" });
  assert.deepEqual(adminPending.map(n => n.id), ["n-pend-3"]);

  assert.equal(calcNotifStockDelta({ opType: "in", qty: 10, before: 5, after: 15 }), 10);
  assert.equal(calcNotifStockDelta({ opType: "out", qty: 3.5, before: 20, after: 16.5 }), -3.5);
  assert.equal(calcNotifStockDelta({ opType: "set", qty: 12, before: 10, after: 12, diff: 2 }), 2);
  assert.equal(calcNotifStockDelta({ opType: "set", qty: 8, before: 10, after: 8, diff: -2 }), -2);
  assert.equal(calcNotifStockDelta({ opType: "set", qty: 10, before: 10, after: 10 }), 0);
});


