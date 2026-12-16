// Save slots in IndexedDB (works from file://), plus JSON export/import.
(function (N) {
  'use strict';
  var DB = 'nfl-sim', STORE = 'saves';
  function open() {
    return new Promise(function (res, rej) {
      var r = indexedDB.open(DB, 1);
      r.onupgradeneeded = function () { r.result.createObjectStore(STORE, { keyPath: 'id' }); };
      r.onsuccess = function () { res(r.result); };
      r.onerror = function () { rej(r.error); };
    });
  }
  function tx(mode, fn) {
    return open().then(function (db) {
      return new Promise(function (res, rej) {
        var t = db.transaction(STORE, mode), st = t.objectStore(STORE), out;
        var req = fn(st);
        if (req) req.onsuccess = function () { out = req.result; };
        t.oncomplete = function () { res(out); db.close(); };
        t.onerror = function () { rej(t.error); db.close(); };
      });
    });
  }
  var S = N.Save = {};
  S.list = function () {
    return tx('readonly', function (st) { return st.getAll(); }).then(function (all) {
      return (all || []).map(function (r) { return { id: r.id, name: r.name, season: r.season, phase: r.phase, updated: r.updated, size: r.data.length, auto: r.auto }; })
        .sort(function (a, b) { return b.updated - a.updated; });
    });
  };
  S.write = function (id, name, auto) {
    var L = N.L;
    L.slotId = L.slotId || id;
    var rec = { id: id, name: name || L.name, season: L.season, phase: N.PHASES[L.phase] + (L.phase === 'regular' ? ' Wk ' + L.week : ''), updated: Date.now(), data: JSON.stringify(L), auto: !!auto };
    return tx('readwrite', function (st) { return st.put(rec); }).then(function () { try { localStorage.setItem('nflsim:last', id); } catch (e) { /* ignore */ } return rec; });
  };
  S.load = function (id) {
    return tx('readonly', function (st) { return st.get(id); }).then(function (rec) {
      if (!rec) throw new Error('Save not found');
      N.L = JSON.parse(rec.data);
      N.afterLoad(N.L);
      N.L.slotId = id;
      try { localStorage.setItem('nflsim:last', id); } catch (e) { /* ignore */ }
      return N.L;
    });
  };
  S.remove = function (id) { return tx('readwrite', function (st) { return st.delete(id); }); };
  S.newId = function () { return 'slot-' + Date.now().toString(36) + '-' + Math.floor(Math.random() * 1e6).toString(36); };
  S.lastId = function () { try { return localStorage.getItem('nflsim:last'); } catch (e) { return null; } };
  S.exportFile = function () {
    var L = N.L;
    var blob = new Blob([JSON.stringify(L)], { type: 'application/json' });
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = (L.name || 'league').replace(/[^a-z0-9]+/gi, '_') + '_' + L.season + '_' + L.phase + '.json';
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 2000);
  };
  S.importFile = function (file) {
    return file.text().then(function (txt) {
      var data = JSON.parse(txt);
      if (!data || !data.teams || !data.players || data.teams.length !== 32) throw new Error('That file is not a league save.');
      N.L = data;
      N.afterLoad(N.L);
      N.L.slotId = S.newId();
      return S.write(N.L.slotId, (data.name || 'Imported league') + ' (imported)');
    });
  };
})(this.NFL = this.NFL || {});
