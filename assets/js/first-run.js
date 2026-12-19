/*
 * AllergenLedger — first-run guide for the sample workspace.
 * Pure functions (no DOM, no storage): the app hands in the audit results it
 * already computed and gets back what to point the visitor at, so the guide
 * can only name a gap the audit really found and plan numbers that match the
 * real limits. Tested in tests.js.
 */
(function (root) {
  'use strict';

  /*
   * reports: [{ id, name, findings: [{ severity, allergen, drivers: [{ materialId, name }] }] }]
   * Returns the first product with a missing declaration (severity critical),
   * or null when the workspace has none.
   */
  function headline(reports) {
    var list = reports || [];
    for (var i = 0; i < list.length; i++) {
      var r = list[i];
      var crit = (r.findings || []).filter(function (f) { return f.severity === 'critical'; });
      if (!crit.length) continue;
      var first = crit[0];
      /* a material whose own record says contains beats one that only says may contain */
      var drivers = first.drivers || [];
      var driver = drivers.filter(function (d) { return d.status === 'C'; })[0] || drivers[0] || null;
      var names = [];
      crit.forEach(function (f) { if (names.indexOf(f.allergen) === -1) names.push(f.allergen); });
      return {
        productId: r.id,
        productName: r.name,
        allergens: names,
        count: crit.length,
        materialId: driver ? driver.materialId : null,
        materialName: driver ? driver.name : null
      };
    }
    return null;
  }

  function joinNames(names) {
    if (names.length <= 1) return names.join('');
    return names.slice(0, -1).join(', ') + ' and ' + names[names.length - 1];
  }

  /* Three places to look, in the order an auditor would. */
  function steps(h) {
    var out = [];
    if (h) {
      out.push({
        key: 'gap',
        title: 'Open ' + h.productName,
        text: 'The label audit lists ' + joinNames(h.allergens) + ' as missing from the label, and names the materials it comes from.',
        href: '#/products/' + h.productId
      });
      if (h.materialId) {
        out.push({
          key: 'evidence',
          title: 'Open ' + h.materialName,
          text: 'The supplier sentence behind the record, quoted as it appears in the spec.',
          href: '#/materials/' + h.materialId
        });
      }
    } else {
      out.push({
        key: 'products',
        title: 'Open a product',
        text: 'Each product shows the rolled-up allergens and the label check.',
        href: '#/products'
      });
    }
    out.push({
      key: 'matrix',
      title: 'Open the matrix',
      text: 'Every product against every allergen. Export it as XLSX or CSV, or print the audit report.',
      href: '#/matrix'
    });
    return out;
  }

  /*
   * How the workspace on screen compares with the Free and Pro limits.
   * counts: { materials, products }; free / pro: { materials, products }
   */
  function planFit(counts, free, pro) {
    var m = (counts && counts.materials) || 0;
    var p = (counts && counts.products) || 0;
    return {
      materials: m,
      products: p,
      free: { materials: free.materials, products: free.products },
      pro: { materials: pro.materials, products: pro.products },
      fitsFree: m <= free.materials && p <= free.products,
      fitsPro: m <= pro.materials && p <= pro.products,
      overFree: { materials: Math.max(0, m - free.materials), products: Math.max(0, p - free.products) }
    };
  }

  function plural(n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); }

  /* Plain lines for the Pro card. prices: { monthly, annual } in dollars. */
  function planLines(fit, prices) {
    var lines = [];
    lines.push('This sample: ' + plural(fit.materials, 'material') + ', ' + plural(fit.products, 'product') + '.');
    lines.push('Free keeps ' + plural(fit.free.materials, 'material') + ' and ' + plural(fit.free.products, 'product') +
      ', with every feature you see here: label audit, XLSX and CSV export, the print report and JSON backup.');
    lines.push('Pro keeps ' + plural(fit.pro.materials, 'material') + ' and ' + plural(fit.pro.products, 'product') +
      ' for $' + prices.monthly + '/month or $' + prices.annual + '/year. Same features; only the limits change.');
    if (fit.fitsFree) {
      lines.push('A workspace this size fits on Free.');
    } else {
      var over = [];
      if (fit.overFree.products) over.push(plural(fit.overFree.products, 'product'));
      if (fit.overFree.materials) over.push(plural(fit.overFree.materials, 'material'));
      lines.push('A workspace like this one is ' + over.join(' and ') + ' over the Free limit, so it needs Pro.');
    }
    return lines;
  }

  /* Shown on the dashboard of a sample workspace until the visitor hides it. */
  function shouldShow(settings) {
    return !!(settings && settings.demo && !settings.firstRunHidden);
  }

  root.AL = root.AL || {};
  root.AL.FirstRun = {
    headline: headline,
    steps: steps,
    planFit: planFit,
    planLines: planLines,
    shouldShow: shouldShow
  };
})(typeof window !== 'undefined' ? window : this);
