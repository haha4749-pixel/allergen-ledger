/*
 * AllergenLedger test suite.
 * Pure assertions against the shipped modules; results are rendered into tests.html
 * and exposed as window.TEST_RESULTS for the headless verification runner.
 */
(function () {
  'use strict';

  var A = AL.Allergens, X = AL.Extract, M = AL.Matrix, XLSX = AL.XLSX, S = AL.Store;

  var results = [];
  var currentGroup = '';

  function group(name) { currentGroup = name; }

  function test(name, fn) {
    var entry = { group: currentGroup, name: name, ok: false, error: null, ms: 0 };
    var t0 = (window.performance || Date).now();
    try {
      fn();
      entry.ok = true;
    } catch (err) {
      entry.error = err && err.message ? err.message : String(err);
    }
    entry.ms = Math.round(((window.performance || Date).now() - t0) * 100) / 100;
    results.push(entry);
  }

  function fail(msg) { throw new Error(msg); }
  function assert(cond, msg) { if (!cond) fail(msg || 'expected truthy'); }
  function eq(actual, expected, msg) {
    if (actual !== expected) fail((msg ? msg + ': ' : '') + 'expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
  }
  function deepEq(actual, expected, msg) {
    var a = JSON.stringify(actual), b = JSON.stringify(expected);
    if (a !== b) fail((msg ? msg + ': ' : '') + 'expected ' + b + ', got ' + a);
  }
  function keys(obj) { return Object.keys(obj).sort(); }

  function statusOf(res, id) { return res.hits[id] ? res.hits[id].status : null; }

  /* ============ 1. extraction: core statements ============ */
  group('Extraction — core statements');

  test('contains statement maps to C', function () {
    var r = X.extract('Ingredients: water, soybeans, wheat, salt. Allergens: soy, wheat.');
    eq(statusOf(r, 'soybeans'), 'C');
    eq(statusOf(r, 'gluten'), 'C');
    eq(statusOf(r, 'milk'), null);
  });

  test('may contain maps to M, not C', function () {
    var r = X.extract('Ingredients: sugar, cocoa. May contain milk and peanuts.');
    eq(statusOf(r, 'milk'), 'M');
    eq(statusOf(r, 'peanuts'), 'M');
  });

  test('C wins over M for the same allergen', function () {
    var r = X.extract('Ingredients: milk powder. May contain milk traces.');
    eq(statusOf(r, 'milk'), 'C');
  });

  test('adjacent sentences are separated: contains milk / may contain sesame', function () {
    var r = X.extract('Allergens: milk. May contain sesame.');
    eq(statusOf(r, 'milk'), 'C');
    eq(statusOf(r, 'sesame'), 'M');
  });

  test('semicolon separates statements', function () {
    var r = X.extract('Allergens: milk; may contain sesame');
    eq(statusOf(r, 'milk'), 'C');
    eq(statusOf(r, 'sesame'), 'M');
  });

  test('facility wording maps to M', function () {
    var r = X.extract('Produced in a facility that also handles sesame.');
    eq(statusOf(r, 'sesame'), 'M');
  });

  test('shared equipment wording maps to M', function () {
    var r = X.extract('Packed on shared equipment with tree nuts.');
    eq(statusOf(r, 'tree_nuts'), 'M');
  });

  test('"not suitable for" is an advisory (M)', function () {
    var r = X.extract('Not suitable for people with an egg allergy.');
    eq(statusOf(r, 'eggs'), 'M');
  });

  test('evidence sentence is kept with the page number', function () {
    var r = X.extract([{ page: 1, text: 'Cover page, no allergens here.' },
      { page: 2, text: 'Allergen declaration: contains sesame.' }]);
    eq(statusOf(r, 'sesame'), 'C');
    eq(r.hits.sesame.evidence[0].page, 2);
    assert(r.hits.sesame.evidence[0].text.indexOf('sesame') !== -1, 'evidence text should contain the term');
  });

  test('multi-allergen list in one sentence', function () {
    var r = X.extract('Contains: wheat, milk, egg, soy, sesame.');
    deepEq(keys(r.hits), ['eggs', 'gluten', 'milk', 'sesame', 'soybeans']);
  });

  test('soy sauce hits both soy and gluten', function () {
    var r = X.extract('Ingredients: soy sauce (water, soybeans, wheat, salt).');
    eq(statusOf(r, 'soybeans'), 'C');
    eq(statusOf(r, 'gluten'), 'C');
  });

  test('teriyaki glaze is treated as soy + wheat', function () {
    var r = X.extract('Seasoning: teriyaki glaze.');
    eq(statusOf(r, 'soybeans'), 'C');
    eq(statusOf(r, 'gluten'), 'C');
  });

  test('empty text produces no hits', function () {
    var r = X.extract('   \n  ');
    eq(keys(r.hits).length, 0);
  });

  /* ============ 2. extraction: false positives and negation ============ */
  group('Extraction — exclusions and negation');

  test('coconut milk does not count as milk', function () {
    var r = X.extract('Ingredients: coconut milk, sugar.');
    eq(statusOf(r, 'milk'), null);
  });

  test('cocoa butter and peanut butter are not dairy', function () {
    var r = X.extract('Ingredients: cocoa butter, peanut butter, sugar.');
    eq(statusOf(r, 'milk'), null);
    eq(statusOf(r, 'peanuts'), 'C');
  });

  /* 0013: two real Quick Check false positives before the Product Hunt launch, and their family */
  test('almond butter is tree nuts, not milk (0013)', function () {
    var r = X.extract('Ingredients: almond butter, sugar.');
    eq(statusOf(r, 'milk'), null, 'almond butter is not dairy');
    eq(statusOf(r, 'tree_nuts'), 'C');
  });

  test('plant butters, milks and creams are not dairy; real butter still is (0013)', function () {
    var r = X.extract('Ingredients: cashew butter, hazelnut butter, sunflower seed butter, shea butter, cacao butter, almond milk, oat cream, butter beans.');
    eq(statusOf(r, 'milk'), null, 'no dairy in plant butters / milks / creams');
    eq(statusOf(r, 'tree_nuts'), 'C');
    var both = X.extract('Ingredients: almond butter (almonds), butter (milk).');
    eq(statusOf(both, 'milk'), 'C', 'plain butter next to almond butter is still milk');
    eq(statusOf(both, 'tree_nuts'), 'C');
    eq(statusOf(X.extract('Ingredients: soy nut butter.'), 'tree_nuts'), null, 'soy nut butter is soy, not tree nuts');
    eq(statusOf(X.extract('Ingredients: soy nut butter.'), 'soybeans'), 'C');
    eq(statusOf(X.extract('Ingrédients : beurre de cacao, lait de coco, beurre.'), 'milk'), 'C', 'beurre on its own is still milk');
    eq(statusOf(X.extract('Ingrédients : beurre de cacao, lait de coco.'), 'milk'), null);
    eq(statusOf(X.extract('Ingredientes: mantequilla de cacahuete, leche de coco.'), 'milk'), null);
    eq(statusOf(X.extract('Ingredientes: mantequilla de cacahuete, leche de coco.'), 'peanuts'), 'C');
    var ko = X.extract('원재료: 땅콩버터, 설탕');
    eq(statusOf(ko, 'milk'), null, '땅콩버터 is not dairy');
    eq(statusOf(ko, 'soybeans'), null, '땅콩 is not 콩');
    eq(statusOf(ko, 'peanuts'), 'C');
    eq(statusOf(X.extract('原材料：豆乳、乳化剤'), 'milk'), null, 'soy milk / emulsifier are not milk');
    eq(statusOf(X.extract('原材料：牛乳、砂糖'), 'milk'), 'C');
  });

  test('"made on equipment that also processes" is May contain, not Contains (0013)', function () {
    var r = X.extract('Made on equipment that also processes sesame.');
    eq(statusOf(r, 'sesame'), 'M');
    eq(r.hits.sesame.evidence[0].kind, 'may');
    [
      ['Processed in a facility that also processes milk.', 'milk'],
      ['Made in a facility with peanuts.', 'peanuts'],
      ['Manufactured on shared equipment with tree nuts.', 'tree_nuts'],
      ['Equipment shared with tree nuts.', 'tree_nuts'],
      ['This facility also handles peanuts.', 'peanuts'],
      ['Packaged on a line that also processes eggs.', 'eggs'],
      ['Handled on a site where milk is also processed.', 'milk'],
      ['Elaborado en una planta que también procesa sésamo.', 'sesame'],
      ['Fabriqué dans un atelier qui utilise du sésame.', 'sesame']
    ].forEach(function (c) { eq(statusOf(X.extract(c[0]), c[1]), 'M', c[0]); });
    var long = X.extract('Made on equipment that also processes milk, eggs, soy, wheat, peanuts, tree nuts, fish, shellfish and sesame.');
    ['milk', 'eggs', 'soybeans', 'gluten', 'peanuts', 'tree_nuts', 'fish', 'sesame'].forEach(function (id) { eq(statusOf(long, id), 'M', id); });
  });

  test('real ingredients next to a cross-contact line stay Contains (0013)', function () {
    var r = X.extract('Ingredients: wheat flour, butter (milk). Made on equipment that also processes sesame.');
    eq(statusOf(r, 'gluten'), 'C');
    eq(statusOf(r, 'milk'), 'C');
    eq(statusOf(r, 'sesame'), 'M');
    eq(statusOf(X.extract('Made with real butter and eggs.'), 'milk'), 'C', '"made with" an ingredient is not a facility');
    eq(statusOf(X.extract('Baked in our kitchen with fresh butter.'), 'milk'), 'C');
    eq(statusOf(X.extract('Made on shared equipment. Contains: sesame.'), 'sesame'), 'C', 'a Contains statement wins');
    eq(statusOf(X.extract('Contains sesame. Made in a facility that also processes sesame.'), 'sesame'), 'C');
  });

  test('eggplant is not egg', function () {
    var r = X.extract('Ingredients: eggplant, olive oil.');
    eq(statusOf(r, 'eggs'), null);
  });

  test('nutmeg is not a tree nut', function () {
    var r = X.extract('Spices: nutmeg, cinnamon.');
    eq(statusOf(r, 'tree_nuts'), null);
  });

  test('crayfish is a crustacean, not fish', function () {
    var r = X.extract('Ingredients: crayfish tails.');
    eq(statusOf(r, 'crustaceans'), 'C');
    eq(statusOf(r, 'fish'), null);
  });

  test('"does not contain" becomes a free-from claim, not a hit', function () {
    var r = X.extract('This product does not contain milk, egg or soy.');
    eq(statusOf(r, 'milk'), null);
    eq(r.freeFrom.length, 3);
    deepEq(r.freeFrom.map(function (f) { return f.allergenId; }).sort(), ['eggs', 'milk', 'soybeans']);
  });

  test('free-from claim is never auto-applied as None', function () {
    var r = X.extract('Gluten free recipe.');
    eq(statusOf(r, 'gluten'), null);
    assert(!r.hits.gluten, 'no hit should be produced');
  });

  test('"free from" phrase is recorded as evidence of absence', function () {
    var r = X.extract('Free from peanuts.');
    eq(r.freeFrom.length, 1);
    eq(r.freeFrom[0].allergenId, 'peanuts');
    eq(r.freeFrom[0].evidence.kind, 'negative');
  });

  /* ============ 3. extraction: languages and ambiguity ============ */
  group('Extraction — languages');

  test('Korean spec: ingredients and allergen statement', function () {
    var r = X.extract('원재료명: 밀가루, 대두, 우유. 알레르기 유발물질: 우유, 대두 함유.');
    eq(statusOf(r, 'gluten'), 'C');
    eq(statusOf(r, 'soybeans'), 'C');
    eq(statusOf(r, 'milk'), 'C');
  });

  test('Korean shared-facility wording maps to M', function () {
    var r = X.extract('같은 설비에서 견과류를 취급하고 있습니다.');
    eq(statusOf(r, 'tree_nuts'), 'M');
  });

  test('Korean "함유될 수 있음" maps to M', function () {
    var r = X.extract('참깨가 함유될 수 있습니다.');
    eq(statusOf(r, 'sesame'), 'M');
  });

  test('Spanish and French supplier wording', function () {
    var r = X.extract('Ingredientes: leche, trigo. Puede contener soja.');
    eq(statusOf(r, 'milk'), 'C');
    eq(statusOf(r, 'gluten'), 'C');
    eq(statusOf(r, 'soybeans'), 'M');
    var r2 = X.extract('Ingrédients: lait, blé. Peut contenir des œufs.');
    eq(statusOf(r2, 'milk'), 'C');
    eq(statusOf(r2, 'gluten'), 'C');
    eq(statusOf(r2, 'eggs'), 'M');
  });

  test('Chinese supplier wording', function () {
    var r = X.extract('配料：小麦粉、牛奶。可能含有花生。');
    eq(statusOf(r, 'gluten'), 'C');
    eq(statusOf(r, 'milk'), 'C');
    eq(statusOf(r, 'peanuts'), 'M');
  });

  test('"shellfish" is flagged for both crustaceans and molluscs', function () {
    var r = X.extract('Contains shellfish.');
    eq(statusOf(r, 'crustaceans'), 'C');
    eq(statusOf(r, 'molluscs'), 'C');
  });

  /* ============ 4. label parsing ============ */
  group('Label statement parsing');

  test('label statement reads C and M', function () {
    var r = X.parseLabel('Allergens: wheat, milk, egg. May contain tree nuts.');
    eq(r.declared.gluten, 'C');
    eq(r.declared.milk, 'C');
    eq(r.declared.eggs, 'C');
    eq(r.declared.tree_nuts, 'M');
    eq(r.declared.sesame, undefined);
  });

  test('US-style label reads the same groups', function () {
    var r = X.parseLabel('Contains: milk, egg, soy, wheat, sesame.');
    deepEq(keys(r.declared), ['eggs', 'gluten', 'milk', 'sesame', 'soybeans']);
  });

  /* ============ 5. roll-up ============ */
  group('Product roll-up');

  function mat(id, states) {
    var o = { id: id, name: id, allergenStates: {} };
    Object.keys(states || {}).forEach(function (k) { o.allergenStates[k] = { status: states[k], confirmed: states[k] !== 'CHECK' }; });
    return o;
  }

  test('any Contains makes the product Contains', function () {
    var byId = { m1: mat('m1', { milk: 'C' }), m2: mat('m2', { milk: 'N' }) };
    var out = M.rollup({ materials: [{ materialId: 'm1' }, { materialId: 'm2' }] }, byId, ['milk']);
    eq(out.milk.status, 'C');
    eq(out.milk.drivers.length, 1);
  });

  test('May contain without Contains gives M', function () {
    var byId = { m1: mat('m1', { milk: 'M' }), m2: mat('m2', { milk: 'N' }) };
    var out = M.rollup({ materials: [{ materialId: 'm1' }, { materialId: 'm2' }] }, byId, ['milk']);
    eq(out.milk.status, 'M');
  });

  test('unconfirmed material gives CHECK, not N', function () {
    var byId = { m1: mat('m1', { milk: 'N' }), m2: mat('m2', {}) };
    var out = M.rollup({ materials: [{ materialId: 'm1' }, { materialId: 'm2' }] }, byId, ['milk']);
    eq(out.milk.status, 'CHECK');
    eq(out.milk.unresolved.length, 1);
    eq(out.milk.unresolved[0].name, 'm2');
  });

  test('all None gives None', function () {
    var byId = { m1: mat('m1', { milk: 'N' }), m2: mat('m2', { milk: 'N' }) };
    var out = M.rollup({ materials: [{ materialId: 'm1' }, { materialId: 'm2' }] }, byId, ['milk']);
    eq(out.milk.status, 'N');
  });

  test('C beats M and CHECK at once', function () {
    var byId = { m1: mat('m1', { milk: 'C' }), m2: mat('m2', { milk: 'M' }), m3: mat('m3', { milk: 'CHECK' }) };
    var out = M.rollup({ materials: [{ materialId: 'm1' }, { materialId: 'm2' }, { materialId: 'm3' }] }, byId, ['milk']);
    eq(out.milk.status, 'C');
  });

  test('empty recipe gives None for every allergen', function () {
    var out = M.rollup({ materials: [] }, {}, ['milk', 'gluten']);
    eq(out.milk.status, 'N');
    eq(out.gluten.status, 'N');
  });

  test('a recipe pointing at a deleted material is CHECK', function () {
    var out = M.rollup({ materials: [{ materialId: 'gone' }] }, {}, ['milk']);
    eq(out.milk.status, 'CHECK');
  });

  /* ============ 6. spec age ============ */
  group('Spec age and review cycle');

  test('age in days', function () {
    eq(M.daysSince('2026-11-02', '2026-12-17'), 45);
  });

  test('exactly at the review cycle is not stale', function () {
    var a = M.specAge({ specDate: '2026-09-18', reviewDays: 90 }, '2026-12-17', 90);
    eq(a.days, 90);
    eq(a.stale, false);
  });

  test('one day past the review cycle is stale', function () {
    var a = M.specAge({ specDate: '2026-09-17', reviewDays: 90 }, '2026-12-17', 90);
    eq(a.days, 91);
    eq(a.stale, true);
  });

  test('next review date handles month ends', function () {
    eq(M.addDays('2026-12-15', 90), '2027-03-15');
    eq(M.addDays('2026-01-31', 30), '2026-03-02');
    eq(M.addDays('2026-02-28', 1), '2026-03-01');
  });

  test('material review cycle overrides the workspace default', function () {
    var a = M.specAge({ specDate: '2026-06-01', reviewDays: 365 }, '2026-12-17', 90);
    eq(a.stale, false);
    eq(a.reviewDays, 365);
  });

  test('missing spec date cannot pass as fresh', function () {
    var a = M.specAge({}, '2026-12-17', 90);
    eq(a.missing, true);
    eq(a.stale, false);
    eq(a.nextReview, null);
  });

  /* ============ 7. label audit ============ */
  group('Label audit');

  var auditMaterials = {
    soySauce: mat('soySauce', { gluten: 'C', soybeans: 'C', milk: 'N', sesame: 'M' }),
    sugar: mat('sugar', { gluten: 'N', soybeans: 'N', milk: 'N', sesame: 'N' })
  };
  auditMaterials.soySauce.specDate = '2026-11-05';
  auditMaterials.sugar.specDate = '2026-11-20';

  function auditFor(labelStates, extra) {
    var product = { id: 'p1', name: 'Teriyaki bites', sku: 'T-1', materials: [{ materialId: 'soySauce' }, { materialId: 'sugar' }] };
    var ids = ['gluten', 'soybeans', 'milk', 'sesame'];
    var computed = M.rollup(product, auditMaterials, ids);
    return M.audit(Object.assign({
      product: product, computed: computed, labelStates: labelStates,
      materialsById: auditMaterials, allergenIds: ids, today: '2026-12-17', reviewDays: 90, preset: 'eu'
    }, extra || {}));
  }

  test('missing Contains declaration is critical', function () {
    var a = auditFor({ gluten: 'C' });
    var f = a.findings.filter(function (x) { return x.kind === 'MISSING_CONTAINS'; });
    eq(f.length, 1);
    eq(f[0].allergenId, 'soybeans');
    eq(f[0].severity, 'critical');
    eq(a.verdict, 'critical');
  });

  test('missing may-contain advisory is high', function () {
    var a = auditFor({ gluten: 'C', soybeans: 'C' });
    var f = a.findings.filter(function (x) { return x.kind === 'MISSING_MAY_CONTAIN'; });
    eq(f.length, 1);
    eq(f[0].allergenId, 'sesame');
    eq(f[0].severity, 'high');
    eq(a.verdict, 'high');
  });

  test('label saying may-contain where record says contains is high', function () {
    var a = auditFor({ gluten: 'C', soybeans: 'M', sesame: 'M' });
    var f = a.findings.filter(function (x) { return x.kind === 'UNDER_STATED'; });
    eq(f.length, 1);
    eq(f[0].allergenId, 'soybeans');
  });

  test('over-declaration is low severity', function () {
    var a = auditFor({ gluten: 'C', soybeans: 'C', sesame: 'M', milk: 'C' });
    var f = a.findings.filter(function (x) { return x.kind === 'OVER_DECLARED'; });
    eq(f.length, 1);
    eq(f[0].allergenId, 'milk');
    eq(f[0].severity, 'low');
  });

  test('clean label yields no findings and a clear verdict', function () {
    var a = auditFor({ gluten: 'C', soybeans: 'C', sesame: 'M' });
    eq(a.findings.length, 0);
    eq(a.verdict, 'clear');
    eq(a.counts.ok, 4); // nothing outstanding for any of the four
  });

  test('unconfirmed material blocks the audit', function () {
    var mats = { soySauce: mat('soySauce', { gluten: 'C', soybeans: 'C', sesame: 'M' }) }; // milk unset -> CHECK
    var product = { id: 'p1', name: 'x', materials: [{ materialId: 'soySauce' }] };
    var ids = ['gluten', 'soybeans', 'sesame', 'milk'];
    var computed = M.rollup(product, mats, ids);
    var a = M.audit({
      product: product, computed: computed, labelStates: { gluten: 'C', soybeans: 'C', sesame: 'M' },
      materialsById: mats, allergenIds: ids, today: '2026-12-17', reviewDays: 90, preset: 'eu'
    });
    var f = a.findings.filter(function (x) { return x.kind === 'UNRESOLVED'; });
    eq(f.length, 1);
    eq(f[0].severity, 'medium');
  });

  test('stale spec produces a finding with the age', function () {
    var mats = {
      old: mat('old', { gluten: 'C' }),
      new1: mat('new1', { gluten: 'N' })
    };
    mats.old.specDate = '2026-06-01';
    mats.new1.specDate = '2026-11-30';
    var product = { id: 'p', name: 'Bread', materials: [{ materialId: 'old' }, { materialId: 'new1' }] };
    var ids = ['gluten'];
    var computed = M.rollup(product, mats, ids);
    var a = M.audit({
      product: product, computed: computed, labelStates: { gluten: 'C' },
      materialsById: mats, allergenIds: ids, today: '2026-12-17', reviewDays: 90, preset: 'eu'
    });
    var f = a.findings.filter(function (x) { return x.kind === 'STALE_SPEC'; });
    eq(f.length, 1);
    eq(f[0].material.days, 199);
  });

  test('spec without a date is reported separately', function () {
    var mats = { nd: mat('nd', { gluten: 'C' }) };
    var product = { id: 'p', name: 'Bread', materials: [{ materialId: 'nd' }] };
    var computed = M.rollup(product, mats, ['gluten']);
    var a = M.audit({
      product: product, computed: computed, labelStates: { gluten: 'C' },
      materialsById: mats, allergenIds: ['gluten'], today: '2026-12-17', reviewDays: 90, preset: 'eu'
    });
    eq(a.findings.filter(function (x) { return x.kind === 'NO_SPEC_DATE'; }).length, 1);
  });

  test('findings are ordered by severity', function () {
    var a = auditFor({ milk: 'C' });
    var order = a.findings.map(function (f) { return M.SEVERITY_ORDER[f.severity]; });
    for (var i = 1; i < order.length; i++) assert(order[i - 1] <= order[i], 'findings must be sorted by severity');
  });

  /* ============ 8. exports ============ */
  group('Exports');

  test('CSV quotes commas and quotes', function () {
    var csv = M.toCsv([['a,b', 'say "hi"', 'plain']]);
    eq(csv, '"a,b","say ""hi""",plain');
  });

  test('matrix CSV has a header per allergen and a legend', function () {
    var mats = { m1: mat('m1', { gluten: 'C', milk: 'N' }) };
    mats.m1.name = 'Flour';
    var csv = M.matrixCsv({
      products: [{ name: 'Loaf', sku: 'L1', materials: [{ materialId: 'm1' }] }],
      allergenIds: ['gluten', 'milk'], materialsById: mats, today: '2026-12-17', preset: 'eu'
    });
    var lines = csv.split('\r\n');
    assert(lines[0].indexOf('Product,SKU') === 0, 'header starts with Product,SKU');
    assert(lines[0].indexOf('Cereals containing gluten') !== -1, 'EU naming in header');
    assert(lines[1].indexOf('Loaf,L1,C,N') === 0, 'row values: ' + lines[1]);
    assert(csv.indexOf('Legend') !== -1, 'legend present');
  });

  test('material CSV lists only non-None allergens plus evidence', function () {
    var m1 = mat('m1', { gluten: 'C', milk: 'N' });
    m1.name = 'Flour'; m1.supplier = 'Mill'; m1.specDate = '2026-12-01';
    m1.evidence = { gluten: [{ text: 'Contains wheat.' }] };
    var csv = M.materialCsv({ materials: [m1], allergenIds: ['gluten', 'milk'], today: '2026-12-17', preset: 'eu' });
    assert(csv.indexOf('Contains wheat.') !== -1, 'evidence column filled');
    eq(csv.split('\r\n').length, 2);
  });

  test('XLSX writer produces a ZIP with the required parts', function () {
    var bytes = XLSX.build([{ name: 'Matrix', rows: [['Product', 'Milk'], ['Loaf', 'N']] }]);
    eq(bytes[0], 0x50); eq(bytes[1], 0x4B); // "PK"
    var latin = '';
    for (var i = 0; i < bytes.length; i++) latin += String.fromCharCode(bytes[i]);
    assert(latin.indexOf('xl/workbook.xml') !== -1, 'workbook part');
    assert(latin.indexOf('xl/worksheets/sheet1.xml') !== -1, 'sheet part');
    assert(latin.indexOf('[Content_Types].xml') !== -1, 'content types');
    assert(latin.indexOf('Matrix') !== -1, 'sheet name');
  });

  test('CRC32 matches the known value for "hello"', function () {
    var b = new TextEncoder().encode('hello');
    eq(XLSX.crc32(b), 0x3610a686);
  });

  test('sheet XML escapes dangerous characters', function () {
    var xml = XLSX.sheetXml([['<a & b>']]);
    assert(xml.indexOf('&lt;a &amp; b&gt;') !== -1, 'escaped: ' + xml);
  });

  /* ============ 9. sample data integrity ============ */
  group('Sample dataset');

  test('every product references an existing material', function () {
    var ids = {};
    AL.SAMPLE.materials.forEach(function (m) { ids[m.id] = true; });
    AL.SAMPLE.products.forEach(function (p) {
      p.materials.forEach(function (i) { assert(ids[i.materialId], p.name + ' references missing ' + i.materialId); });
    });
  });

  test('byId lookup finds every sample material', function () {
    var byId = {};
    AL.SAMPLE.materials.forEach(function (m) { byId[m.id] = m; });
    var ids = A.idsForPreset('eu');
    var cookies = AL.SAMPLE.products.filter(function (p) { return p.id === 'prd_cookies'; })[0];
    var computed = M.rollup(cookies, byId, ids);
    eq(computed.gluten.status, 'C');
    eq(computed.milk.status, 'C');
    eq(computed.eggs.status, 'C');
    eq(computed.soybeans.status, 'C');
    eq(computed.tree_nuts.status, 'M');
    eq(computed.peanuts.status, 'M');
    eq(computed.fish.status, 'N');
  });

  test('the cookie label is missing the soy declaration (demo scenario)', function () {
    var byId = {};
    AL.SAMPLE.materials.forEach(function (m) { byId[m.id] = m; });
    var ids = A.idsForPreset('eu');
    var p = AL.SAMPLE.products.filter(function (x) { return x.id === 'prd_cookies'; })[0];
    var computed = M.rollup(p, byId, ids);
    var a = M.audit({
      product: p, computed: computed, labelStates: p.labelStates, materialsById: byId,
      allergenIds: ids, today: '2026-12-17', reviewDays: 90, preset: 'eu'
    });
    var missing = a.findings.filter(function (f) { return f.kind === 'MISSING_CONTAINS'; });
    eq(missing.length, 1);
    eq(missing[0].allergenId, 'soybeans');
  });

  test('the sourdough label is clean apart from nothing', function () {
    var byId = {};
    AL.SAMPLE.materials.forEach(function (m) { byId[m.id] = m; });
    var ids = A.idsForPreset('eu');
    var p = AL.SAMPLE.products.filter(function (x) { return x.id === 'prd_sourdough'; })[0];
    var computed = M.rollup(p, byId, ids);
    var a = M.audit({
      product: p, computed: computed, labelStates: p.labelStates, materialsById: byId,
      allergenIds: ids, today: '2026-12-17', reviewDays: 90, preset: 'eu'
    });
    eq(a.verdict, 'clear');
  });

  test('the crackers product carries unresolved allergens', function () {
    var byId = {};
    AL.SAMPLE.materials.forEach(function (m) { byId[m.id] = m; });
    var ids = A.idsForPreset('eu');
    var p = AL.SAMPLE.products.filter(function (x) { return x.id === 'prd_crackers'; })[0];
    var computed = M.rollup(p, byId, ids);
    eq(computed.celery.status, 'CHECK');
    assert(computed.celery.unresolved.length === 1, 'one unresolved driver');
  });

  test('sample butter spec is stale on the demo date', function () {
    var butter = AL.SAMPLE.materials.filter(function (m) { return m.id === 'mat_butter'; })[0];
    var age = M.specAge(butter, '2026-12-17', 90);
    eq(age.stale, true);
    eq(age.days, 124);
  });

  test('re-extracting the sample soy-free salt text finds nothing', function () {
    var salt = AL.SAMPLE.materials.filter(function (m) { return m.id === 'mat_salt'; })[0];
    var r = X.extract(salt.rawText);
    eq(keys(r.hits).length, 0);
    assert(r.freeFrom.length > 0, 'free-from claims recorded');
  });

  test('the smoke flavouring spec is honestly unknown', function () {
    var smoke = AL.SAMPLE.materials.filter(function (m) { return m.id === 'mat_smoke'; })[0];
    Object.keys(smoke.allergenStates).forEach(function (id) {
      eq(smoke.allergenStates[id].status, 'CHECK');
    });
  });

  /* ============ 9a. industry sample packs ============ */
  group('Sample packs');

  var SP = AL.SamplePacks;
  var PACK_DAY = '2026-12-19';
  function packMap(w) { var o = {}; w.materials.forEach(function (m) { o[m.id] = m; }); return o; }

  test('four packs, bakery first and identical to the original sample', function () {
    deepEq(SP.list().map(function (p) { return p.id; }), ['bakery', 'sauces', 'chocolate', 'meals']);
    var b = SP.build('bakery', PACK_DAY);
    deepEq(b.materials, AL.SAMPLE.materials, 'materials');
    deepEq(b.products, AL.SAMPLE.products, 'products');
    eq(b.settings.samplePack, 'bakery');
    eq(SP.has('nope'), false);
  });

  test('every pack product references a material in the same pack', function () {
    ['sauces', 'chocolate', 'meals'].forEach(function (id) {
      var w = SP.build(id, PACK_DAY), map = packMap(w);
      assert(w.materials.length >= 4 && w.products.length >= 2, id + ' size');
      w.products.forEach(function (p) {
        p.materials.forEach(function (i) { assert(map[i.materialId], id + ': ' + p.name + ' -> ' + i.materialId); });
      });
    });
  });

  test('pack allergen states are exactly what the extractor finds in the spec text', function () {
    ['sauces', 'chocolate', 'meals'].forEach(function (id) {
      SP.build(id, PACK_DAY).materials.forEach(function (m) {
        var r = X.extract(m.rawText);
        A.allIds.forEach(function (aid) {
          var st = m.allergenStates[aid].status;
          if (r.hits[aid]) eq(st, r.hits[aid].status, m.name + ' ' + aid);
          else assert(st === 'N' || st === 'CHECK', m.name + ' ' + aid + ' is ' + st);
        });
        Object.keys(m.evidence).forEach(function (aid) {
          var body = m.rawText.replace(/\u2014/g, '-');
          m.evidence[aid].forEach(function (e) {
            assert(body.indexOf(e.text) !== -1, m.name + ': quote comes from the spec');
            assert(e.text !== body.split('\n')[0], m.name + ': the title line is not quoted as evidence');
          });
        });
      });
    });
  });

  test('each pack shows one label that holds up and one with a missing declaration', function () {
    var ids = A.idsForPreset('eu');
    ['sauces', 'chocolate', 'meals'].forEach(function (id) {
      var w = SP.build(id, PACK_DAY), map = packMap(w);
      var verdicts = w.products.map(function (p) {
        var c = M.rollup(p, map, ids);
        return M.audit({ product: p, computed: c, labelStates: p.labelStates || {}, materialsById: map, allergenIds: ids, today: PACK_DAY, reviewDays: 90, preset: 'eu' }).verdict;
      });
      assert(verdicts.indexOf('critical') !== -1, id + ' has a critical finding: ' + verdicts.join(','));
      assert(verdicts.some(function (v) { return v === 'clear' || v === 'review'; }), id + ' has a label that holds up: ' + verdicts.join(','));
    });
  });

  test('spec dates follow the load date: one spec past review, the rest current, on any day', function () {
    ['2026-12-19', '2027-06-30', '2028-02-29'].forEach(function (day) {
      ['sauces', 'chocolate', 'meals'].forEach(function (id) {
        var stale = SP.build(id, day).materials.filter(function (m) { return M.specAge(m, day, 90).stale; });
        eq(stale.length, 1, id + ' on ' + day);
      });
    });
  });

  test('packs are fresh copies and the original sample is never modified', function () {
    var before = JSON.stringify(AL.SAMPLE);
    var a = SP.build('bakery', PACK_DAY); a.materials[0].name = 'CHANGED';
    var s = SP.build('sauces', PACK_DAY); s.materials[0].name = 'CHANGED';
    eq(JSON.stringify(AL.SAMPLE), before);
    assert(SP.build('sauces', PACK_DAY).materials[0].name !== 'CHANGED');
  });
  /* ============ 9a. 0011 landing quick check (FDA Big 9 / EU 14, EN/ES/FR, no upload) ============ */
  group('Quick check — landing, 10 seconds, no sign-up');

  var QC = AL.QuickCheck;

  test('quick check: almond butter and a shared-equipment line read right on the panel (0013)', function () {
    var r = QC.check('Ingredients: almond butter, sugar, salt. Made on equipment that also processes sesame.');
    var st = {};
    r.eu.forEach(function (x) { st[x.id] = x.status; });
    eq(st.milk, '', 'milk not mentioned');
    eq(st.tree_nuts, 'C');
    eq(st.sesame, 'M');
    eq(r.verdict, 'contains');
    eq(r.counts.us.C, 1, 'one Contains on the Big 9 (tree nuts)');
    eq(r.counts.us.M, 1, 'one May contain on the Big 9 (sesame)');
    var html = QC.renderHtml(r, 'en', {});
    assert(/data-allergen="sesame" data-status="M"/.test(html), 'sesame chip is May contain');
    assert(/data-allergen="milk" data-status="-"/.test(html), 'milk chip is not mentioned');
    eq(QC.check('Made on equipment that also processes sesame.').verdict, 'may');
  });

  test('quick check lists the FDA Big 9 and the EU 14 in their own order', function () {
    var r = QC.check(QC.example('cookie', 'en'));
    eq(r.us.length, 9, 'Big 9');
    eq(r.eu.length, 14, 'EU 14');
    deepEq(r.us.map(function (x) { return x.id; }), A.PRESETS.us.ids, 'US order');
    deepEq(r.eu.map(function (x) { return x.id; }), A.PRESETS.eu.ids, 'EU order');
  });

  test('cookie example: contains wheat, milk, egg, soy; may contain peanut and tree nuts', function () {
    ['en', 'es', 'fr'].forEach(function (l) {
      var r = QC.check(QC.example('cookie', l));
      var st = {}; r.eu.forEach(function (x) { st[x.id] = x.status; });
      ['gluten', 'milk', 'eggs', 'soybeans'].forEach(function (id) { eq(st[id], 'C', l + ' ' + id); });
      ['peanuts', 'tree_nuts'].forEach(function (id) { eq(st[id], 'M', l + ' ' + id); });
      eq(r.verdict, 'contains', l + ' verdict');
    });
  });

  test('sauce example names EU-only allergens and a sesame hit in every language', function () {
    ['en', 'es', 'fr'].forEach(function (l) {
      var r = QC.check(QC.example('sauce', l));
      assert(r.euOnly.indexOf('mustard') !== -1, l + ' mustard is EU-only');
      eq(r.eu.filter(function (x) { return x.id === 'sesame'; })[0].status, 'C', l + ' sesame');
      assert(r.counts.eu.found > r.counts.us.found, l + ' EU 14 finds more than the Big 9');
    });
  });

  test('a free-from claim is reported as a claim, never as "none"; blank text is empty', function () {
    var r = QC.check(QC.example('snack', 'en'));
    deepEq(r.freeFrom, ['gluten'], 'free-from claim');
    eq(r.eu.filter(function (x) { return x.id === 'gluten'; })[0].status, '', 'gluten stays not mentioned');
    eq(QC.check('   ').verdict, 'empty');
    eq(QC.check('water, salt, rice').verdict, 'none');
  });

  test('result panel: verdict, both lists, the app and Pro links, and no network calls', function () {
    var html = QC.renderHtml(QC.check(QC.example('cookie', 'fr')), 'fr', { app: 'app.html?quick=1&lang=fr', pro: '#pricing' });
    assert(html.indexOf('data-list="us"') !== -1 && html.indexOf('data-list="eu"') !== -1, 'two lists');
    assert(html.indexOf('href="app.html?quick=1&amp;lang=fr"') !== -1, 'app link keeps the language');
    assert(html.indexOf('href="#pricing"') !== -1, 'Pro link to pricing');
    assert(/Peut contenir/.test(html) && /19/.test(html), 'French text and the Pro price');
    assert(!/https?:/.test(html), 'no external URL in the panel');
  });

  test('handoff to the app: sessionStorage only, read once, capped', function () {
    var mem = {}, store = { setItem: function (k, v) { mem[k] = v; }, getItem: function (k) { return mem[k] == null ? null : mem[k]; }, removeItem: function (k) { delete mem[k]; } };
    eq(QC.handoff(store, 'Contains milk.'), true);
    eq(QC.take(store), 'Contains milk.');
    eq(QC.take(store), null, 'removed after the first read');
    eq(QC.handoff(store, '   '), false, 'blank text is not handed over');
    QC.handoff(store, new Array(QC.MAX_CHARS + 50).join('a'));
    eq(QC.take(store).length, QC.MAX_CHARS, 'capped');
  });

  test('quick check text: EN, ES and FR carry the same qc.* keys and placeholders', function () {
    var IQ = AL.I18n, en = Object.keys(IQ.dicts.en).filter(function (k) { return /^qc\./.test(k); });
    assert(en.length >= 30, 'qc keys present');
    ['es', 'fr'].forEach(function (l) {
      en.forEach(function (k) {
        assert(IQ.has(k, l), l + ' has ' + k);
        var ph = function (s) { return (String(s).match(/\{\w+\}/g) || []).sort().join(); };
        eq(ph(IQ.t(k, null, l)), ph(IQ.t(k, null, 'en')), l + ' placeholders ' + k);
      });
    });
  });

  /* ============ 9a2. 0014 label review cases + before / after (FDA Big 9, EU 14, two markets; EN/ES/FR) ============ */
  group('Label review cases — landing, computed by the engine');

  var CS = AL.Cases;
  function csFindings(m) { return m.findings.map(function (f) { return f.kind + ':' + f.allergenId; }).sort(); }

  test('case 1: sesame missing from a Contains line is the only US finding, critical (EN/ES/FR)', function () {
    ['en', 'es', 'fr'].forEach(function (l) {
      var r = CS.review('us-sesame', l, '2026-12-19');
      deepEq(csFindings(r.markets.us), ['MISSING_CONTAINS:sesame'], l);
      eq(r.markets.us.verdict, 'critical', l);
    });
  });

  test('case 2: celery, mustard and sulphites missing for the EU 14 (EN/ES/FR)', function () {
    ['en', 'es', 'fr'].forEach(function (l) {
      deepEq(csFindings(CS.review('eu-annex2', l, '2026-12-19').markets.eu), ['MISSING_CONTAINS:celery', 'MISSING_CONTAINS:mustard', 'MISSING_CONTAINS:sulphites'], l);
    });
  });

  test('case 3: US two missing advisories, EU molluscs + the same advisories (EN/ES/FR)', function () {
    ['en', 'es', 'fr'].forEach(function (l) {
      var r = CS.review('export-two-markets', l, '2026-12-19');
      deepEq(csFindings(r.markets.us), ['MISSING_MAY_CONTAIN:peanuts', 'MISSING_MAY_CONTAIN:tree_nuts'], l);
      deepEq(csFindings(r.markets.eu), ['MISSING_CONTAINS:molluscs', 'MISSING_MAY_CONTAIN:peanuts', 'MISSING_MAY_CONTAIN:tree_nuts'], l);
    });
  });

  test('ES / FR plurals are read: "Puede contener cacahuetes y almendras" is May contain, not "none" (0014)', function () {
    eq(QC.check('Puede contener cacahuetes y almendras.').verdict, 'may');
    eq(statusOf(X.extract('Peut contenir des arachides et des amandes.'), 'peanuts'), 'M');
    eq(statusOf(X.extract('Ingrédients : noix de coco râpée.'), 'tree_nuts'), null, 'coconut is not a tree nut');
  });

  test('cases section mounts on a fixture: After panels filled, language switch repaints in ES', function () {
    var sec = document.createElement('section');
    sec.setAttribute('data-cases', '');
    sec.innerHTML = '<div data-cs-langs><button data-cs-lang="en">EN</button><button data-cs-lang="es">ES</button></div>' +
      '<h2 data-cs-t="cs.h">x</h2><article data-cs-case="us-sesame"><p data-cs-spec></p><p data-cs-label></p><div data-cs-after></div></article>';
    document.body.appendChild(sec);
    try {
      var m = CS.mount(sec);
      m.setLang('en');
      eq(sec.querySelector('h2').textContent, AL.I18n.t('cs.h', null, 'en'));
      assert(sec.querySelector('[data-cs-after] li[data-kind="MISSING_CONTAINS"][data-allergen="sesame"]'), 'sesame finding rendered');
      sec.querySelector('[data-cs-lang="es"]').click();
      eq(sec.getAttribute('lang'), 'es');
      eq(sec.querySelector('[data-cs-label]').textContent, 'Contiene: trigo, leche, soja.');
      assert(/Sésamo/.test(sec.querySelector('[data-cs-after]').textContent), 'Spanish allergen name');
      eq(sec.querySelector('[data-cs-lang="es"]').getAttribute('aria-pressed'), 'true');
    } finally {
      sec.parentNode.removeChild(sec);
    }
  });

  /* ============ 9b. landing pricing copy and phone CTA rules ============ */
  group('Landing — pricing copy');

  var PR = AL.Pricing;

  test('annual saving is computed from the real prices', function () {
    var s = PR.annualSaving(19, 149);
    eq(s.yearAtMonthly, 228);
    eq(s.savedDollars, 79);
    eq(s.savedPercent, 35, 'matches the "save 35%" toggle');
    eq(s.perMonth, 12.42);
  });

  test('annual copy no longer claims "two months free"', function () {
    var a = PR.billingCopy('annual');
    assert(!/two months free/i.test(a.sub), 'old claim gone');
    assert(a.sub.indexOf('$12.42') !== -1, 'per-month figure');
    assert(a.sub.indexOf('$79') !== -1, 'yearly saving in dollars');
    eq(a.priceHtml, '$149<small>/year</small>');
    eq(a.toggleLabel, 'Annual: save 35%');
  });

  test('monthly copy shows the list price and the annual option', function () {
    var m = PR.billingCopy('monthly');
    eq(m.priceHtml, '$19<small>/month</small>');
    assert(m.sub.indexOf('$149/year') !== -1, 'annual mention');
    deepEq(PR.billingCopy('anything-else'), m, 'unknown period falls back to monthly');
  });

  test('months-free figure is the honest one (4, not 2)', function () {
    eq(PR.annualSaving().monthsFree, 4);
  });

  test('phone bar shows only on narrow screens after the hero', function () {
    eq(PR.shouldShowStickyCta({ narrow: true }), true);
    eq(PR.shouldShowStickyCta({ narrow: false }), false, 'desktop');
    eq(PR.shouldShowStickyCta({ narrow: true, heroVisible: true }), false, 'hero buttons on screen');
  });

  test('phone bar stays out of the way of pricing, footer, modal and a close', function () {
    eq(PR.shouldShowStickyCta({ narrow: true, pricingVisible: true }), false, 'pricing visible');
    eq(PR.shouldShowStickyCta({ narrow: true, footerVisible: true }), false, 'footer visible');
    eq(PR.shouldShowStickyCta({ narrow: true, modalOpen: true }), false, 'modal open');
    eq(PR.shouldShowStickyCta({ narrow: true, dismissed: true }), false, 'closed by visitor');
    eq(PR.shouldShowStickyCta(), false, 'no state');
  });

  test('Gumroad link is the live Pro product', function () {
    eq(PR.GUMROAD_PRO, 'https://gigglewave54.gumroad.com/l/allergenledger-pro');
  });

  /* ============ 9c. first run: sample walkthrough and plan card ============ */
  group('First run — sample walkthrough');

  var FR = AL.FirstRun;
  /* the same audit the dashboard runs, on a sample as it is loaded */
  function sampleReports(sample) {
    var by = {};
    sample.materials.forEach(function (m) { by[m.id] = m; });
    var pre = sample.settings.preset || 'eu';
    var ids = A.idsForPreset(pre, sample.settings.customIds);
    return sample.products.map(function (p) {
      var computed = M.rollup(p, by, ids);
      var audit = M.audit({ product: p, computed: computed, labelStates: p.labelStates || {}, materialsById: by,
        allergenIds: ids, today: PACK_DAY, reviewDays: sample.settings.reviewDays, preset: pre });
      return { id: p.id, name: p.name, findings: audit.findings };
    });
  }
  var FREE_L = { materials: 10, products: 1 }, PRO_L = { materials: 300, products: 30 };
  var PRICES = { monthly: PR.PRO_MONTHLY, annual: PR.PRO_ANNUAL };

  test('bakery sample: the guide names the soy gap on the cookies and a material behind it', function () {
    var h = FR.headline(sampleReports(AL.SAMPLE));
    assert(h, 'a gap is found');
    eq(h.productId, 'prd_cookies');
    assert(/cookie/i.test(h.productName), 'cookie product');
    eq(h.count, 1);
    assert(/soy/i.test(h.allergens.join(' ')), 'soy named: ' + h.allergens.join(','));
    eq(h.materialId, 'mat_choc', 'the chips say contains soy; the butter only says may contain');
  });

  test('every sample pack: the guide points at a product and a material that exist in that pack', function () {
    AL.SamplePacks.list().forEach(function (p) {
      var s = AL.SamplePacks.build(p.id, PACK_DAY);
      var h = FR.headline(sampleReports(s));
      assert(h, p.id + ' has a label gap to show');
      assert(s.products.some(function (x) { return x.id === h.productId; }), p.id + ' product exists');
      assert(s.materials.some(function (x) { return x.id === h.materialId; }), p.id + ' material exists');
      assert(h.allergens.length >= 1 && h.count >= h.allergens.length, p.id + ' allergen list');
    });
  });

  test('headline ignores non-critical findings and returns null when the labels are clean', function () {
    eq(FR.headline([]), null);
    eq(FR.headline(null), null);
    eq(FR.headline([{ id: 'a', name: 'A', findings: [{ severity: 'high', allergen: 'Milk', drivers: [] }, { severity: 'medium', allergen: 'Egg', drivers: [] }] }]), null);
    var h = FR.headline([
      { id: 'a', name: 'A', findings: [{ severity: 'high', allergen: 'Milk', drivers: [] }] },
      { id: 'b', name: 'B', findings: [
        { severity: 'critical', allergen: 'Mustard', drivers: [{ materialId: 'm1', name: 'Mustard paste' }] },
        { severity: 'critical', allergen: 'Sulphites', drivers: [{ materialId: 'm1', name: 'Mustard paste' }] },
        { severity: 'critical', allergen: 'Mustard', drivers: [] }] }
    ]);
    eq(h.productId, 'b');
    deepEq(h.allergens, ['Mustard', 'Sulphites'], 'unique names in order');
    eq(h.count, 3);
    eq(h.materialId, 'm1');
    var pref = FR.headline([{ id: 'c', name: 'C', findings: [{ severity: 'critical', allergen: 'Soybeans',
      drivers: [{ materialId: 'may1', name: 'Butter', status: 'M' }, { materialId: 'c1', name: 'Chips', status: 'C' }] }] }]);
    eq(pref.materialId, 'c1', 'contains driver first');
    eq(pref.materialName, 'Chips');
  });

  test('steps: gap, evidence, matrix — and fewer steps when there is nothing to point at', function () {
    var h = { productId: 'prd_cookies', productName: 'Cookies', allergens: ['Soybeans'], count: 1, materialId: 'mat_choc', materialName: 'Chips' };
    deepEq(FR.steps(h).map(function (s) { return s.href; }), ['#/products/prd_cookies', '#/materials/mat_choc', '#/matrix']);
    assert(/Soybeans/.test(FR.steps(h)[0].text), 'first step names the allergen');
    h.materialId = null;
    deepEq(FR.steps(h).map(function (s) { return s.key; }), ['gap', 'matrix'], 'no driver, no evidence step');
    deepEq(FR.steps(null).map(function (s) { return s.href; }), ['#/products', '#/matrix']);
    var two = FR.steps({ productId: 'x', productName: 'X', allergens: ['Mustard', 'Sulphites', 'Celery'], count: 3, materialId: null });
    assert(/Mustard, Sulphites and Celery/.test(two[0].text), 'list reads as a sentence');
  });

  test('plan card for the bakery sample: over Free by two products, Pro price from pricing.js', function () {
    var fit = FR.planFit({ materials: AL.SAMPLE.materials.length, products: AL.SAMPLE.products.length }, FREE_L, PRO_L);
    eq(fit.fitsFree, false);
    eq(fit.fitsPro, true);
    deepEq(fit.overFree, { materials: 0, products: 2 });
    var lines = FR.planLines(fit, PRICES);
    eq(lines[0], 'This sample: 7 materials, 3 products.');
    assert(lines[1].indexOf('Free keeps 10 materials and 1 product') === 0, lines[1]);
    assert(lines[2].indexOf('Pro keeps 300 materials and 30 products for $19/month or $149/year') === 0, lines[2]);
    assert(/Same features; only the limits change/.test(lines[2]), 'Pro is limits only');
    eq(lines[3], 'A workspace like this one is 2 products over the Free limit, so it needs Pro.');
  });

  test('plan card wording for other sizes, and no feature Pro does not have', function () {
    var small = FR.planLines(FR.planFit({ materials: 4, products: 1 }, FREE_L, PRO_L), PRICES);
    eq(small[3], 'A workspace this size fits on Free.');
    eq(small[0], 'This sample: 4 materials, 1 product.');
    var mats = FR.planLines(FR.planFit({ materials: 11, products: 1 }, FREE_L, PRO_L), PRICES);
    eq(mats[3], 'A workspace like this one is 1 material over the Free limit, so it needs Pro.');
    var both = FR.planLines(FR.planFit({ materials: 12, products: 2 }, FREE_L, PRO_L), PRICES);
    eq(both[3], 'A workspace like this one is 1 product and 2 materials over the Free limit, so it needs Pro.');
    var all = small.concat(mats, both).join(' ');
    assert(!/unlimited|change history|priority support|logo|client workspaces/i.test(all), 'no roadmap or Consultant features');
    assert(/label audit, XLSX and CSV export, the print report and JSON backup/.test(small[1]), 'Free features named');
  });

  test('guide shows on sample workspaces until hidden, never on a normal one', function () {
    eq(FR.shouldShow({ demo: true }), true);
    eq(FR.shouldShow({ demo: true, firstRunHidden: true }), false);
    eq(FR.shouldShow({ demo: false }), false);
    eq(FR.shouldShow({ workspace: 'My workspace', plan: 'free' }), false);
    eq(FR.shouldShow(null), false);
    eq(AL.SAMPLE.settings.demo, true, 'bakery sample is marked demo');
    AL.SamplePacks.list().forEach(function (p) { eq(AL.SamplePacks.build(p.id, PACK_DAY).settings.demo, true, p.id + ' marked demo'); });
  });

  test('samples open with Pro limits, as the FAQ and the plan card say', function () {
    eq(AL.SAMPLE.settings.plan, 'pro-trial');
    AL.SamplePacks.list().forEach(function (p) { eq(AL.SamplePacks.build(p.id, PACK_DAY).settings.plan, 'pro-trial', p.id); });
  });

  /* ============ 9b. CSV import with row recovery + i18n ============ */
  group('CSV import — row recovery');

  var CI = AL.CsvImport, IN = AL.I18n, CUI = AL.CsvImportUI;
  function ciCtx() {
    var n = 0;
    return { allergens: A.ALLERGENS, existing: [{ name: 'Butter', supplier: 'Dairy Co' }], today: '2026-12-19', reviewDays: 90,
      newId: function (p) { return p + '_t' + (++n); }, now: '2026-12-19T00:00:00.000Z' };
  }
  var CI_CSV = 'Material,Supplier,Spec date,Contains,May contain\n' +
    'Wheat flour,Mill A,2026-11-02,Gluten,Soy; Sesame\n' +
    'Mystery mix,Mix C,2026-10-01,Unicornium,\n' +
    'Butter,Dairy Co,2026-10-01,Milk,\n' +
    'Late spec,Mix D,2026-02-30,,';

  test('bad rows are flagged one by one; good rows are not held back', function () {
    var c = ciCtx();
    var s = CI.createSession(CI_CSV, AL.ImportSchema.materials(c), c);
    deepEq(s.rows.map(function (r) { return r.errors.map(function (e) { return e.code; }).join('+') || 'ok'; }), ['ok', 'list', 'duplicateExisting', 'date']);
    eq(CI.records(s).length, 1);
  });

  test('fixing cells in place and skipping a row lets the rest import', function () {
    var c = ciCtx();
    var s = CI.createSession(CI_CSV, AL.ImportSchema.materials(c), c);
    CI.setCell(s, 1, 'contains', 'Mustard');
    CI.skipRow(s, 2, true);
    CI.setCell(s, 3, 'specDate', '2026-02-28');
    var sm = CI.summary(s);
    deepEq([sm.valid, sm.invalid, sm.skipped], [3, 0, 1]);
    var recs = CI.records(s);
    eq(recs[1].allergenStates.mustard.status, 'C');
    eq(recs[0].allergenStates.milk.status, 'CHECK', 'unlisted allergens stay unconfirmed');
  });

  test('dialog: lists only the bad rows, fixes re-validate on change, imports valid rows', function () {
    var got = null;
    var c = ciCtx();
    CUI.open({ schema: AL.ImportSchema.materials(c), ctx: c, capacity: 10, titleKey: 'csv.title.materials',
      onImport: function (recs) { got = recs; return Promise.resolve(); } });
    var root = document.querySelector('.ci-backdrop');
    assert(root, 'dialog opened');
    root.querySelector('#ci-text').value = CI_CSV;
    root.querySelector('[data-ci="check"]').click();
    eq(root.querySelectorAll('tr[data-ci-tr]').length, 3, 'three rows need attention');
    eq(root.querySelectorAll('[aria-invalid="true"]').length, 3);
    var inp = root.querySelector('[data-ci-row="1"][data-ci-key="contains"]');
    inp.value = 'Celery';
    inp.dispatchEvent(new Event('change', { bubbles: true }));
    assert(root.querySelector('tr[data-ci-tr="1"] .ci-fixed'), 'row 1 shows Fixed');
    var skip = root.querySelector('[data-ci-skip="2"]');
    skip.checked = true;
    skip.dispatchEvent(new Event('change', { bubbles: true }));
    var d = root.querySelector('[data-ci-row="3"][data-ci-key="specDate"]');
    d.value = '2026-02-27';
    d.dispatchEvent(new Event('change', { bubbles: true }));
    var btn = root.querySelector('[data-ci="import"]');
    eq(btn.textContent, 'Import valid rows (3)');
    root.querySelector('[data-ci="recheck"]').click();
    eq(root.querySelectorAll('tr[data-ci-tr]').length, 1, 'after Check again only the skipped row stays listed');
    root.querySelector('[data-ci="import"]').click();
    assert(got && got.length === 3, 'onImport received the three valid rows');
    deepEq(got.map(function (m) { return m.name; }), ['Wheat flour', 'Mystery mix', 'Late spec']);
    CUI.close();
    assert(!document.querySelector('.ci-backdrop'), 'dialog closed');
  });

  test('dialog: more valid rows than the plan allows hands over to the limit dialog', function () {
    var limited = null;
    var c = ciCtx();
    CUI.open({ schema: AL.ImportSchema.materials(c), ctx: c, capacity: 0,
      onImport: function () { throw new Error('must not import'); }, onLimit: function (n, cap) { limited = [n, cap]; } });
    var root = document.querySelector('.ci-backdrop');
    root.querySelector('#ci-text').value = 'Material\nSalt\nPepper';
    root.querySelector('[data-ci="check"]').click();
    assert(root.querySelector('.ci-cap'), 'capacity note shown');
    root.querySelector('[data-ci="import"]').click();
    deepEq(limited, [2, 0]);
    assert(!document.querySelector('.ci-backdrop'), 'dialog closed before the limit dialog');
  });

  test('dialog: a missing required column blocks import and says which', function () {
    var c = ciCtx();
    CUI.open({ schema: AL.ImportSchema.materials(c), ctx: c, onImport: function () {} });
    var root = document.querySelector('.ci-backdrop');
    root.querySelector('#ci-text').value = 'Supplier,Contains\nMill A,Gluten';
    root.querySelector('[data-ci="check"]').click();
    assert(/Required column missing: Material/.test(root.textContent), 'missing column named');
    assert(!root.querySelector('[data-ci="import"]'), 'no import button');
    CUI.close();
  });

  group('i18n — EN / ES / FR');

  test('three languages with identical keys and placeholders', function () {
    var m = IN.missingKeys();
    deepEq([m.es.missing, m.es.extra, m.fr.missing, m.fr.extra], [[], [], [], []]);
    Object.keys(IN.dicts.en).forEach(function (k) {
      var ph = function (s) { return (String(s).match(/\{\w+\}/g) || []).sort().join(' '); };
      eq(ph(IN.dicts.es[k]), ph(IN.dicts.en[k]), 'es ' + k);
      eq(ph(IN.dicts.fr[k]), ph(IN.dicts.en[k]), 'fr ' + k);
    });
  });

  test('t(): EN default, fallback to EN then the key, interpolation', function () {
    var before = IN.getLang();
    eq(IN.setLang('de', { persist: false }), 'en');
    eq(IN.t('csv.importN', { n: 2 }), 'Import valid rows (2)');
    IN.setLang('fr', { persist: false });
    eq(IN.t('csv.importN', { n: 2 }), 'Importer les lignes valides (2)');
    eq(IN.t('no.such.key'), 'no.such.key');
    IN.setLang(before, { persist: false });
  });

  test('apply() translates [data-i18n] text and attributes', function () {
    var box = document.createElement('div');
    box.innerHTML = '<a data-i18n="nav.materials">Materials</a><select data-i18n-attr="aria-label:lang.label"></select>';
    var before = IN.getLang();
    IN.setLang('es', { persist: false });
    IN.apply(box);
    eq(box.querySelector('a').textContent, 'Materias primas');
    eq(box.querySelector('select').getAttribute('aria-label'), 'Idioma');
    IN.setLang(before, { persist: false });
    IN.apply(box);
    eq(box.querySelector('a').textContent, 'Materials');
  });

  /* ============ 9d. first run in Spanish and French (7th pass) ============ */
  group('First run — ES / FR');

  var FR_KEYS = Object.keys(IN.dicts.en).filter(function (k) { return /^(fr|landing|faq)\./.test(k); });
  function txFor(l) { return function (k, v) { return IN.t(k, v, l); }; }
  var FR_PRICES = { monthly: PR.PRO_MONTHLY, annual: PR.PRO_ANNUAL };
  var FR_FIT = function (m, p) { return FR.planFit({ materials: m, products: p }, { materials: 10, products: 1 }, { materials: 300, products: 30 }); };

  test('first-visit text is in all three languages, translated, with no raw keys', function () {
    assert(FR_KEYS.length >= 40, FR_KEYS.length + ' keys');
    FR_KEYS.forEach(function (k) {
      ['es', 'fr'].forEach(function (l) {
        assert(typeof IN.dicts[l][k] === 'string' && IN.dicts[l][k].trim() !== '', l + ' ' + k + ' present');
        assert(IN.dicts[l][k] !== IN.dicts.en[k], l + ' ' + k + ' is translated');
      });
    });
  });

  test('English dictionary text is exactly what first-run.js writes on its own', function () {
    var en = txFor('en');
    var h = FR.headline(sampleReports(AL.SAMPLE));
    deepEq(FR.steps(h, en), FR.steps(h), 'bakery steps');
    deepEq(FR.steps(null, en), FR.steps(null), 'no gap');
    var three = { productId: 'x', productName: 'X', allergens: ['Mustard', 'Sulphites', 'Celery'], count: 3, materialId: null };
    deepEq(FR.steps(three, en), FR.steps(three), 'list of three');
    [[7, 3], [4, 1], [11, 1], [12, 2], [1, 1]].forEach(function (s) {
      deepEq(FR.planLines(FR_FIT(s[0], s[1]), FR_PRICES, en), FR.planLines(FR_FIT(s[0], s[1]), FR_PRICES), s.join('/'));
    });
  });

  test('Spanish plan card for the bakery sample: real limits, real price, 2 products over Free', function () {
    var l = FR.planLines(FR_FIT(7, 3), FR_PRICES, txFor('es'));
    eq(l[0], 'Este ejemplo: 7 materias primas, 3 productos.');
    assert(l[1].indexOf('Free guarda 10 materias primas y 1 producto,') === 0, l[1]);
    assert(l[2].indexOf('Pro guarda 300 materias primas y 30 productos por ' + PR.PRO_MONTHLY + ' US$ al mes o ' + PR.PRO_ANNUAL + ' US$ al año.') === 0, l[2]);
    eq(l[3], 'Un espacio como este supera el límite de Free en 2 productos, así que necesita Pro.');
    eq(FR.planLines(FR_FIT(4, 1), FR_PRICES, txFor('es'))[3], 'Un espacio de este tamaño cabe en Free.');
    eq(FR.planLines(FR_FIT(12, 2), FR_PRICES, txFor('es'))[3], 'Un espacio como este supera el límite de Free en 1 producto y 2 materias primas, así que necesita Pro.');
  });

  test('French plan card for the bakery sample: real limits, real price, 2 products over Free', function () {
    var l = FR.planLines(FR_FIT(7, 3), FR_PRICES, txFor('fr'));
    eq(l[0], 'Cet exemple : 7 matières premières, 3 produits.');
    assert(l[1].indexOf('Free conserve 10 matières premières et 1 produit,') === 0, l[1]);
    assert(l[2].indexOf('Pro conserve 300 matières premières et 30 produits pour ' + PR.PRO_MONTHLY + ' $ US par mois ou ' + PR.PRO_ANNUAL + ' $ US par an.') === 0, l[2]);
    eq(l[3], 'Un espace comme celui-ci dépasse la limite de Free de 2 produits, il lui faut donc Pro.');
    eq(FR.planLines(FR_FIT(11, 1), FR_PRICES, txFor('fr'))[3], 'Un espace comme celui-ci dépasse la limite de Free de 1 matière première, il lui faut donc Pro.');
  });

  test('Spanish and French steps: same links, allergen names as given, lists joined with y / et', function () {
    var h = FR.headline(sampleReports(AL.SAMPLE));
    ['es', 'fr'].forEach(function (lang) {
      var s = FR.steps(h, txFor(lang), ['Soja']);
      deepEq(s.map(function (x) { return x.href; }), FR.steps(h).map(function (x) { return x.href; }), lang + ' links');
      assert(/Soja/.test(s[0].text), lang + ' names the allergen');
      assert(s[0].title.indexOf(h.productName) !== -1 && s[1].title.indexOf(h.materialName) !== -1, lang + ' product and material');
      s.forEach(function (x) { assert(!/\{|\bfr\.[a-z]/.test(x.title + x.text), lang + ' no raw text: ' + x.text); });
    });
    var three = { productId: 'x', productName: 'X', allergens: ['Mustard', 'Sulphites', 'Celery'], count: 3, materialId: null };
    assert(FR.steps(three, txFor('es'), ['Mostaza', 'Sulfitos', 'Apio'])[0].text.indexOf('Mostaza, Sulfitos y Apio') !== -1, 'es list');
    assert(FR.steps(three, txFor('fr'), ['Moutarde', 'Sulfites', 'Céleri'])[0].text.indexOf('Moutarde, Sulfites et Céleri') !== -1, 'fr list');
    eq(h.allergenIds[0], 'soybeans', 'headline carries the allergen id so the app can name it in the chosen language');
  });

  test('FAQ in Spanish and French: same limits and price, and buttons named as the visitor sees them', function () {
    ['es', 'fr'].forEach(function (lang) {
      var a = IN.t('faq.pro.a', FR_PRICES, lang);
      ['10 ', '1 ', '300 ', '30 ', PR.PRO_MONTHLY + ' ', PR.PRO_ANNUAL + ' '].forEach(function (n) { assert(a.indexOf(n) !== -1, lang + ' pro answer has ' + n); });
      assert(!/\{/.test(a), lang + ' price filled in');
      var t = IN.t('faq.try.a', null, lang);
      assert(t.indexOf(IN.t('fr.plan.startOwn', null, lang)) !== -1, lang + ' names the walkthrough button as translated');
      assert(t.indexOf(IN.t('nav.settings', null, lang)) !== -1, lang + ' names the Settings tab as translated');
      assert(t.indexOf('Clear and start empty') !== -1 && t.indexOf('Delete all data') !== -1, lang + ' quotes the buttons that are still English');
      assert(/14/.test(t), lang + ' refund window');
    });
  });

  /* ============ 10. storage ============ */
  group('Storage layer');

  var storageChecks = [];

  function asyncTest(name, fn) {
    var entry = { group: currentGroup, name: name, ok: false, error: null, ms: 0, async: true };
    results.push(entry);
    var t0 = (window.performance || Date).now();
    return fn().then(function () {
      entry.ok = true;
    }).catch(function (err) {
      entry.error = err && err.message ? err.message : String(err);
    }).then(function () {
      entry.ms = Math.round(((window.performance || Date).now() - t0) * 100) / 100;
    });
  }

  test('storage reports its mode', function () {
    assert(typeof S._isMemoryFallback() === 'boolean', 'fallback flag');
  });

  /* ============ run ============ */
  var started = Date.now();

  var chain = Promise.resolve()
    .then(function () {
      return asyncTest('round-trips a material through IndexedDB', function () {
        var id = 'mat_test_' + Date.now();
        return S.put('materials', { id: id, name: 'Test soy', allergenStates: { soybeans: { status: 'C', confirmed: true } } })
          .then(function () { return S.get('materials', id); })
          .then(function (row) {
            assert(row, 'row returned');
            eq(row.name, 'Test soy');
            eq(row.allergenStates.soybeans.status, 'C');
            return S.del('materials', id);
          })
          .then(function () { return S.get('materials', id); })
          .then(function (row) { eq(row, null, 'deleted row is gone'); });
      });
    })
    .then(function () {
      return asyncTest('backup export / import round-trip', function () {
        var stamp = Date.now();
        return S.clearAll()
          .then(function () { return S.put('materials', { id: 'm_' + stamp, name: 'Salt', allergenStates: {} }); })
          .then(function () { return S.put('products', { id: 'p_' + stamp, name: 'Crackers', materials: [] }); })
          .then(function () { return S.saveSettings({ workspace: 'Test WS', plan: 'free', preset: 'us', reviewDays: 60 }); })
          .then(function () { return S.exportAll(); })
          .then(function (payload) {
            eq(payload.format, 'allergenledger-backup');
            eq(payload.materials.length, 1);
            eq(payload.products.length, 1);
            eq(payload.settings.workspace, 'Test WS');
            return S.clearAll().then(function () { return S.importAll(payload); });
          })
          .then(function (res) {
            eq(res.materials, 1);
            return Promise.all([S.all('materials'), S.getSettings()]);
          })
          .then(function (r) {
            eq(r[0].length, 1);
            eq(r[0][0].name, 'Salt');
            eq(r[1].preset, 'us');
            return S.clearAll();
          });
      });
    })
    .then(function () {
      return asyncTest('rejects a foreign JSON file', function () {
        return S.importAll({ hello: 'world' }).then(function () {
          fail('should have rejected');
        }, function (err) {
          assert(err.message.indexOf('Not an AllergenLedger backup') === 0, 'error message: ' + err.message);
        });
      });
    })
    .then(function () {
      // restore the demo data so the app still has a workspace after tests
      return S.clearAll()
        .then(function () { return S.putAll('materials', JSON.parse(JSON.stringify(AL.SAMPLE.materials))); })
        .then(function () { return S.putAll('products', JSON.parse(JSON.stringify(AL.SAMPLE.products))); })
        .then(function () { return S.saveSettings(JSON.parse(JSON.stringify(AL.SAMPLE.settings))); });
    })
    .catch(function (err) {
      results.push({ group: 'Runner', name: 'suite setup', ok: false, error: err.message, ms: 0 });
    })
    .then(function () {
      /* landing markup and styles the phone experience depends on (same-origin fetch, no network beyond this site) */
      group('Landing — mobile and conversion markup');
      function getText(path) {
        return fetch(path, { cache: 'no-store' }).then(function (r) {
          if (!r.ok) throw new Error(path + ' HTTP ' + r.status);
          return r.text();
        });
      }
      var pages = {};
      return Promise.all([getText('index.html'), getText('assets/js/landing.js'), getText('assets/css/site.css'), getText('assets/css/app.css'),
        getText('assets/js/app.js'), getText('assets/js/csv-import-ui.js'), getText('assets/js/i18n-dict.js')])
        .then(function (t) {
          pages.doc = new DOMParser().parseFromString(t[0], 'text/html');
          pages.landing = t[1]; pages.css = t[2]; pages.appCss = t[3];
          pages.appJs = t[4]; pages.csvUi = t[5]; pages.dict = t[6];
        }, function (err) { pages.error = err; })
        .then(function () {
          function need() { if (pages.error) throw pages.error; return pages.doc; }
          return asyncTest('menu button exposes its open/closed state', function () {
            var tg = need().querySelector('[data-act="toggleNav"]');
            assert(tg, 'toggle exists');
            eq(tg.getAttribute('aria-expanded'), 'false');
            eq(tg.getAttribute('aria-controls'), 'nav-links');
            assert(pages.landing.indexOf("setAttribute('aria-expanded'") !== -1, 'script updates aria-expanded');
            return Promise.resolve();
          }).then(function () {
            return asyncTest('Pro card carries refund and cancel reassurance next to the buy button', function () {
              var pro = need().getElementById('plan-pro');
              assert(pro, 'Pro card has an id');
              var buy = pro.querySelector('a.btn-primary');
              eq(buy.getAttribute('href'), AL.Pricing.GUMROAD_PRO);
              var assure = pro.querySelector('ul.plan-assure');
              assert(assure, 'assurance list');
              assert(/14-day refund/.test(assure.textContent), 'refund');
              assert(/Cancel any time/.test(assure.textContent), 'cancel');
              assert(buy.compareDocumentPosition(assure) & Node.DOCUMENT_POSITION_FOLLOWING, 'assurance right after the button');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('phone bottom bar has a demo link and a Pro link and starts hidden', function () {
              var bar = need().getElementById('sticky-cta');
              assert(bar, 'bar exists');
              assert(bar.hasAttribute('hidden'), 'hidden until the script decides');
              assert(bar.querySelector('a[href="app.html?sample=1"]'), 'demo link');
              assert(bar.querySelector('a[href="#pricing"]'), 'pricing link');
              assert(bar.querySelector('[data-act="closeSticky"][aria-label]'), 'labelled close button');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('pricing.js loads before landing.js', function () {
              var srcs = Array.prototype.map.call(need().querySelectorAll('script[src]'), function (s) { return s.getAttribute('src'); });
              var a = srcs.indexOf('assets/js/pricing.js'), b = srcs.indexOf('assets/js/landing.js');
              assert(a !== -1 && b !== -1 && a < b, 'order ' + srcs.join(','));
              assert(!/two months free/i.test(pages.landing), 'landing.js has no hard-coded "two months free"');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('billing buttons report which period is selected', function () {
              var b = need().querySelectorAll('[data-billing]');
              eq(b.length, 2);
              eq(b[0].getAttribute('aria-pressed'), 'true');
              eq(b[1].getAttribute('aria-pressed'), 'false');
              assert(b[1].textContent.indexOf(AL.Pricing.annualSaving().savedPercent + '%') !== -1, 'toggle % matches computed saving');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('matrix preview scrolls sideways with a hint and a sticky product column', function () {
              var sc = need().querySelector('.table-scroll');
              assert(sc && sc.querySelector('table.preview-table'), 'scroll wrapper around the table');
              eq(sc.getAttribute('tabindex'), '0', 'keyboard can scroll it');
              assert(need().querySelector('.swipe-hint'), 'swipe hint');
              assert(/\.preview-table th:first-child, \.preview-table td:first-child \{ position: sticky/.test(pages.css), 'sticky first column');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('phones: Pro listed first, 16px form fields, 44px touch targets', function () {
              var css = pages.css;
              var phone = css.slice(css.indexOf('@media (max-width: 620px) {\n  /* Pro first'));
              assert(phone.indexOf('.plan.featured { order: -1; }') !== -1, 'Pro first on one column');
              assert(/\.modal-body input, \.modal-body select \{ font-size: 16px; \}/.test(css), 'landing modal fields 16px');
              assert(/@media \(pointer: coarse\) \{\n  \.btn, \.btn-sm \{ min-height: 44px; \}/.test(css), 'landing 44px targets');
              assert(/textarea \{ font-size: 16px; \}/.test(pages.appCss), 'app fields 16px on phones');
              assert(/@media \(pointer: coarse\) \{\n  \.btn \{ min-height: 44px; \}/.test(pages.appCss), 'app 44px targets');
              assert(pages.appCss.indexOf('.grid-2 { grid-template-columns: minmax(0, 1fr); }') !== -1, 'app dashboard cards cannot overflow the phone width');
              assert(pages.appCss.indexOf('.banner { flex-wrap: wrap; }') !== -1, 'demo banner buttons wrap on phones');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('waitlist email field is phone-friendly', function () {
              var L = pages.landing;
              if (pages.error) throw pages.error;
              assert(L.indexOf('inputmode="email"') !== -1, 'email keyboard');
              assert(L.indexOf('autocapitalize="off"') !== -1, 'no auto-capitalised address');
              assert(L.indexOf("e.key === 'Enter'") !== -1, 'Enter submits');
              assert(L.indexOf("e.key !== 'Escape'") !== -1, 'Escape closes');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('landing example quotes are labelled as illustrative, not customer reviews', function () {
              var grid = need().querySelector('.quote-grid');
              assert(grid, 'quote grid');
              var quotes = grid.querySelectorAll('.quote');
              eq(quotes.length, 3);
              Array.prototype.forEach.call(quotes, function (q, i) {
                var tag = q.querySelector('span .quote-tag');
                assert(tag && tag.textContent.trim() === 'Illustrative example', 'quote ' + (i + 1) + ' carries the label');
              });
              var note = grid.nextElementSibling;
              assert(note && note.classList.contains('quote-note'), 'note right after the grid');
              assert(/not quotes from named customers/.test(note.textContent) && /not product reviews/.test(note.textContent), 'note says what they are not');
              assert(/\.quote \.quote-tag \{/.test(pages.css), 'label is styled');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('landing import and backup copy matches what the app actually does', function () {
              var doc = need();
              var how = doc.querySelector('#how .section-head p').textContent;
              assert(!/no import template/i.test(how), 'no claim that there is no import template');
              assert(/Import CSV/.test(how) && /CSV template/.test(how), 'mentions Import CSV and its template');
              assert(pages.appJs.indexOf('data-act="importMaterialsCsv"') !== -1, 'app has the Import CSV button');
              assert(pages.csvUi.indexOf('data-ci="template"') !== -1, 'import dialog has a template download');
              assert(/"csv\.template": "Download template"/.test(pages.dict), 'English label of the template button');
              var faq = Array.prototype.filter.call(doc.querySelectorAll('#faq details.faq'), function (d) {
                return /browser storage is cleared/.test(d.querySelector('summary').textContent);
              })[0];
              assert(faq, 'storage FAQ exists');
              var a = faq.querySelector('p').textContent;
              assert(!/reminds you before/i.test(a) && !/header of Settings/i.test(a), 'no reminder or header-button claim');
              assert(/Backup & restore/.test(a) && /Export JSON/.test(a) && /Import JSON/.test(a), 'names the real Settings controls');
              assert(pages.appJs.indexOf('Backup &amp; restore') !== -1, 'Settings card is called Backup & restore');
              assert(pages.appJs.indexOf('>Export JSON<') !== -1 && pages.appJs.indexOf('>Import JSON<') !== -1, 'Export/Import JSON buttons exist');
              assert(/does not remind you/.test(a), 'says there is no automatic reminder');
              assert(/Replace this workspace with the sample pack\? Export a JSON backup first/.test(pages.appJs), 'sample pack asks first and suggests a backup');
              assert(/Export a backup first if you need it/.test(pages.appJs), 'delete asks first and suggests a backup');
              assert(/Import CSV only adds/.test(a), 'CSV import is described as add-only');
              return Promise.resolve();
            });
          });
        });
    })
    .then(function () {
      /* first visit: one click to the sample, the guide on the dashboard, plan facts that match the app */
      group('First run — landing and app markup');
      function getText2(path) {
        return fetch(path, { cache: 'no-store' }).then(function (r) {
          if (!r.ok) throw new Error(path + ' HTTP ' + r.status);
          return r.text();
        });
      }
      var fr = {};
      return Promise.all([getText2('index.html'), getText2('app.html'), getText2('assets/js/app.js')])
        .then(function (t) {
          fr.doc = new DOMParser().parseFromString(t[0], 'text/html');
          fr.app = new DOMParser().parseFromString(t[1], 'text/html');
          fr.appJs = t[2];
        }, function (err) { fr.error = err; })
        .then(function () {
          function doc() { if (fr.error) throw fr.error; return fr.doc; }
          function faqAnswer(q) {
            var d = Array.prototype.filter.call(doc().querySelectorAll('#faq details.faq'), function (x) {
              return x.querySelector('summary').textContent.trim() === q;
            })[0];
            assert(d, 'FAQ "' + q + '" exists');
            return d.querySelector('p').textContent.replace(/\s+/g, ' ');
          }
          return asyncTest('hero button opens the sample in one click and says what the visitor will see', function () {
            var cta = doc().querySelector('.hero .hero-cta a.btn-primary');
            eq(cta.getAttribute('href'), 'app.html?sample=1');
            assert(/one click/i.test(cta.textContent), cta.textContent);
            var note = doc().querySelector('.hero .hero-cta + p.hero-try');
            assert(note, 'note right under the buttons');
            var h = FR.headline(sampleReports(AL.SAMPLE));
            assert(/soy/i.test(note.textContent) && /soy/i.test(h.allergens.join(' ')), 'soy gap is the one the audit finds');
            assert(/cookie/i.test(note.textContent) && /cookie/i.test(h.productName), 'on the cookie product');
            assert(/Free and Pro/.test(note.textContent), 'mentions the plan comparison');
            return Promise.resolve();
          }).then(function () {
            return asyncTest('FAQ: what Pro unlocks matches the limits in the app and the prices in pricing.js', function () {
              var a = faqAnswer('What does Pro unlock that Free does not?');
              assert(/Free keeps 10 materials and 1 product/.test(a), 'free limits');
              assert(a.indexOf('Pro keeps 300 materials and 30 products for $' + PR.PRO_MONTHLY + '/month or $' + PR.PRO_ANNUAL + '/year') !== -1, 'pro limits and price');
              assert(/Change history is on the roadmap, not in this build/.test(a), 'roadmap item labelled');
              assert(/'free': \{ materials: 10, products: 1,/.test(fr.appJs), 'app Free limit is 10/1');
              assert(/'pro': \{ materials: 300, products: 30,/.test(fr.appJs), 'app Pro limit is 300/30');
              assert(/300 materials, 30 products/.test(doc().getElementById('plan-pro').textContent), 'Pro card agrees');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('FAQ: trying before paying names controls that exist', function () {
              var a = faqAnswer('Can I try it before paying?');
              assert(/opens with Pro limits/.test(a), 'sample at Pro limits');
              assert(/Start my own/.test(a) && fr.appJs.indexOf('data-act="startOwn">Start my own, free<') !== -1, 'Start my own button');
              assert(/Clear and start empty/.test(a) && fr.appJs.indexOf('>Clear and start empty<') !== -1, 'banner button');
              assert(/Delete all data/.test(a) && fr.appJs.indexOf('>Delete all data<') !== -1, 'settings button');
              assert(/14-day refund/.test(a), 'refund');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('app loads pricing.js and first-run.js before app.js', function () {
              if (fr.error) throw fr.error;
              var srcs = Array.prototype.map.call(fr.app.querySelectorAll('script[src]'), function (s) { return s.getAttribute('src'); });
              var a = srcs.indexOf('assets/js/pricing.js'), b = srcs.indexOf('assets/js/first-run.js'), c = srcs.indexOf('assets/js/app.js');
              assert(a !== -1 && b !== -1 && a < c && b < c, srcs.join(','));
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('dashboard puts the guide under the sample banner; hide, start-own and licence keeping are wired', function () {
              if (fr.error) throw fr.error;
              var js = fr.appJs;
              assert(js.indexOf("(state.settings.demo ? demoBanner() : '') +\n      firstRunCard(reports) +") !== -1, 'card after the banner');
              assert(/ACTIONS\.hideFirstRun = function \(\) \{\n    state\.settings\.firstRunHidden = true;/.test(js), 'hide is remembered');
              assert(js.indexOf('ACTIONS.startOwn = function () { return ACTIONS.clearData(); };') !== -1, 'start own asks like Delete all data');
              assert(js.indexOf('S.saveSettings(keepLicence(') !== -1, 'sample load keeps a bought licence');
              assert(js.indexOf('state.settings = keepLicence({') !== -1, 'clear keeps a bought licence');
              assert(js.indexOf('P.GUMROAD_PRO ||') !== -1 && js.indexOf('P.PRO_MONTHLY ||') !== -1, 'card price and link come from pricing.js');
              assert(!/sendBeacon|XMLHttpRequest|fetch\(/.test(js), 'no network calls from the app');
              return Promise.resolve();
            });
          });
        });
    })
    .then(function () {
      /* 7th pass: ES/FR for the first-visit text, and the guides/compare CTAs say the same as the landing */
      group('First run — ES / FR on the page, guide and compare CTAs');
      function getText3(path) {
        return fetch(path, { cache: 'no-store' }).then(function (r) {
          if (!r.ok) throw new Error(path + ' HTTP ' + r.status);
          return r.text();
        });
      }
      var CTA_PAGES = ['guides/index.html', 'guides/allergen-audit-trail.html', 'guides/allergen-declaration-template.html',
        'guides/allergen-matrix-template.html', 'guides/allergen-risk-assessment-template.html', 'guides/allergen-spreadsheet-limits.html',
        'guides/co-packer-allergen-questionnaire.html', 'guides/eu14-us9-allergens.html', 'guides/may-contain-vs-contains.html',
        'guides/pre-print-allergen-label-check.html', 'guides/recheck-supplier-allergen-declarations.html', 'guides/sesame-major-allergen.html',
        'guides/shared-lines-cross-contact-records.html', 'guides/supplier-allergen-change-notification.html',
        'guides/supplier-allergen-questionnaire-template.html', 'guides/supplier-specification-sheet-fields.html',
        'compare/index.html', 'compare/allergen-records-vs-spec-management-software.html', 'compare/allergen-register-vs-spreadsheet.html'];
      var px = {};
      var norm = function (s) { return String(s).replace(/\s+/g, ' ').trim(); };
      var vars = { monthly: PR.PRO_MONTHLY, annual: PR.PRO_ANNUAL };
      return Promise.all([getText3('index.html'), getText3('assets/js/landing.js'), getText3('assets/js/app.js'), getText3('app.html'),
        getText3('assets/css/guides.css')].concat(CTA_PAGES.map(getText3)))
        .then(function (t) {
          var P = new DOMParser();
          px.doc = P.parseFromString(t[0], 'text/html');
          px.landing = t[1]; px.appJs = t[2]; px.app = P.parseFromString(t[3], 'text/html'); px.guidesCss = t[4];
          px.pages = t.slice(5);
        }, function (err) { px.error = err; })
        .then(function () {
          function need() { if (px.error) throw px.error; return px.doc; }
          function faqP(doc, q) {
            var d = Array.prototype.filter.call(doc.querySelectorAll('#faq details.faq'), function (x) {
              return x.querySelector('summary').textContent.trim() === q;
            })[0];
            assert(d, 'FAQ "' + q + '"');
            return d.querySelector('p');
          }
          return asyncTest('landing: the English dictionary entries are the exact text on the page', function () {
            var doc = need();
            eq(norm(doc.querySelector('.hero .hero-cta a.btn-primary').textContent), IN.t('landing.try', null, 'en'));
            eq(norm(doc.querySelector('.hero p.hero-try').textContent), IN.t('landing.tryNote', null, 'en'));
            var ends = Array.prototype.filter.call(doc.querySelectorAll('a.btn-primary[href="app.html?sample=1"]'), function (a) {
              return norm(a.textContent) === IN.t('landing.tryEnd', null, 'en');
            });
            eq(ends.length, 1, 'closing button');
            eq(norm(faqP(doc, IN.t('faq.pro.q', null, 'en')).textContent), IN.t('faq.pro.a', vars, 'en'));
            eq(norm(faqP(doc, IN.t('faq.try.q', null, 'en')).textContent), IN.t('faq.try.a', null, 'en'));
            return Promise.resolve();
          }).then(function () {
            return asyncTest('landing loads i18n.js and i18n-firstrun.js before landing.js; no network, no tracking', function () {
              var srcs = Array.prototype.map.call(need().querySelectorAll('script[src]'), function (s) { return s.getAttribute('src'); });
              var a = srcs.indexOf('assets/js/i18n.js'), b = srcs.indexOf('assets/js/i18n-firstrun.js'), c = srcs.indexOf('assets/js/landing.js');
              assert(a !== -1 && a < b && b < c, srcs.join(','));
              assert(!srcs.some(function (s) { return /^https?:|\/\//.test(s); }), 'no remote script');
              assert(!/fetch\(|XMLHttpRequest|sendBeacon|gtag\(|googletagmanager|google-analytics/i.test(px.landing), 'landing.js stays offline');
              assert(px.landing.indexOf('localStorage.setItem(I.STORE_KEY') === -1, 'a ?lang= link does not change the saved choice');
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('landing with ?lang=es and ?lang=fr: the five places and the same-maker box change language, links carry ?lang=, the rest stays English', function () {
              var saved = null;
              try { saved = localStorage.getItem(IN.STORE_KEY); } catch (e) { saved = null; }
              function open(lang) {
                return new Promise(function (resolve, reject) {
                  var f = document.createElement('iframe');
                  f.style.cssText = 'position:absolute;width:1px;height:1px;left:-9999px';
                  var timer = setTimeout(function () { reject(new Error(lang + ': landing did not load')); }, 15000);
                  f.onload = function () { clearTimeout(timer); resolve(f); };
                  f.src = 'index.html?lang=' + lang + '&nocache=' + Date.now();
                  document.body.appendChild(f);
                });
              }
              function check(lang) {
                return open(lang).then(function (f) {
                  var d = f.contentDocument;
                  var hero = d.querySelector('.hero .hero-cta a.btn-primary');
                  eq(norm(hero.textContent), IN.t('landing.try', null, lang), lang + ' hero button');
                  eq(hero.getAttribute('lang'), lang, lang + ' hero lang attribute');
                  eq(hero.getAttribute('href'), 'app.html?sample=1&lang=' + lang, lang + ' link carries the language into the app');
                  eq(norm(d.querySelector('.hero p.hero-try').textContent), IN.t('landing.tryNote', null, lang), lang + ' note');
                  var pro = Array.prototype.filter.call(d.querySelectorAll('#faq details.faq summary'), function (s) { return norm(s.textContent) === IN.t('faq.pro.q', null, lang); })[0];
                  assert(pro, lang + ' Pro question translated');
                  eq(norm(pro.parentNode.querySelector('p').textContent), IN.t('faq.pro.a', vars, lang), lang + ' Pro answer with the price');
                  var tr = Array.prototype.filter.call(d.querySelectorAll('#faq details.faq summary'), function (s) { return norm(s.textContent) === IN.t('faq.try.q', null, lang); })[0];
                  assert(tr && norm(tr.parentNode.querySelector('p').textContent) === IN.t('faq.try.a', null, lang), lang + ' try answer');
                  var ends = Array.prototype.filter.call(d.querySelectorAll('a.btn-primary[href="app.html?sample=1&lang=' + lang + '"]'), function (a) { return norm(a.textContent) === IN.t('landing.tryEnd', null, lang); });
                  eq(ends.length, 1, lang + ' closing button');
                  eq(d.querySelectorAll('a[href="app.html?sample=1"]').length, 0, lang + ' every one-click link carries the language');
                  var sib = d.querySelector('[data-sibling-tools]');
                  eq(norm(sib.querySelector('h2').textContent), IN.t('landing.sib.h', null, lang), lang + ' same-maker heading');
                  deepEq(Array.prototype.map.call(sib.querySelectorAll('a'), function (a) { return a.getAttribute('href'); }),
                    ['https://haha4749-pixel.github.io/coa-desk/?lang=' + lang, 'https://haha4749-pixel.github.io/cert-ledger/?lang=' + lang], lang + ' sibling links');
                  /* 0011: the quick check box follows the language as a whole (one lang attribute on the box) and its hero link gets its own */
                  var qcBox = d.querySelector('[data-quick-check]');
                  eq(qcBox.getAttribute('lang'), lang, lang + ' quick check box lang attribute');
                  eq(norm(qcBox.querySelector('h2').textContent), IN.t('qc.h', null, lang), lang + ' quick check heading');
                  eq(norm(d.querySelector('.hero-qc a').textContent), IN.t('qc.hero', null, lang), lang + ' hero link to the quick check');
                  /* 0014: the label review cases follow the language as a whole too (one lang attribute on the section) */
                  var csSec = d.querySelector('[data-cases]');
                  eq(csSec.getAttribute('lang'), lang, lang + ' cases section lang attribute');
                  eq(norm(csSec.querySelector('h2').textContent), IN.t('cs.h', null, lang), lang + ' cases heading');
                  assert(csSec.querySelector('[data-cs-case="us-sesame"] [data-cs-after] li[data-kind="MISSING_CONTAINS"][data-allergen="sesame"]'), lang + ' case 1 After computed');
                  eq(Array.prototype.filter.call(d.querySelectorAll('[lang="' + lang + '"]'), function (n) { return !qcBox.contains(n) && n !== qcBox && !csSec.contains(n) && n !== csSec; }).length, 17, lang + ' exactly hero button, note, closing button, five FAQ entries (0016: +3), the same-maker box (heading, two lines) and the quick check link');
                  /* 0016: the three Product Hunt FAQ entries (first ten seconds, shared lines, Spanish and French) follow the language too */
                  ['faq.quick', 'faq.line', 'faq.langs'].forEach(function (k) {
                    var q = Array.prototype.filter.call(d.querySelectorAll('#faq details.faq summary'), function (s) { return norm(s.textContent) === IN.t(k + '.q', null, lang); })[0];
                    assert(q && norm(q.parentNode.querySelector('p').textContent) === IN.t(k + '.a', null, lang), lang + ' ' + k + ' translated');
                  });
                  eq(d.documentElement.getAttribute('lang'), 'en', lang + ' page stays lang=en');
                  eq(norm(d.querySelector('.hero h1').textContent), norm(need().querySelector('.hero h1').textContent), lang + ' headline untouched');
                  f.parentNode.removeChild(f);
                });
              }
              return check('es').then(function () { return check('fr'); }).then(function () {
                var after = null;
                try { after = localStorage.getItem(IN.STORE_KEY); } catch (e) { after = null; }
                eq(after, saved, 'saved language unchanged by the link');
              });
            });
          }).then(function () {
            return asyncTest('app card: fixed text carries data-i18n keys whose English is the text in app.js', function () {
              var js = px.appJs;
              var start = js.indexOf('function firstRunCard('), end = js.indexOf('function demoBanner(');
              assert(start !== -1 && end > start, 'firstRunCard found');
              var src = js.slice(start, end), n = 0;
              src.replace(/data-i18n="(fr\.[\w.]+)"[^>]*>([^<]*)</g, function (m, k, txt) {
                n++; eq(IN.t(k, null, 'en'), txt, k);
              });
              assert(n >= 8, n + ' fixed strings keyed');
              var m2 = 0;
              src.replace(/data-i18n-attr="aria-label:(fr\.[\w.]+)"[^>]*?aria-label="([^"]*)"|aria-label="([^"]*)" data-i18n-attr="aria-label:(fr\.[\w.]+)"/g, function (m, k1, t1, t2, k2) {
                m2++; eq(IN.t(k1 || k2, null, 'en'), t1 || t2, k1 || k2);
              });
              eq(m2, 1, 'Hide button label');
              var m3 = 0;
              src.replace(/trOr\('(fr\.[\w.]+)', '([^']*)'/g, function (m, k, fb) { m3++; eq(IN.t(k, null, 'en'), fb, k); });
              assert(m3 >= 6, m3 + ' dynamic strings keyed');
              assert(js.indexOf("if (I18N && $('#first-run')) I18N.apply($('#first-run'));") !== -1, 'render translates the card');
              assert(src.indexOf('F.steps(h, tx, names)') !== -1 && src.indexOf('F.planLines(fit, price, tx)') !== -1, 'steps and plan lines get the translator');
              var srcs = Array.prototype.map.call(px.app.querySelectorAll('script[src]'), function (s) { return s.getAttribute('src'); });
              var i = srcs.indexOf('assets/js/i18n.js'), d = srcs.indexOf('assets/js/i18n-firstrun.js'), a = srcs.indexOf('assets/js/app.js');
              assert(i !== -1 && i < d && d < a, srcs.join(','));
              return Promise.resolve();
            });
          }).then(function () {
            return asyncTest('guides and compare: all 19 CTA cards say "Try the sample in one click" and what the click opens', function () {
              if (px.error) throw px.error;
              eq(px.pages.length, 19);
              assert(/\.cta-card \.cta-try \{/.test(px.guidesCss), 'cta-try style');
              px.pages.forEach(function (html, i) {
                var name = CTA_PAGES[i];
                var d = new DOMParser().parseFromString(html, 'text/html');
                var btn = d.querySelectorAll('.cta-card a[href="../app.html?sample=1"]');
                eq(btn.length, 1, name + ' one sample button in the CTA card');
                eq(norm(btn[0].textContent), 'Try the sample in one click', name + ' label');
                var note = d.querySelector('.cta-card .cta-row + p.cta-try');
                assert(note, name + ' line under the buttons');
                assert(/label audit already run/.test(note.textContent) && /soy declaration missing from its cookie label/.test(note.textContent) && /Free and Pro/.test(note.textContent), name + ' says what opens');
                assert(html.indexOf('Open the sample workspace') === -1, name + ' old label gone');
                assert(!/gtag\(|googletagmanager|google-analytics|sendBeacon/i.test(html), name + ' no tracking');
              });
              return Promise.resolve();
            });
          });
        });
    })
    .then(function () {
      /* 0017: launch day — the links shared on Product Hunt land where they point (the real landing page in a 390px frame) */
      group('Launch day — arrival links, FAQ anchors, Pro');
      var norm = function (s) { return String(s).replace(/\s+/g, ' ').trim(); };
      var QC = AL.QuickCheck, PRC = AL.Pricing;
      function frame(src) {
        return new Promise(function (resolve, reject) {
          var f = document.createElement('iframe');
          f.style.cssText = 'position:absolute;width:390px;height:800px;left:-9999px;top:0;border:0';
          var timer = setTimeout(function () { reject(new Error(src + ': did not load')); }, 15000);
          f.onload = function () { clearTimeout(timer); setTimeout(function () { resolve(f); }, 60); };
          f.src = src;
          document.body.appendChild(f);
        });
      }
      function done(f) { if (f && f.parentNode) f.parentNode.removeChild(f); }
      function arrive(src, lang) {
        return frame(src).then(function (f) {
          var d = f.contentDocument, w = f.contentWindow;
          var out = d.querySelector('[data-qc-result]'), input = d.querySelector('[data-qc-input]');
          eq(input.value, QC.example('line', lang), src + ': the line example in ' + lang);
          assert(out && !out.hidden && out.querySelector('a[href="#pricing"]'), src + ': result shown, with the Pro link');
          eq(d.querySelector('[data-quick-check]').getAttribute('lang'), lang, src + ': box language');
          assert(w.AL.LaunchLinks && w.AL.LaunchLinks.arrival && w.AL.LaunchLinks.arrival.id === 'quick-check', src + ': arrival aimed at the Quick check');
          assert(d.documentElement.scrollWidth <= 391, src + ': no sideways scroll at 390px (' + d.documentElement.scrollWidth + ')');
          done(f);
        });
      }
      return asyncTest('?qc=line with ?ref=producthunt glued on (& or a second ?) opens the check already run, at 390px', function () {
        var n = Date.now();
        return arrive('index.html?qc=line&ref=producthunt&n=' + n + '#quick-check', 'en')
          .then(function () { return arrive('index.html?qc=line?ref=producthunt&n=' + n, 'en'); })
          .then(function () { return arrive('index.html?ref=producthunt&qc=LINE&n=' + n + '#quick-check?ref=producthunt', 'en'); });
      }).then(function () {
        return asyncTest('?lang=es / ?lang=fr arrivals (also with ?ref= glued on) open the same check in that language', function () {
          var n = Date.now();
          return arrive('index.html?qc=line&lang=es?ref=producthunt&n=' + n + '#quick-check', 'es')
            .then(function () { return arrive('index.html?lang=fr&qc=line&ref=producthunt&n=' + n + '#quick-check', 'fr'); });
        });
      }).then(function () {
        return asyncTest('FAQ anchors: arriving on #faq-…, changing the hash and clicking an in-page link open the entry', function () {
          return frame('index.html?n=' + Date.now() + '#faq-shared-line').then(function (f) {
            var d = f.contentDocument, w = f.contentWindow;
            eq(d.querySelectorAll('#faq details.faq[id]').length, d.querySelectorAll('#faq details.faq').length, 'every FAQ entry has an id');
            assert(d.getElementById('faq-shared-line').open, '#faq-shared-line open on arrival');
            assert(!d.getElementById('faq-pro').open, '#faq-pro still closed');
            return new Promise(function (resolve) {
              w.addEventListener('hashchange', function () { setTimeout(resolve, 30); }, { once: true });
              w.location.hash = '#faq-pro';
            }).then(function () {
              assert(d.getElementById('faq-pro').open, '#faq-pro open after a hash change');
              var a = d.createElement('a');
              a.href = '#faq-try'; a.textContent = 'x';
              d.body.appendChild(a);
              a.click();
              assert(d.getElementById('faq-try').open, '#faq-try open after an in-page link click');
              eq(w.getComputedStyle(d.getElementById('faq-try')).scrollMarginTop, '76px', 'FAQ entries clear the sticky header');
              done(f);
            });
          });
        });
      }).then(function () {
        return asyncTest('Get Pro: every Pro button goes to #pricing, whose button is the one Gumroad product link (new tab)', function () {
          return frame('index.html?n=' + Date.now()).then(function (f) {
            var d = f.contentDocument;
            var pro = Array.prototype.filter.call(d.querySelectorAll('a'), function (a) { return /^(Get|See) Pro$/.test(norm(a.textContent)); });
            assert(pro.length >= 2, pro.length + ' Get Pro / See Pro buttons');
            pro.forEach(function (a) { eq(a.getAttribute('href'), '#pricing', norm(a.textContent)); });
            var g = d.querySelectorAll('#pricing a[href*="gumroad.com/l/"]');
            eq(g.length, 1, 'one Gumroad button in #pricing');
            eq(g[0].getAttribute('href'), PRC.GUMROAD_PRO, 'same link as pricing.js');
            eq(g[0].getAttribute('target'), '_blank', 'new tab');
            assert(/noopener/.test(g[0].getAttribute('rel') || ''), 'noopener');
            done(f);
          });
        });
      });
    })
    .then(function () { render(); });

  function render() {
    var passed = results.filter(function (r) { return r.ok; }).length;
    var failed = results.length - passed;
    var summary = document.getElementById('summary');
    summary.className = 'summary ' + (failed ? 'fail' : 'pass');
    summary.innerHTML = '<b>' + passed + '/' + results.length + '</b><span>' + (failed ? failed + ' failed' : 'all tests passed') +
      '</span><span class="spacer" style="margin-left:auto"></span><span class="small muted">' + (Date.now() - started) + ' ms</span>';

    var html = '';
    var lastGroup = null;
    results.forEach(function (r) {
      if (r.group !== lastGroup) {
        html += '<div class="group">' + r.group + '</div>';
        lastGroup = r.group;
      }
      html += '<div class="' + (r.ok ? 'ok' : 'no') + '" style="padding:3px 0;border-bottom:1px solid var(--line);font-size:.88rem">' +
        (r.ok ? '✓' : '✗') + ' ' + escapeHtml(r.name) +
        (r.ok ? '' : '<div class="small" style="color:var(--red)">' + escapeHtml(r.error || '') + '</div>') + '</div>';
    });
    document.getElementById('results').innerHTML = html;

    window.TEST_RESULTS = {
      total: results.length,
      passed: passed,
      failed: failed,
      ok: failed === 0,
      results: results
    };
    document.title = (failed ? 'FAIL ' : 'PASS ') + passed + '/' + results.length + ' — AllergenLedger tests';
    var data = document.createElement('pre');
    data.id = 'test-json';
    data.style.display = 'none';
    data.textContent = JSON.stringify(window.TEST_RESULTS);
    document.body.appendChild(data);
  }

  function escapeHtml(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
})();
