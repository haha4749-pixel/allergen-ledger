/*
 * AllergenLedger — application UI
 * Vanilla JS, no build step, no network calls. All data stays in IndexedDB.
 */
(function () {
  'use strict';

  var A = AL.Allergens, X = AL.Extract, M = AL.Matrix, S = AL.Store, XLSX = AL.XLSX;
  var I18N = AL.I18n || null;
  function tr(key, vars) { return I18N ? I18N.t(key, vars) : key; }
  /* 5th pass: allergen names and status words on screen and in print follow the chosen language.
     Exports (XLSX/CSV) keep the English names so files stay comparable between sites. */
  function trOr(key, fallback, vars) {
    if (I18N && I18N.has(key, 'en')) return I18N.t(key, vars);
    return I18N && vars ? I18N.interpolate(fallback, vars) : fallback;
  }
  /* 0019 (launch D-1): the Free-limit window and the Plan card in Settings follow the language switcher
     (text in i18n-firstrun.js, plan.*). English stays the text shown before, except the plural: a limit of one reads "1 product" (it had an extra s).
     pt() fills {placeholders} itself, so the English fallback reads right even without the dictionaries. */
  var PRICING = AL.Pricing || null;
  var GUMROAD_PRO = (PRICING && PRICING.GUMROAD_PRO) || 'https://gigglewave54.gumroad.com/l/allergenledger-pro';
  function pt(key, fallback, vars) {
    var s = (I18N && I18N.has(key, 'en')) ? I18N.t(key, vars) : fallback;
    return String(s).replace(/\{(\w+)\}/g, function (m, k) { return vars && vars[k] != null ? String(vars[k]) : m; });
  }
  /* the same, escaped, with HTML pieces put in for {slots} afterwards (a bold count, a link) */
  function ptHtml(key, fallback, vars, slots) {
    var v = {}, k;
    for (k in vars || {}) v[k] = vars[k];
    for (k in slots || {}) v[k] = '\u0000' + k + '\u0000';
    return esc(pt(key, fallback, v)).replace(/\u0000(\w+)\u0000/g, function (m, name) { return slots[name]; });
  }
  function priceVars(v) {
    v = v || {};
    v.monthly = PRICING ? PRICING.PRO_MONTHLY : 19;
    v.annual = PRICING ? PRICING.PRO_ANNUAL : 149;
    return v;
  }
  /* "1 product", "10 materials" in the chosen language (the walkthrough card's words) */
  function countOf(kind, n) {
    var one = n === 1, k = (kind === 'products' ? 'fr.product.' : 'fr.material.') + (one ? 'one' : 'other');
    return pt(k, '{n} ' + (kind === 'products' ? (one ? 'product' : 'products') : (one ? 'material' : 'materials')), { n: n });
  }
  function aName(id) {
    var p = preset(), a = A.get(id);
    return trOr((p === 'us' && a && a.us) ? 'allergen.us.' + id : 'allergen.' + id, A.displayName(id, p));
  }

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  var state = {
    settings: null,
    materials: [],
    products: [],
    route: { name: 'materials' },
    filter: { q: '', mode: 'all' },
    showAllLabelRows: false,
    today: M.todayISO()
  };

  var LIMITS = {
    'free': { materials: 10, products: 1, label: 'Free' },
    'pro-trial': { materials: 300, products: 30, label: 'Pro trial' },
    'pro': { materials: 300, products: 30, label: 'Pro' },
    'consultant': { materials: 2000, products: 300, label: 'Consultant' },
    'lite': { materials: 300, products: 30, label: 'Lite' }
  };

  function limits() { return LIMITS[state.settings.plan] || LIMITS.free; }

  /* Offline Pro licence keys: ALPRO-XXXX-XXXX-CCCC, checked on this device.
     The key is in the members-only Gumroad post "Welcome to AllergenLedger Pro - how to activate your license"
     (buyer's Gumroad Library). The receipt itself does not print the key. */
  var LIC_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var LIC_SALT = 'allergenledger-pro-v1';
  function normalizeLicense(k) { return String(k || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
  function licenseChecksum(body) {
    var h = 5381, i;
    for (i = 0; i < body.length; i++) h = ((h * 33) ^ body.charCodeAt(i)) >>> 0;
    for (i = 0; i < LIC_SALT.length; i++) h = ((h * 33) ^ LIC_SALT.charCodeAt(i)) >>> 0;
    var out = '';
    for (i = 0; i < 4; i++) {
      out += LIC_ALPHABET.charAt(h % 32);
      h = (Math.floor(h / 32) + (h % 32) * 7) >>> 0;
    }
    return out;
  }
  function isValidLicense(key) {
    var k = normalizeLicense(key);
    if (k.length !== 17 || k.indexOf('ALPRO') !== 0) return false;
    var body = k.slice(5);
    return licenseChecksum(body.slice(0, 8)) === body.slice(8);
  }
  function maskLicense(k) {
    var n = normalizeLicense(k);
    return 'ALPRO-••••-••••-' + n.slice(-4);
  }
  function hasPaidPlan() {
    return ['pro', 'consultant', 'lite'].indexOf(state.settings.plan) !== -1;
  }

  /* ---------------- data helpers ---------------- */

  function materialById(id) {
    for (var i = 0; i < state.materials.length; i++) if (state.materials[i].id === id) return state.materials[i];
    return null;
  }
  function productById(id) {
    for (var i = 0; i < state.products.length; i++) if (state.products[i].id === id) return state.products[i];
    return null;
  }
  function materialsById() {
    var map = {};
    state.materials.forEach(function (m) { map[m.id] = m; });
    return map;
  }
  function preset() { return state.settings.preset || 'eu'; }
  function allergenIds() {
    return A.idsForPreset(preset(), state.settings.customIds);
  }

  function saveSettings() { return S.saveSettings(state.settings); }

  function upsertMaterial(mat) {
    var idx = -1;
    state.materials.forEach(function (m, i) { if (m.id === mat.id) idx = i; });
    if (idx >= 0) state.materials[idx] = mat; else state.materials.push(mat);
    return S.put('materials', mat);
  }
  function upsertProduct(p) {
    var idx = -1;
    state.products.forEach(function (x, i) { if (x.id === p.id) idx = i; });
    if (idx >= 0) state.products[idx] = p; else state.products.push(p);
    return S.put('products', p);
  }

  function toast(msg, isErr) {
    var t = $('#toast');
    t.textContent = msg;
    t.className = 'toast show' + (isErr ? ' err' : '');
    clearTimeout(toast._t);
    toast._t = setTimeout(function () { t.className = 'toast'; }, 2600);
  }

  function download(filename, data, mime) {
    var blob = data instanceof Blob ? data : new Blob([data], { type: mime || 'text/plain;charset=utf-8' });
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(url); a.remove(); }, 1500);
  }

  function today() { return state.today; }

  function ageBadge(mat) {
    var age = M.specAge(mat, today(), state.settings.reviewDays);
    if (age.missing) return '<span class="chip st-chk">No spec date</span>';
    if (age.stale) return '<span class="chip st-m" title="Review cycle ' + age.reviewDays + ' days, due ' + esc(age.nextReview) + '">' + age.days + ' days — review</span>';
    return '<span class="chip st-n" title="Next review ' + esc(age.nextReview) + '">' + age.days + ' days</span>';
  }

  function statusChip(st, label) {
    var map = { C: 'st-c', M: 'st-m', CHECK: 'st-chk', N: 'st-n' };
    var text = label || trOr('status.' + (map[st] ? st : 'N'), st === 'C' ? 'Contains' : st === 'M' ? 'May contain' : st === 'CHECK' ? 'Check' : 'None');
    return '<span class="chip ' + (map[st] || 'st-chk') + '">' + esc(text) + '</span>';
  }

  function productVerdict(product) {
    var computed = M.rollup(product, materialsById(), allergenIds());
    var audit = M.audit({
      product: product, computed: computed, labelStates: product.labelStates || {},
      materialsById: materialsById(), allergenIds: allergenIds(), today: today(),
      reviewDays: state.settings.reviewDays, preset: preset()
    });
    return { computed: computed, audit: audit };
  }

  function verdictChip(audit) {
    var map = {
      critical: ['sev-critical', 'Label gap'],
      high: ['sev-high', 'Fix needed'],
      review: ['sev-medium', 'Review'],
      minor: ['sev-low', 'Minor note'],
      clear: ['sev-ok', 'Clear']
    };
    var v = map[audit.verdict] || map.review;
    return '<span class="chip ' + v[0] + '">' + v[1] + '</span>';
  }

  function highlight(text, term) {
    var safe = esc(text);
    if (!term) return safe;
    var t = esc(term);
    try {
      var i = safe.toLowerCase().indexOf(t.toLowerCase());
      if (i === -1) return safe;
      return safe.slice(0, i) + '<mark>' + safe.slice(i, i + t.length) + '</mark>' + safe.slice(i + t.length);
    } catch (e) { return safe; }
  }

  /* ---------------- routing ---------------- */

  /* 0021: Product Hunt, newsletters and chat apps glue their own parameters on behind the route
     (app.html#/settings?ref=producthunt, #/products/prd_1&utm_source=x). Only the part before the first
     ? or & is the route, so those links still open the screen they point at. Nothing after it is read:
     the language stays ?lang=es|fr before the # (app.html?lang=es#/settings), as in the official links. */
  function routeOf(hash) {
    var h = String(hash == null ? '' : hash).replace(/^#\/?/, '').split(/[?&]/)[0];
    var parts = h.split('/').filter(Boolean);
    if (!parts.length) return { name: 'dashboard' };
    return { name: parts[0], id: parts[1] || null };
  }

  function parseRoute() { return routeOf(location.hash); }

  function go(hash) { location.hash = hash; }

  function route() {
    state.route = parseRoute();
    render();
  }

  function render() {
    var view = $('#view');
    var r = state.route;
    var html = '';
    if (!state.materials.length && !state.products.length && (r.name === 'dashboard' || r.name === 'welcome')) {
      html = viewWelcome();
    } else if (r.name === 'dashboard') {
      html = viewDashboard();
    } else if (r.name === 'materials') {
      html = r.id ? viewMaterial(r.id) : viewMaterials();
    } else if (r.name === 'products') {
      html = r.id ? viewProduct(r.id) : viewProducts();
    } else if (r.name === 'matrix') {
      html = viewMatrix();
    } else if (r.name === 'settings') {
      html = viewSettings();
    } else {
      html = viewDashboard();
    }
    view.innerHTML = html;
    if (I18N && $('#first-run')) I18N.apply($('#first-run'));
    updateNav();
    window.scrollTo(0, 0);
  }

  function updateNav() {
    var name = state.route.name;
    $$('.nav a').forEach(function (a) {
      var target = a.getAttribute('data-nav');
      a.classList.toggle('active', target === name || (name === 'dashboard' && target === 'materials'));
    });
    var plan = limits();
    var chip = $('#plan-chip');
    chip.textContent = plan.label;
    chip.className = 'plan-chip ' + (state.settings.plan === 'free' ? 'free' : (state.settings.plan === 'pro-trial' ? 'trial' : ''));
    $('#ws-name').textContent = state.settings.workspace || 'My workspace';
  }

  var ACTIONS = {};

  document.addEventListener('click', function (e) {
    var el = e.target.closest('[data-act]');
    if (!el) return;
    var fn = ACTIONS[el.getAttribute('data-act')];
    if (!fn) return;
    e.preventDefault();
    fn(el);
  });

  document.addEventListener('change', function (e) {
    var fileAct = e.target.closest && e.target.closest('[data-act]');
    if (fileAct && fileAct.getAttribute('data-act') === 'pdfSelected') {
      ACTIONS.pdfSelected();
      return;
    }
    var el = e.target.closest('[data-set]');
    if (!el) return;
    var target = el.getAttribute('data-set');
    var id = el.getAttribute('data-id');
    var val = el.type === 'checkbox' ? el.checked : el.value;
    if (target === 'material.notes') {
      var m = materialById(id); if (!m) return;
      m.notes = val; m.updatedAt = new Date().toISOString();
      upsertMaterial(m); toast('Note saved');
    } else if (target === 'product.labelText') {
      var p = productById(id); if (!p) return;
      p.labelText = val; p.updatedAt = new Date().toISOString();
      upsertProduct(p); render();
    } else if (target === 'product.notes') {
      var p2 = productById(id); if (!p2) return;
      p2.notes = val; upsertProduct(p2); toast('Note saved');
    } else if (target === 'settings.preset') {
      state.settings.preset = val; saveSettings(); render();
    } else if (target === 'settings.reviewDays') {
      state.settings.reviewDays = Math.max(1, Number(val) || 90); saveSettings(); render();
    } else if (target === 'settings.workspace') {
      state.settings.workspace = val; saveSettings(); updateNav();
    } else if (target === 'product.material') {
      var prod = productById(id); if (!prod) return;
      var row = el.closest('[data-row]');
      var idx = Number(row.getAttribute('data-row'));
      prod.materials[idx].materialId = val;
      upsertProduct(prod); render();
    } else if (target === 'product.qty') {
      var prod2 = productById(id); if (!prod2) return;
      var row2 = el.closest('[data-row]');
      prod2.materials[Number(row2.getAttribute('data-row'))].qty = Number(val) || 0;
      upsertProduct(prod2); render();
    } else if (target === 'product.unit') {
      var prod3 = productById(id); if (!prod3) return;
      var row3 = el.closest('[data-row]');
      prod3.materials[Number(row3.getAttribute('data-row'))].unit = val;
      upsertProduct(prod3); render();
    } else if (target === 'filter.mode') {
      state.filter.mode = val;
      var tbody2 = $('#materials-tbody');
      if (tbody2) tbody2.innerHTML = materialRows();
    } else if (target === 'settings.custom') {
      var ids = state.settings.customIds || A.allIds.slice();
      var aid = el.getAttribute('data-id');
      if (el.checked) { if (ids.indexOf(aid) === -1) ids.push(aid); }
      else ids = ids.filter(function (x) { return x !== aid; });
      state.settings.customIds = ids; saveSettings(); render();
    }
  });

  document.addEventListener('input', function (e) {
    var el = e.target.closest('[data-live]');
    if (!el) return;
    var target = el.getAttribute('data-live');
    if (target === 'filter.q') {
      state.filter.q = el.value;
      var tbody = $('#materials-tbody');
      if (tbody) tbody.innerHTML = materialRows();
    } else if (target === 'label.text') {
      var p = productById(el.getAttribute('data-id'));
      if (p) p.labelText = el.value;
    } else if (target === 'material.notes') {
      var m = materialById(el.getAttribute('data-id'));
      if (m) m.notes = el.value;
    }
  });

  /* ---------------- views: welcome / dashboard ---------------- */

  function viewWelcome() {
    return '' +
      '<div class="card card-pad" style="max-width:760px;margin:40px auto;text-align:center">' +
      '<div class="eyebrow">Welcome</div>' +
      '<h1>Turn a supplier spec into an allergen record you can show an auditor</h1>' +
      '<p class="muted" style="max-width:560px;margin:0 auto 18px">Paste a spec (or upload the PDF), confirm the allergens it names, and AllergenLedger builds the product matrix and checks your label against it. Everything stays in this browser.</p>' +
      '<div class="row" style="justify-content:center">' +
      '<button class="btn btn-primary" data-act="loadSample">Try the sample workspace</button>' +
      '<button class="btn" data-act="openMaterialModal">Start with my own spec</button>' +
      '</div>' +
      '<p class="small muted" style="margin-top:16px">One click opens a sample bakery with the label audit already run, and the dashboard points you at the gap it found. Suppliers and specs are invented.</p>' +
      samplePackPicker('Or open a sample that looks like your kitchen') +
      '</div>';
  }

  /* Industry sample packs (assets/js/sample-packs.js). Invented suppliers; spec dates are set relative to today. */
  function samplePackPicker(title) {
    var P = AL.SamplePacks;
    if (!P) return '';
    return '<div class="pack-picker"><h4>' + esc(title) + '</h4><div class="pack-grid">' +
      P.list().map(function (p) {
        return '<button type="button" class="pack" data-act="loadPack" data-id="' + esc(p.id) + '"><b>' + esc(p.label) + '</b><span>' + esc(p.blurb) + '</span></button>';
      }).join('') + '</div></div>';
  }

  function viewDashboard() {
    var ids = allergenIds();
    var totalCheck = 0, stale = 0, contains = 0;
    state.materials.forEach(function (m) {
      ids.forEach(function (id) { if (M.materialStatus(m, id) === 'CHECK') totalCheck++; });
      if (M.specAge(m, today(), state.settings.reviewDays).stale) stale++;
    });
    var reports = state.products.map(function (p) {
      var v = productVerdict(p);
      ids.forEach(function (id) { if (v.computed[id].status === 'C') contains++; });
      return { p: p, v: v };
    });
    var critical = reports.reduce(function (n, r) { return n + (r.v.audit.counts.critical || 0); }, 0);

    return '' +
      '<div class="page-head"><div><h1>' + esc(state.settings.workspace || 'My workspace') + '</h1>' +
      '<div class="sub">Allergen records, product matrices and label checks</div></div>' +
      '<div class="spacer"></div>' +
      '<button class="btn" data-act="openMaterialModal">+ Material</button>' +
      '<button class="btn btn-primary" data-act="openProductModal">+ Product</button></div>' +
      (state.settings.demo ? demoBanner() : '') +
      firstRunCard(reports) +
      '<div class="hero-strip" style="margin-bottom:18px">' +
      '<div class="stat"><b>' + state.materials.length + '</b><span>materials on file</span></div>' +
      '<div class="stat"><b>' + state.products.length + '</b><span>products</span></div>' +
      '<div class="stat"><b>' + totalCheck + '</b><span>unconfirmed allergen cells</span></div>' +
      '<div class="stat"><b>' + (critical || stale) + '</b><span>' + (critical ? 'label gap(s) to fix' : 'spec(s) past review date') + '</span></div>' +
      '</div>' +
      '<div class="grid-2">' +
      '<div class="card"><div class="card-head"><h2>Products at a glance</h2><span class="spacer"></span><a class="btn btn-sm" href="#/matrix">Open matrix</a></div>' +
      '<div class="card-body" style="padding:0">' +
      (reports.length ? '<div class="table-wrap" style="border:0;border-radius:0"><table class="data"><thead><tr><th>Product</th><th>Contains</th><th>May contain</th><th>Label check</th></tr></thead><tbody>' +
        reports.map(function (r) {
          var c = ids.filter(function (id) { return r.v.computed[id].status === 'C'; }).length;
          var mm = ids.filter(function (id) { return r.v.computed[id].status === 'M'; }).length;
          return '<tr><td><a href="#/products/' + esc(r.p.id) + '"><b>' + esc(r.p.name) + '</b></a><div class="small muted">' + esc(r.p.sku || '') + '</div></td>' +
            '<td>' + c + '</td><td>' + mm + '</td><td>' + verdictChip(r.v.audit) + '</td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<div class="empty">No products yet. <button class="btn btn-sm" data-act="openProductModal">Create one</button></div>') +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Needs attention</h2></div><div class="card-body">' +
      attentionList() +
      '</div></div>' +
      '</div>';
  }

  /*
   * Sample workspaces open with this guide: the gap the audit found, where the
   * evidence is, and what Free and Pro mean for a workspace of this size.
   * Text comes from AL.FirstRun (tested) and the real limits above.
   */
  function proPrices() {
    var P = AL.Pricing || {};
    return { monthly: P.PRO_MONTHLY || 19, annual: P.PRO_ANNUAL || 149, url: P.GUMROAD_PRO || 'https://gigglewave54.gumroad.com/l/allergenledger-pro' };
  }

  /* 7th pass: the card follows the language switcher (text in i18n-firstrun.js; English is the fallback) */
  function frTx() { return I18N ? function (k, v) { return I18N.t(k, v); } : null; }

  function firstRunCard(reports) {
    var F = AL.FirstRun;
    if (!F || !F.shouldShow(state.settings)) return '';
    var h = F.headline(reports.map(function (r) { return { id: r.p.id, name: r.p.name, findings: r.v.audit.findings }; }));
    var tx = frTx();
    /* allergen names in the chosen language; English keeps the audit's own names */
    var names = h ? h.allergens.map(function (n, i) {
      var id = h.allergenIds && h.allergenIds[i];
      return (I18N && I18N.getLang() !== 'en' && id) ? aName(id) : n;
    }) : [];
    var title = h
      ? (h.count === 1 ? trOr('fr.title.one', 'The audit found an allergen missing from a label')
        : trOr('fr.title.many', 'The audit found {n} allergens missing from a label', { n: h.count }))
      : trOr('fr.title.none', 'The audit has already run on every sample product');
    var steps = F.steps(h, tx, names);
    var where = steps.length === 3 ? trOr('fr.where.3', 'Three places to look:')
      : steps.length === 2 ? trOr('fr.where.2', 'Two places to look:')
      : trOr('fr.where.n', '{n} places to look:', { n: steps.length });
    var lead = h
      ? esc(trOr('fr.lead', '{product}: the record says it contains {allergens}, the label does not declare it.',
        { product: h.productName, allergens: names.join(', ') })) + ' ' + esc(where)
      : esc(where);
    var stepsHtml = steps.map(function (st, i) {
      return '<li><a href="' + esc(st.href) + '" data-first-run="' + esc(st.key) + '"><span class="fr-n">' + (i + 1) + '</span>' +
        '<span><b>' + esc(st.title) + '</b><span class="small muted">' + esc(st.text) + '</span></span></a></li>';
    }).join('');
    var price = proPrices();
    var planHtml;
    /* fixed text keeps its English here and carries data-i18n; render() runs I18N.apply on the card */
    if (hasPaidPlan()) {
      planHtml = '<h3 data-i18n="fr.licence.title">Your Pro licence</h3><p class="small muted" data-i18n="fr.licence.text">Pro is active on this device. Loading or clearing a sample keeps the licence.</p>';
    } else {
      var fit = F.planFit({ materials: state.materials.length, products: state.products.length }, LIMITS.free, LIMITS.pro);
      planHtml = '<h3 data-i18n="fr.plan.title">Free or Pro, for your own records</h3>' +
        '<ul class="fr-plan">' + F.planLines(fit, price, tx).map(function (l) { return '<li>' + esc(l) + '</li>'; }).join('') + '</ul>' +
        '<p class="small muted" data-i18n="fr.plan.note">The sample opens with Pro limits so all of it fits. Clear it and you start on Free.</p>' +
        '<div class="row tight"><a class="btn btn-primary" href="' + esc(price.url) + '" target="_blank" rel="noopener" data-i18n="fr.plan.buy" data-first-run="pro">Get Pro on Gumroad</a>' +
        '<button class="btn" data-i18n="fr.plan.startOwn" data-act="startOwn">Start my own, free</button></div>' +
        '<p class="small muted" style="margin-top:8px" data-i18n="fr.plan.refund">14-day refund. The licence key is checked on this device, no account.</p>';
    }
    return '<section class="card first-run" id="first-run" aria-label="' + esc(trOr('fr.aria', 'Sample walkthrough')) + '">' +
      '<button class="btn btn-ghost btn-sm fr-close" data-i18n="fr.hide" data-i18n-attr="aria-label:fr.hideAria" data-act="hideFirstRun" aria-label="Hide this guide">Hide</button>' +
      '<div class="fr-grid"><div class="fr-main">' +
      '<div class="eyebrow" data-i18n="fr.eyebrow">Sample workspace · start here</div>' +
      '<h2>' + esc(title) + '</h2>' +
      '<p class="muted">' + lead + '</p>' +
      '<ol class="fr-steps">' + stepsHtml + '</ol>' +
      '</div><div class="fr-plan-col">' + planHtml + '</div></div>' +
      '</section>';
  }

  function demoBanner() {
    return '<div class="banner demo" style="margin-bottom:16px">' +
      '<b>Sample workspace.</b> Every supplier, spec and label here is invented for the demo — no real company data is used. ' +
      '<button class="btn btn-sm" data-act="clearData" style="margin-left:8px">Clear and start empty</button>' +
      '<button class="btn btn-sm" data-act="exportBackup" style="margin-left:6px">Back up sample</button>' +
      '</div>';
  }

  function attentionList() {
    var ids = allergenIds();
    var items = [];
    state.materials.forEach(function (m) {
      var age = M.specAge(m, today(), state.settings.reviewDays);
      if (age.stale) items.push({ sev: 'sev-medium', text: 'Spec for <b>' + esc(m.name) + '</b> is ' + age.days + ' days old — review due ' + esc(age.nextReview), href: '#/materials/' + esc(m.id) });
      var checks = ids.filter(function (id) { return M.materialStatus(m, id) === 'CHECK'; }).length;
      if (checks) items.push({ sev: 'sev-chk', text: '<b>' + esc(m.name) + '</b> has ' + checks + ' unconfirmed allergen' + (checks > 1 ? 's' : ''), href: '#/materials/' + esc(m.id) });
    });
    state.products.forEach(function (p) {
      var v = productVerdict(p);
      if (v.audit.counts.critical) items.unshift({ sev: 'sev-critical', text: '<b>' + esc(p.name) + '</b>: ' + v.audit.counts.critical + ' allergen(s) missing from the label', href: '#/products/' + esc(p.id) });
    });
    if (!items.length) return '<p class="muted small">Nothing outstanding. Every allergen cell is confirmed and every spec is inside its review cycle.</p>';
    return items.slice(0, 8).map(function (i) {
      return '<div class="row tight" style="padding:7px 0;border-bottom:1px solid var(--line)"><span class="chip ' + i.sev + '">' + (i.sev === 'sev-critical' ? 'Fix' : i.sev === 'sev-medium' ? 'Review' : 'Check') + '</span>' +
        '<a href="' + i.href + '" style="color:var(--ink)">' + i.text + '</a></div>';
    }).join('');
  }

  /* ---------------- views: materials ---------------- */

  function materialRows() {
    var ids = allergenIds();
    var q = (state.filter.q || '').toLowerCase();
    var mode = state.filter.mode;
    var rows = state.materials.slice().sort(function (a, b) { return (a.name || '').localeCompare(b.name || ''); });
    rows = rows.filter(function (m) {
      if (q && (m.name + ' ' + (m.supplier || '') + ' ' + (m.specRef || '')).toLowerCase().indexOf(q) === -1) return false;
      if (mode === 'all') return true;
      var checks = ids.filter(function (id) { return M.materialStatus(m, id) === 'CHECK'; }).length;
      if (mode === 'check') return checks > 0;
      if (mode === 'stale') return M.specAge(m, today(), state.settings.reviewDays).stale;
      if (mode === 'contains') return ids.some(function (id) { return M.materialStatus(m, id) === 'C'; });
      return true;
    });
    if (!rows.length) {
      return '<tr><td colspan="6"><div class="empty">No material matches this filter.</div></td></tr>';
    }
    return rows.map(function (m) {
      var cIds = ids.filter(function (id) { return M.materialStatus(m, id) === 'C'; });
      var mIds = ids.filter(function (id) { return M.materialStatus(m, id) === 'M'; });
      var checks = ids.filter(function (id) { return M.materialStatus(m, id) === 'CHECK'; }).length;
      var chips = cIds.slice(0, 3).map(function (id) { return statusChip('C', aName(id)); }).join(' ');
      var chipsM = mIds.slice(0, 2).map(function (id) { return statusChip('M', aName(id)); }).join(' ');
      if (cIds.length > 3) chips += ' <span class="tag">+' + (cIds.length - 3) + '</span>';
      return '<tr>' +
        '<td><a href="#/materials/' + esc(m.id) + '"><b>' + esc(m.name) + '</b></a>' +
        (m.supplier ? '<div class="small muted">' + esc(m.supplier) + '</div>' : '') + '</td>' +
        '<td class="nowrap">' + esc(m.specDate || '—') + '<div class="small muted">' + esc(m.specRef || '') + '</div></td>' +
        '<td class="nowrap">' + ageBadge(m) + '</td>' +
        '<td>' + (chips + ' ' + chipsM || '<span class="muted small">None</span>') + '</td>' +
        '<td class="num">' + (checks ? '<span class="chip st-chk">' + checks + '</span>' : '<span class="chip st-n">0</span>') + '</td>' +
        '<td class="nowrap"><a class="btn btn-sm" href="#/materials/' + esc(m.id) + '">Open</a></td>' +
        '</tr>';
    }).join('');
  }

  function viewMaterials() {
    var ids = allergenIds();
    var checkCells = 0;
    state.materials.forEach(function (m) {
      ids.forEach(function (id) { if (M.materialStatus(m, id) === 'CHECK') checkCells++; });
    });
    return '' +
      '<div class="page-head"><div><h1>Materials</h1><div class="sub">' + state.materials.length + ' on file · ' + checkCells + ' unconfirmed allergen cells</div></div>' +
      '<div class="spacer"></div>' +
      '<button class="btn" data-act="importMaterialsCsv">' + esc(tr('csv.import')) + '</button>' +
      '<button class="btn" data-act="exportMaterialsCsv">Export CSV</button>' +
      '<button class="btn btn-primary" data-act="openMaterialModal">+ New material</button></div>' +
      '<div class="card"><div class="card-head" style="gap:10px;flex-wrap:wrap">' +
      '<input type="search" placeholder="Search material, supplier or spec ref" data-live="filter.q" value="' + esc(state.filter.q) + '" style="max-width:320px">' +
      '<select data-set="filter.mode" style="max-width:190px">' +
      ['all|All materials', 'check|Unconfirmed', 'stale|Specs to review', 'contains|With allergens'].map(function (o) {
        var v = o.split('|');
        return '<option value="' + v[0] + '"' + (state.filter.mode === v[0] ? ' selected' : '') + '>' + v[1] + '</option>';
      }).join('') + '</select>' +
      '</div><div class="table-wrap" style="border:0;border-radius:0"><table class="data"><thead><tr>' +
      '<th>Material</th><th>Spec</th><th>Age</th><th>Detected allergens</th><th>To check</th><th></th>' +
      '</tr></thead><tbody id="materials-tbody">' + materialRows() + '</tbody></table></div></div>';
  }

  function evidenceBlock(evList) {
    return (evList || []).map(function (ev) {
      return '<div class="evidence ' + esc(ev.kind) + '">' + highlight(ev.text, ev.matched) +
        '<div class="ev-meta">' + (ev.kind === 'may' ? 'may contain / shared facility' : ev.kind === 'negative' ? 'free-from claim' : 'contains') +
        (ev.page ? ' · p.' + esc(ev.page) : '') + (ev.matched ? ' · matched “' + esc(ev.matched) + '”' : '') + '</div></div>';
    }).join('');
  }

  function viewMaterial(id) {
    var m = materialById(id);
    if (!m) return '<div class="empty">Material not found. <a href="#/materials">Back to materials</a></div>';
    var ids = allergenIds();
    var detected = ids.filter(function (aid) { return M.materialStatus(m, aid) === 'C' || M.materialStatus(m, aid) === 'M'; });
    var checks = ids.filter(function (aid) { return M.materialStatus(m, aid) === 'CHECK'; });
    var evIds = Object.keys(m.evidence || {});
    var usedIn = state.products.filter(function (p) {
      return (p.materials || []).some(function (i) { return i.materialId === m.id; });
    });

    return '' +
      '<div class="page-head"><div><a href="#/materials" class="small">← Materials</a>' +
      '<h1 style="margin-top:4px">' + esc(m.name) + '</h1>' +
      '<div class="sub">' + esc(m.supplier || 'No supplier') + (m.specRef ? ' · ' + esc(m.specRef) : '') + ' · spec ' + esc(m.specDate || 'no date') + '</div></div>' +
      '<div class="spacer"></div>' + ageBadge(m) +
      '<button class="btn" data-act="openMaterialModal" data-id="' + esc(m.id) + '">Edit details</button>' +
      '<button class="btn" data-act="rescanMaterial" data-id="' + esc(m.id) + '">Re-scan spec</button>' +
      '<button class="btn btn-danger" data-act="deleteMaterial" data-id="' + esc(m.id) + '">Delete</button></div>' +
      (usedIn.length ? '<div class="banner" style="margin-bottom:16px">Used in ' + usedIn.map(function (p) {
        return '<a href="#/products/' + esc(p.id) + '">' + esc(p.name) + '</a>';
      }).join(', ') + '. Changing a status here changes those matrices.</div>' : '') +
      '<div class="grid-2">' +
      '<div class="stack">' +
      '<div class="card"><div class="card-head"><h2>What the spec says</h2><span class="spacer"></span>' +
      '<span class="small muted">' + (m.source === 'pdf' ? 'from PDF' : 'from pasted text') + '</span></div><div class="card-body">' +
      (evIds.length ? evIds.map(function (aid) {
        var st = M.materialStatus(m, aid);
        return '<div style="margin-bottom:14px"><div class="row tight" style="margin-bottom:6px">' +
          '<b>' + esc(aName(aid)) + '</b>' + statusChip(st) + '</div>' +
          evidenceBlock(m.evidence[aid]) + '</div>';
      }).join('') : '<p class="muted small">No allergen statement was found in this spec text. That is not the same as "none" — confirm with the supplier.</p>') +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Spec text</h2><span class="spacer"></span><span class="small muted">stays on this device</span></div>' +
      '<div class="card-body"><details><summary class="small muted" style="cursor:pointer">Show raw spec text (' + (m.rawText || '').length + ' chars)</summary>' +
      '<pre class="mono" style="white-space:pre-wrap;background:#f7faf8;border:1px solid var(--line);border-radius:10px;padding:12px;margin-top:10px;max-height:340px;overflow:auto">' + esc(m.rawText || '') + '</pre></details>' +
      '<label class="field" style="margin-top:14px;margin-bottom:0"><span>Reviewer note</span>' +
      '<textarea data-live="material.notes" data-set="material.notes" data-id="' + esc(m.id) + '" style="min-height:70px" placeholder="e.g. asked supplier for an updated allergen statement on 12 Dec">' + esc(m.notes || '') + '</textarea></label>' +
      '</div></div>' +
      '</div>' +
      '<div class="stack">' +
      '<div class="card"><div class="card-head"><h2>Your decisions</h2><span class="spacer"></span>' +
      '<span class="small muted">saved as you click</span></div><div class="card-body" style="padding:10px 12px">' +
      '<table class="data" style="font-size:.85rem"><thead><tr><th>' + esc(tr('report.col.allergen')) + '</th><th style="text-align:center">' + esc(tr('csv.status')) + '</th></tr></thead><tbody>' +
      ids.map(function (aid) {
        var st = M.materialStatus(m, aid);
        return '<tr><td>' + esc(aName(aid)) +
          (m.evidence && m.evidence[aid] ? ' <span class="tag">cited</span>' : '') + '</td><td style="text-align:center">' +
          '<div class="seg" role="group">' +
          ['C', 'M', 'N', 'CHECK'].map(function (v) {
            return '<button type="button" data-act="matStatus" data-id="' + esc(aid) + '" data-material="' + esc(m.id) + '" data-v="' + v + '" class="' + (st === v ? 'on' : '') + '">' + (v === 'CHECK' ? '?' : v) + '</button>';
          }).join('') + '</div></td></tr>';
      }).join('') +
      '</tbody></table>' +
      '<div class="row tight" style="margin-top:12px">' +
      '<button class="btn btn-sm" data-act="confirmRestNone" data-id="' + esc(m.id) + '">Confirm remaining as None (' + checks.length + ')</button>' +
      '<button class="btn btn-sm" data-act="resetCheck" data-id="' + esc(m.id) + '">Reset unconfirmed to ?</button>' +
      '</div>' +
      '<p class="field-hint" style="margin-top:10px"><b>?</b> means nobody has checked that allergen yet. It never counts as "none".</p>' +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Record</h2></div><div class="card-body">' +
      '<dl class="kv"><dt>Supplier</dt><dd>' + esc(m.supplier || '—') + '</dd>' +
      '<dt>Spec reference</dt><dd>' + esc(m.specRef || '—') + '</dd>' +
      '<dt>Spec date</dt><dd>' + esc(m.specDate || '—') + '</dd>' +
      '<dt>Review cycle</dt><dd>' + (m.reviewDays || state.settings.reviewDays) + ' days (due ' + esc(M.specAge(m, today(), state.settings.reviewDays).nextReview || '—') + ')</dd>' +
      '<dt>Confirmed</dt><dd>' + (ids.length - checks.length) + ' of ' + ids.length + ' allergens</dd>' +
      '<dt>Last change</dt><dd class="small">' + esc((m.updatedAt || '').slice(0, 16).replace('T', ' ')) + '</dd></dl>' +
      '</div></div>' +
      '</div></div>';
  }

  /* ---------------- material modal ---------------- */

  var modalState = {};

  function closeModal() { $('#modal-root').innerHTML = ''; }

  function openModal(html) {
    var root = $('#modal-root');
    root.innerHTML = '<div class="modal-backdrop"><div class="modal">' + html + '</div></div>';
    var backdrop = root.firstElementChild;
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) closeModal();
    });
  }

  ACTIONS.closeModal = function () { closeModal(); };

  ACTIONS.openMaterialModal = function (el) {
    var id = el.getAttribute('data-id');
    var m = id ? materialById(id) : null;
    modalState = { id: id, tab: m ? 'existing' : 'paste', text: m ? (m.rawText || '') : '', pdfPages: null, scan: null };
    var title = m ? 'Edit material' : 'New material';
    openModal('<div class="modal-head"><h2>' + title + '</h2><span class="spacer"></span><button class="btn btn-ghost btn-sm" data-act="closeModal">✕</button></div>' +
      '<div class="modal-body">' +
      '<div class="field-row"><label class="field"><span>Material name *</span><input type="text" id="f-name" value="' + esc(m ? m.name : '') + '" placeholder="e.g. Soy sauce, brewed"></label>' +
      '<label class="field"><span>Supplier</span><input type="text" id="f-supplier" value="' + esc(m ? (m.supplier || '') : '') + '" placeholder="e.g. Hana Foods"></label></div>' +
      '<div class="field-row three"><label class="field"><span>Spec reference</span><input type="text" id="f-ref" value="' + esc(m ? (m.specRef || '') : '') + '" placeholder="e.g. HF-SS-2026"></label>' +
      '<label class="field"><span>Spec date</span><input type="date" id="f-date" value="' + esc(m ? (m.specDate || '') : '') + '"></label>' +
      '<label class="field"><span>Review cycle (days)</span><input type="number" id="f-review" min="1" value="' + esc(m ? (m.reviewDays || state.settings.reviewDays) : state.settings.reviewDays) + '"></label></div>' +
      (m ? '' : '<div class="tabs" id="m-tabs" style="margin-top:6px">' +
        '<button class="on" data-act="modalTab" data-v="paste">Paste spec text</button>' +
        '<button data-act="modalTab" data-v="pdf">Upload PDF</button>' +
        '<button data-act="modalTab" data-v="blank">No spec yet</button></div>' +
        '<div id="m-tab-body"></div>') +
      (m ? '<p class="field-hint">To re-read a new spec, use “Re-scan spec” on the material page.</p>' : '') +
      '</div>' +
      '<div class="modal-foot"><span class="small muted" id="m-hint">Nothing is uploaded — the text is analysed in this browser.</span><span class="spacer"></span>' +
      '<button class="btn" data-act="closeModal">Cancel</button>' +
      '<button class="btn btn-primary" data-act="saveMaterial">' + (m ? 'Save' : 'Create material') + '</button></div>');
    if (!m) renderMaterialTab();
  };

  function renderMaterialTab() {
    var body = $('#m-tab-body');
    if (!body) return;
    if (modalState.tab === 'paste') {
      body.innerHTML = '<label class="field"><span>Paste the supplier spec (ingredients, allergen statement, any language)</span>' +
        '<textarea id="f-spec" placeholder="INGREDIENTS: water, soybeans, wheat, salt.\nALLERGENS: Contains soy and wheat. May contain sesame.">' + esc(modalState.text || '') + '</textarea></label>' +
        '<button class="btn" data-act="analyseSpec">Analyse spec</button>' +
        '<div id="m-scan">' + (modalState.scan ? scanResultHtml(modalState.scan) : '') + '</div>';
    } else if (modalState.tab === 'pdf') {
      body.innerHTML = '<label class="field"><span>Supplier spec PDF (text-based; scanned images cannot be read yet)</span>' +
        '<input type="file" id="f-pdf" accept="application/pdf" data-act="pdfSelected"></label>' +
        '<div id="pdf-status" class="field-hint">' + (modalState.pdfPages ? 'Extracted ' + modalState.pdfPages.length + ' page(s) of text.' : 'The PDF is read on this device and never uploaded.') + '</div>' +
        '<div id="m-scan">' + (modalState.scan ? scanResultHtml(modalState.scan) : '') + '</div>';
    } else {
      body.innerHTML = '<div class="banner">No spec yet. Allergens will start as <b>?</b> until you add a statement — that is the point: a missing spec is not “none”.</div>';
    }
  }

  function scanResultHtml(scan) {
    var ids = Object.keys(scan.hits);
    return '<div class="card" style="margin-top:14px;box-shadow:none"><div class="card-head"><h3>Candidates found</h3><span class="spacer"></span>' +
      '<span class="small muted">' + scan.stats.segments + ' sentences · ' + ids.length + ' allergen(s)</span></div><div class="card-body">' +
      (ids.length ? ids.map(function (aid) {
        var h = scan.hits[aid];
        return '<label class="row" style="align-items:flex-start;gap:10px;margin-bottom:10px">' +
          '<input type="checkbox" data-scan-accept="' + esc(aid) + '" checked style="width:auto;margin-top:4px">' +
          '<span style="flex:1"><b>' + esc(aName(aid)) + '</b> ' + statusChip(h.status) +
          '<div style="margin-top:5px">' + evidenceBlock(h.evidence.slice(0, 2)) + '</div></span></label>';
      }).join('') : '<p class="muted small">No allergen keyword was found. Everything will start as <b>?</b>.</p>') +
      (scan.freeFrom.length ? '<div class="banner" style="margin-top:6px"><span><b>Free-from claims in the text:</b> ' +
        scan.freeFrom.map(function (f) {
          return '<label class="row tight" style="display:inline-flex;margin-right:10px"><input type="checkbox" data-scan-none="' + esc(f.allergenId) + '"> ' + esc(aName(f.allergenId)) + '</label>';
        }).join(' ') + '<div class="small" style="margin-top:4px">Tick to record as None — only do this if the claim is clear and current.</div></span></div>' : '') +
      '<p class="field-hint">Unticked candidates, and every allergen not mentioned, will be saved as <b>?</b> for you to confirm later.</p>' +
      '</div></div>';
  }

  ACTIONS.modalTab = function (el) {
    modalState.tab = el.getAttribute('data-v');
    $$('#m-tabs button').forEach(function (b) { b.classList.toggle('on', b === el); });
    modalState.scan = null;
    renderMaterialTab();
  };

  ACTIONS.analyseSpec = function () {
    var text = ($('#f-spec') || {}).value || '';
    modalState.text = text;
    if (!text.trim()) { toast('Paste some spec text first', true); return; }
    modalState.scan = X.extract(text);
    $('#m-scan').innerHTML = scanResultHtml(modalState.scan);
  };

  ACTIONS.pdfSelected = function () {
    var input = $('#f-pdf');
    var file = input && input.files && input.files[0];
    if (!file) return;
    var status = $('#pdf-status');
    status.textContent = 'Reading ' + file.name + ' …';
    readPdf(file).then(function (pages) {
      modalState.pdfPages = pages;
      modalState.text = pages.map(function (p) { return p.text; }).join('\n\n');
      modalState.scan = X.extract(pages);
      status.textContent = 'Extracted ' + pages.length + ' page(s), ' + modalState.text.length + ' characters from ' + file.name + '.';
      $('#m-scan').innerHTML = scanResultHtml(modalState.scan);
    }).catch(function (err) {
      status.textContent = 'Could not read this PDF (' + (err && err.message ? err.message : 'unknown error') + '). If it is a scan, paste the text instead.';
    });
  };

  function readPdf(file) {
    return new Promise(function (resolve, reject) {
      loadPdfJs().then(function (pdfjs) {
        var reader = new FileReader();
        reader.onerror = function () { reject(new Error('File read failed')); };
        reader.onload = function () {
          pdfjs.getDocument({ data: new Uint8Array(reader.result) }).promise.then(function (doc) {
            var pages = [];
            var chain = Promise.resolve();
            for (var i = 1; i <= doc.numPages; i++) {
              (function (n) {
                chain = chain.then(function () {
                  return doc.getPage(n).then(function (page) {
                    return page.getTextContent().then(function (content) {
                      var text = content.items.map(function (it) { return it.str; }).join(' ');
                      pages.push({ page: n, text: text.replace(/\s+/g, ' ').trim() });
                    });
                  });
                });
              })(i);
            }
            chain.then(function () { resolve(pages); }).catch(reject);
          }).catch(reject);
        };
        reader.readAsArrayBuffer(file);
      }).catch(reject);
    });
  }

  function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve(window.pdfjsLib);
    return new Promise(function (resolve, reject) {
      var s = document.createElement('script');
      s.src = 'assets/vendor/pdf.min.js';
      s.onload = function () {
        if (!window.pdfjsLib) { reject(new Error('PDF library did not load')); return; }
        try {
          window.pdfjsLib.GlobalWorkerOptions.workerSrc = 'assets/vendor/pdf.worker.min.js';
        } catch (e) { /* worker optional */ }
        resolve(window.pdfjsLib);
      };
      s.onerror = function () { reject(new Error('PDF library missing')); };
      document.head.appendChild(s);
    });
  }

  ACTIONS.saveMaterial = function () {
    var name = ($('#f-name') || {}).value || '';
    if (!name.trim()) { toast('Give the material a name', true); return; }
    var id = modalState.id;
    var mat = id ? materialById(id) : null;
    if (!mat) {
      if (state.materials.length >= limits().materials) { showLimitModal('materials', limits().materials); return; }
      mat = {
        id: S.newId('mat'), allergenStates: {}, evidence: {}, rawText: '', createdAt: new Date().toISOString()
      };
      A.allIds.forEach(function (aid) { mat.allergenStates[aid] = { status: 'CHECK', confirmed: false, note: '' }; });
    }
    mat.name = name.trim();
    mat.supplier = (($('#f-supplier') || {}).value || '').trim();
    mat.specRef = (($('#f-ref') || {}).value || '').trim();
    mat.specDate = ($('#f-date') || {}).value || '';
    mat.reviewDays = Number((($('#f-review') || {}).value) || state.settings.reviewDays);
    if (modalState.text) {
      mat.rawText = modalState.text;
      mat.source = modalState.pdfPages ? 'pdf' : 'text';
    }
    if (modalState.scan) {
      var scan = modalState.scan;
      var accepted = {}, noneAccepted = {};
      $$('[data-scan-accept]').forEach(function (cb) { if (cb.checked) accepted[cb.getAttribute('data-scan-accept')] = true; });
      $$('[data-scan-none]').forEach(function (cb) { if (cb.checked) noneAccepted[cb.getAttribute('data-scan-none')] = true; });
      Object.keys(scan.hits).forEach(function (aid) {
        if (!accepted[aid]) return;
        mat.allergenStates[aid] = { status: scan.hits[aid].status, confirmed: true, note: 'from spec' };
        mat.evidence[aid] = scan.hits[aid].evidence;
      });
      scan.freeFrom.forEach(function (f) {
        if (noneAccepted[f.allergenId]) {
          mat.allergenStates[f.allergenId] = { status: 'N', confirmed: true, note: 'free-from claim in spec' };
          mat.evidence[f.allergenId] = [f.evidence];
        }
      });
    }
    mat.updatedAt = new Date().toISOString();
    upsertMaterial(mat).then(function () {
      closeModal();
      toast(id ? 'Material saved' : 'Material created — confirm the allergens below', false);
      if (!id) go('#/materials/' + mat.id); else render();
    });
  };

  ACTIONS.matStatus = function (el) {
    var m = materialById(el.getAttribute('data-material'));
    var aid = el.getAttribute('data-id');
    var v = el.getAttribute('data-v');
    if (!m) return;
    if (!m.allergenStates[aid]) m.allergenStates[aid] = {};
    m.allergenStates[aid].status = v;
    m.allergenStates[aid].confirmed = v !== 'CHECK';
    m.updatedAt = new Date().toISOString();
    upsertMaterial(m).then(function () {
      render();
      toast(aName(aid) + ' → ' + (v === 'C' ? 'Contains' : v === 'M' ? 'May contain' : v === 'N' ? 'None' : 'Check'));
    });
  };

  ACTIONS.confirmRestNone = function (el) {
    var m = materialById(el.getAttribute('data-id'));
    if (!m) return;
    allergenIds().forEach(function (aid) {
      if (M.materialStatus(m, aid) === 'CHECK') {
        m.allergenStates[aid] = { status: 'N', confirmed: true, note: 'confirmed none' };
      }
    });
    m.updatedAt = new Date().toISOString();
    upsertMaterial(m).then(function () { render(); toast('Remaining allergens confirmed as None'); });
  };

  ACTIONS.resetCheck = function (el) {
    var m = materialById(el.getAttribute('data-id'));
    if (!m) return;
    allergenIds().forEach(function (aid) {
      if (!m.allergenStates[aid] || !m.allergenStates[aid].confirmed) {
        m.allergenStates[aid] = { status: 'CHECK', confirmed: false };
      }
    });
    upsertMaterial(m).then(function () { render(); toast('Unconfirmed allergens reset to ?'); });
  };

  ACTIONS.rescanMaterial = function (el) {
    var m = materialById(el.getAttribute('data-id'));
    if (!m) return;
    var text = m.rawText || '';
    if (!text.trim()) { toast('This material has no spec text saved. Edit it to paste one.', true); return; }
    var scan = X.extract(text);
    modalState = { id: null, text: text, scan: scan };
    openModal('<div class="modal-head"><h2>Re-scan: ' + esc(m.name) + '</h2><span class="spacer"></span><button class="btn btn-ghost btn-sm" data-act="closeModal">✕</button></div>' +
      '<div class="modal-body">' + scanResultHtml(scan) + '</div>' +
      '<div class="modal-foot"><span class="small muted">Accepted candidates overwrite the status for that allergen only.</span><span class="spacer"></span>' +
      '<button class="btn" data-act="closeModal">Cancel</button>' +
      '<button class="btn btn-primary" data-act="applyRescan" data-id="' + esc(m.id) + '">Apply to material</button></div>');
  };

  ACTIONS.applyRescan = function (el) {
    var m = materialById(el.getAttribute('data-id'));
    var scan = modalState.scan;
    if (!m || !scan) return;
    var accepted = {}, noneAccepted = {};
    $$('[data-scan-accept]').forEach(function (cb) { if (cb.checked) accepted[cb.getAttribute('data-scan-accept')] = true; });
    $$('[data-scan-none]').forEach(function (cb) { if (cb.checked) noneAccepted[cb.getAttribute('data-scan-none')] = true; });
    Object.keys(scan.hits).forEach(function (aid) {
      if (!accepted[aid]) return;
      m.allergenStates[aid] = { status: scan.hits[aid].status, confirmed: true, note: 'from spec' };
      m.evidence[aid] = scan.hits[aid].evidence;
    });
    scan.freeFrom.forEach(function (f) {
      if (noneAccepted[f.allergenId]) {
        m.allergenStates[f.allergenId] = { status: 'N', confirmed: true, note: 'free-from claim in spec' };
        m.evidence[f.allergenId] = [f.evidence];
      }
    });
    m.updatedAt = new Date().toISOString();
    upsertMaterial(m).then(function () { closeModal(); render(); toast('Spec re-scanned'); });
  };

  ACTIONS.deleteMaterial = function (el) {
    var m = materialById(el.getAttribute('data-id'));
    if (!m) return;
    var used = state.products.filter(function (p) {
      return (p.materials || []).some(function (i) { return i.materialId === m.id; });
    });
    if (used.length) { toast('Remove it from ' + used[0].name + ' first', true); return; }
    if (!confirm('Delete "' + m.name + '" and its allergen record?')) return;
    S.del('materials', m.id).then(function () {
      state.materials = state.materials.filter(function (x) { return x.id !== m.id; });
      go('#/materials'); render(); toast('Material deleted');
    });
  };

  /* ---------------- products ---------------- */

  function viewProducts() {
    return '<div class="page-head"><div><h1>Products</h1><div class="sub">' + state.products.length + ' recipe(s) · matrices and label checks</div></div>' +
      '<div class="spacer"></div><button class="btn" data-act="exportFindingsCsv">Export findings CSV</button>' +
      '<button class="btn btn-primary" data-act="openProductModal">+ New product</button></div>' +
      '<div class="card"><div class="card-body" style="padding:0">' +
      (state.products.length ? '<div class="table-wrap" style="border:0;border-radius:0"><table class="data"><thead><tr><th>Product</th><th>SKU</th><th>Materials</th><th>Allergens (C / M)</th><th>Label check</th><th></th></tr></thead><tbody>' +
        state.products.map(function (p) {
          var v = productVerdict(p);
          var ids = allergenIds();
          var c = ids.filter(function (id) { return v.computed[id].status === 'C'; }).length;
          var mm = ids.filter(function (id) { return v.computed[id].status === 'M'; }).length;
          return '<tr><td><a href="#/products/' + esc(p.id) + '"><b>' + esc(p.name) + '</b></a></td>' +
            '<td class="mono small">' + esc(p.sku || '—') + '</td>' +
            '<td>' + (p.materials || []).length + '</td>' +
            '<td><span class="chip st-c">' + c + '</span> <span class="chip st-m">' + mm + '</span></td>' +
            '<td>' + verdictChip(v.audit) + '</td>' +
            '<td><a class="btn btn-sm" href="#/products/' + esc(p.id) + '">Open</a></td></tr>';
        }).join('') + '</tbody></table></div>'
        : '<div class="empty"><h3>No products yet</h3><p>A product is a recipe: pick the materials, and the allergen matrix is calculated.</p><button class="btn btn-primary" data-act="openProductModal">Create a product</button></div>') +
      '</div></div>';
  }

  ACTIONS.openProductModal = function () {
    if (state.products.length >= limits().products) { showLimitModal('products', limits().products); return; }
    openModal('<div class="modal-head"><h2>New product</h2><span class="spacer"></span><button class="btn btn-ghost btn-sm" data-act="closeModal">✕</button></div>' +
      '<div class="modal-body"><label class="field"><span>Product name *</span><input type="text" id="p-name" placeholder="e.g. Teriyaki chicken bites"></label>' +
      '<label class="field"><span>SKU / code</span><input type="text" id="p-sku" placeholder="e.g. TCB-250"></label>' +
      '<p class="field-hint">After creating it, add the materials from its recipe to calculate the matrix.</p></div>' +
      '<div class="modal-foot"><span class="spacer"></span><button class="btn" data-act="closeModal">Cancel</button>' +
      '<button class="btn btn-primary" data-act="createProduct">Create</button></div>');
  };

  ACTIONS.createProduct = function () {
    var name = ($('#p-name') || {}).value || '';
    if (!name.trim()) { toast('Give the product a name', true); return; }
    var p = {
      id: S.newId('prd'), name: name.trim(), sku: (($('#p-sku') || {}).value || '').trim(),
      materials: [], labelText: '', labelStates: {}, notes: '',
      createdAt: new Date().toISOString(), updatedAt: new Date().toISOString()
    };
    upsertProduct(p).then(function () {
      closeModal(); go('#/products/' + p.id); render(); toast('Product created — add its materials');
    });
  };

  function viewProduct(id) {
    var p = productById(id);
    if (!p) return '<div class="empty">Product not found. <a href="#/products">Back to products</a></div>';
    var v = productVerdict(p);
    var ids = allergenIds();
    var map = materialsById();

    var recipeRows = (p.materials || []).map(function (item, idx) {
      var mat = map[item.materialId];
      return '<tr data-row="' + idx + '">' +
        '<td><select data-set="product.material" data-id="' + esc(p.id) + '">' +
        state.materials.map(function (m) {
          return '<option value="' + esc(m.id) + '"' + (m.id === item.materialId ? ' selected' : '') + '>' + esc(m.name) + '</option>';
        }).join('') + '</select></td>' +
        '<td style="width:110px"><input type="number" min="0" step="any" value="' + esc(item.qty) + '" data-set="product.qty" data-id="' + esc(p.id) + '"></td>' +
        '<td style="width:90px"><select data-set="product.unit" data-id="' + esc(p.id) + '">' +
        ['g', 'kg', 'ml', 'l', '%', 'ea'].map(function (u) { return '<option' + (u === item.unit ? ' selected' : '') + '>' + u + '</option>'; }).join('') +
        '</select></td>' +
        '<td class="small muted">' + (mat ? (ids.filter(function (aid) {
          return M.materialStatus(mat, aid) === 'C';
        }).map(function (aid) { return esc(aName(aid)); }).join(', ') || 'no allergens') : '—') + '</td>' +
        '<td class="nowrap"><button class="btn btn-ghost btn-sm" data-act="removeRecipeRow" data-id="' + esc(p.id) + '" data-row="' + idx + '">✕</button></td>' +
        '</tr>';
    }).join('');

    var matrixRowsHtml = ids.map(function (aid) {
      var cell = v.computed[aid];
      var drivers = cell.drivers.map(function (d) { return d.name + ' (' + (d.status === 'C' ? 'contains' : 'may contain') + ')'; }).join(', ');
      var unresolved = cell.unresolved.map(function (d) { return d.name; }).join(', ');
      var title = [drivers, unresolved ? 'unconfirmed: ' + unresolved : ''].filter(Boolean).join(' · ');
      return '<tr><td class="row-head">' + esc(aName(aid)) + '</td>' +
        '<td style="text-align:center"><span class="chip ' + (cell.status === 'C' ? 'st-c' : cell.status === 'M' ? 'st-m' : cell.status === 'N' ? 'st-n' : 'st-chk') + '" title="' + esc(title) + '">' +
        (cell.status === 'C' ? 'C' : cell.status === 'M' ? 'M' : cell.status === 'N' ? 'N' : 'CHECK') + '</span></td>' +
        '<td class="small">' + (drivers ? esc(drivers) : '<span class="muted">' + (unresolved ? 'unconfirmed: ' + esc(unresolved) : 'no material carries it') + '</span>') + '</td></tr>';
    }).join('');

    var labelRows = ids.filter(function (aid) {
      return state.showAllLabelRows || v.computed[aid].status !== 'N' || (p.labelStates || {})[aid];
    }).map(function (aid) {
      var comp = v.computed[aid].status;
      var lab = (p.labelStates || {})[aid] || null;
      return '<tr><td>' + esc(aName(aid)) + '</td>' +
        '<td style="text-align:center">' + statusChip(comp) + '</td>' +
        '<td style="text-align:center"><div class="seg">' +
        '<button data-act="labelState" data-id="' + esc(aid) + '" data-product="' + esc(p.id) + '" data-v="" class="' + (!lab ? 'on' : '') + '">—</button>' +
        '<button data-act="labelState" data-id="' + esc(aid) + '" data-product="' + esc(p.id) + '" data-v="C" class="' + (lab === 'C' ? 'on' : '') + '">C</button>' +
        '<button data-act="labelState" data-id="' + esc(aid) + '" data-product="' + esc(p.id) + '" data-v="M" class="' + (lab === 'M' ? 'on' : '') + '">M</button>' +
        '</div></td></tr>';
    }).join('');

    var findingsHtml = v.audit.findings.length ? v.audit.findings.map(function (f) {
      return '<div class="finding"><span class="sev ' + f.severity + '">' + esc(f.severity) + '</span><div>' +
        '<h4>' + esc(f.allergen || f.kind.replace(/_/g, ' ').toLowerCase()) + '</h4>' +
        '<p>' + esc(f.message) + '</p>' +
        (f.drivers && f.drivers.length ? '<div class="drivers">from: ' + f.drivers.map(function (d) { return esc(d.name); }).join(', ') + '</div>' : '') +
        '</div></div>';
    }).join('') : '<div class="banner" style="background:var(--brand-soft);border-color:#cfe5da;color:var(--brand-dark)"><b>No findings.</b> Every calculated allergen is declared on the label and every spec is inside its review cycle.</div>';

    var specRows = (p.materials || []).map(function (item) {
      var m = map[item.materialId];
      if (!m) return '';
      var age = M.specAge(m, today(), state.settings.reviewDays);
      return '<tr><td><a href="#/materials/' + esc(m.id) + '">' + esc(m.name) + '</a><div class="small muted">' + esc(m.supplier || '') + '</div></td>' +
        '<td class="nowrap">' + esc(m.specDate || '—') + '</td>' +
        '<td class="nowrap">' + ageBadge(m) + '</td>' +
        '<td class="small muted">' + esc(age.nextReview || '—') + '</td></tr>';
    }).join('');

    return '' +
      '<div class="page-head"><div><a href="#/products" class="small">← Products</a>' +
      '<h1 style="margin-top:4px">' + esc(p.name) + '</h1>' +
      '<div class="sub">' + esc(p.sku || 'no SKU') + ' · ' + (p.materials || []).length + ' materials · updated ' + esc((p.updatedAt || '').slice(0, 10)) + '</div></div>' +
      '<div class="spacer"></div>' + verdictChip(v.audit) +
      '<button class="btn" data-act="printAudit" data-id="' + esc(p.id) + '">' + esc(tr('ui.printAudit')) + '</button>' +
      '<button class="btn" data-act="exportProductXlsx" data-id="' + esc(p.id) + '">Export XLSX</button>' +
      '<button class="btn btn-danger" data-act="deleteProduct" data-id="' + esc(p.id) + '">Delete</button></div>' +
      '<div class="grid-2">' +
      '<div class="stack">' +
      '<div class="card"><div class="card-head"><h2>Recipe</h2><span class="spacer"></span>' +
      '<button class="btn btn-sm" data-act="addRecipeRow" data-id="' + esc(p.id) + '">+ Add material</button></div>' +
      '<div class="card-body" style="padding:0">' +
      (p.materials && p.materials.length ? '<div class="table-wrap" style="border:0;border-radius:0"><table class="data"><thead><tr><th>Material</th><th>Qty</th><th>Unit</th><th>Allergens</th><th></th></tr></thead><tbody>' +
        recipeRows + '</tbody></table></div>'
        : '<div class="empty">No materials in this recipe yet.<div style="margin-top:10px"><button class="btn btn-sm btn-primary" data-act="addRecipeRow" data-id="' + esc(p.id) + '">Add the first material</button></div></div>') +
      '</div></div>' +

      '<div class="card"><div class="card-head"><h2>Calculated matrix</h2><span class="spacer"></span>' +
      '<span class="small muted">' + esc((A.PRESETS[preset()] || {}).label || 'Custom list') + '</span></div>' +
      '<div class="card-body" style="padding:0"><div class="table-wrap" style="border:0;border-radius:0"><table class="data"><thead><tr><th>Allergen</th><th style="text-align:center">Status</th><th>Because</th></tr></thead><tbody>' +
      matrixRowsHtml + '</tbody></table></div>' +
      '<div class="card-body" style="padding:12px 16px;border-top:1px solid var(--line)">' +
      '<p class="field-hint" style="margin:0">Rule: any <b>Contains</b> wins, then <b>May contain</b>, then <b>CHECK</b>. A cell is only <b>None</b> when every material says None.</p>' +
      '</div></div></div>' +

      '<div class="card"><div class="card-head"><h2>Spec review</h2><span class="spacer"></span><span class="small muted">cycle ' + state.settings.reviewDays + ' days</span></div>' +
      '<div class="card-body" style="padding:0"><div class="table-wrap" style="border:0;border-radius:0"><table class="data"><thead><tr><th>Material</th><th>Spec date</th><th>Age</th><th>Next review</th></tr></thead><tbody>' +
      (specRows || '<tr><td colspan="4" class="muted small" style="padding:16px">Add materials to see spec ages.</td></tr>') + '</tbody></table></div></div></div>' +
      '</div>' +

      '<div class="stack">' +
      '<div class="card"><div class="card-head"><h2>Label check</h2><span class="spacer"></span>' + verdictChip(v.audit) + '</div><div class="card-body">' +
      '<label class="field"><span>Allergen statement on the current label</span>' +
      '<textarea data-live="label.text" data-set="product.labelText" data-id="' + esc(p.id) + '" style="min-height:90px" placeholder="Allergens: wheat, milk, egg. May contain tree nuts.">' + esc(p.labelText || '') + '</textarea></label>' +
      '<div class="row tight"><button class="btn btn-sm" data-act="readLabel" data-id="' + esc(p.id) + '">Read statement</button>' +
      '<span class="small muted">or set each one by hand below</span></div>' +
      '<div class="table-wrap" style="margin-top:12px"><table class="data" style="font-size:.85rem"><thead><tr><th>Allergen</th><th style="text-align:center">Record</th><th style="text-align:center">Label says</th></tr></thead><tbody>' +
      (labelRows || '<tr><td colspan="3" class="muted small" style="padding:14px">Nothing to compare: no allergen in this recipe.</td></tr>') +
      '</tbody></table></div>' +
      '<button class="btn btn-sm btn-ghost" style="margin-top:8px" data-act="toggleLabelRows">' + (state.showAllLabelRows ? 'Hide empty rows' : 'Show all ' + ids.length + ' allergens') + '</button>' +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h2>Findings</h2><span class="spacer"></span><span class="small muted">' + v.audit.findings.length + ' item(s)</span></div>' +
      '<div class="card-body">' + findingsHtml + '</div>' +
      '<div class="card-body" style="border-top:1px solid var(--line);padding-top:12px"><p class="field-hint" style="margin:0">Decision-support output. Verify against the current regulation and your own QA sign-off before printing a label.</p></div></div>' +
      '</div></div>';
  }

  ACTIONS.addRecipeRow = function (el) {
    var p = productById(el.getAttribute('data-id'));
    if (!p) return;
    if (!state.materials.length) { toast('Create a material first', true); return; }
    p.materials = p.materials || [];
    p.materials.push({ materialId: state.materials[0].id, qty: 100, unit: 'g' });
    p.updatedAt = new Date().toISOString();
    upsertProduct(p).then(render);
  };

  ACTIONS.removeRecipeRow = function (el) {
    var p = productById(el.getAttribute('data-id'));
    if (!p) return;
    p.materials.splice(Number(el.getAttribute('data-row')), 1);
    p.updatedAt = new Date().toISOString();
    upsertProduct(p).then(render);
  };

  ACTIONS.labelState = function (el) {
    var p = productById(el.getAttribute('data-product'));
    var aid = el.getAttribute('data-id');
    var v = el.getAttribute('data-v');
    if (!p) return;
    p.labelStates = p.labelStates || {};
    if (!v) delete p.labelStates[aid]; else p.labelStates[aid] = v;
    p.updatedAt = new Date().toISOString();
    upsertProduct(p).then(render);
  };

  ACTIONS.toggleLabelRows = function () {
    state.showAllLabelRows = !state.showAllLabelRows;
    render();
  };

  ACTIONS.readLabel = function (el) {
    var p = productById(el.getAttribute('data-id'));
    if (!p) return;
    var text = p.labelText || '';
    if (!text.trim()) { toast('Paste the label statement first', true); return; }
    var parsed = X.parseLabel(text);
    p.labelStates = parsed.declared;
    p.updatedAt = new Date().toISOString();
    upsertProduct(p).then(function () {
      render();
      var n = Object.keys(parsed.declared).length;
      toast(n ? 'Read ' + n + ' allergen(s) from the label' : 'No allergen found in that statement', !n);
    });
  };

  ACTIONS.deleteProduct = function (el) {
    var p = productById(el.getAttribute('data-id'));
    if (!p) return;
    if (!confirm('Delete "' + p.name + '"?')) return;
    S.del('products', p.id).then(function () {
      state.products = state.products.filter(function (x) { return x.id !== p.id; });
      go('#/products'); render(); toast('Product deleted');
    });
  };

  /* ---------------- matrix view ---------------- */

  function viewMatrix() {
    var ids = allergenIds();
    var map = materialsById();
    var rows = state.products.map(function (p) {
      var v = productVerdict(p);
      return '<tr><td class="row-head"><a href="#/products/' + esc(p.id) + '"><b>' + esc(p.name) + '</b></a>' +
        '<div class="small muted">' + esc(p.sku || '') + ' · ' + verdictChip(v.audit) + '</div></td>' +
        ids.map(function (aid) {
          var cell = v.computed[aid];
          var title = cell.drivers.map(function (d) { return d.name; }).join(', ') ||
            (cell.unresolved.length ? 'unconfirmed: ' + cell.unresolved.map(function (u) { return u.name; }).join(', ') : 'none');
          var glyph = cell.status === 'CHECK' ? '?' : cell.status;
          return '<td><span class="chip ' + (cell.status === 'C' ? 'st-c' : cell.status === 'M' ? 'st-m' : cell.status === 'N' ? 'st-n' : 'st-chk') + '" title="' + esc(title) + '">' + glyph + '</span></td>';
        }).join('') + '</tr>';
    }).join('');

    return '<div class="page-head"><div><h1>Allergen matrix</h1><div class="sub">' + esc((A.PRESETS[preset()] || {}).label || 'Custom list') + ' · ' + state.products.length + ' products</div></div>' +
      '<div class="spacer"></div>' +
      '<select data-set="settings.preset" style="max-width:220px">' +
      Object.keys(A.PRESETS).map(function (k) {
        return '<option value="' + k + '"' + (preset() === k ? ' selected' : '') + '>' + esc(A.PRESETS[k].label) + '</option>';
      }).join('') + '</select>' +
      '<button class="btn" data-act="exportMatrixCsv">CSV</button>' +
      '<button class="btn" data-act="exportMatrixXlsx">XLSX</button>' +
      '<button class="btn" data-act="printAllAudit">' + esc(tr('ui.printReport')) + '</button></div>' +
      '<div class="banner" style="margin-bottom:14px">C = contains (declared) · M = may contain / shared facility · ? = not confirmed yet · N = none, confirmed per material. ' +
      'Hover a cell to see which material drives it.</div>' +
      (state.products.length ? '<div class="card" style="overflow:hidden"><div class="table-wrap" style="border:0;border-radius:0"><table class="data matrix"><thead><tr>' +
        '<th class="row-head">Product</th>' +
        ids.map(function (aid) {
          var a = A.get(aid) || {};
          var colName = (preset() === 'us' && a.us && a.us.short) ? a.us.short : (a.short || aid);
          return '<th class="col-allergen" title="' + esc(aName(aid)) + '"><div class="colname">' + esc(colName) + '</div></th>';
        }).join('') +
        '</tr></thead><tbody>' + rows + '</tbody></table></div></div>'
        : '<div class="empty"><h3>No products to show</h3><button class="btn btn-primary" data-act="openProductModal">Create a product</button></div>');
  }

  /* ---------------- settings ---------------- */

  function viewSettings() {
    var plan = limits();
    return '<div class="page-head"><div><h1>Settings</h1><div class="sub">Workspace, allergen list, backup</div></div></div>' +
      '<div class="grid-2"><div class="stack">' +
      '<div class="card"><div class="card-head"><h2>Workspace</h2></div><div class="card-body">' +
      '<label class="field"><span>Workspace name</span><input type="text" value="' + esc(state.settings.workspace || '') + '" data-set="settings.workspace"></label>' +
      '<div class="field-row"><label class="field"><span>Default allergen list</span><select data-set="settings.preset">' +
      Object.keys(A.PRESETS).map(function (k) {
        return '<option value="' + k + '"' + (preset() === k ? ' selected' : '') + '>' + esc(A.PRESETS[k].label) + '</option>';
      }).join('') + '<option value="custom"' + (preset() === 'custom' ? ' selected' : '') + '>Custom…</option></select></label>' +
      '<label class="field"><span>Spec review cycle (days)</span><input type="number" min="1" value="' + esc(state.settings.reviewDays) + '" data-set="settings.reviewDays"></label></div>' +
      (preset() === 'custom' ? '<div style="margin-top:6px"><div class="eyebrow" style="margin-bottom:8px">Show these allergens</div>' +
        A.ALLERGENS.map(function (a) {
          var on = (state.settings.customIds || A.allIds).indexOf(a.id) !== -1;
          return '<label class="row tight" style="margin-bottom:5px"><input type="checkbox" style="width:auto" data-set="settings.custom" data-id="' + esc(a.id) + '"' + (on ? ' checked' : '') + '> ' + esc(a.name) + '</label>';
        }).join('') + '</div>' : '') +
      '<p class="field-hint">The review cycle is the age at which a supplier spec is treated as stale. 90 days is the common QA default; check what your customer or certifier requires.</p>' +
      '</div></div>' +
      /* 0019: the Plan card follows the language switcher (the purchase path from a Spanish or French link) */
      '<div class="card"><div class="card-head"><h2>' + esc(pt('plan.card.title', 'Plan')) + '</h2></div><div class="card-body">' +
      '<dl class="kv"><dt>' + esc(pt('plan.card.current', 'Current plan')) + '</dt><dd><b>' + esc(plan.label) + '</b>' + (state.settings.plan === 'pro-trial' ? ' <span class="chip st-n">demo</span>' : '') + '</dd>' +
      '<dt>' + esc(pt('plan.card.materials', 'Materials')) + '</dt><dd>' + esc(pt('plan.card.of', '{used} of {limit}', { used: state.materials.length, limit: plan.materials })) + '</dd>' +
      '<dt>' + esc(pt('plan.card.products', 'Products')) + '</dt><dd>' + esc(pt('plan.card.of', '{used} of {limit}', { used: state.products.length, limit: plan.products })) + '</dd>' +
      '<dt>' + esc(pt('plan.card.billing', 'Billing')) + '</dt><dd class="small muted">' + esc(pt('plan.card.billingText', 'Pro is ${monthly}/month or ${annual}/year through Gumroad; the Free plan stays free.', priceVars())) + '</dd></dl>' +
      (hasPaidPlan()
        ? '<p class="small muted" style="margin-top:10px">' + (state.settings.licenseKey
            ? esc(pt('plan.card.licensedKey', 'Licensed on this device (key {key}).', { key: maskLicense(state.settings.licenseKey) }))
            : esc(pt('plan.card.licensed', 'Licensed on this device.'))) + '</p>' +
          '<button class="btn btn-sm" data-act="deactivateLicense">' + esc(pt('plan.card.remove', 'Remove license')) + '</button>'
        : '<p class="small muted" style="margin-top:10px">' + ptHtml('plan.card.keyHint', 'Bought Pro? Your license key is in the members-only post {post}: open AllergenLedger Pro in your {library}. Paste it here to lift the Free limits on this device.', null, {
            post: '<b>Welcome to AllergenLedger Pro</b>',
            library: '<a href="https://gumroad.com/library" target="_blank" rel="noopener">' + esc(pt('plan.card.library', 'Gumroad Library')) + '</a>' }) + '</p>' +
          '<div class="row tight"><input type="text" id="license-key" placeholder="ALPRO-XXXX-XXXX-XXXX" autocomplete="off" spellcheck="false" style="max-width:240px;text-transform:uppercase"><button class="btn btn-sm btn-primary" data-act="activateLicense">' + esc(pt('plan.card.activate', 'Activate')) + '</button></div>') +
      (hasPaidPlan() ? '' : '<a class="btn btn-sm btn-primary" style="margin-top:12px" href="' + esc(GUMROAD_PRO) + '" target="_blank" rel="noopener">' + esc(pt('fr.plan.buy', 'Get Pro on Gumroad')) + '</a> ') +
      '<button class="btn btn-sm" style="margin-top:12px" data-act="showPricing">' + esc(pt('plan.card.seePlans', 'See plans')) + '</button>' +
      '</div></div>' +
      '</div><div class="stack">' +
      '<div class="card"><div class="card-head"><h2>Backup &amp; restore</h2></div><div class="card-body">' +
      '<p class="small muted">Your workspace lives in this browser only. Export a JSON file before clearing the browser or moving to another computer.</p>' +
      '<div class="row tight"><button class="btn" data-act="exportBackup">Export JSON</button>' +
      '<button class="btn" data-act="importBackup">Import JSON</button>' +
      '<button class="btn" data-act="loadSample">Load sample data</button>' +
      '<button class="btn btn-danger" data-act="clearData">Delete all data</button></div>' +
      samplePackPicker('Sample packs by trade (replace this workspace)') +
      '<p class="field-hint" style="margin-top:10px">Storage: ' + (S._isMemoryFallback() ? '<b>in-memory fallback</b> (private mode?) — data will be lost when the tab closes' : '<b>IndexedDB</b> on this device') + '.</p>' +
      '</div></div>' +
      '<div class="card"><div class="card-head"><h2>About this build</h2></div><div class="card-body small muted">' +
      '<p>AllergenLedger is a document workbench: it extracts allergen statements from supplier specs, keeps the quote, and checks labels against the record. It does not decide regulatory compliance.</p>' +
      '<p>No accounts, no analytics, no network calls. The PDF is parsed on this device.</p>' +
      '<p><a href="methodology.html">Methodology</a> · <a href="privacy.html">Privacy</a> · <a href="terms.html">Terms</a></p>' +
      '</div></div>' +
      '</div></div>';
  }

  /* CSV import with row-level recovery (csv-import.js + csv-import-ui.js). Bad rows are fixed in the dialog; only valid rows are saved. */
  function importContext() {
    return {
      allergens: A.ALLERGENS,
      existing: state.materials.map(function (m) { return { name: m.name, supplier: m.supplier }; }),
      today: today(),
      reviewDays: state.settings.reviewDays,
      newId: S.newId,
      now: new Date().toISOString()
    };
  }

  ACTIONS.importMaterialsCsv = function () {
    if (!AL.CsvImportUI || !AL.ImportSchema) return;
    var ctx = importContext();
    AL.CsvImportUI.open({
      titleKey: 'csv.title.materials',
      introKey: 'csv.intro.materials',
      schema: AL.ImportSchema.materials(ctx),
      ctx: ctx,
      templateName: 'allergenledger-materials',
      capacity: Math.max(0, limits().materials - state.materials.length),
      onLimit: function () { showLimitModal('materials', limits().materials); },
      toast: toast,
      download: function (name, text) { download(name, '\ufeff' + text, 'text/csv;charset=utf-8'); },
      onImport: function (records) {
        return S.putAll('materials', records).then(function () {
          records.forEach(function (r) { state.materials.push(r); });
          if (state.route.name !== 'materials') go('#/materials'); else render();
        });
      }
    });
  };

  /* 0019: the window a Spanish or French visitor meets at the Free limit is in their language; the Pro
     limits and prices come from LIMITS.pro and pricing.js instead of being typed into the sentence */
  function showLimitModal(kind, limit) {
    var pro = LIMITS.pro;
    var v = priceVars({ materials: countOf('materials', pro.materials), products: countOf('products', pro.products) });
    openModal('<div class="modal-head"><h2>' + esc(pt('plan.limit.title', 'Free plan limit reached')) + '</h2><span class="spacer"></span><button class="btn btn-ghost btn-sm" data-act="closeModal">✕</button></div>' +
      '<div class="modal-body"><p>' + ptHtml('plan.limit.lead', 'The Free plan keeps up to {what}. Every feature — label audit, XLSX and CSV export, the print audit report — works on the Free plan inside that limit.', null, { what: '<b>' + esc(countOf(kind, limit)) + '</b>' }) + '</p>' +
      '<p class="small muted">' + esc(pt('plan.limit.pro', 'Pro raises the limit to {materials} and {products} (${monthly}/month or ${annual}/year through Gumroad). Your records stay where they are — nothing is deleted or locked. After checkout, copy the license key from the members-only post “Welcome to AllergenLedger Pro” (in your Gumroad Library) into Settings → Plan. 14-day refund.', v)) + '</p></div>' +
      '<div class="modal-foot"><span class="spacer"></span><button class="btn" data-act="closeModal">' + esc(pt('plan.limit.notNow', 'Not now')) + '</button>' +
      '<button class="btn" data-act="showPricing">' + esc(pt('plan.limit.compare', 'Compare plans')) + '</button>' +
      '<a class="btn btn-primary" href="' + esc(GUMROAD_PRO) + '" target="_blank" rel="noopener">' + esc(pt('fr.plan.buy', 'Get Pro on Gumroad')) + '</a></div>');
  }

  ACTIONS.showPricing = function () {
    closeModal();
    /* 0019: a visitor reading in Spanish or French lands on the plans with the same language */
    var l = I18N && I18N.getLang ? I18N.getLang() : 'en';
    window.open(I18N && I18N.withLang ? I18N.withLang('index.html#pricing', l) : 'index.html#pricing', '_blank');
  };

  ACTIONS.activateLicense = function () {
    var input = $('#license-key');
    var key = input ? input.value : '';
    if (!isValidLicense(key)) { toast(pt('plan.key.invalid', 'That license key is not valid. Copy it again from the post “Welcome to AllergenLedger Pro” in your Gumroad Library.'), true); return; }
    state.settings.plan = 'pro';
    state.settings.licenseKey = normalizeLicense(key);
    saveSettings().then(function () { render(); updateNav(); toast(pt('plan.key.ok', 'Pro activated on this device')); });
  };

  ACTIONS.deactivateLicense = function () {
    if (!confirm(pt('plan.key.removeConfirm', 'Remove the Pro license from this device and go back to the Free limits?'))) return;
    delete state.settings.licenseKey;
    state.settings.plan = 'free';
    saveSettings().then(function () { render(); updateNav(); toast(pt('plan.key.removed', 'License removed — back on Free')); });
  };

  /* 0017 (launch day): Enter in the license field activates, like the button next to it */
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && e.target && e.target.id === 'license-key') { e.preventDefault(); ACTIONS.activateLicense(); }
  });

  ACTIONS.setFilter = function (el) {
    state.filter.mode = el.value;
    var tbody = $('#materials-tbody');
    if (tbody) tbody.innerHTML = materialRows();
  };

  /* ---------------- exports ---------------- */

  ACTIONS.exportBackup = function () {
    S.exportAll().then(function (payload) {
      download('allergenledger-backup-' + today() + '.json', JSON.stringify(payload, null, 2), 'application/json');
      toast('Backup exported');
    });
  };

  ACTIONS.importBackup = function () {
    var input = document.createElement('input');
    input.type = 'file';
    input.accept = 'application/json,.json';
    input.onchange = function () {
      var file = input.files && input.files[0];
      if (!file) return;
      var reader = new FileReader();
      reader.onload = function () {
        try {
          var payload = JSON.parse(reader.result);
          S.importAll(payload).then(function (res) {
            return loadAll().then(function () {
              render();
              toast('Imported ' + res.materials + ' materials, ' + res.products + ' products');
            });
          }).catch(function (err) { toast(err.message, true); });
        } catch (e) { toast('That file is not valid JSON', true); }
      };
      reader.readAsText(file);
    };
    input.click();
  };

  ACTIONS.loadPack = function (el) {
    var id = el && el.getAttribute('data-id');
    if (state.materials.length && !window.confirm('Replace this workspace with the sample pack? Export a JSON backup first if you need to keep it.')) return null;
    return ACTIONS.loadSample(null, id);
  };

  /* A bought licence survives loading a sample or clearing the workspace; the key is not re-entered. */
  function keepLicence(next) {
    var cur = state.settings || {};
    if (cur.licenseKey && isValidLicense(cur.licenseKey)) {
      next.plan = 'pro';
      next.licenseKey = normalizeLicense(cur.licenseKey);
    }
    return next;
  }

  ACTIONS.hideFirstRun = function () {
    state.settings.firstRunHidden = true;
    saveSettings().then(function () { render(); });
  };

  ACTIONS.startOwn = function () { return ACTIONS.clearData(); };

  ACTIONS.loadSample = function (el, packId) {
    var sample = (packId && AL.SamplePacks && AL.SamplePacks.has(packId)) ? AL.SamplePacks.build(packId, today()) : AL.SAMPLE;
    var chain = S.clearAll().then(function () {
      return S.putAll('materials', JSON.parse(JSON.stringify(sample.materials)));
    }).then(function () {
      return S.putAll('products', JSON.parse(JSON.stringify(sample.products)));
    }).then(function () {
      return S.saveSettings(keepLicence(JSON.parse(JSON.stringify(sample.settings))));
    }).then(function () {
      return loadAll().then(function () {
        go('#/dashboard'); render(); toast('Sample workspace loaded');
      });
    });
    return chain;
  };

  ACTIONS.clearData = function () {
    if (!confirm('Delete every material, product and setting stored in this browser? Export a backup first if you need it.')) return;
    S.clearAll().then(function () {
      state.materials = []; state.products = [];
      state.settings = keepLicence({ workspace: 'My workspace', plan: 'free', preset: 'eu', reviewDays: 90, customIds: null });
      return saveSettings().then(function () { go('#/materials'); render(); toast('All data deleted'); });
    });
  };

  ACTIONS.exportMaterialsCsv = function () {
    var csv = M.materialCsv({
      materials: state.materials, allergenIds: allergenIds(), today: today(),
      reviewDays: state.settings.reviewDays, preset: preset()
    });
    download('allergen-materials-' + today() + '.csv', '\ufeff' + csv, 'text/csv;charset=utf-8');
    toast('Materials CSV exported');
  };

  ACTIONS.exportMatrixCsv = function () {
    var csv = M.matrixCsv({
      products: state.products, allergenIds: allergenIds(), materialsById: materialsById(),
      today: today(), reviewDays: state.settings.reviewDays, preset: preset()
    });
    download('allergen-matrix-' + today() + '.csv', '\ufeff' + csv, 'text/csv;charset=utf-8');
    toast('Matrix CSV exported');
  };

  ACTIONS.exportFindingsCsv = function () {
    var reports = state.products.map(function (p) {
      var v = productVerdict(p);
      return { product: p, audit: v.audit };
    });
    download('allergen-findings-' + today() + '.csv', '\ufeff' + M.findingsCsv({ reports: reports }), 'text/csv;charset=utf-8');
    toast('Findings CSV exported');
  };

  function workbookSheets(products) {
    var ids = allergenIds();
    var map = materialsById();
    var matrixRows = [['Product', 'SKU'].concat(ids.map(function (id) { return A.displayName(id, preset()); })).concat(['Spec status'])];
    products.forEach(function (p) {
      var computed = M.rollup(p, map, ids);
      var ages = (p.materials || []).map(function (i) { return M.specAge(map[i.materialId], today(), state.settings.reviewDays); });
      var stale = ages.filter(function (a) { return a.stale; }).length;
      var missing = ages.filter(function (a) { return a.missing; }).length;
      matrixRows.push([p.name, p.sku || ''].concat(ids.map(function (id) { return computed[id].status; }))
        .concat([stale ? stale + ' stale' : (missing ? missing + ' no date' : 'OK')]));
    });
    matrixRows.push([]);
    matrixRows.push(['Legend', 'C = contains', 'M = may contain / shared facility', 'N = none (confirmed)', 'CHECK = unconfirmed']);
    matrixRows.push(['Generated', today(), 'AllergenLedger', 'Decision-support tool, not legal advice']);

    var findingRows = [['Product', 'Severity', 'Finding', 'Allergen', 'Detail']];
    products.forEach(function (p) {
      var v = productVerdict(p);
      if (!v.audit.findings.length) findingRows.push([p.name, 'ok', 'CLEAR', '', 'No findings']);
      v.audit.findings.forEach(function (f) {
        findingRows.push([p.name, f.severity, f.kind, f.allergen || '', f.message]);
      });
    });

    var materialRows = [['Material', 'Supplier', 'Spec ref', 'Spec date', 'Days old', 'Next review', 'Allergen', 'Status', 'Evidence']];
    state.materials.forEach(function (m) {
      var age = M.specAge(m, today(), state.settings.reviewDays);
      var any = false;
      ids.forEach(function (aid) {
        var st = M.materialStatus(m, aid);
        if (st === 'N') return;
        any = true;
        var ev = ((m.evidence || {})[aid] || [])[0];
        materialRows.push([m.name, m.supplier || '', m.specRef || '', m.specDate || '', age.days == null ? '' : age.days,
          age.nextReview || '', A.displayName(aid, preset()), st, ev ? ev.text : '']);
      });
      if (!any) {
        materialRows.push([m.name, m.supplier || '', m.specRef || '', m.specDate || '', age.days == null ? '' : age.days, age.nextReview || '', '', 'N', '']);
      }
    });

    return [
      { name: 'Matrix', rows: matrixRows, widths: [34, 14].concat(ids.map(function () { return 13; })).concat([16]) },
      { name: 'Findings', rows: findingRows, widths: [34, 11, 20, 18, 90] },
      { name: 'Materials', rows: materialRows, widths: [30, 22, 16, 12, 10, 12, 22, 10, 80] }
    ];
  }

  function exportXlsx(products, filename) {
    var bytes = XLSX.build(workbookSheets(products));
    download(filename, new Blob([bytes], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
    toast('XLSX exported');
  }

  ACTIONS.exportMatrixXlsx = function () { exportXlsx(state.products, 'allergen-matrix-' + today() + '.xlsx'); };
  ACTIONS.exportProductXlsx = function (el) {
    var p = productById(el.getAttribute('data-id'));
    if (p) exportXlsx([p], 'allergen-' + (p.sku || p.id) + '-' + today() + '.xlsx');
  };

  /* ---------------- print report ---------------- */

  function reportHtml(products, title) {
    var ids = allergenIds();
    var map = materialsById();
    var parts = [];
    /* every printed word comes from the dictionary (report.*, verdict.*, severity.*); finding messages are still English */
    var listLabel = trOr('preset.' + preset(), (A.PRESETS[preset()] || {}).label || tr('report.customList'));
    parts.push('<div class="rep-head"><div><h1>' + esc(title || tr('report.title.default')) + '</h1>' +
      '<div>' + esc(tr('report.meta', { workspace: state.settings.workspace || '', date: today(), list: listLabel })) + '</div></div>' +
      '<div class="rep-brand">AllergenLedger<br><span>' + esc(tr('report.brandNote')) + '</span></div></div>');

    products.forEach(function (p) {
      var v = productVerdict(p);
      var c = v.audit.counts;
      /* one product per section: each product after the first starts on a new page in print */
      parts.push('<section class="rep-product"><h2>' + esc(p.name) + (p.sku ? ' (' + esc(p.sku) + ')' : '') + '</h2>');
      parts.push('<div class="rep-verdict">' + esc(tr('report.verdict')) + ': <b>' + esc(trOr('verdict.' + v.audit.verdict, String(v.audit.verdict).toUpperCase())) + '</b> · ' +
        esc(tr('report.counts', { critical: c.critical, high: c.high, review: c.medium, notes: c.low })) + '</div>');
      parts.push('<table class="rep-matrix"><thead><tr><th class="rep-rowhead">' + esc(tr('report.col.allergen')) + '</th>' + ids.map(function (id) { return '<th>' + esc(aName(id)) + '</th>'; }).join('') + '</tr></thead><tbody>' +
        '<tr><td class="rep-rowhead">' + esc(tr('report.row.record')) + '</td>' + ids.map(function (id) { return '<td>' + v.computed[id].status + '</td>'; }).join('') + '</tr>' +
        '<tr><td class="rep-rowhead">' + esc(tr('report.row.label')) + '</td>' + ids.map(function (id) { return '<td>' + ((p.labelStates || {})[id] || '—') + '</td>'; }).join('') + '</tr>' +
        '<tr><td class="rep-rowhead">' + esc(tr('report.row.result')) + '</td>' + ids.map(function (id) {
          var f = v.audit.findings.filter(function (x) { return x.allergenId === id && x.severity !== 'low'; });
          return '<td>' + (f.length ? '✗' : '✓') + '</td>';
        }).join('') + '</tr></tbody></table>');

      parts.push('<h2>' + esc(tr('report.findings')) + '</h2>');
      if (!v.audit.findings.length) parts.push('<div class="rep-finding">' + esc(tr('report.noFindings')) + '</div>');
      v.audit.findings.forEach(function (f) {
        parts.push('<div class="rep-finding"><b>' + esc(trOr('severity.' + f.severity, String(f.severity).toUpperCase())) + '</b> — ' + esc(f.message) + '</div>');
      });

      parts.push('<h2>' + esc(tr('report.materials')) + '</h2>');
      parts.push('<table class="rep-materials"><thead><tr>' + ['material', 'supplier', 'specDate', 'age', 'nextReview', 'allergensCM'].map(function (k) {
        return '<th>' + esc(tr('report.col.' + k)) + '</th>';
      }).join('') + '</tr></thead><tbody>' +
        (p.materials || []).map(function (item) {
          var m = map[item.materialId];
          if (!m) return '';
          var age = M.specAge(m, today(), state.settings.reviewDays);
          var list = ids.map(function (id) {
            var st = M.materialStatus(m, id);
            return st === 'C' || st === 'M' ? aName(id) + ' (' + st + ')' : '';
          }).filter(Boolean).join(', ');
          return '<tr><td class="rep-text">' + esc(m.name) + '</td><td class="rep-text">' + esc(m.supplier || '') + '</td>' +
            '<td>' + esc(m.specDate || '—') + '</td><td>' + (age.days == null ? '—' : age.days) + '</td><td>' + esc(age.nextReview || '—') + '</td>' +
            '<td class="rep-text">' + esc(list || tr('report.none')) + '</td></tr>';
        }).join('') + '</tbody></table>');
      parts.push('</section>');
    });

    parts.push('<div class="rep-note">' + esc(tr('report.legend')) + ' ' + esc(tr('report.note')) + ' ' + esc(tr('report.printedBy')) + '</div>');
    return parts.join('');
  }

  ACTIONS.printAudit = function (el) {
    var p = productById(el.getAttribute('data-id'));
    if (!p) return;
    fillPrintArea(reportHtml([p], tr('report.title.one', { name: p.name })));
    window.print();
  };

  ACTIONS.printAllAudit = function () {
    if (!state.products.length) { toast(tr('report.noProducts'), true); return; }
    fillPrintArea(reportHtml(state.products, tr('report.title.all')));
    window.print();
  };

  function fillPrintArea(html) {
    var area = $('#print-area');
    area.innerHTML = html;
    area.setAttribute('data-filled', '1');
  }

  /* Ctrl+P / the browser menu used to print a blank page (the app view is hidden in print and the report area was empty).
     Now it prints the full report, or a one-line note when there is nothing to print. */
  window.addEventListener('beforeprint', function () {
    var area = $('#print-area');
    if (!area || area.getAttribute('data-filled') === '1' || !state.settings) return;
    area.innerHTML = state.products.length
      ? reportHtml(state.products, tr('report.title.all'))
      : '<p>' + esc(tr('report.empty')) + '</p>';
  });
  window.addEventListener('afterprint', function () {
    var area = $('#print-area');
    if (!area) return;
    area.innerHTML = '';
    area.removeAttribute('data-filled');
  });

  /* ---------------- boot ---------------- */

  function loadAll() {
    return Promise.all([S.all('materials'), S.all('products'), S.getSettings()]).then(function (r) {
      state.materials = r[0] || [];
      state.products = r[1] || [];
      state.settings = r[2] || null;
    });
  }

  /*
   * 0011: "Save this check in the app" on the landing quick check (index.html#quick-check).
   * app.html?quick=1 opens New material with the pasted text filled in and analysed. The text arrives in
   * sessionStorage (this tab only) and is removed as soon as it is read, so a reload does not reopen it,
   * and ?quick=1 leaves the address. Nothing is saved until the user presses Create material, the plan
   * limits apply as usual, and existing data is never touched.
   */
  function openQuickCheckHandoff() {
    var params = new URLSearchParams(location.search);
    if (params.get('quick') !== '1') return false;
    params.delete('quick');
    var qs = params.toString();
    try { history.replaceState(history.state, '', location.pathname + (qs ? '?' + qs : '') + location.hash); } catch (e) { /* keep the address */ }
    var ss = null;
    try { ss = window.sessionStorage; } catch (e) { ss = null; }
    var text = AL.QuickCheck ? AL.QuickCheck.take(ss) : null;
    ACTIONS.openMaterialModal({ getAttribute: function () { return null; } });
    if (!text) return true;
    modalState.text = text;
    renderMaterialTab();
    ACTIONS.analyseSpec();
    var name = $('#f-name');
    if (name && !name.value) name.value = tr('qc.app.name', { date: new Date().toISOString().slice(0, 10) });
    var hint = $('#m-hint');
    if (hint) hint.textContent = tr('qc.app.hint');
    return true;
  }

  function boot() {
    var initialHash = location.hash;
    if (I18N) {
      I18N.restore();
      I18N.mountSwitcher($('#lang-switch'), document);
      I18N.apply(document);
      I18N.onChange(function () { if (state.settings) render(); });
    }
    loadAll().then(function () {
      if (!state.settings) {
        state.settings = { workspace: 'My workspace', plan: 'free', preset: 'eu', reviewDays: 90, customIds: null };
        saveSettings();
      }
      if (!state.settings.preset) state.settings.preset = 'eu';
      if (!state.settings.reviewDays) state.settings.reviewDays = 90;
      var params = new URLSearchParams(location.search);
      /* ?sample=1 opens the bakery sample; ?sample=<pack id> opens an industry pack. Existing data is never replaced from a link. */
      var samplePack = params.get('sample');
      if (samplePack && !state.materials.length && (samplePack === '1' || (AL.SamplePacks && AL.SamplePacks.has(samplePack)))) {
        return ACTIONS.loadSample(null, samplePack === '1' ? null : samplePack).then(function () {
          if (initialHash && initialHash !== '#/' && initialHash !== '#/dashboard') location.hash = initialHash;
        });
      }
      return null;
    }).then(function () {
      window.addEventListener('hashchange', route);
      route();
      openQuickCheckHandoff();
    }).catch(function (err) {
      $('#view').innerHTML = '<div class="banner warn">Could not open the local database: ' + esc(err.message) + '</div>';
    });
  }

  window.ALApp = { state: state, render: render, boot: boot, workbookSheets: workbookSheets, actions: ACTIONS, openQuickCheckHandoff: openQuickCheckHandoff, routeOf: routeOf };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
