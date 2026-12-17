/*
 * AllergenLedger — demo dataset
 * Everything below is FICTIONAL: invented companies, invented specs.
 * No real supplier, customer or employer data is used anywhere in this app.
 */
(function (root) {
  'use strict';

  var A = root.AL.Allergens;
  var ALL = A.allIds;

  function states(overrides) {
    var out = {};
    ALL.forEach(function (id) {
      out[id] = { status: 'N', confirmed: true, note: '' };
    });
    Object.keys(overrides || {}).forEach(function (id) {
      var v = overrides[id];
      out[id] = typeof v === 'string'
        ? { status: v, confirmed: v !== 'CHECK', note: '' }
        : { status: v.status, confirmed: !!v.confirmed, note: v.note || '' };
    });
    return out;
  }

  function ev(text, kind, matched, page) {
    return { text: text, kind: kind || 'contains', matched: matched || '', page: page == null ? 1 : page };
  }

  var materials = [
    {
      id: 'mat_flour',
      name: 'Strong bread flour',
      supplier: 'Millbrook Grain Co.',
      specRef: 'MB-WF-1001 rev 4',
      specDate: '2026-11-02',
      reviewDays: 90,
      source: 'text',
      rawText: 'PRODUCT SPECIFICATION — STRONG BREAD FLOUR (MB-WF-1001 rev 4)\n' +
        'Ingredients: Wheat flour (100%), ascorbic acid (flour treatment agent).\n' +
        'Allergen information: Contains cereals containing gluten (wheat).\n' +
        'This product does not contain milk, egg, soy, sesame or nuts.\n' +
        'Storage: cool, dry place. Shelf life 12 months.',
      allergenStates: states({ gluten: 'C', sulphites: 'N' }),
      evidence: {
        gluten: [ev('Allergen information: Contains cereals containing gluten (wheat).', 'contains', 'wheat', 1)]
      },
      createdAt: '2026-11-03T09:12:00Z',
      updatedAt: '2026-11-03T09:12:00Z'
    },
    {
      id: 'mat_butter',
      name: 'Unsalted butter, 82% fat',
      supplier: 'Greenfield Dairy',
      specRef: 'GD-BTR-82',
      specDate: '2026-08-15',
      reviewDays: 90,
      source: 'pdf',
      rawText: 'SPECIFICATIONS — UNSALTED BUTTER 82% FAT (GD-BTR-82)\n' +
        'Ingredients: Cream (milk).\n' +
        'Allergens: Contains milk.\n' +
        'Produced in a facility that also handles soy and wheat.\n' +
        'Microbiological and chemical parameters per attached sheet.',
      allergenStates: states({ milk: 'C', soybeans: 'M' }),
      evidence: {
        milk: [ev('Allergens: Contains milk.', 'contains', 'milk', 1)],
        soybeans: [ev('Produced in a facility that also handles soy and wheat.', 'may', 'soy', 1)]
      },
      createdAt: '2026-09-01T08:00:00Z',
      updatedAt: '2026-11-28T14:20:00Z'
    },
    {
      id: 'mat_choc',
      name: 'Dark chocolate chips 55%',
      supplier: 'CacaoWell Ingredients',
      specRef: 'CW-DC55',
      specDate: '2026-11-20',
      reviewDays: 90,
      source: 'text',
      rawText: 'TECHNICAL DATA SHEET — DARK CHOCOLATE CHIPS 55% (CW-DC55)\n' +
        'Ingredients: cocoa mass, sugar, cocoa butter, emulsifier: soy lecithin (E322).\n' +
        'May contain milk and tree nuts due to shared equipment.\n' +
        'Packed on the same line as products containing peanuts.',
      allergenStates: states({ soybeans: 'C', milk: 'M', tree_nuts: 'M', peanuts: 'M' }),
      evidence: {
        soybeans: [ev('Ingredients: cocoa mass, sugar, cocoa butter, emulsifier: soy lecithin (E322).', 'contains', 'soy lecithin', 1)],
        milk: [ev('May contain milk and tree nuts due to shared equipment.', 'may', 'milk', 1)],
        tree_nuts: [ev('May contain milk and tree nuts due to shared equipment.', 'may', 'tree nuts', 2)],
        peanuts: [ev('Packed on the same line as products containing peanuts.', 'may', 'peanuts', 2)]
      },
      createdAt: '2026-11-21T10:05:00Z',
      updatedAt: '2026-11-21T10:05:00Z'
    },
    {
      id: 'mat_egg',
      name: 'Pasteurised liquid whole egg',
      supplier: 'Hillcrest Eggs',
      specRef: 'HE-LWE-2026',
      specDate: '2026-10-28',
      reviewDays: 90,
      source: 'text',
      rawText: 'PRODUCT SPEC — PASTEURISED LIQUID WHOLE EGG (HE-LWE-2026)\n' +
        'Composition: 100% hen egg.\n' +
        'Allergen declaration: Egg.\n' +
        'Handled on a site where milk is also processed.',
      allergenStates: states({ eggs: 'C', milk: 'M' }),
      evidence: {
        eggs: [ev('Allergen declaration: Egg.', 'contains', 'egg', 1)],
        milk: [ev('Handled on a site where milk is also processed.', 'may', 'milk', 1)]
      },
      createdAt: '2026-10-29T07:40:00Z',
      updatedAt: '2026-10-29T07:40:00Z'
    },
    {
      id: 'mat_sesame',
      name: 'Toasted sesame seeds',
      supplier: 'Golden Sesame Trading',
      specRef: 'GS-TSS-08',
      specDate: '2026-12-01',
      reviewDays: 90,
      source: 'text',
      rawText: 'SPEC SHEET — TOASTED SESAME SEEDS (GS-TSS-08)\n' +
        'Ingredient: sesame seeds 100%.\n' +
        'Allergens: sesame. Packed in a plant that does not handle nuts.',
      allergenStates: states({ sesame: 'C' }),
      evidence: {
        sesame: [ev('Allergens: sesame.', 'contains', 'sesame', 1)]
      },
      createdAt: '2026-12-02T11:15:00Z',
      updatedAt: '2026-12-02T11:15:00Z'
    },
    {
      id: 'mat_salt',
      name: 'Fine sea salt',
      supplier: 'Saltworks Bay Ltd.',
      specRef: 'SB-FS-01',
      specDate: '2026-12-10',
      reviewDays: 180,
      source: 'text',
      rawText: 'CERTIFICATE OF ANALYSIS — FINE SEA SALT (SB-FS-01)\n' +
        'Composition: sodium chloride 99.8%, moisture 0.1%.\n' +
        'Allergen statement: does not contain any of the 14 declarable allergens.\n' +
        'No gluten, no dairy, no nuts.',
      allergenStates: states({}),
      evidence: {},
      createdAt: '2026-12-11T09:00:00Z',
      updatedAt: '2026-12-11T09:00:00Z'
    },
    {
      id: 'mat_smoke',
      name: 'Natural smoke flavouring',
      supplier: 'Aromatics Plus',
      specRef: 'AP-NSF-3',
      specDate: '2026-12-05',
      reviewDays: 90,
      source: 'text',
      rawText: 'DATA SHEET — NATURAL SMOKE FLAVOURING (AP-NSF-3)\n' +
        'Composition: wood smoke condensate, water, carrier.\n' +
        'Allergen status: to be confirmed with the supplier. Carrier composition is confidential.\n' +
        'Suitable for vegetarian applications.',
      allergenStates: (function () {
        var out = {};
        ALL.forEach(function (id) { out[id] = { status: 'CHECK', confirmed: false, note: '' }; });
        return out;
      })(),
      evidence: {},
      notes: 'Supplier has not confirmed the carrier. Keep as CHECK until the allergen statement arrives.',
      createdAt: '2026-12-06T13:25:00Z',
      updatedAt: '2026-12-15T16:02:00Z'
    }
  ];

  var products = [
    {
      id: 'prd_sourdough',
      name: 'Signature sourdough loaf',
      sku: 'CRB-SD-500',
      materials: [
        { materialId: 'mat_flour', qty: 1000, unit: 'g' },
        { materialId: 'mat_salt', qty: 20, unit: 'g' }
      ],
      labelText: 'Ingredients: wheat flour, water, salt, sourdough culture.\nAllergens: wheat.',
      labelStates: { gluten: 'C' },
      notes: 'Label printed 2026-12-02, batch CRB-SD-500.',
      createdAt: '2026-12-02T09:30:00Z',
      updatedAt: '2026-12-02T09:30:00Z'
    },
    {
      id: 'prd_cookies',
      name: 'Brown butter chocolate chip cookies',
      sku: 'CRB-CC-180',
      materials: [
        { materialId: 'mat_flour', qty: 500, unit: 'g' },
        { materialId: 'mat_butter', qty: 250, unit: 'g' },
        { materialId: 'mat_choc', qty: 220, unit: 'g' },
        { materialId: 'mat_egg', qty: 110, unit: 'g' },
        { materialId: 'mat_salt', qty: 4, unit: 'g' }
      ],
      labelText: 'Ingredients: wheat flour, butter, chocolate chips, egg, sugar, salt.\n' +
        'Allergens: wheat, milk, egg. May contain tree nuts.',
      labelStates: { gluten: 'C', milk: 'C', eggs: 'C', tree_nuts: 'M' },
      notes: 'Current printed label (revision B). Soy lecithin in the chocolate is not declared.',
      createdAt: '2026-12-08T10:00:00Z',
      updatedAt: '2026-12-08T10:00:00Z'
    },
    {
      id: 'prd_crackers',
      name: 'Smoked sea salt crackers',
      sku: 'CRB-SC-120',
      materials: [
        { materialId: 'mat_flour', qty: 300, unit: 'g' },
        { materialId: 'mat_butter', qty: 80, unit: 'g' },
        { materialId: 'mat_smoke', qty: 5, unit: 'g' },
        { materialId: 'mat_salt', qty: 4, unit: 'g' }
      ],
      labelText: 'Allergens: wheat, milk, sesame.',
      labelStates: { gluten: 'C', milk: 'C', sesame: 'C' },
      notes: 'Waiting for Aromatics Plus to confirm the carrier in AP-NSF-3.',
      createdAt: '2026-12-15T15:40:00Z',
      updatedAt: '2026-12-15T15:40:00Z'
    }
  ];

  root.AL = root.AL || {};
  root.AL.SAMPLE = {
    settings: {
      workspace: 'Cedar & Rye Bakery (sample)',
      plan: 'pro-trial',
      preset: 'eu',
      preset2: 'us',
      reviewDays: 90,
      demo: true,
      createdAt: '2026-12-17T10:00:00Z'
    },
    materials: materials,
    products: products
  };
})(typeof window !== 'undefined' ? window : this);
