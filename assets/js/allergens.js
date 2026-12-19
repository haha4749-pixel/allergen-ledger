/*
 * AllergenLedger — allergen catalog & presets
 * Pure data + pure helpers. No DOM, no network.
 */
(function (root) {
  'use strict';

  // Regulatory note: this catalog is a working list of the allergens used by
  // the EU (Annex II, 14 groups) and the US (FALCPA Major Food Allergens +
  // sesame, 9 groups). It is decision support, not legal advice.
  var ALLERGENS = [
    {
      id: 'gluten',
      name: 'Cereals containing gluten',
      short: 'Gluten',
      us: { id: 'wheat', name: 'Wheat', short: 'Wheat' },
      terms: [
        'gluten', 'wheat', 'wheat flour', 'wholemeal wheat', 'rye', 'barley', 'oats', 'spelt',
        'kamut', 'semolina', 'durum', 'triticale', 'bulgur', 'couscous', 'malt extract',
        'barley malt', 'wheat starch', 'wheat protein', 'wheat gluten', 'seitan',
        'soy sauce', 'teriyaki', 'breadcrumbs', 'panko', 'flour tortilla', 'malted barley flour',
        '글루텐', '밀', '밀가루', '소맥', '호밀', '보리', '귀리', '스펠트', '듀럼밀', '간장', '된장',
        'trigo', 'harina de trigo', 'centeno', 'cebada', 'blé', 'farine de blé', 'seigle', 'orge',
        'weizen', 'roggen', 'gerste', '小麦', '小麦粉', '大麦', 'ライ麦', 'オート麦'
      ],
      exclude: [
        'gluten[- ]free', 'wheat[- ]free', 'globulin', 'wheatgrass juice'
      ]
    },
    {
      id: 'crustaceans',
      name: 'Crustaceans',
      short: 'Crustaceans',
      us: { id: 'crustacean shellfish', name: 'Crustacean shellfish' },
      terms: [
        'crustacean', 'crustaceans', 'shrimp', 'prawn', 'prawns', 'crab', 'lobster', 'crayfish',
        'crawfish', 'krill', 'scampi', 'langoustine', 'shellfish',
        '새우', '게', '꽃게', '랍스터', '크랩', '갑각류', '가재',
        'camarón', 'gamba', 'langosta', 'crevette', 'homard', 'garnele', 'hummer',
        // 0014: Spanish and French plurals (ASCII terms match whole words only, so the singular missed them)
        'camarones', 'gambas', 'langostas', 'langostino', 'langostinos', 'cangrejo', 'cangrejos', 'crustáceo',
        'crevettes', 'homards', 'crabe', 'crabes', 'langoustines', 'crustacé',
        '虾', '虾仁', '螃蟹', 'エビ', 'カニ'
      ],
      exclude: ['crabapple', 'crab apple']
    },
    {
      id: 'eggs',
      name: 'Eggs',
      short: 'Egg',
      us: { id: 'egg', name: 'Egg' },
      terms: [
        'egg', 'eggs', 'whole egg', 'egg white', 'egg yolk', 'albumen', 'albumin', 'lysozyme',
        'mayonnaise', 'meringue', 'ovalbumin', 'egg powder', 'dried egg',
        '계란', '달걀', '난백', '난황', '마요네즈', '전란분',
        'huevo', 'clara de huevo', 'œuf', 'oeuf', 'blanc d\'œuf', 'vollei', 'eigelb',
        'huevos', 'oeufs',
        '鸡蛋', '蛋清', '蛋黄', 'マヨネーズ', '鶏卵', '卵白', '卵黄'
      ],
      exclude: ['eggplant', 'egg plant', 'egg-free', 'egg free', 'eggless']
    },
    {
      id: 'fish',
      name: 'Fish',
      short: 'Fish',
      us: { id: 'fish', name: 'Fish' },
      terms: [
        'fish', 'cod', 'salmon', 'tuna', 'anchovy', 'anchovies', 'sardine', 'sardines', 'pollock',
        'hake', 'tilapia', 'sea bass', 'trout', 'mackerel', 'herring', 'fish sauce', 'fish oil',
        'fish protein', 'worcestershire sauce', 'surimi', 'bonito', 'dashi', 'niboshi',
        '생선', '어류', '멸치', '참치', '연어', '대구', '북어', '어묵', '액젓',
        'pescado', 'atún', 'anchoa', 'poisson', 'thon', 'anchois', 'fisch', 'lachs', 'sardelle',
        'anchoas', 'sardinas', 'poissons',
        '鱼', '鱼肉', '鲑鱼', '金枪鱼', '鳀鱼', '魚', '鯖', 'かつお'
      ],
      exclude: ['crayfish', 'crawfish', 'cuttlefish', 'jellyfish', 'starfish', 'shellfish', 'fish-free']
    },
    {
      id: 'lupin',
      name: 'Lupin',
      short: 'Lupin',
      us: null,
      terms: ['lupin', 'lupine', 'lupin flour', 'lupine flour', 'lupin seed', '루핀', 'altramuz', 'lupin', '羽扇豆',
        'altramuces', 'lupins'],
      exclude: []
    },
    {
      id: 'milk',
      name: 'Milk',
      short: 'Milk',
      us: { id: 'milk', name: 'Milk' },
      terms: [
        'milk', 'dairy', 'butter', 'buttermilk', 'cream', 'cheese', 'whey', 'whey powder',
        'lactose', 'casein', 'caseinate', 'sodium caseinate', 'yoghurt', 'yogurt', 'ghee',
        'curd', 'kefir', 'skimmed milk powder', 'whole milk powder', 'milk solids', 'milk protein',
        'condensed milk', 'evaporated milk', 'cream cheese', 'mascarpone', 'ricotta',
        '우유', '유청', '버터', '치즈', '크림', '탈지분유', '전지분유', '분유', '유단백', '유크림', '요거트',
        'leche', 'mantequilla', 'queso', 'nata', 'lait', 'beurre', 'fromage', 'crème',
        'milch', 'butter', 'käse', 'sahne', '牛奶', '奶粉', '黄油', '奶油', '芝士', '乳', '牛乳', 'バター'
      ],
      exclude: [
        'coconut milk', 'coconut cream', 'almond milk', 'soy milk', 'soya milk', 'oat milk',
        'rice milk', 'cashew milk', 'hemp milk', 'pea milk', 'macadamia milk', 'milk thistle',
        'cocoa butter', 'peanut butter', 'shea butter', 'apple butter', 'cream of tartar',
        'creamer', 'milk-free', 'dairy-free', 'dairy free', 'non-dairy', 'nondairy',
        // 0013: plant "butters", "milks" and "creams" are not dairy (the nut / seed itself is still read
        // by its own allergen: almond butter = tree nuts, sesame butter = sesame, soy nut butter = soy)
        '(?:almond|cashew|hazelnut|walnut|pecan|pistachio|macadamia|brazil[- ]nut|pine[- ]nut|soy[- ]?nut|nut|seed|sunflower(?:[- ]seed)?|pumpkin(?:[- ]seed)?|sesame|soy|soya|cacao|coconut|mango|kokum|illipe|sal|pear|plum|apricot|fruit)[- ]butter',
        'butter[- ]?beans?', 'coconut (?:yogh?urt|cheese|whipped cream)', 'creamed coconut', 'cream of coconut',
        '(?:nut|flax|hazelnut|walnut|pistachio|quinoa|sesame|coconut) milk',
        '(?:cashew|oat|soy|soya|almond|rice) (?:cream|yogh?urt)',
        'mantequilla de (?:cacahuetes?|man[ií]|cacao|karit[ée]|almendras?|anacardos?)',
        'leche de (?:coco|almendras?|soja|avena|arroz)', 'crema de coco',
        'beurre de (?:cacahu[èe]tes?|cacao|karit[ée]|amandes?|noix de cajou)',
        'lait (?:de |d[\u2019\']\\s*)(?:coco|soja|amandes?|avoine|riz)', 'cr[èe]me de (?:coco|marrons?|cassis)',
        '(?:땅콩|아몬드|카카오|코코아|시어|캐슈)\\s*버터', '코코넛\\s*크림',
        '(?:ピーナッツ|カカオ|ココア|アーモンド|シア)バター', '豆乳', '椰乳', '杏仁乳', '乳化', '乳酸'
      ]
    },
    {
      id: 'molluscs',
      name: 'Molluscs',
      short: 'Molluscs',
      us: null,
      terms: [
        'mollusc', 'mollusks', 'molluscs', 'squid', 'calamari', 'octopus', 'clam', 'clams',
        'mussel', 'mussels', 'oyster', 'oysters', 'scallop', 'scallops', 'snail', 'abalone',
        'cuttlefish', 'whelk', 'shellfish',
        '오징어', '조개', '굴', '홍합', '전복', '문어', '연체동물', '꼬막', '바지락',
        'almeja', 'mejillón', 'calamar', 'pulpo', 'moule', 'calmar', 'pieuvre', 'muschel',
        'tintenfisch', '贝', '蛤', '扇贝', '鱿鱼', 'イカ', 'タコ', 'アサリ',
        'molusco', 'moluscos', 'almejas', 'mejillones', 'calamares', 'pulpos', 'ostra', 'ostras', 'vieira', 'vieiras',
        'mollusque', 'mollusques', 'moules', 'calmars', 'huître', 'pieuvres'
      ],
      exclude: []
    },
    {
      id: 'mustard',
      name: 'Mustard',
      short: 'Mustard',
      us: null,
      terms: [
        'mustard', 'mustard seed', 'mustard flour', 'mustard powder', 'dijon', 'dijon mustard',
        '겨자', '머스터드', '겨자분', 'mostaza', 'moutarde', 'senf', '芥末', 'マスタード'
      ],
      exclude: []
    },
    {
      id: 'peanuts',
      name: 'Peanuts',
      short: 'Peanut',
      us: { id: 'peanut', name: 'Peanut' },
      terms: [
        'peanut', 'peanuts', 'groundnut', 'groundnuts', 'arachis', 'arachide', 'monkey nut',
        'peanut butter', 'peanut oil', 'peanut flour', '땅콩', '낙화생', '땅콩버터',
        'cacahuete', 'maní', 'cacahuète', 'erdnuss', '花生', '落花生', 'ピーナッツ', '落花生',
        'cacahuetes', 'maníes', 'arachides'
      ],
      exclude: []
    },
    {
      id: 'sesame',
      name: 'Sesame',
      short: 'Sesame',
      us: { id: 'sesame', name: 'Sesame' },
      terms: [
        'sesame', 'sesame seed', 'sesame seeds', 'sesame oil', 'sesame paste', 'tahini',
        'benne', 'gingelly', 'hummus', 'halva', 'za\'atar',
        '참깨', '참기름', '깻가루', '타히니', '후무스',
        'ajonjolí', 'sésamo', 'sésame', 'tahina', 'sesam', 'おろし', '芝麻', '胡麻', 'ごま', 'セサミ'
      ],
      exclude: ['sesame-free', 'sesame free']
    },
    {
      id: 'soybeans',
      name: 'Soybeans',
      short: 'Soy',
      us: { id: 'soy', name: 'Soy' },
      terms: [
        'soy', 'soya', 'soybean', 'soybeans', 'soy protein', 'soy lecithin', 'soy flour',
        'soy sauce', 'tofu', 'tempeh', 'edamame', 'miso', 'tamari', 'natto', 'yuba', 'teriyaki',
        'hydrolysed vegetable protein', 'hydrolyzed vegetable protein', 'okara',
        '콩', '대두', '두부', '두유', '된장', '간장', '콩나물', '콩가루', '낫토',
        'soja', 'tofu', 'salsa de soja', 'sojabohne', 'sojasauce', '大豆', '豆腐', '醤油', 'しょうゆ'
      ],
      exclude: ['soy-free', 'soya-free', 'soybean oil (refined)', '땅콩']
    },
    {
      id: 'sulphites',
      name: 'Sulphur dioxide / sulphites',
      short: 'Sulphites',
      us: null,
      terms: [
        'sulphite', 'sulphites', 'sulfite', 'sulfites', 'sulphur dioxide', 'sulfur dioxide',
        'sulphiting agents', 'e220', 'e221', 'e223', 'e224', 'e228',
        '이산화황', '아황산', '아황산나트륨', '메타중아황산', '산화방지제',
        'sulfito', 'sulfitos', 'anhidrido sulfuroso', 'sulfite', 'dioxyde de soufre',
        'schwefeldioxid', 'sulfit', '二氧化硫', '亚硫酸', '亜硫酸'
      ],
      exclude: []
    },
    {
      id: 'tree_nuts',
      name: 'Tree nuts',
      short: 'Tree nuts',
      us: { id: 'tree nuts', name: 'Tree nuts' },
      terms: [
        'tree nut', 'tree nuts', 'almond', 'almonds', 'hazelnut', 'hazelnuts', 'walnut',
        'walnuts', 'cashew', 'cashews', 'pecan', 'pecans', 'brazil nut', 'brazil nuts',
        'pistachio', 'pistachios', 'macadamia', 'chestnut', 'chestnuts', 'pine nut',
        'pine nuts', 'praline', 'marzipan', 'nougat', 'nut butter', 'mixed nuts', 'filbert',
        '아몬드', '헤이즐넛', '호두', '캐슈', '피칸', '브라질너트', '피스타치오', '마카다미아',
        '밤', '잣', '견과', '견과류', '프랄린', '마지팬',
        'almendra', 'avellana', 'nuez', 'anacardo', 'pistacho', 'amande', 'noisette',
        'noix', 'mandel', 'haselnuss', 'walnuss', '杏仁', '核桃', '腰果', 'ヘーゼルナッツ', 'アーモンド',
        'almendras', 'avellanas', 'nueces', 'anacardos', 'pistachos', 'amandes', 'noisettes', 'pistaches'
      ],
      exclude: ['nutmeg', 'coconut', 'peanut', 'peanuts', 'nut-free', 'nut free', 'doughnut', 'donut',
        'soy[- ]?nut butter',
        // 0014: coconut and nutmeg are not tree nuts in Spanish and French either
        'nuez moscada', 'nuez de coco', 'noix de coco', 'noix de muscade', 'noix muscade']
    },
    {
      id: 'celery',
      name: 'Celery',
      short: 'Celery',
      us: null,
      terms: [
        'celery', 'celeriac', 'celery seed', 'celery salt', 'celery powder', 'celery extract',
        '셀러리', '샐러리', '셀러리악', 'apio', 'céleri', 'sellerie', '芹菜', 'セロリ'
      ],
      exclude: []
    }
  ];

  var PRESETS = {
    eu: {
      id: 'eu',
      label: 'EU 14 (Annex II)',
      note: 'The 14 allergen groups that must be declared in the EU/UK.',
      ids: ['gluten', 'crustaceans', 'eggs', 'fish', 'lupin', 'milk', 'molluscs', 'mustard',
        'peanuts', 'sesame', 'soybeans', 'sulphites', 'tree_nuts', 'celery']
    },
    us: {
      id: 'us',
      label: 'US 9 (FALCPA + sesame)',
      note: 'The 9 major food allergens under US law, including sesame since 2023.',
      ids: ['milk', 'eggs', 'fish', 'crustaceans', 'tree_nuts', 'peanuts', 'gluten', 'soybeans', 'sesame']
    }
  };

  var STATUS = {
    C: { id: 'C', label: 'Contains', short: 'C', rank: 3, className: 'st-c' },
    M: { id: 'M', label: 'May contain', short: 'M', rank: 2, className: 'st-m' },
    CHECK: { id: 'CHECK', label: 'Check / unconfirmed', short: '?', rank: 1, className: 'st-chk' },
    N: { id: 'N', label: 'None (confirmed)', short: 'N', rank: 0, className: 'st-n' }
  };

  var byId = {};
  ALLERGENS.forEach(function (a) { byId[a.id] = a; });

  function get(id) { return byId[id] || null; }

  function displayName(id, preset) {
    var a = byId[id];
    if (!a) return id;
    if (preset === 'us' && a.us) return a.us.name;
    return a.name;
  }

  function idsForPreset(preset, customIds) {
    if (preset === 'custom' && customIds && customIds.length) {
      return ALLERGENS.map(function (a) { return a.id; }).filter(function (id) {
        return customIds.indexOf(id) !== -1;
      });
    }
    var p = PRESETS[preset] || PRESETS.eu;
    return p.ids.slice();
  }

  root.AL = root.AL || {};
  root.AL.Allergens = {
    ALLERGENS: ALLERGENS,
    PRESETS: PRESETS,
    STATUS: STATUS,
    get: get,
    displayName: displayName,
    idsForPreset: idsForPreset,
    allIds: ALLERGENS.map(function (a) { return a.id; })
  };
})(typeof window !== 'undefined' ? window : this);
