/*
 * AllergenLedger — CSV import schema for materials (pure, no DOM).
 *
 * ctx = { allergens: AL.Allergens.ALLERGENS, existing: [{ name, supplier }], today: 'YYYY-MM-DD',
 *         reviewDays: 365, newId: fn(prefix), now: ISO string }
 * Allergens not listed in Contains / May contain stay CHECK (unconfirmed), exactly like a new material.
 */
(function (root) {
  'use strict';
  var AL = root.AL || (root.AL = {});

  function norm(v) { return String(v == null ? '' : v).trim().toLowerCase().replace(/\s+/g, ' '); }

  function allergenResolver(list) {
    var map = {};
    (list || []).forEach(function (a) {
      [a.id, a.name, a.short, a.us && a.us.id, a.us && a.us.name, a.us && a.us.short].forEach(function (n) {
        if (n) map[norm(n)] = a.id;
      });
    });
    return function (v) { return map[norm(v)] || null; };
  }

  function materials(ctx) {
    ctx = ctx || {};
    var resolve = allergenResolver(ctx.allergens);
    var existing = {};
    (ctx.existing || []).forEach(function (m) { existing[norm(m.name) + '\u0001' + norm(m.supplier)] = true; });
    return {
      name: 'materials',
      fields: [
        { key: 'name', label: 'Material', aliases: ['material name', 'ingredient', 'raw material', 'name'], required: true, max: 160 },
        { key: 'supplier', label: 'Supplier', aliases: ['vendor', 'manufacturer'], max: 160 },
        { key: 'specRef', label: 'Spec ref', aliases: ['spec reference', 'specification', 'spec', 'reference', 'spec no'], max: 120 },
        { key: 'specDate', label: 'Spec date', aliases: ['specification date', 'spec issued', 'date'], type: 'date', notFuture: true },
        { key: 'reviewDays', label: 'Review days', aliases: ['review', 'review interval', 'review (days)'], type: 'number', integer: true, min: 30, max: 3650 },
        { key: 'contains', label: 'Contains', aliases: ['allergens', 'contains allergens'], type: 'list', resolve: function (v) { return resolve(v); } },
        { key: 'mayContain', label: 'May contain', aliases: ['may contain allergens', 'cross contact', 'precautionary'], type: 'list', resolve: function (v) { return resolve(v); } }
      ],
      unique: [{ fields: ['name', 'supplier'], field: 'name', exists: function (c) { return !!existing[norm(c.name) + '\u0001' + norm(c.supplier)]; } }],
      check: function (c) {
        var both = (c.mayContain || []).filter(function (id) { return (c.contains || []).indexOf(id) !== -1; });
        return both.length ? [{ field: 'mayContain', code: 'overlap', params: { value: both.join(', ') } }] : [];
      },
      example: { name: 'Wheat flour T55', supplier: 'Example Mills', specRef: 'SPEC-001', specDate: '2026-11-02', reviewDays: '365', contains: 'Gluten', mayContain: 'Soy; Sesame' },
      toRecord: function (c) {
        var states = {};
        (ctx.allergens || []).forEach(function (a) { states[a.id] = { status: 'CHECK', confirmed: false, note: '' }; });
        (c.contains || []).forEach(function (id) { states[id] = { status: 'C', confirmed: true, note: 'from CSV import' }; });
        (c.mayContain || []).forEach(function (id) { states[id] = { status: 'M', confirmed: true, note: 'from CSV import' }; });
        return {
          id: ctx.newId ? ctx.newId('mat') : 'mat_' + Math.random().toString(36).slice(2),
          name: c.name, supplier: c.supplier || '', specRef: c.specRef || '', specDate: c.specDate || '',
          reviewDays: c.reviewDays == null ? (ctx.reviewDays || 365) : c.reviewDays,
          allergenStates: states, evidence: {}, rawText: '', source: 'csv',
          createdAt: ctx.now || new Date().toISOString()
        };
      }
    };
  }

  AL.ImportSchema = { materials: materials, allergenResolver: allergenResolver };
})(typeof window !== 'undefined' ? window : globalThis);
