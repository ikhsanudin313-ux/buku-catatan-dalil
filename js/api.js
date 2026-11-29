/**
 * api.js — klien REST untuk backend Apps Script.
 * Semua permintaan: POST text/plain (menghindari CORS preflight GAS)
 * dengan body JSON { action, token, data }. Token di body, bukan di URL.
 */
(function (w) {
  'use strict';
  var TOKEN_KEY = 'dalil_token', EXP_KEY = 'dalil_token_exp', URL_KEY = 'dalil_gas_url';
  var TIMEOUT_MS = 45000;

  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* abaikan */ } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { /* abaikan */ } }

  function gasUrl() {
    var u = (ls(URL_KEY) || (w.APP_CONFIG && w.APP_CONFIG.GAS_URL) || '').trim();
    return /GANTI|XXXX/.test(u) || !/^https:\/\/script\.google\.com\/.+\/exec/.test(u) ? '' : u;
  }
  function setUrl(u) { u = String(u || '').trim(); if (u) lsSet(URL_KEY, u); else lsDel(URL_KEY); }
  function getToken() {
    var t = ls(TOKEN_KEY), exp = Number(ls(EXP_KEY) || 0);
    if (!t) return '';
    if (exp && exp < Date.now()) { clearToken(); return ''; }
    return t;
  }
  function setToken(t, exp) { lsSet(TOKEN_KEY, t); lsSet(EXP_KEY, String(exp || 0)); }
  function clearToken() { lsDel(TOKEN_KEY); lsDel(EXP_KEY); }

  function netErr(msg) { var e = new Error(msg); e.network = true; return e; }

  /** Panggil satu aksi. Resolve: respons penuh {success,data,message}. Reject: Error (.network / .auth / .code) */
  function call(action, data) {
    var url = gasUrl();
    if (!url) { var e0 = new Error('URL backend belum diisi. Isi di "Pengaturan server" pada layar login.'); e0.config = true; return Promise.reject(e0); }
    var ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    var timer = ctrl ? setTimeout(function () { ctrl.abort(); }, TIMEOUT_MS) : null;
    return fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, token: getToken(), data: data || {} }),
      redirect: 'follow',
      signal: ctrl ? ctrl.signal : undefined
    }).then(function (res) {
      if (timer) clearTimeout(timer);
      return res.text().then(function (txt) {
        var json;
        try { json = JSON.parse(txt); } catch (e) {
          // Halaman HTML dari Google (mis. izin/penerapan salah) — bukan respons API kita
          if (!navigator.onLine) throw netErr('Tidak ada koneksi.');
          throw new Error('Server tidak mengembalikan JSON. Periksa penerapan: "Who has access" harus Anyone, dan URL harus berakhiran /exec.');
        }
        if (!json.success) {
          var er = new Error(json.message || 'Gagal memproses.');
          er.code = json.code || ''; er.auth = json.code === 'AUTH';
          throw er;
        }
        return json;
      });
    }, function (err) {
      if (timer) clearTimeout(timer);
      throw netErr(err && err.name === 'AbortError' ? 'Server terlalu lama menjawab.' : 'Tidak dapat terhubung ke server.');
    });
  }

  /** Pemetaan nama fungsi lama → aksi REST */
  var MAP = {
    getInitialData: function () { return ['data.boot', {}]; },
    saveDalil:      function (a) { return ['dalil.save', a[0]]; },
    deleteDalil:    function (a) { return ['dalil.delete', { id: a[0] }]; },
    setFavorit:     function (a) { return ['dalil.fav', { id: a[0], val: !!a[1] }]; },
    saveKategori:   function (a) { return ['kat.save', a[0]]; },
    deleteKategori: function (a) { return ['kat.delete', { id: a[0], force: !!a[1] }]; },
    saveSetting:    function (a) { return ['set.save', { key: a[0], val: a[1] }]; },
    backupNow:      function () { return ['backup.now', {}]; },
    exportPdf:      function (a) { return ['pdf.export', { ids: a[0] }]; },
    savePilihan:    function (a) { return ['pil.save', a[0]]; },
    deletePilihan:  function (a) { return ['pil.delete', { id: a[0] }]; }
  };
  function srv(fn) {
    var args = Array.prototype.slice.call(arguments, 1);
    var m = MAP[fn];
    if (!m) return Promise.reject(new Error('Fungsi tidak dikenal: ' + fn));
    var r = m(args);
    return call(r[0], r[1]);
  }

  w.DalilAPI = { call: call, srv: srv, gasUrl: gasUrl, setUrl: setUrl, getToken: getToken, setToken: setToken, clearToken: clearToken };
})(window);
