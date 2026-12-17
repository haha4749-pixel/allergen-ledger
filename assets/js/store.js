/*
 * AllergenLedger — local storage layer
 * IndexedDB first, localStorage-free in-memory fallback (private mode / old browsers).
 * Nothing ever leaves the browser: there is no server and no network call.
 */
(function (root) {
  'use strict';

  var DB_NAME = 'allergenledger';
  var DB_VERSION = 1;
  var STORES = ['materials', 'products', 'settings'];
  var dbPromise = null;
  var memory = null; // fallback: { materials: {}, products: {}, settings: {} }

  function openDb() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise(function (resolve, reject) {
      if (typeof indexedDB === 'undefined' || !indexedDB) {
        reject(new Error('IndexedDB unavailable'));
        return;
      }
      var req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = function () {
        var db = req.result;
        STORES.forEach(function (name) {
          if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath: 'id' });
        });
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error || new Error('IndexedDB open failed')); };
      req.onblocked = function () { reject(new Error('IndexedDB blocked')); };
    }).catch(function () {
      memory = { materials: {}, products: {}, settings: {} };
      return null;
    });
    return dbPromise;
  }

  /* Run `fn(store)` synchronously inside the transaction-creation turn. */
  function withStore(kind, mode, fn) {
    return openDb().then(function (db) {
      if (!db) return fn(null);
      var store = db.transaction(kind, mode).objectStore(kind);
      return fn(store);
    });
  }

  function reqAsPromise(request) {
    return new Promise(function (resolve, reject) {
      request.onsuccess = function () { resolve(request.result); };
      request.onerror = function () { reject(request.error); };
    });
  }

  function clone(o) { return JSON.parse(JSON.stringify(o)); }

  function newId(prefix) {
    return prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  }

  function put(kind, obj) {
    if (!obj.id) obj.id = newId(kind.slice(0, 4));
    return withStore(kind, 'readwrite', function (store) {
      if (!store) { memory[kind][obj.id] = clone(obj); return obj; }
      return reqAsPromise(store.put(obj)).then(function () { return obj; });
    });
  }

  function putAll(kind, list) {
    return (list || []).reduce(function (p, o) {
      return p.then(function () { return put(kind, o); });
    }, Promise.resolve([]));
  }

  function all(kind) {
    return withStore(kind, 'readonly', function (store) {
      if (!store) {
        return Object.keys(memory[kind]).map(function (k) { return clone(memory[kind][k]); });
      }
      return reqAsPromise(store.getAll()).then(function (rows) { return rows || []; });
    });
  }

  function get(kind, id) {
    return withStore(kind, 'readonly', function (store) {
      if (!store) return memory[kind][id] ? clone(memory[kind][id]) : null;
      return reqAsPromise(store.get(id)).then(function (r) { return r || null; });
    });
  }

  function del(kind, id) {
    return withStore(kind, 'readwrite', function (store) {
      if (!store) { delete memory[kind][id]; return true; }
      return reqAsPromise(store.delete(id)).then(function () { return true; });
    });
  }

  function clearKind(kind) {
    return withStore(kind, 'readwrite', function (store) {
      if (!store) { memory[kind] = {}; return true; }
      return reqAsPromise(store.clear()).then(function () { return true; });
    });
  }

  function clearAll() {
    return STORES.reduce(function (p, kind) { return p.then(function () { return clearKind(kind); }); }, Promise.resolve());
  }

  /* Whole workspace as one JSON object (backup format). */
  function exportAll() {
    return Promise.all([all('materials'), all('products'), getSettings()]).then(function (r) {
      return {
        format: 'allergenledger-backup',
        version: 1,
        app: 'AllergenLedger',
        exportedAt: new Date().toISOString(),
        settings: r[2] || null,
        materials: r[0],
        products: r[1]
      };
    });
  }

  function importAll(payload, opts) {
    opts = opts || {};
    if (!payload || payload.format !== 'allergenledger-backup') {
      return Promise.reject(new Error('Not an AllergenLedger backup file.'));
    }
    var chain = opts.replace === false ? Promise.resolve() : clearAll();
    return chain
      .then(function () { return putAll('materials', payload.materials || []); })
      .then(function () { return putAll('products', payload.products || []); })
      .then(function () {
        if (payload.settings) return saveSettings(payload.settings);
      })
      .then(function () {
        return { materials: (payload.materials || []).length, products: (payload.products || []).length };
      });
  }

  function getSettings() {
    return get('settings', 'settings').then(function (row) { return row ? row.data : null; });
  }

  function saveSettings(data) {
    return put('settings', { id: 'settings', data: data });
  }

  root.AL.Store = {
    openDb: openDb,
    put: put,
    putAll: putAll,
    all: all,
    get: get,
    del: del,
    clearKind: clearKind,
    clearAll: clearAll,
    exportAll: exportAll,
    importAll: importAll,
    getSettings: getSettings,
    saveSettings: saveSettings,
    newId: newId,
    _isMemoryFallback: function () { return !!memory; }
  };
})(typeof window !== 'undefined' ? window : this);
