(function () {
  'use strict';

  /* ==========================================================
   *  BUKU CATATAN DALIL — JavaScript.html (SPA, optimistic UI)
   *  Prinsip: data dimuat sekali (embedded saat doGet), semua
   *  navigasi/filter/cari berjalan lokal (0 ms), penulisan ke
   *  server berantai di latar belakang (fire & forget + rollback).
   * ========================================================== */

  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var escRe = function (s) { return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); };
  var uuid = function () {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* lanjut */ }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function (c) {
      var r = Math.random() * 16 | 0; return (c === 'x' ? r : (r & 3 | 8)).toString(16);
    });
  };
  var lsGet = function (k) { try { return localStorage.getItem(k); } catch (e) { return null; } };
  var lsSet = function (k, v) { try { localStorage.setItem(k, v); } catch (e) { /* abaikan */ } };
  var lsDel = function (k) { try { localStorage.removeItem(k); } catch (e) { /* abaikan */ } };

  var ARAB_DIAC = /[ؐ-ًؚ-ٰٟۖ-ۭـ]/g;
  function norm(s) {
    return String(s || '').toLowerCase().replace(ARAB_DIAC, '')
      .replace(/[آأإٱ]/g, 'ا').replace(/ى/g, 'ي')
      .replace(/ة/g, 'ه').replace(/\s+/g, ' ').trim();
  }

  var VIEW_TITLE = { dashboard: 'Dashboard', daftar: 'Daftar Dalil', detail: 'Detail Dalil', form: 'Dalil', kategori: 'Kategori', pengaturan: 'Pengaturan & Cadangan', dzikir: 'Dzikir' };
  var PAGE_SIZE = 40;
  var DRAFT_KEY = 'dalil_draft_v1';

  var S = {
    dalil: [], kategori: [], settings: { ukuranArab: '30', modeGelap: '0', terakhirBackup: '' }, me: {}, urls: {},
    view: 'dashboard', stack: [], detailId: null, editId: null, page: 1,
    f: { q: '', jenis: '', kat: '', tag: '', derajat: '', rentang: '', urut: 'baru', fav: false },
    pilihan: [], sub: 'list', pilId: null, grp: null, openK: {}, vers: [], pe: null,
    tags: [], jenis: "Al-Qur'an", katEdit: null, todayOffset: 0, pending: 0, failed: 0, lastFetch: Date.now()
  };

  /* ---------- Util data ---------- */
  function prep(r) {
    r.Favorit = r.Favorit === true || r.Favorit === '1' || r.Favorit === 'TRUE' || r.Favorit === 1;
    r._tags = String(r.Tag || '').split(',').map(function (t) { return t.trim().replace(/^#/, ''); }).filter(Boolean);
    r._ts = Date.parse(r.TanggalCatat) || 0;
    r._vers = parseVers(r);
    r._q = norm([r.Judul, r.Sumber, r.Perawi, r.TeksArab, r.Terjemahan, r.Ringkasan, r.Kategori, r.Tag, r.Jenis, r.DerajatHadis, r._vers.map(function (v) { return v.Arab + ' ' + v.Arti + ' ' + v.Riwayat; }).join(' ')].join(' '));
    return r;
  }
  function payload(r) {
    return { ID: r.ID, Jenis: r.Jenis, Judul: r.Judul || '', Sumber: r.Sumber, Perawi: r.Perawi || '', TeksArab: r.TeksArab, Terjemahan: r.Terjemahan,
      Ringkasan: r.Ringkasan || '', Kategori: r.Kategori || '', Tag: (r._tags || []).join(','), DerajatHadis: r.DerajatHadis || '',
      Favorit: !!r.Favorit, TanggalCatat: r.TanggalCatat, Versi: r.Versi || '' };
  }
  function ttl(r) { return r.Judul || r.Sumber || '(tanpa judul)'; }
  function isDalil(r) { return r.Jenis === "Al-Qur'an" || r.Jenis === 'Hadis'; }
  function nounOf(j) { return j === 'Doa' ? "Do'a" : (j === 'Nasehat' ? 'Nasehat' : 'Dalil'); }
  function lblIsi(r) { return r.Jenis === 'Doa' ? 'Arti' : (r.Jenis === 'Nasehat' ? 'Isi Nasehat' : 'Terjemahan'); }
  function listTitle() { if (S.f.fav && !S.f.jenis) return 'Favorit'; return S.f.jenis === 'Doa' ? "Do'a Pilihan" : (S.f.jenis === 'Nasehat' ? 'Nasehat' : 'Daftar Dalil'); }
  function byId(id) { for (var i = 0; i < S.dalil.length; i++) if (S.dalil[i].ID === id) return S.dalil[i]; return null; }
  function sortedDalil() { return sortedAll().filter(isDalil); }
  function sortedAll() { return S.dalil.slice().sort(function (a, b) { return b._ts - a._ts; }); }
  function fmtDate(ts) {
    if (!ts) return '';
    try { return new Date(ts).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }); } catch (e) { return ''; }
  }
  function rel(ts) {
    if (!ts) return '';
    var d = Math.floor((Date.now() - ts) / 86400000);
    if (d <= 0) return 'Hari ini'; if (d === 1) return 'Kemarin'; if (d < 7) return d + ' hari lalu';
    if (d < 30) return Math.floor(d / 7) + ' minggu lalu'; if (d < 365) return Math.floor(d / 30) + ' bulan lalu';
    return fmtDate(ts);
  }
  function hl(text, q) {
    var toks = String(q || '').split(/\s+/).filter(function (t) { return t && !/[؀-ۿ]/.test(t); });
    if (!toks.length) return esc(text);
    var re = new RegExp('(' + toks.map(escRe).join('|') + ')', 'gi');
    return String(text).split(re).map(function (p, i) { return i % 2 ? '<mark>' + esc(p) + '</mark>' : esc(p); }).join('');
  }
  function katCount(nama) { var n = 0; S.dalil.forEach(function (d) { if (d.Kategori === nama) n++; }); return n; }
  function allTags() {
    var m = {}; S.dalil.forEach(function (d) { d._tags.forEach(function (t) { m[t] = (m[t] || 0) + 1; }); });
    return Object.keys(m).sort(function (a, b) { return m[b] - m[a] || a.localeCompare(b); });
  }

  /* ---------- Server: klien REST + outbox (antrean tahan-offline) ---------- */
  var srv = DalilAPI.srv;
  var OUTBOX_KEY = 'dalil_outbox_v1', CACHE_KEY = 'dalil_cache_v1';
  var undoMap = {}, flushing = false, needReload = false, retryTimer = null, didWork = false;
  S.outbox = []; S.offline = false;
  try { S.outbox = JSON.parse(lsGet(OUTBOX_KEY) || '[]') || []; } catch (e) { S.outbox = []; }
  function persistOutbox() { lsSet(OUTBOX_KEY, JSON.stringify(S.outbox)); }
  /** call = ['namaFungsi', arg1, arg2...] — disimpan permanen agar tetap terkirim walau aplikasi ditutup/offline */
  function enqueue(label, call, undo) {
    var op = { id: uuid(), label: label, fn: call[0], args: call.slice(1) };
    S.outbox.push(op); persistOutbox();
    if (undo) undoMap[op.id] = undo;
    syncChip(); saveCache(); flush();
  }
  function flush() {
    if (flushing || !S.outbox.length || !DalilAPI.getToken()) return;
    flushing = true; S.offline = false; syncChip();
    (function next() {
      if (!S.outbox.length) {
        flushing = false; S.failed = 0; syncChip();
        if (didWork || needReload) { didWork = false; needReload = false; loadData(true); }
        return;
      }
      var op = S.outbox[0];
      srv.apply(null, [op.fn].concat(op.args)).then(function () {
        S.outbox.shift(); persistOutbox(); delete undoMap[op.id]; didWork = true; syncChip(); next();
      }).catch(function (err) {
        if (err.network) { flushing = false; S.offline = true; syncChip(); scheduleRetry(); return; }
        if (err.auth) { flushing = false; authLost(); return; }
        S.outbox.shift(); persistOutbox(); S.failed++;
        var u = undoMap[op.id]; delete undoMap[op.id];
        if (u) { try { u(); } catch (e) { /* abaikan */ } } else needReload = true;
        var hint = '';
        if (op.fn === 'saveDalil' && op.args[0] && (op.args[0].Jenis === 'Doa' || op.args[0].Jenis === 'Nasehat') && (/Jenis|Sumber wajib|Teks Arab wajib|Terjemahan wajib/.test(err.message) || (/Judul wajib/.test(err.message) && op.args[0].Judul))) hint = ' — Backend belum diperbarui: tempel Kode.gs terbaru lalu Deploy → New version.';
        toast('error', op.label + ' gagal: ' + err.message + hint + ' (perubahan dibatalkan)');
        syncChip(); next();
      });
    })();
  }
  function scheduleRetry() { clearTimeout(retryTimer); retryTimer = setTimeout(flush, 15000); }
  function syncChip() {
    var c = $('#syncChip'); if (!c) return;
    var n = S.outbox.length;
    c.className = 'chip-sync' + (S.offline ? ' err' : (n ? ' busy' : (S.failed ? ' err' : '')));
    c.innerHTML = S.offline ? '<i class="bi bi-wifi-off"></i><span>Offline' + (n ? ' • ' + n + ' menunggu' : '') + '</span>'
      : n ? '<span class="spin"></span><span>Menyimpan...</span>'
      : S.failed ? '<i class="bi bi-exclamation-triangle"></i><span>Ada yang gagal</span>'
      : '<i class="bi bi-cloud-check"></i><span>Tersinkron</span>';
  }
  /* Cache lokal: aplikasi terbuka instan (stale-while-revalidate) & bisa dibaca offline */
  var cacheTimer;
  function stripPrivate(r) { var o = {}; Object.keys(r).forEach(function (k) { if (k.charAt(0) !== '_') o[k] = r[k]; }); return o; }
  function saveCache() {
    clearTimeout(cacheTimer);
    cacheTimer = setTimeout(function () {
      lsSet(CACHE_KEY, JSON.stringify({ dalil: S.dalil.map(stripPrivate), kategori: S.kategori, pilihan: S.pilihan, settings: S.settings, me: S.me, folderUrl: S.urls.folder, sheetUrl: S.urls.sheet }));
    }, 400);
  }

  /* ---------- Toast & modal ---------- */
  function toast(type, msg, link) {
    var ico = { success: 'bi-check-circle', error: 'bi-x-circle', info: 'bi-info-circle', warn: 'bi-exclamation-triangle' }[type] || 'bi-info-circle';
    var el = document.createElement('div');
    el.className = 'toast ' + type;
    el.innerHTML = '<i class="bi ' + ico + '"></i><div style="flex:1">' + esc(msg) + (link ? ' <a href="' + esc(link.url) + '" target="_blank" rel="noopener">' + esc(link.label) + '</a>' : '') + '</div>';
    $('#toasts').appendChild(el);
    setTimeout(function () { el.style.opacity = '0'; el.style.transition = 'opacity .25s'; setTimeout(function () { el.remove(); }, 260); }, type === 'error' ? 6500 : 3200);
  }
  function modal(html) {
    $('#modalBox').innerHTML = html; $('#modalBg').classList.add('open');
    var b = $('#modalBox button'); if (b) b.focus();
  }
  function closeModal() { $('#modalBg').classList.remove('open'); var b = $('#modalBox'); b.oninput = null; b.style.maxHeight = ''; b.style.overflowY = ''; }
  function confirmBox(title, msg, okLabel, danger) {
    return new Promise(function (resolve) {
      modal('<h3 class="h-md">' + esc(title) + '</h3><p class="muted" style="margin:6px 0 16px">' + esc(msg) + '</p>' +
        '<div class="row" style="justify-content:flex-end"><button class="btn btn-ghost" data-m="0">Batal</button><button class="btn ' + (danger ? 'btn-danger' : 'btn-primary') + '" data-m="1">' + esc(okLabel) + '</button></div>');
      $('#modalBox').onclick = function (e) {
        var b = e.target.closest('[data-m]'); if (!b) return;
        $('#modalBox').onclick = null; closeModal(); resolve(b.getAttribute('data-m') === '1');
      };
    });
  }

  /* ---------- Tema & ukuran Arab ---------- */
  function applyTheme(dark) {
    document.documentElement.setAttribute('data-theme', dark ? 'dark' : 'light');
    lsSet('dalil_theme', dark ? 'dark' : 'light');
    var i = $('#themeIco'); if (i) i.className = 'bi ' + (dark ? 'bi-sun' : 'bi-moon');
    var c = $('#setDark'); if (c) c.checked = dark;
  }
  function applyArab(n) {
    document.documentElement.style.setProperty('--arab-base', n + 'px');
    var v = $('#setArabVal'); if (v) v.textContent = n;
    var s = $('#setArab'); if (s && Number(s.value) !== n) s.value = n;
  }
  var saveSetTimer = {};
  function saveSetting(key, val) {
    S.settings[key] = String(val);
    clearTimeout(saveSetTimer[key]);
    saveSetTimer[key] = setTimeout(function () {
      enqueue('Menyimpan pengaturan', ['saveSetting', key, String(val)]);
    }, 500);
  }

  /* ==========================================================
   *  NAVIGASI SPA (tanpa reload, tanpa ?page=)
   * ========================================================== */
  function go(view, opt) {
    opt = opt || {};
    if (opt.reset) S.stack = [];
    if (opt.push) S.stack.push({ view: S.view, detailId: S.detailId, editId: S.editId, pilId: S.pilId, grp: S.grp });
    S.view = view;
    if (opt.detailId !== undefined) S.detailId = opt.detailId;
    $$('.view').forEach(function (v) { v.classList.toggle('active', v.id === 'v-' + view); });
    var navView = view === 'detail' ? 'daftar' : (view === 'form' ? (S.editId ? 'daftar' : 'add') : view);
    if (view === 'daftar' && S.f.fav && !S.f.jenis) navView = 'favorit';
    else if (navView === 'daftar') {
      var cj = S.f.jenis, rr = view === 'detail' ? byId(S.detailId) : (view === 'form' && S.editId ? byId(S.editId) : null);
      if (rr) cj = rr.Jenis;
      navView = cj === 'Doa' ? 'doa' : (cj === 'Nasehat' ? 'nasehat' : 'daftar');
    }
    if (view !== 'form') stopMic();
    $$('.nav-item,.bn-item').forEach(function (b) {
      var on = b.getAttribute('data-view') === navView || (navView === 'add' && b.getAttribute('data-act') === 'add' && b.classList.contains('nav-item'));
      b.classList.toggle('active', on);
    });
    var t = VIEW_TITLE[view] || '';
    if (view === 'daftar') { t = listTitle(); $('#listTitle').textContent = t; $('#lblAddList').textContent = 'Tambah ' + nounOf(S.f.jenis); }
    if (view === 'form') t = (S.editId ? 'Ubah ' : 'Tambah ') + nounOf(S.jenis);
    $('#crumbNow').textContent = t; $('#topTitle').textContent = t;
    $('#fabAdd').style.display = (view === 'dashboard' || view === 'daftar') ? '' : 'none';
    document.body.classList.toggle('hide-top', view === 'detail' || view === 'dzikir');
    renderView(view);
    window.scrollTo(0, 0);
  }
  function goBack() {
    var p = S.stack.pop();
    if (!p) { go(S.view === 'form' && S.editId ? 'detail' : 'daftar'); return; }
    S.editId = p.editId; S.pilId = p.pilId || null; S.grp = p.grp || null;
    go(p.view, { detailId: p.detailId });
  }
  function renderView(v) {
    if (v === 'dashboard') renderDashboard();
    else if (v === 'daftar') renderList();
    else if (v === 'detail') renderDetail();
    else if (v === 'kategori') renderKategori();
    else if (v === 'pengaturan') renderSettings();
    else if (v === 'dzikir') renderDz();
  }
  function refreshAll() {
    fillKatFilter(); fillTagFilter(); renderView(S.view);
    if (S.view === 'form') fillKatSelect($('#fKategori2').value);
  }

  /* ==========================================================
   *  DASHBOARD
   * ========================================================== */
  function renderDashboard() {
    var d = S.dalil.filter(isDalil), nD = S.dalil.filter(function (x) { return x.Jenis === 'Doa'; }).length, nN = S.dalil.filter(function (x) { return x.Jenis === 'Nasehat'; }).length, q = d.filter(function (x) { return x.Jenis === "Al-Qur'an"; }).length, h = d.length - q;
    var fav = d.filter(function (x) { return x.Favorit; });
    var bulan = d.filter(function (x) { return Date.now() - x._ts < 30 * 86400000; }).length;
    $('#dashStats').innerHTML =
      stat('Total Dalil Tersimpan', d.length, 'bi-book', '', '+' + bulan + ' dalam 30 hari • ' + q + " Qur'an • " + h + ' Hadis' + (nD || nN ? ' • ' + nD + " Do'a • " + nN + ' Nasehat' : '')) +
      stat('Dalil Favorit', fav.length, 'bi-star', 'gold', d.length ? Math.round(fav.length / d.length * 100) + '% dari koleksi' : 'Belum ada') +
      stat('Kategori Tematik', S.kategori.length, 'bi-folder', 'blue', S.kategori.slice(0, 3).map(function (k) { return k.NamaKategori; }).join(', ') || 'Belum ada');

    var cur = d.length ? sortedDalil()[(dayOfYear() + S.todayOffset) % d.length] : null;
    $('#dashToday').innerHTML = cur ? todayCard(cur) : '<div class="card empty"><div class="ico"><i class="bi bi-journal-plus"></i></div><h2 class="h-md">Belum ada dalil</h2><p class="muted">Mulai catat dalil pertama Anda.</p><button class="btn btn-primary" data-act="add"><i class="bi bi-plus-lg"></i> Tambah Dalil</button></div>';

    var rec = sortedDalil().slice(0, 5);
    $('#dashRecent').innerHTML = rec.length ? rec.map(miniRow).join('') : '<div class="muted" style="padding:12px 0">Belum ada dalil.</div>';
    $('#dashFav').innerHTML = fav.length ? fav.slice(0, 5).map(miniRow).join('') : '<div class="muted" style="padding:12px 0">Tandai bintang pada dalil untuk menjadikannya favorit.</div>';

    var ins = $('#dashInsight');
    if (d.length >= 3) {
      var m = {}; d.forEach(function (x) { if (x.Kategori) m[x.Kategori] = (m[x.Kategori] || 0) + 1; });
      var top = Object.keys(m).sort(function (a, b) { return m[b] - m[a]; })[0];
      var tg = allTags()[0];
      ins.hidden = false;
      ins.innerHTML = '<span class="lbl"><i class="bi bi-lightbulb"></i> Wawasan koleksi</span>' +
        (top ? 'Kategori terbanyak: <b>' + esc(top) + '</b> (' + m[top] + ' dalil). ' : '') + (tg ? 'Topik paling sering: <b>#' + esc(tg) + '</b>.' : '');
    } else ins.hidden = true;
  }
  function dayOfYear() { var n = new Date(); return Math.floor((n - new Date(n.getFullYear(), 0, 0)) / 86400000); }
  function stat(label, num, ico, cls, foot) {
    return '<div class="card stat"><div><div class="muted cap">' + esc(label) + '</div><div class="num">' + num + '</div><div class="cap muted">' + esc(foot) + '</div></div><div class="ico ' + cls + '"><i class="bi ' + ico + '"></i></div></div>';
  }
  function miniRow(r) {
    return '<button class="mini" data-act="open" data-id="' + esc(r.ID) + '">' + jenisBadge(r) +
      '<span class="t"><b>' + esc(ttl(r)) + '</b><span>' + esc(r.Judul && r.Sumber ? r.Sumber : (r.Terjemahan || r.TeksArab)) + '</span></span>' + derajatBadge(r) +
      (r.Favorit ? '<i class="bi bi-star-fill" style="color:var(--gold)"></i>' : '') + '</button>';
  }
  function todayCard(r) {
    return '<div class="card today stack" style="gap:12px"><div class="dc-head"><span class="badge b-neutral"><i class="bi bi-lightbulb"></i> Dalil Hari Ini</span><button class="dc-src" data-act="open" data-id="' + esc(r.ID) + '">' + esc(ttl(r)) + '</button><span class="spacer"></span>' +
      '<button class="icon-btn" data-act="today" aria-label="Ganti dalil"><i class="bi bi-arrow-repeat"></i></button>' + starBtn(r) +
      '<button class="icon-btn" data-act="copy" data-id="' + esc(r.ID) + '" aria-label="Salin"><i class="bi bi-clipboard"></i></button></div>' +
      '<div class="arab-block big" dir="rtl" lang="ar">' + esc(r.TeksArab) + '</div>' +
      '<div class="dc-tr" style="font-style:italic">' + esc(r.Terjemahan) + '</div>' +
      (r.Ringkasan ? '<div class="note"><span class="lbl">Catatan tadabbur pribadi</span>' + esc(r.Ringkasan) + '</div>' : '') +
      (r._tags.length ? '<div class="dc-meta">' + r._tags.map(function (t) { return '<span class="pill tag">#' + esc(t) + '</span>'; }).join('') + '</div>' : '') + '</div>';
  }
  function jenisBadge(r) {
    if (r.Jenis === 'Doa') return '<span class="badge b-neutral"><i class="bi bi-hearts"></i> Do\'a</span>';
    if (r.Jenis === 'Nasehat') return '<span class="badge b-neutral"><i class="bi bi-chat-quote"></i> Nasehat</span>';
    return r.Jenis === 'Hadis' ? '<span class="badge b-hadis"><i class="bi bi-journal-text"></i> Hadis</span>' : '<span class="badge b-quran"><i class="bi bi-book"></i> Al-Qur\'an</span>';
  }
  function derajatBadge(r) {
    if (r.Jenis !== 'Hadis' || !r.DerajatHadis) return '';
    var c = { Sahih: 'sahih', Hasan: 'hasan', Dhaif: 'dhaif' }[r.DerajatHadis] || 'neutral';
    return '<span class="badge b-' + c + '">' + esc(r.DerajatHadis) + '</span>';
  }
  function starBtn(r) {
    return '<button class="star-btn' + (r.Favorit ? ' on' : '') + '" data-act="fav" data-id="' + esc(r.ID) + '" aria-pressed="' + !!r.Favorit + '" aria-label="Favorit"><i class="bi ' + (r.Favorit ? 'bi-star-fill' : 'bi-star') + '"></i></button>';
  }

  /* ==========================================================
   *  DAFTAR DALIL — cari & filter lokal (instan)
   * ========================================================== */
  function fillKatFilter() {
    var cur = S.f.kat;
    $('#fKat').innerHTML = '<option value="">Kategori: Semua</option>' + S.kategori.map(function (k) { return '<option value="' + esc(k.NamaKategori) + '">' + esc(k.NamaKategori) + '</option>'; }).join('');
    $('#fKat').value = cur;
  }
  function fillTagFilter() {
    var cur = S.f.tag;
    $('#fTag').innerHTML = '<option value="">Tag: Semua</option>' + allTags().map(function (t) { return '<option value="' + esc(t) + '">#' + esc(t) + '</option>'; }).join('');
    $('#fTag').value = cur;
  }
  function filtered() {
    var f = S.f, toks = norm(f.q).split(' ').filter(Boolean), now = Date.now();
    var out = S.dalil.filter(function (r) {
      if (f.jenis) { if (r.Jenis !== f.jenis) return false; } else if (!toks.length && !f.fav && !isDalil(r)) return false;
      if (f.kat && r.Kategori !== f.kat) return false;
      if (f.tag && r._tags.indexOf(f.tag) === -1) return false;
      if (f.derajat && r.DerajatHadis !== f.derajat) return false;
      if (f.fav && !r.Favorit) return false;
      if (f.rentang && now - r._ts > Number(f.rentang) * 86400000) return false;
      for (var i = 0; i < toks.length; i++) if (r._q.indexOf(toks[i]) === -1) return false;
      return true;
    });
    out.sort(function (a, b) {
      if (f.urut === 'lama') return a._ts - b._ts;
      if (f.urut === 'az') return ttl(a).localeCompare(ttl(b), 'id', { numeric: true });
      if (f.urut === 'fav') return (b.Favorit - a.Favorit) || (b._ts - a._ts);
      return b._ts - a._ts;
    });
    return out;
  }
  function renderList() {
    var f = S.f;
    var showSub = f.jenis === 'Doa', pilMode = showSub && S.sub === 'pil';
    $('#subTabs').hidden = !showSub; $('#pilPanel').hidden = !pilMode; $('#listPanel').hidden = pilMode;
    $$('#subTabs button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-t') === (pilMode ? 'pil' : 'list')); });
    if (pilMode) { renderPilList(); return; }
    var res = filtered(), noun = nounOf(f.jenis).toLowerCase(), total = S.dalil.filter(function (r) { return f.jenis ? r.Jenis === f.jenis : isDalil(r); }).length;
    var units = makeUnits(res);
    var pages = Math.max(1, Math.ceil(units.length / PAGE_SIZE));
    if (S.page > pages) S.page = pages;
    var slice = units.slice((S.page - 1) * PAGE_SIZE, S.page * PAGE_SIZE);
    $('#fQClear').hidden = !f.q;
    $('#fFav').classList.toggle('on', f.fav);
    $('#fFav i').className = 'bi ' + (f.fav ? 'bi-star-fill' : 'bi-star');
    $('#resInfo').textContent = res.length ? (units.length !== res.length ? units.length + ' judul • ' + res.length + ' ' + noun : 'Menampilkan ' + slice.length + ' dari ' + res.length + ' ' + noun + (res.length !== total ? ' (total ' + total + ')' : '')) : '';
    var chips = [];
    if (f.jenis) chips.push(['jenis', 'Jenis: ' + f.jenis]); if (f.kat) chips.push(['kat', 'Kategori: ' + f.kat]);
    if (f.tag) chips.push(['tag', '#' + f.tag]); if (f.derajat) chips.push(['derajat', 'Derajat: ' + f.derajat]);
    if (f.rentang) chips.push(['rentang', f.rentang + ' hari terakhir']); if (f.fav) chips.push(['fav', 'Favorit saja']);
    $('#fChips').innerHTML = chips.length ? chips.map(function (c) { return '<span class="fchip">' + esc(c[1]) + '<button data-act="clearF" data-k="' + c[0] + '" aria-label="Hapus filter"><i class="bi bi-x"></i></button></span>'; }).join('') + '<button class="link-btn" data-act="resetF">Reset semua</button>' : '';
    if (!res.length) {
      $('#listCards').innerHTML = '<div class="card empty"><div class="ico"><i class="bi bi-search"></i></div><h2 class="h-md">' + (total ? 'Tidak ada ' + noun + ' yang cocok' : 'Belum ada ' + noun) + '</h2><p class="muted">' + (total ? 'Periksa kata kunci atau longgarkan filter.' : 'Mulai mencatat ' + noun + ' pertama Anda.') + '</p>' +
        (total ? '<button class="btn btn-ghost" data-act="resetF">Reset filter</button>' : '<button class="btn btn-primary" data-act="add"><i class="bi bi-plus-lg"></i> Tambah</button>') + '</div>';
      $('#pager').innerHTML = ''; return;
    }
    $('#listCards').innerHTML = rowsHtml(slice, f.q, (S.page - 1) * PAGE_SIZE);
    var p = '<button class="pg" data-act="page" data-p="' + (S.page - 1) + '"' + (S.page <= 1 ? ' disabled' : '') + ' aria-label="Sebelumnya"><i class="bi bi-chevron-left"></i></button>';
    pageNums(S.page, pages).forEach(function (n) { p += n === '…' ? '<span class="muted">…</span>' : '<button class="pg' + (n === S.page ? ' on' : '') + '" data-act="page" data-p="' + n + '">' + n + '</button>'; });
    p += '<button class="pg" data-act="page" data-p="' + (S.page + 1) + '"' + (S.page >= pages ? ' disabled' : '') + ' aria-label="Berikutnya"><i class="bi bi-chevron-right"></i></button>';
    $('#pager').innerHTML = pages > 1 ? p : '';
  }
  function drow(r, no, q) {
    var showPrev = lsGet('dalil_prev') !== '0', v = versOf(r)[0], sub = r.Judul && r.Sumber ? r.Sumber : '';
    var prev = showPrev ? (v.Arab ? '<div class="dprev" dir="rtl" lang="ar">' + esc(v.Arab) + '</div>' : (v.Arti ? '<div class="dprev ltr">' + esc(v.Arti) + '</div>' : '')) : '';
    return '<div class="drow" data-act="open" data-id="' + esc(r.ID) + '"><span class="no">' + no + '</span><div class="dbody"><div class="dtitle">' + hl(ttl(r), q) + '</div>' +
      (sub ? '<div class="dsub">' + esc(sub) + '</div>' : '') + prev + '</div><div class="dside">' + (r.Favorit ? '<i class="bi bi-star-fill fav"></i>' : '') +
      '<button class="icon-btn kebab" data-act="menu" data-id="' + esc(r.ID) + '" aria-label="Menu"><i class="bi bi-three-dots-vertical"></i></button></div></div>';
  }
  function groupKey(r) { return norm(r.Judul) + '||' + (r.Kategori || ''); }
  function recsOfGroup(key) {
    return S.dalil.filter(function (r) { return isDalil(r) && r.Judul && groupKey(r) === key; }).sort(function (a, b) { return a._ts - b._ts; });
  }
  function makeUnits(res) {
    var out = [], map = {};
    res.forEach(function (r) {
      var k = isDalil(r) && r.Judul ? groupKey(r) : r.ID;
      if (map[k]) map[k].recs.push(r); else { map[k] = { key: k, recs: [r], r: r }; out.push(map[k]); }
    });
    return out;
  }
  function grow(u, no, q) {
    var first = u.recs.slice().sort(function (a, b) { return a._ts - b._ts; })[0], v = versOf(first)[0], showPrev = lsGet('dalil_prev') !== '0';
    var prev = showPrev && v.Arab ? '<div class="dprev" dir="rtl" lang="ar">' + esc(v.Arab) + '</div>' : '';
    var fav = u.recs.some(function (x) { return x.Favorit; });
    return '<div class="drow" data-act="grp" data-k="' + esc(u.key) + '"><span class="no">' + no + '</span><div class="dbody"><div class="dtitle">' + hl(u.r.Judul, q) + '</div>' +
      '<div class="dsub">' + u.recs.length + ' dalil</div>' + prev + '</div><div class="dside">' + (fav ? '<i class="bi bi-star-fill fav"></i>' : '') +
      '<i class="bi bi-chevron-right" style="color:var(--muted);padding:0 10px"></i></div></div>';
  }
  function urow(u, no, q) { return u.recs.length > 1 ? grow(u, no, q) : drow(u.r, no, q); }
  function rowsHtml(slice, q, off) {
    var f = S.f, pref = lsGet('dalil_grp'), dalilList = f.jenis !== 'Doa' && f.jenis !== 'Nasehat';
    var grouped = !f.fav && (pref === '1' || (pref !== '0' && dalilList));
    if (!grouped) return '<div class="dgroup">' + slice.map(function (u, i) { return urow(u, off + i + 1, q); }).join('') + '</div>';
    var order = [], map = {};
    slice.forEach(function (u, i) { var k = u.r.Kategori || 'Tanpa kategori'; if (!map[k]) { map[k] = []; order.push(k); } map[k].push(urow(u, off + i + 1, q)); });
    order.sort(function (a, b) { return (a === 'Tanpa kategori') - (b === 'Tanpa kategori'); });
    var openAll = !!(f.q || f.kat || f.tag || f.derajat || f.rentang) || order.length === 1;
    return order.map(function (k) {
      var op = openAll || S.openK[k];
      return '<button class="ghead gtog" data-act="gtog" data-k="' + esc(k) + '" aria-expanded="' + !!op + '"><i class="bi bi-chevron-' + (op ? 'down' : 'right') + '"></i><span>' + esc(k) + '</span><span class="gcount">' + map[k].length + ' judul</span></button>' +
        (op ? '<div class="dgroup">' + map[k].join('') + '</div>' : '');
    }).join('');
  }
  function renderGroup() {
    var recs = recsOfGroup(S.grp), box = $('#detailBody');
    if (!recs.length) { box.innerHTML = '<div class="card empty"><h2 class="h-md">Judul tidak ditemukan</h2><button class="btn btn-ghost" data-act="back">Kembali</button></div>'; return; }
    var f = recs[0];
    box.innerHTML = '<div class="dbar"><button class="icon-btn" data-act="back" aria-label="Kembali"><i class="bi bi-arrow-left"></i></button><span class="dpos">' + esc(f.Kategori || 'Tanpa kategori') + '</span></div>' +
      '<h1 class="dtitle-big">' + esc(f.Judul) + '</h1><div class="dmeta"><span>' + recs.length + ' dalil</span></div>' +
      recs.map(function (r, i) {
        var v = versOf(r)[0];
        return '<section class="dver"><div class="dver-head"><span class="chip-n">No. ' + (i + 1) + '</span><button class="link-btn" style="margin-left:8px" data-act="open" data-id="' + esc(r.ID) + '">' + esc(r.Sumber || ttl(r)) + '</button>' + derajatBadge(r) + '<span class="spacer"></span>' + starBtn(r) +
          '<button class="icon-btn" data-act="menu" data-id="' + esc(r.ID) + '" aria-label="Menu"><i class="bi bi-three-dots-vertical"></i></button></div>' +
          (v.Arab ? '<div class="arab" dir="rtl" lang="ar">' + esc(v.Arab) + '</div>' : '') +
          (v.Arti ? '<div class="arti" style="font-style:italic">' + esc(v.Arti) + '</div>' : '') +
          (r.Ringkasan ? '<div class="note" style="margin-top:10px"><span class="lbl">Catatan pribadi</span>' + esc(r.Ringkasan) + '</div>' : '') + '</section>';
      }).join('') +
      '<button class="btn btn-primary" style="margin:14px 0" data-act="grpAdd"><i class="bi bi-plus-lg"></i> Tambah dalil ke judul ini</button>';
  }
  function refreshJudulList() {
    var dl = $('#judulList');
    if (!dl) { dl = document.createElement('datalist'); dl.id = 'judulList'; document.body.appendChild(dl); $('#fJudul').setAttribute('list', 'judulList'); }
    var kat = $('#fKategori2').value, seen = {}, out = [];
    S.dalil.forEach(function (r) { if (isDalil(r) && r.Judul && (!kat || r.Kategori === kat) && !seen[r.Judul]) { seen[r.Judul] = 1; out.push(r.Judul); } });
    dl.innerHTML = out.map(function (j) { return '<option value="' + esc(j) + '">'; }).join('');
  }
  function pageNums(cur, total) {
    if (total <= 7) { var a = []; for (var i = 1; i <= total; i++) a.push(i); return a; }
    var s = [1]; if (cur > 3) s.push('…');
    for (var j = Math.max(2, cur - 1); j <= Math.min(total - 1, cur + 1); j++) s.push(j);
    if (cur < total - 2) s.push('…'); s.push(total); return s;
  }
  function card(r, q, no) {
    return '<article class="card dalil-card hover"><div class="dc-head"><span class="no-badge">' + no + '</span>' + jenisBadge(r) + derajatBadge(r) +
      '<button class="dc-src" data-act="open" data-id="' + esc(r.ID) + '">' + esc(ttl(r)) + '</button><span class="spacer"></span>' + starBtn(r) + '</div>' +
      (r.Judul && r.Sumber ? '<div class="cap muted" style="margin:-4px 0 6px">' + esc(r.Sumber) + '</div>' : '') + (r.TeksArab ? '<div class="arab-block" dir="rtl" lang="ar">' + esc(r.TeksArab) + '</div>' : '') +
      (r.Terjemahan ? '<div class="lbl-up">' + lblIsi(r) + '</div><div class="dc-tr">' + hl(r.Terjemahan, q) + '</div>' : '') +
      (r.Ringkasan ? '<div class="note"><span class="lbl">Catatan pribadi</span>' + hl(r.Ringkasan.length > 220 ? r.Ringkasan.slice(0, 220) + '…' : r.Ringkasan, q) + '</div>' : '') +
      '<div class="dc-meta">' + (r.Kategori ? '<span class="pill cat">' + esc(r.Kategori) + '</span>' : '') +
      r._tags.map(function (t) { return '<span class="pill tag">#' + esc(t) + '</span>'; }).join('') + '<span class="cap muted">Ditambahkan ' + esc(rel(r._ts).toLowerCase()) + '</span></div>' +
      '<div class="dc-actions"><button class="btn btn-ghost" data-act="copy" data-id="' + esc(r.ID) + '"><i class="bi bi-clipboard"></i> Salin</button>' +
      '<button class="btn btn-ghost" data-act="edit" data-id="' + esc(r.ID) + '"><i class="bi bi-pencil"></i> Ubah</button>' +
      '<button class="btn btn-soft" data-act="open" data-id="' + esc(r.ID) + '"><i class="bi bi-box-arrow-up-right"></i> Rincian</button>' +
      '<button class="btn btn-ghost link-danger" data-act="del" data-id="' + esc(r.ID) + '"><i class="bi bi-trash"></i> Hapus</button></div></article>';
  }
  function syncOmni() { $('#omniInput').value = S.f.q; $('#fQ').value = S.f.q; }
  var qTimer;
  function setQuery(v, fromOmni) {
    S.f.q = v; S.page = 1; syncOmni();
    if (fromOmni && S.view !== 'daftar') go('daftar', { reset: true });
    clearTimeout(qTimer); qTimer = setTimeout(renderList, 90);
  }

  /* ==========================================================
   *  DETAIL
   * ========================================================== */
  function renderDetail() {
    if (S.pilId) { renderPilDetail(); return; }
    if (S.grp) { renderGroup(); return; }
    var r = byId(S.detailId), box = $('#detailBody');
    if (!r) { box.innerHTML = '<div class="card empty"><div class="ico"><i class="bi bi-journal-x"></i></div><h2 class="h-md">Catatan tidak ditemukan</h2><button class="btn btn-ghost" data-act="nav" data-view="daftar">Kembali ke daftar</button></div>'; return; }
    var all = sortedAll().filter(function (x) { return isDalil(x) === isDalil(r) && (isDalil(r) || x.Jenis === r.Jenis); });
    var i = all.findIndex(function (x) { return x.ID === r.ID; });
    var prev = all[i + 1], next = all[i - 1], vs = versOf(r);
    var metaBits = [];
    if (r.Judul && r.Sumber) metaBits.push('<span>' + esc(r.Sumber) + (r.Perawi ? ' • ' + esc(r.Perawi) : '') + '</span>');
    else if (r.Perawi) metaBits.push('<span>' + esc(r.Perawi) + '</span>');
    if (r.Kategori) metaBits.push('<span class="pill cat">' + esc(r.Kategori) + '</span>');
    box.innerHTML =
      '<div class="dbar"><button class="icon-btn" data-act="back" aria-label="Kembali"><i class="bi bi-arrow-left"></i></button><span class="dpos">' + (i + 1) + ' / ' + all.length + '</span><span class="spacer"></span>' + starBtn(r) +
      '<button class="icon-btn" data-act="menu" data-id="' + esc(r.ID) + '" aria-label="Menu"><i class="bi bi-three-dots-vertical"></i></button></div>' +
      '<div class="row" style="justify-content:center;margin-top:6px">' + jenisBadge(r) + derajatBadge(r) + '</div>' +
      '<h1 class="dtitle-big">' + esc(ttl(r)) + '</h1>' +
      (metaBits.length ? '<div class="dmeta">' + metaBits.join('') + '</div>' : '') +
      vs.map(function (v, n) {
        return '<section class="dver"><div class="dver-head"><span class="chip-n">No. ' + (n + 1) + '</span></div>' +
          (v.Arab ? '<div class="arab" dir="rtl" lang="ar">' + esc(v.Arab) + '</div>' : '') +
          (v.Riwayat ? '<div class="riw" dir="auto">' + esc(v.Riwayat) + '</div>' : '') +
          (v.Arti ? '<div class="arti"' + (isDalil(r) ? ' style="font-style:italic"' : '') + '>' + esc(v.Arti) + '</div>' : '') +
          (v.Keutamaan ? '<div class="keut"><b>Keutamaan:</b> ' + esc(v.Keutamaan) + '</div>' : '') + '</section>';
      }).join('') +
      (r.Ringkasan ? '<div class="note" style="margin-top:12px"><span class="lbl">Catatan pribadi</span>' + esc(r.Ringkasan) + '</div>' : '') +
      (r._tags.length ? '<div class="dc-meta" style="margin-top:12px">' + r._tags.map(function (t) { return '<span class="pill tag">#' + esc(t) + '</span>'; }).join('') + '</div>' : '') +
      '<div class="cap muted" style="margin-top:10px"><i class="bi bi-clock"></i> Dicatat ' + esc(fmtDate(r._ts)) + '</div>' +
      '<div class="pager-nav" style="margin-top:16px"><button class="pn" data-act="open" data-id="' + (prev ? esc(prev.ID) : '') + '"' + (prev ? '' : ' disabled') + '><small><i class="bi bi-arrow-left"></i> Sebelumnya</small><b>' + (prev ? esc(ttl(prev)) : '—') + '</b></button>' +
      '<button class="pn next" data-act="open" data-id="' + (next ? esc(next.ID) : '') + '"' + (next ? '' : ' disabled') + '><small>Selanjutnya <i class="bi bi-arrow-right"></i></small><b>' + (next ? esc(ttl(next)) : '—') + '</b></button></div>' +
      '<button class="dz-fab" data-act="dzikir0"><i class="bi bi-hand-index-thumb"></i> Dzikir</button>';
  }

  /* ==========================================================
   *  FORM TAMBAH / UBAH (+ draf otomatis, validasi, duplikat)
   * ========================================================== */
  function fillKatSelect(sel) {
    $('#fKategori2').innerHTML = '<option value="">(Tanpa kategori)</option>' + S.kategori.map(function (k) { return '<option value="' + esc(k.NamaKategori) + '">' + esc(k.NamaKategori) + '</option>'; }).join('');
    $('#fKategori2').value = sel || '';
  }
  function setJenis(j) {
    S.jenis = j;
    var dalil = j === "Al-Qur'an" || j === 'Hadis';
    $$('#dalilForm .seg button').forEach(function (b) { b.classList.toggle('on', b.getAttribute('data-jenis') === j); });
    $('#hadisFields').hidden = j !== 'Hadis';
    $('#secArab').hidden = j === 'Nasehat'; $('#secVers').hidden = j === 'Nasehat';
    $('#reqArab').hidden = !dalil; $('#reqTerj').hidden = j === 'Doa';
    $('#reqSumber').hidden = !dalil; $('#reqJudul').hidden = dalil;
    $('#lblSumber').textContent = dalil ? 'Sumber' : (j === 'Nasehat' ? 'Pemberi nasehat / sumber (opsional)' : 'Sumber (opsional)');
    $('#fSumber').placeholder = dalil ? 'QS. Al-Baqarah: 153  /  HR. Bukhari no. 1' : (j === 'Nasehat' ? 'Contoh: Ustadz ..., kajian Jumat' : 'Contoh: QS. Yunus: 87');
    $('#helpSumber').hidden = !dalil;
    $('#lblSave').textContent = 'Simpan ' + nounOf(j);
    $('#lblTerj').textContent = j === 'Nasehat' ? 'Isi Nasehat' : (j === 'Doa' ? 'Arti / Terjemahan' : 'Terjemahan');
    $('#helpJudul').textContent = dalil ? 'Opsional. Judul yang sama (dalam kategori yang sama) otomatis mengumpulkan beberapa dalil, mis. "Ngaji".' : 'Wajib. Contoh: ' + (j === 'Doa' ? "Do'a mohon ampunan" : 'Menjaga lisan');
    if (!S.editId && S.view === 'form') $('#formTitle').textContent = 'Tambah ' + nounOf(j) + ' Baru';
  }
  function renderTags() {
    $$('#tagBox .tchip').forEach(function (n) { n.remove(); });
    var inp = $('#fTagInp');
    S.tags.forEach(function (t, i) {
      var c = document.createElement('span'); c.className = 'tchip';
      c.innerHTML = '#' + esc(t) + '<button type="button" data-i="' + i + '" aria-label="Hapus tag">&times;</button>';
      $('#tagBox').insertBefore(c, inp);
    });
  }
  function addTag(v) {
    v = String(v || '').trim().replace(/^#+/, '').replace(/,/g, ' ').trim();
    if (v && S.tags.indexOf(v) === -1 && S.tags.length < 15) { S.tags.push(v); renderTags(); }
    $('#fTagInp').value = '';
  }
  function clearErrors() { $$('#dalilForm .field').forEach(function (f) { f.classList.remove('invalid'); }); $('#dupAlert').hidden = true; }
  function openForm(id, push) {
    S.editId = id || null;
    var r = id ? byId(id) : null, d = null;
    clearErrors();
    if (!r) { try { d = JSON.parse(lsGet(DRAFT_KEY) || 'null'); } catch (e) { d = null; } }
    var src = r || d || {};
    setJenis(src.Jenis || (S.view === 'daftar' && (S.f.jenis === 'Doa' || S.f.jenis === 'Nasehat') ? S.f.jenis : "Al-Qur'an"));
    $('#fJudul').value = src.Judul || ''; $('#fSumber').value = src.Sumber || ''; $('#fPerawi').value = src.Perawi || ''; $('#fDerajat2').value = src.DerajatHadis || '';
    $('#fArab').value = src.TeksArab || ''; $('#fTerj').value = src.Terjemahan || ''; $('#fRingkas').value = src.Ringkasan || '';
    var vv = r ? versOf(r) : null;
    $('#fRiwayat').value = vv ? (vv[0].Riwayat || '') : (src.Riwayat || ''); $('#fKeut').value = vv ? (vv[0].Keutamaan || '') : (src.Keutamaan || '');
    S.vers = vv ? vv.slice(1).map(function (x) { return Object.assign({}, x); }) : (src.vers || []).slice(); renderVers();
    fillKatSelect(src.Kategori || ''); S.tags = (r ? r._tags : (src.tags || [])).slice(); renderTags();
    $('#fFavChk').checked = !!src.Favorit;
    $('#formTitle').textContent = (r ? 'Ubah ' : 'Tambah ') + nounOf(S.jenis) + (r ? '' : ' Baru');
    $('#fDelBtn').hidden = !r; $('#draftNote').style.visibility = r ? 'hidden' : 'visible';
    $('#katNewRow').hidden = true;
    go('form', { push: !!push });
    if (!r && d) toast('info', 'Draf terakhir dipulihkan.');
    refreshJudulList(); checkDup();
  }
  function collectForm() {
    return { Jenis: S.jenis, Judul: $('#fJudul').value.trim(), Sumber: $('#fSumber').value.trim(), Perawi: $('#fPerawi').value.trim(), DerajatHadis: $('#fDerajat2').value,
      TeksArab: $('#fArab').value.trim(), Terjemahan: $('#fTerj').value.trim(), Ringkasan: $('#fRingkas').value.trim(),
      Kategori: $('#fKategori2').value, tags: S.tags.slice(), Favorit: $('#fFavChk').checked,
      Riwayat: $('#fRiwayat').value.trim(), Keutamaan: $('#fKeut').value.trim(), vers: S.vers.map(function (x) { return Object.assign({}, x); }) };
  }
  var draftTimer;
  function saveDraft() {
    if (S.editId) return;
    clearTimeout(draftTimer);
    draftTimer = setTimeout(function () {
      var d = collectForm();
      if (d.Judul || d.Sumber || d.TeksArab || d.Terjemahan) { lsSet(DRAFT_KEY, JSON.stringify(d)); $('#draftNote').innerHTML = '<i class="bi bi-cloud-check"></i> Draf tersimpan otomatis'; }
    }, 600);
  }
  function normSrc(s) { return String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim(); }
  function checkDup() {
    var v = normSrc($('#fSumber').value), box = $('#dupAlert');
    if (!v) { box.hidden = true; return; }
    var hit = S.dalil.filter(function (r) { return r.ID !== S.editId && normSrc(r.Sumber) === v && r.Jenis === S.jenis; })[0];
    if (hit) { box.hidden = false; box.setAttribute('data-id', hit.ID); $('#dupText').textContent = 'Sumber serupa terdeteksi: "' + hit.Sumber + '" sudah ada dalam arsip Anda.'; }
    else box.hidden = true;
  }
  function validateForm(d) {
    var e = {}, dalil = d.Jenis === "Al-Qur'an" || d.Jenis === 'Hadis';
    if (dalil && !d.Sumber) e.Sumber = 'Sumber wajib diisi.';
    if (!dalil && !d.Judul) e.Judul = 'Judul wajib diisi.';
    if (dalil) {
      if (!d.TeksArab) e.TeksArab = 'Teks Arab wajib diisi.';
      if (!d.Terjemahan) e.Terjemahan = 'Terjemahan wajib diisi.';
    } else if (d.Jenis === 'Doa') { if (!d.TeksArab && !d.Terjemahan) e.Terjemahan = 'Isi do\'a wajib diisi (teks Arab atau artinya).'; }
    else if (!d.Terjemahan) e.Terjemahan = 'Isi nasehat wajib diisi.';
    clearErrors();
    var first = null;
    Object.keys(e).forEach(function (k) {
      var f = $('#dalilForm .field[data-f="' + k + '"]'); if (!f) return;
      f.classList.add('invalid'); $('.err-msg', f).textContent = e[k]; if (!first) first = f;
    });
    if (first) { first.scrollIntoView({ block: 'center', behavior: 'smooth' }); var i = $('input,textarea', first); if (i) i.focus(); }
    return !Object.keys(e).length;
  }
  function submitForm(ev) {
    ev.preventDefault(); S.grp = null; S.pilId = null;
    if ($('#formSave').disabled) return;
    stopMic(); addTag($('#fTagInp').value);
    var d = collectForm(); if (!validateForm(d)) return;
    var now = new Date().toISOString(), rec;
    if (S.editId) {
      var old = byId(S.editId); if (!old) { toast('error', 'Dalil tidak ditemukan.'); return; }
      var snapshot = Object.assign({}, old);
      rec = Object.assign({}, old, d, { Tag: d.tags.join(','), Versi: buildVersi(d), DiperbaruiPada: now });
      prep(rec);
      S.dalil[S.dalil.indexOf(old)] = rec;
      enqueue('Menyimpan dalil', ['saveDalil', payload(rec)], function () {
        var i = S.dalil.findIndex(function (x) { return x.ID === rec.ID; }); if (i > -1) S.dalil[i] = snapshot; refreshAll();
      });
      toast('success', 'Perubahan disimpan.');
      refreshAll(); S.stack = []; go('detail', { detailId: rec.ID });
    } else {
      rec = prep(Object.assign({ ID: uuid(), TanggalCatat: now, DiperbaruiPada: now }, d, { Tag: d.tags.join(','), Versi: buildVersi(d) }));
      S.dalil.unshift(rec);
      enqueue('Menyimpan dalil', ['saveDalil', payload(rec)], function () {
        S.dalil = S.dalil.filter(function (x) { return x.ID !== rec.ID; }); refreshAll();
      });
      clearTimeout(draftTimer); lsDel(DRAFT_KEY); toast('success', 'Tersimpan.');
      fillTagFilter(); S.stack = []; S.page = 1; go('daftar');
    }
  }

  /* ---------- Aksi: favorit, hapus, salin, bagikan, pdf ---------- */
  function toggleFav(id) {
    var r = byId(id); if (!r) return;
    r.Favorit = !r.Favorit; var val = r.Favorit;
    renderView(S.view); if (S.view === 'form') return;
    enqueue('Mengubah favorit', ['setFavorit', id, val], function () { r.Favorit = !val; renderView(S.view); });
  }
  function deleteDalil(id) {
    var r = byId(id); if (!r) return;
    confirmBox('Hapus ' + nounOf(r.Jenis).toLowerCase() + ' ini?', ttl(r) + ' akan dihapus permanen dari arsip.', 'Hapus', true).then(function (ok) {
      if (!ok) return;
      var idx = S.dalil.indexOf(r); S.dalil.splice(idx, 1);
      enqueue('Menghapus dalil', ['deleteDalil', id], function () { S.dalil.splice(idx, 0, r); refreshAll(); });
      toast('success', 'Dalil dihapus.'); S.stack = [];
      fillTagFilter(); go('daftar');
    });
  }
  function plainText(r) {
    var head = [r.Judul, (r.Sumber || '') + (r.Perawi ? ' (' + r.Perawi + ')' : '')].filter(function (x) { return x && x.trim(); }).join('\n');
    var vs = versOf(r), body = vs.map(function (v, i) {
      return (vs.length > 1 ? 'No. ' + (i + 1) + '\n' : '') + [v.Arab, v.Riwayat, v.Arti, v.Keutamaan ? 'Keutamaan: ' + v.Keutamaan : ''].filter(Boolean).join('\n');
    }).join('\n\n');
    return [head, body, r.Ringkasan ? 'Catatan: ' + r.Ringkasan : ''].filter(Boolean).join('\n\n');
  }
  function copyText(t) {
    function fallback() {
      var ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
      document.body.appendChild(ta); ta.select(); var ok = false;
      try { ok = document.execCommand('copy'); } catch (e) { ok = false; }
      ta.remove(); return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(t).then(function () { return true; }, function () { return fallback(); });
    }
    return Promise.resolve(fallback());
  }
  function doCopy(id) { var r = byId(id); if (!r) return; copyText(plainText(r)).then(function (ok) { toast(ok ? 'success' : 'error', ok ? 'Dalil disalin.' : 'Gagal menyalin.'); }); }
  function doShare(id) {
    var r = byId(id); if (!r) return;
    if (navigator.share) { navigator.share({ title: ttl(r), text: plainText(r) }).catch(function () { /* dibatalkan */ }); }
    else doCopy(id);
  }
  function b64Url(b64) {
    var bin = atob(b64), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return URL.createObjectURL(new Blob([arr], { type: 'application/pdf' }));
  }
  function doPdf(ids) {
    toast('info', 'Menyiapkan PDF...');
    srv('exportPdf', ids).then(function (r) {
      var d = r.data, dl = d.base64 ? '<a class="btn btn-primary" style="text-decoration:none" download="' + esc(d.name) + '" href="' + b64Url(d.base64) + '"><i class="bi bi-download"></i> Unduh PDF</a>' : '';
      modal('<h3 class="h-md"><i class="bi bi-filetype-pdf"></i> PDF siap</h3><p class="muted" style="margin:6px 0 16px">' + esc(d.name) + ' juga tersimpan di folder cadangan Drive Anda.</p>' +
        '<div class="row" style="justify-content:flex-end"><button class="btn btn-ghost" data-m="0">Tutup</button><a class="btn btn-ghost" style="text-decoration:none" target="_blank" rel="noopener" href="' + esc(d.url) + '">Buka di Drive</a>' + dl + '</div>');
      $('#modalBox').onclick = function (e) { if (e.target.closest('[data-m]')) { $('#modalBox').onclick = null; closeModal(); } };
    }).catch(function (e) { toast('error', e.network ? 'PDF butuh koneksi internet.' : 'PDF gagal: ' + e.message); });
  }
  function exportCsv() {
    var H = ['Judul', 'Jenis', 'Sumber', 'Perawi', 'TeksArab', 'Terjemahan', 'Ringkasan', 'Kategori', 'Tag', 'DerajatHadis', 'Favorit', 'TanggalCatat'];
    var q = function (v) { return '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"'; };
    var rows = [H.join(',')].concat(sortedAll().map(function (r) { return H.map(function (h) { return q(h === 'Favorit' ? (r.Favorit ? 'Ya' : 'Tidak') : r[h]); }).join(','); }));
    var blob = new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'buku-catatan-dalil.csv';
    document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
    toast('success', 'Mengunduh ' + S.dalil.length + ' dalil (CSV).');
  }

  /* ==========================================================
   *  KATEGORI
   * ========================================================== */
  function renderKategori() {
    var rows = S.kategori.slice().sort(function (a, b) { return a.NamaKategori.localeCompare(b.NamaKategori, 'id'); });
    $('#katBody').innerHTML = rows.length ? rows.map(function (k) {
      var n = katCount(k.NamaKategori);
      if (S.katEdit === k.ID) {
        return '<tr><td><input class="inp" id="katEditInp" value="' + esc(k.NamaKategori) + '" maxlength="60" data-id="' + esc(k.ID) + '"></td><td>' + n + '</td><td class="acts"><button class="btn btn-primary btn-sm" data-act="katSave" data-id="' + esc(k.ID) + '">Simpan</button> <button class="btn btn-ghost btn-sm" data-act="katCancel">Batal</button></td></tr>';
      }
      return '<tr><td><b>' + esc(k.NamaKategori) + '</b></td><td><span class="badge b-neutral">' + n + '</span></td><td class="acts"><button class="icon-btn" data-act="katEdit" data-id="' + esc(k.ID) + '" aria-label="Ubah"><i class="bi bi-pencil"></i></button><button class="icon-btn link-danger" data-act="katDel" data-id="' + esc(k.ID) + '" aria-label="Hapus"><i class="bi bi-trash"></i></button></td></tr>';
    }).join('') : '<tr><td colspan="3" class="muted" style="text-align:center;padding:24px">Belum ada kategori.</td></tr>';
    if (S.katEdit) { var i = $('#katEditInp'); if (i) { i.focus(); i.select(); } }
  }
  function katFind(nama, exceptId) { var n = nama.toLowerCase(); return S.kategori.some(function (k) { return k.ID !== exceptId && k.NamaKategori.toLowerCase() === n; }); }
  function katAdd(nama, after) {
    nama = String(nama || '').trim(); if (!nama) { toast('warn', 'Nama kategori kosong.'); return false; }
    if (katFind(nama)) { toast('warn', 'Kategori "' + nama + '" sudah ada.'); return false; }
    var k = { ID: uuid(), NamaKategori: nama }; S.kategori.push(k);
    enqueue('Menambah kategori', ['saveKategori', k], function () { S.kategori = S.kategori.filter(function (x) { return x.ID !== k.ID; }); refreshAll(); });
    fillKatFilter(); if (after) after(k); renderKategori(); return true;
  }
  function katSave(id) {
    var inp = $('#katEditInp'), nama = inp ? inp.value.trim() : '';
    var k = S.kategori.filter(function (x) { return x.ID === id; })[0]; if (!k || !nama) return;
    if (nama === k.NamaKategori) { S.katEdit = null; renderKategori(); return; }
    if (katFind(nama, id)) { toast('warn', 'Kategori "' + nama + '" sudah ada.'); return; }
    var lama = k.NamaKategori, ubah = [];
    S.dalil.forEach(function (d) { if (d.Kategori === lama) { d.Kategori = nama; d._q = prep(d)._q; ubah.push(d); } });
    k.NamaKategori = nama; S.katEdit = null;
    enqueue('Mengubah kategori', ['saveKategori', { ID: k.ID, NamaKategori: nama }], function () {
      k.NamaKategori = lama; ubah.forEach(function (d) { d.Kategori = lama; prep(d); }); refreshAll();
    });
    toast('success', 'Kategori diperbarui.'); refreshAll();
  }
  function katDel(id) {
    var k = S.kategori.filter(function (x) { return x.ID === id; })[0]; if (!k) return;
    var n = katCount(k.NamaKategori);
    confirmBox('Hapus kategori?', n ? '"' + k.NamaKategori + '" dipakai ' + n + ' dalil. Dalil tidak akan dihapus, hanya dikosongkan kategorinya.' : '"' + k.NamaKategori + '" akan dihapus.', 'Hapus', true).then(function (ok) {
      if (!ok) return;
      var idx = S.kategori.indexOf(k), kosong = [];
      S.dalil.forEach(function (d) { if (d.Kategori === k.NamaKategori) { d.Kategori = ''; prep(d); kosong.push(d); } });
      S.kategori.splice(idx, 1); if (S.f.kat === k.NamaKategori) S.f.kat = '';
      enqueue('Menghapus kategori', ['deleteKategori', id, true], function () {
        S.kategori.splice(idx, 0, k); kosong.forEach(function (d) { d.Kategori = k.NamaKategori; prep(d); }); refreshAll();
      });
      toast('success', 'Kategori dihapus.'); refreshAll();
    });
  }

  /* ==========================================================
   *  PENGATURAN & CADANGAN
   * ========================================================== */
  function renderSettings() {
    applyArab(Number(S.settings.ukuranArab) || 30);
    $('#setDark').checked = document.documentElement.getAttribute('data-theme') === 'dark';
    $('#setMail').value = S.me.email || '';
    var g = lsGet('dalil_grp') !== '0'; $('#setGrpList').classList.toggle('on', !g); $('#setGrpKat').classList.toggle('on', g); $('#setPrev').checked = lsGet('dalil_prev') !== '0';
    var t = S.settings.terakhirBackup;
    $('#bkInfo').innerHTML = t ? 'Cadangan terakhir: <b>' + esc(new Date(t).toLocaleString('id-ID')) + '</b>' : 'Cadangan terakhir: belum ada';
    var fl = $('#bkFolder'); fl.hidden = !S.urls.folder; if (S.urls.folder) fl.href = S.urls.folder;
    var sl = $('#sheetLink'); sl.hidden = !S.urls.sheet; if (S.urls.sheet) sl.href = S.urls.sheet;
  }
  function doBackup() {
    var b = $('#bkNow'); b.disabled = true; var old = b.innerHTML; b.innerHTML = '<span class="spin"></span> Mencadangkan...';
    srv('backupNow').then(function (r) {
      S.settings.terakhirBackup = r.data.at; renderSettings();
      toast('success', 'Cadangan ' + r.data.jumlah + ' dalil tersimpan.', { url: r.data.url, label: 'Buka file' });
    }).catch(function (e) { toast('error', 'Cadangan gagal: ' + e.message); })
      .then(function () { b.disabled = false; b.innerHTML = old; });
  }

  /* ==========================================================
   *  VERSI BACAAN, MENU, PILIHAN, DZIKIR
   * ========================================================== */
  function parseVers(r) {
    var v = []; try { v = JSON.parse(r.Versi || '[]'); } catch (e) { v = []; }
    return Array.isArray(v) ? v : [];
  }
  function versOf(r) {
    return r._vers && r._vers.length ? r._vers : [{ Arab: r.TeksArab || '', Riwayat: '', Arti: r.Terjemahan || '', Keutamaan: '' }];
  }
  function buildVersi(d) {
    var a = [{ Arab: d.TeksArab, Riwayat: d.Riwayat || '', Arti: d.Terjemahan, Keutamaan: d.Keutamaan || '' }]
      .concat((d.vers || []).filter(function (x) { return x.Arab || x.Arti || x.Riwayat || x.Keutamaan; }));
    if (a.length === 1 && !a[0].Riwayat && !a[0].Keutamaan) return '';
    return JSON.stringify(a);
  }
  function renderVers() {
    $('#verList').innerHTML = S.vers.map(function (v, i) {
      return '<div class="verbox"><div class="vh"><span class="chip-n">No. ' + (i + 2) + '</span><span class="spacer"></span>' +
        '<button type="button" class="icon-btn" data-act="verDel" data-i="' + i + '" aria-label="Hapus versi"><i class="bi bi-trash"></i></button></div>' +
        '<div class="field"><label>Teks Arab</label><textarea class="ta arab" dir="rtl" lang="ar" rows="3" data-v="' + i + '" data-k="Arab">' + esc(v.Arab) + '</textarea></div>' +
        '<div class="field"><label>Riwayat singkat</label><input class="inp" maxlength="200" data-v="' + i + '" data-k="Riwayat" value="' + esc(v.Riwayat) + '"></div>' +
        '<div class="field"><label>Arti</label><textarea class="ta" rows="3" data-v="' + i + '" data-k="Arti">' + esc(v.Arti) + '</textarea></div>' +
        '<div class="field"><label>Keutamaan</label><textarea class="ta" rows="2" data-v="' + i + '" data-k="Keutamaan">' + esc(v.Keutamaan) + '</textarea></div></div>';
    }).join('');
  }

  function menuBox(title, items) {
    modal((title ? '<h3 class="h-md" style="margin-bottom:6px">' + esc(title) + '</h3>' : '') + '<div class="menu">' + items.map(function (it, i) {
      return '<button type="button" data-i="' + i + '" class="' + (it[2] ? 'danger' : '') + '"><i class="bi ' + it[0] + '"></i>' + esc(it[1]) + '</button>';
    }).join('') + '</div>');
    $('#modalBox').onclick = function (e) {
      var b = e.target.closest('button[data-i]'); if (!b) return;
      $('#modalBox').onclick = null; closeModal(); items[Number(b.getAttribute('data-i'))][3]();
    };
  }
  function openMenu(id) {
    var r = byId(id); if (!r) return;
    var it = [
      ['bi-clipboard', 'Salin', false, function () { doCopy(id); }],
      ['bi-share', 'Bagikan', false, function () { doShare(id); }],
      ['bi-filetype-pdf', 'Ekspor PDF', false, function () { doPdf([id]); }],
      ['bi-pencil', 'Ubah', false, function () { openForm(id, true); }],
      [r.Favorit ? 'bi-star-fill' : 'bi-star', r.Favorit ? 'Hapus dari favorit' : 'Jadikan favorit', false, function () { toggleFav(id); }]
    ];
    if (r.Jenis === 'Doa') it.push(['bi-collection', 'Tambah ke Pilihan', false, function () { pilAddTo(id); }]);
    it.push(['bi-trash', 'Hapus', true, function () { deleteDalil(id); }]);
    menuBox(ttl(r), it);
  }

  /* ---------- Pilihan (kumpulan do'a berurutan) ---------- */
  function pilById(id) { for (var i = 0; i < S.pilihan.length; i++) if (S.pilihan[i].ID === id) return S.pilihan[i]; return null; }
  function renderPilList() {
    var box = $('#pilList');
    if (!S.pilihan.length) { box.innerHTML = '<div class="empty" style="padding:28px 16px;text-align:center"><div class="ico"><i class="bi bi-collection"></i></div><b>Belum ada pilihan</b><p class="muted cap">Buat pilihan untuk merangkai beberapa do\'a, misalnya "Do\'a pagi".</p></div>'; return; }
    box.innerHTML = S.pilihan.map(function (p, i) {
      var n = p.Item.filter(function (x) { return byId(x); }).length;
      return '<div class="drow" data-act="pilOpen" data-id="' + esc(p.ID) + '"><span class="no">' + (i + 1) + '</span><div class="dbody"><div class="dtitle">' + esc(p.Nama) + '</div><div class="dsub">' + n + ' do\'a</div></div>' +
        '<div class="dside"><button class="icon-btn kebab" data-act="pilMenu" data-id="' + esc(p.ID) + '" aria-label="Menu"><i class="bi bi-three-dots-vertical"></i></button></div></div>';
    }).join('');
  }
  function renderPilDetail() {
    var p = pilById(S.pilId), box = $('#detailBody');
    if (!p) { box.innerHTML = '<div class="card empty"><h2 class="h-md">Pilihan tidak ditemukan</h2><button class="btn btn-ghost" data-act="back">Kembali</button></div>'; return; }
    var items = p.Item.map(byId).filter(Boolean);
    box.innerHTML = '<div class="dbar"><button class="icon-btn" data-act="back" aria-label="Kembali"><i class="bi bi-arrow-left"></i></button><span class="dpos">Pilihan</span><span class="spacer"></span>' +
      '<button class="icon-btn" data-act="pilMenu" data-id="' + esc(p.ID) + '" aria-label="Menu"><i class="bi bi-three-dots-vertical"></i></button></div>' +
      '<h1 class="dtitle-big">' + esc(p.Nama) + '</h1><div class="dmeta">' + items.length + ' do\'a</div>' +
      (items.length ? items.map(function (r, i) {
        var v = versOf(r)[0];
        return '<section class="dver"><div class="dver-head"><span class="chip-n">No. ' + (i + 1) + '</span><button class="link-btn" style="margin-left:8px" data-act="open" data-id="' + esc(r.ID) + '">' + esc(ttl(r)) + '</button></div>' +
          (v.Arab ? '<div class="arab" dir="rtl" lang="ar">' + esc(v.Arab) + '</div>' : '') + (v.Arti ? '<div class="arti">' + esc(v.Arti) + '</div>' : '') + '</section>';
      }).join('') : '<div class="muted" style="padding:24px 0;text-align:center">Pilihan ini masih kosong. Pilih menu ⋮ → Ubah untuk menambah do\'a.</div>') +
      '<button class="dz-fab" data-act="dzikir0"><i class="bi bi-hand-index-thumb"></i> Dzikir</button>';
  }
  function pilSave(obj, snap) {
    var i = S.pilihan.findIndex(function (x) { return x.ID === obj.ID; });
    if (i < 0) S.pilihan.push(obj); else S.pilihan[i] = obj;
    enqueue('Menyimpan pilihan', ['savePilihan', { ID: obj.ID, Nama: obj.Nama, Item: obj.Item }], function () {
      var j = S.pilihan.findIndex(function (x) { return x.ID === obj.ID; });
      if (snap) { if (j > -1) S.pilihan[j] = snap; } else S.pilihan = S.pilihan.filter(function (x) { return x.ID !== obj.ID; });
      refreshAll();
    });
    refreshAll();
  }
  function pilDel(id) {
    var p = pilById(id); if (!p) return;
    confirmBox('Hapus pilihan?', '"' + p.Nama + '" dihapus. Do\'a di dalamnya tidak ikut terhapus.', 'Hapus', true).then(function (ok) {
      if (!ok) return;
      var idx = S.pilihan.indexOf(p); S.pilihan.splice(idx, 1);
      enqueue('Menghapus pilihan', ['deletePilihan', id], function () { S.pilihan.splice(idx, 0, p); refreshAll(); });
      toast('success', 'Pilihan dihapus.');
      if (S.view === 'detail' && S.pilId === id) { S.pilId = null; S.stack = []; go('daftar'); } else refreshAll();
    });
  }
  function pilAddTo(id) {
    var it = S.pilihan.map(function (p) {
      return ['bi-collection', p.Nama, false, function () {
        if (p.Item.indexOf(id) > -1) { toast('info', 'Sudah ada di "' + p.Nama + '".'); return; }
        pilSave(Object.assign({}, p, { Item: p.Item.concat([id]) }), JSON.parse(JSON.stringify(p)));
        toast('success', 'Ditambahkan ke "' + p.Nama + '".');
      }];
    });
    it.push(['bi-plus-lg', 'Buat pilihan baru…', false, function () { pilEdit(null, id); }]);
    menuBox('Tambah ke Pilihan', it);
  }
  function pilEdit(id, preAdd) {
    var p = id ? pilById(id) : null;
    S.pe = { ID: p ? p.ID : uuid(), Nama: p ? p.Nama : '', Item: p ? p.Item.slice() : (preAdd ? [preAdd] : []), q: '', snap: p ? JSON.parse(JSON.stringify(p)) : null };
    var box = $('#modalBox');
    modal('<h3 class="h-md" style="margin-bottom:10px">' + (p ? 'Ubah Pilihan' : 'Buat Pilihan') + '</h3>' +
      '<div class="field"><label for="peNama">Nama pilihan</label><input class="inp" id="peNama" maxlength="80" placeholder="Contoh: Do\'a pagi" value="' + esc(S.pe.Nama) + '"></div>' +
      '<div class="lbl-up" style="margin-top:12px">Urutan do\'a</div><div class="psel" id="peSel"></div>' +
      '<div class="lbl-up">Tambah do\'a</div><input class="inp" id="peQ" placeholder="Cari do\'a…"><div class="pcand" id="peCand"></div>' +
      '<div class="row" style="justify-content:flex-end;margin-top:14px"><button class="btn btn-ghost" data-pa="cancel">Batal</button><button class="btn btn-primary" data-pa="save">Simpan</button></div>');
    box.style.maxHeight = '88vh'; box.style.overflowY = 'auto';
    pePart();
    box.oninput = function (e) {
      if (e.target.id === 'peNama') S.pe.Nama = e.target.value;
      else if (e.target.id === 'peQ') { S.pe.q = e.target.value; pePart(); }
    };
    box.onclick = function (e) {
      var b = e.target.closest('[data-pa]'); if (!b) return;
      var a = b.getAttribute('data-pa'), i = Number(b.getAttribute('data-i')), it = S.pe.Item;
      if (a === 'cancel') { closeModal(); return; }
      if (a === 'save') {
        var nm = S.pe.Nama.trim(); if (!nm) { toast('warn', 'Nama pilihan wajib diisi.'); $('#peNama').focus(); return; }
        closeModal(); pilSave({ ID: S.pe.ID, Nama: nm, Item: it.slice() }, S.pe.snap);
        toast('success', 'Pilihan disimpan.'); return;
      }
      if (a === 'rm') it.splice(i, 1);
      else if (a === 'up' && i > 0) { var t = it[i - 1]; it[i - 1] = it[i]; it[i] = t; }
      else if (a === 'down' && i < it.length - 1) { var t2 = it[i + 1]; it[i + 1] = it[i]; it[i] = t2; }
      else if (a === 'add') { var rid = b.getAttribute('data-id'); if (it.indexOf(rid) === -1) it.push(rid); }
      pePart();
    };
    setTimeout(function () { $('#peNama').focus(); }, 30);
  }
  function pePart() {
    var pe = S.pe;
    $('#peSel').innerHTML = pe.Item.map(function (id, i) {
      var r = byId(id); if (!r) return '';
      return '<div class="it"><span class="t">' + (i + 1) + '. ' + esc(ttl(r)) + '</span>' +
        '<button type="button" data-pa="up" data-i="' + i + '" aria-label="Naik"><i class="bi bi-arrow-up"></i></button>' +
        '<button type="button" data-pa="down" data-i="' + i + '" aria-label="Turun"><i class="bi bi-arrow-down"></i></button>' +
        '<button type="button" data-pa="rm" data-i="' + i + '" aria-label="Buang"><i class="bi bi-x-lg"></i></button></div>';
    }).join('') || '<div class="muted cap" style="padding:10px 12px">Belum ada do\'a dipilih.</div>';
    var toks = norm(pe.q).split(' ').filter(Boolean);
    var cand = S.dalil.filter(function (r) {
      if (r.Jenis !== 'Doa' || pe.Item.indexOf(r.ID) > -1) return false;
      for (var i = 0; i < toks.length; i++) if (r._q.indexOf(toks[i]) === -1) return false;
      return true;
    }).slice(0, 30);
    $('#peCand').innerHTML = cand.length ? cand.map(function (r) {
      return '<button type="button" data-pa="add" data-id="' + esc(r.ID) + '"><i class="bi bi-plus-circle"></i><span>' + esc(ttl(r)) + '</span></button>';
    }).join('') : '<div class="muted cap" style="padding:10px 12px">Tidak ada do\'a lain yang cocok.</div>';
  }

  /* ---------- Penghitung Dzikir (tersimpan di perangkat) ---------- */
  var DZ = { cnt: 0, target: 100, round: 0, snd: false, vib: true }, dzLock = false, dzCtx = null;
  try { var _dz = JSON.parse(lsGet('dalil_dz') || 'null'); if (_dz) DZ = Object.assign(DZ, _dz); } catch (e) { /* abaikan */ }
  function dzSave() { lsSet('dalil_dz', JSON.stringify(DZ)); }
  function renderDz(full) {
    var c = full ? DZ.target : DZ.cnt, pct = Math.round(c / DZ.target * 100);
    $('#dzNum').textContent = c; $('#dzCnt').textContent = c; $('#dzTgt').textContent = DZ.target; $('#dzRound').textContent = DZ.round;
    $('#dzTargetLbl').textContent = DZ.target; $('#dzPct').textContent = pct + '%';
    $('#dzRing').style.strokeDashoffset = String(289 * (1 - c / DZ.target));
    $('#dzSnd').classList.toggle('on', DZ.snd); $('#dzSnd i').className = 'bi ' + (DZ.snd ? 'bi-volume-up' : 'bi-volume-mute');
    $('#dzVib').classList.toggle('on', DZ.vib);
  }
  function dzBeep(long) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext; if (!AC) return;
      dzCtx = dzCtx || new AC(); var o = dzCtx.createOscillator(), g = dzCtx.createGain();
      o.frequency.value = long ? 880 : 660; g.gain.value = 0.08; o.connect(g); g.connect(dzCtx.destination);
      o.start(); o.stop(dzCtx.currentTime + (long ? 0.28 : 0.04));
    } catch (e) { /* abaikan */ }
  }
  function dzTap() {
    if (dzLock) return;
    DZ.cnt++;
    var done = DZ.cnt >= DZ.target;
    if (DZ.snd) dzBeep(done);
    if (DZ.vib && navigator.vibrate) { try { navigator.vibrate(done ? [90, 50, 90] : 12); } catch (e) { /* abaikan */ } }
    if (done) {
      DZ.round++; dzLock = true; renderDz(true);
      setTimeout(function () { DZ.cnt = 0; dzLock = false; dzSave(); renderDz(); }, 450);
    } else renderDz();
    dzSave();
  }
  function dzTarget() {
    var pre = [33, 99, 100, 300, 1000];
    modal('<h3 class="h-md" style="margin-bottom:10px">Target hitungan</h3><div class="row" style="flex-wrap:wrap;gap:8px">' +
      pre.map(function (n) { return '<button class="btn ' + (n === DZ.target ? 'btn-primary' : 'btn-ghost') + '" data-t="' + n + '">' + n + 'x</button>'; }).join('') + '</div>' +
      '<div class="row" style="margin-top:12px"><input class="inp" id="dzCustom" type="number" min="1" max="100000" inputmode="numeric" placeholder="Atau ketik sendiri" style="flex:1"><button class="btn btn-primary" data-t="custom">OK</button></div>');
    $('#modalBox').onclick = function (e) {
      var b = e.target.closest('[data-t]'); if (!b) return;
      var v = b.getAttribute('data-t'), n = v === 'custom' ? Math.round(Number($('#dzCustom').value)) : Number(v);
      if (!(n >= 1 && n <= 100000)) { toast('warn', 'Target 1–100000.'); return; }
      $('#modalBox').onclick = null; closeModal(); DZ.target = n; if (DZ.cnt >= n) DZ.cnt = 0; dzSave(); renderDz();
    };
  }

  /* ==========================================================
   *  EVENT (delegasi) & INISIALISASI
   * ========================================================== */
  var ACT = {
    nav: function (el) {
      S.editId = null;
      var v = el.getAttribute('data-view'); S.pilId = null; S.grp = null;
      if (v === 'favorit') {
        S.f = { q: '', jenis: '', kat: '', tag: '', derajat: '', rentang: '', urut: S.f.urut, fav: true };
        S.page = 1; syncFilterInputs(); syncOmni(); go('daftar', { reset: true }); return;
      }
      if (v === 'doa' || v === 'nasehat') {
        S.f = { q: '', jenis: v === 'doa' ? 'Doa' : 'Nasehat', kat: '', tag: '', derajat: '', rentang: '', urut: S.f.urut, fav: false };
        S.sub = 'list'; S.page = 1; syncFilterInputs(); syncOmni(); go('daftar', { reset: true }); return;
      }
      if (v === 'daftar' && (S.f.jenis || S.f.fav)) { S.f.jenis = ''; S.f.fav = false; S.page = 1; syncFilterInputs(); }
      go(v, { reset: true });
    },
    add: function () { openForm(null, false); S.stack = []; },
    open: function (el) { var id = el.getAttribute('data-id'); if (!id || el.disabled) return; var push = S.view !== 'detail' && S.view !== 'form'; if (S.pilId || S.grp) { S.stack.push({ view: 'detail', detailId: S.detailId, editId: S.editId, pilId: S.pilId, grp: S.grp }); S.pilId = null; S.grp = null; push = false; } go('detail', { detailId: id, push: push }); },
    edit: function (el) { openForm(el.getAttribute('data-id'), true); },
    del: function (el) { deleteDalil(el.getAttribute('data-id')); },
    delFromForm: function () { if (S.editId) deleteDalil(S.editId); },
    fav: function (el) { toggleFav(el.getAttribute('data-id')); },
    copy: function (el) { doCopy(el.getAttribute('data-id')); },
    share: function (el) { doShare(el.getAttribute('data-id')); },
    pdf: function (el) { doPdf([el.getAttribute('data-id')], el); },
    back: function () { goBack(); },
    cancelForm: function () { clearTimeout(draftTimer); lsDel(DRAFT_KEY); stopMic(); S.stack = []; go(S.editId ? 'detail' : 'daftar', { detailId: S.editId || S.detailId }); },
    theme: function () { var dark = document.documentElement.getAttribute('data-theme') !== 'dark'; applyTheme(dark); saveSetting('modeGelap', dark ? '1' : '0'); },
    today: function () { S.todayOffset++; renderDashboard(); },
    favAll: function () { S.f.fav = true; S.page = 1; syncFilterInputs(); go('daftar', { reset: true }); },
    goSearch: function () { go('daftar', { reset: true }); setTimeout(function () { $('#fQ').focus(); }, 50); },
    clearQ: function () { setQuery('', false); $('#fQ').focus(); },
    togFav: function () { S.f.fav = !S.f.fav; S.page = 1; renderList(); },
    clearF: function (el) { var k = el.getAttribute('data-k'); if (k === 'fav') S.f.fav = false; else S.f[k] = ''; S.page = 1; syncFilterInputs(); renderList(); },
    resetF: function () { S.f = { q: '', jenis: '', kat: '', tag: '', derajat: '', rentang: '', urut: S.f.urut, fav: false }; S.page = 1; syncFilterInputs(); syncOmni(); renderList(); },
    page: function (el) { S.page = Number(el.getAttribute('data-p')) || 1; renderList(); window.scrollTo(0, 0); },
    csv: function () { exportCsv(); },
    logout: function () { logout(false); },
    logoutAll: function () { logout(true); },
    backup: function () { doBackup(); },
    katEdit: function (el) { S.katEdit = el.getAttribute('data-id'); renderKategori(); },
    katCancel: function () { S.katEdit = null; renderKategori(); },
    katSave: function (el) { katSave(el.getAttribute('data-id')); },
    katDel: function (el) { katDel(el.getAttribute('data-id')); },
    gtog: function (el) { var k = el.getAttribute('data-k'); S.openK[k] = !S.openK[k]; renderList(); },
    grp: function (el) { S.pilId = null; S.grp = el.getAttribute('data-k'); go('detail', { push: true }); },
    grpAdd: function () {
      var rs = recsOfGroup(S.grp); if (!rs.length) return; var f = rs[0];
      S.stack.push({ view: 'detail', detailId: null, editId: null, pilId: null, grp: S.grp });
      openForm(null, false); setJenis(f.Jenis); $('#fJudul').value = f.Judul; fillKatSelect(f.Kategori || ''); $('#fSumber').value = ''; $('#fArab').value = ''; $('#fTerj').value = '';
      refreshJudulList(); $('#fSumber').focus();
    },
    menu: function (el) { openMenu(el.getAttribute('data-id')); },
    subtab: function (el) { S.sub = el.getAttribute('data-t'); renderList(); },
    pilNew: function () { pilEdit(null); },
    pilOpen: function (el) { S.grp = null; S.pilId = el.getAttribute('data-id'); go('detail', { push: true }); },
    pilMenu: function (el) {
      var id = el.getAttribute('data-id'), p = pilById(id); if (!p) return;
      menuBox(p.Nama, [['bi-pencil', 'Ubah', false, function () { pilEdit(id); }], ['bi-trash', 'Hapus', true, function () { pilDel(id); }]]);
    },
    dzikir0: function () { go('dzikir', { push: true }); },
    dzTarget: function () { dzTarget(); },
    dzSnd: function () { DZ.snd = !DZ.snd; dzSave(); renderDz(); if (DZ.snd) dzBeep(false); },
    dzVib: function () { DZ.vib = !DZ.vib; dzSave(); renderDz(); if (DZ.vib && navigator.vibrate) { try { navigator.vibrate(30); } catch (e) { /* abaikan */ } } },
    dzReset: function () { confirmBox('Ulangi dari nol?', 'Hitungan dan putaran akan dikosongkan.', 'Ulangi', true).then(function (ok) { if (ok) { DZ.cnt = 0; DZ.round = 0; dzSave(); renderDz(); } }); },
    verAdd: function () { S.vers.push({ Arab: '', Riwayat: '', Arti: '', Keutamaan: '' }); renderVers(); var t = $('#verList .verbox:last-child textarea'); if (t) t.focus(); saveDraft(); },
    verDel: function (el) { S.vers.splice(Number(el.getAttribute('data-i')), 1); renderVers(); saveDraft(); },
    setGrp: function (el) { lsSet('dalil_grp', el.getAttribute('data-v')); renderSettings(); }
  };
  function syncFilterInputs() {
    $('#fJenis').value = S.f.jenis; $('#fKat').value = S.f.kat; $('#fTag').value = S.f.tag;
    $('#fDerajat').value = S.f.derajat; $('#fRentang').value = S.f.rentang; $('#fUrut').value = S.f.urut;
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var el = e.target.closest('[data-act]'); if (!el || el.disabled) return;
      var fn = ACT[el.getAttribute('data-act')]; if (fn) { fn(el); }
    });
    $('#modalBg').addEventListener('click', function (e) { if (e.target === $('#modalBg')) { $('#modalBox').onclick = null; closeModal(); } });
    document.addEventListener('keydown', function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); ACT.goSearch(); }
      if (e.key === 'Escape' && $('#modalBg').classList.contains('open')) { $('#modalBox').onclick = null; closeModal(); }
    });
    $('#omniInput').addEventListener('input', function (e) { setQuery(e.target.value, true); });
    $('#fQ').addEventListener('input', function (e) { setQuery(e.target.value, false); });
    [['#fJenis', 'jenis'], ['#fKat', 'kat'], ['#fTag', 'tag'], ['#fDerajat', 'derajat'], ['#fRentang', 'rentang'], ['#fUrut', 'urut']].forEach(function (p) {
      $(p[0]).addEventListener('change', function (e) { S.f[p[1]] = e.target.value; S.page = 1; renderList(); });
    });
    // Form
    $('#dalilForm').addEventListener('submit', submitForm);
    $('#verList').addEventListener('input', function (e) { var vi = e.target.getAttribute('data-v'); if (vi !== null && S.vers[Number(vi)]) S.vers[Number(vi)][e.target.getAttribute('data-k')] = e.target.value; saveDraft(); });
    $('#dalilForm').addEventListener('input', function (e) { saveDraft(); if (e.target.id === 'fSumber') checkDup(); var f = e.target.closest('.field'); if (f) f.classList.remove('invalid'); });
    $('#dalilForm .seg').addEventListener('click', function (e) { var b = e.target.closest('button'); if (b) { setJenis(b.getAttribute('data-jenis')); checkDup(); saveDraft(); } });
    $('#dupLink').addEventListener('click', function () { var id = $('#dupAlert').getAttribute('data-id'); if (id) go('detail', { detailId: id, push: true }); });
    $('#fTagInp').addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(e.target.value); saveDraft(); }
      else if (e.key === 'Backspace' && !e.target.value && S.tags.length) { S.tags.pop(); renderTags(); }
    });
    $('#fTagInp').addEventListener('blur', function (e) { if (e.target.value.trim()) { addTag(e.target.value); saveDraft(); } });
    $('#tagBox').addEventListener('click', function (e) { var b = e.target.closest('button[data-i]'); if (b) { S.tags.splice(Number(b.getAttribute('data-i')), 1); renderTags(); saveDraft(); } });
    $('#fKategori2').addEventListener('change', function () { saveDraft(); refreshJudulList(); });
    $('#katNewBtn').addEventListener('click', function () { var r = $('#katNewRow'); r.hidden = !r.hidden; if (!r.hidden) $('#katNewInp').focus(); });
    function katNewOk() {
      if (katAdd($('#katNewInp').value, function (k) { fillKatSelect(k.NamaKategori); })) { $('#katNewInp').value = ''; $('#katNewRow').hidden = true; saveDraft(); }
    }
    $('#katNewOk').addEventListener('click', katNewOk);
    $('#katNewInp').addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); katNewOk(); } });
    // Kategori
    $('#katAddForm').addEventListener('submit', function (e) { e.preventDefault(); if (katAdd($('#katAddInp').value)) $('#katAddInp').value = ''; });
    $('#katBody').addEventListener('keydown', function (e) { if (e.target.id === 'katEditInp') { if (e.key === 'Enter') katSave(e.target.getAttribute('data-id')); if (e.key === 'Escape') ACT.katCancel(); } });
    // Pengaturan
    $('#setArab').addEventListener('input', function (e) { var n = Number(e.target.value); applyArab(n); saveSetting('ukuranArab', n); });
    $('#setPrev').addEventListener('change', function (e) { lsSet('dalil_prev', e.target.checked ? '1' : '0'); });
    $('#dzTap').addEventListener('click', dzTap);
    $('#setDark').addEventListener('change', function (e) { applyTheme(e.target.checked); saveSetting('modeGelap', e.target.checked ? '1' : '0'); });
    // Segarkan diam-diam saat tab kembali aktif (sinkron antar perangkat)
    document.addEventListener('visibilitychange', function () {
      if (document.visibilityState !== 'visible' || !DalilAPI.getToken()) return;
      if (S.outbox.length) { flush(); return; }
      if (Date.now() - S.lastFetch > 120000 && S.view !== 'form') loadData(true);
    });
  }



  /* ==========================================================
   *  REKAM SUARA -> TEKS (Web Speech API; Chrome/Android)
   * ========================================================== */
  var rec = null, recBtn = null, recTa = null, recBase = '', recActive = false;
  function setMicUI(btn) {
    $$('.mic-btn').forEach(function (b) {
      var on = b === btn; b.classList.toggle('rec', on);
      b.querySelector('i').className = 'bi ' + (on ? 'bi-stop-circle' : 'bi-mic');
      var sp = b.querySelector('span'); if (sp) sp.textContent = on ? 'Berhenti' : (b.getAttribute('data-mic') === 'fArab' ? 'Suara' : 'Rekam suara');
    });
  }
  function stopMic() {
    recActive = false;
    if (rec) { try { rec.stop(); } catch (e) { /* abaikan */ } }
    setMicUI(null);
  }
  function toggleMic(btn) {
    var SR = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SR) { toast('warn', 'Browser ini belum mendukung rekam suara. Gunakan ikon mikrofon pada keyboard HP.'); return; }
    if (recActive && recBtn === btn) { stopMic(); return; }
    if (recActive) stopMic();
    recBtn = btn; recTa = $('#' + btn.getAttribute('data-mic'));
    recBase = recTa.value ? recTa.value.replace(/\s+$/, '') + ' ' : '';
    rec = new SR(); rec.lang = btn.getAttribute('data-lang') || 'id-ID'; rec.continuous = true; rec.interimResults = true;
    rec.onresult = function (e) {
      var t = ''; for (var i = 0; i < e.results.length; i++) t += e.results[i][0].transcript;
      recTa.value = recBase + t.replace(/^\s+/, '');
      recTa.dispatchEvent(new Event('input', { bubbles: true }));
    };
    rec.onerror = function (e) {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') { recActive = false; toast('error', 'Izin mikrofon ditolak. Aktifkan izin mikrofon untuk situs ini di pengaturan browser.'); }
      else if (e.error === 'network') { recActive = false; toast('error', 'Rekam suara butuh koneksi internet.'); }
      else if (e.error === 'language-not-supported') { recActive = false; toast('error', 'Bahasa suara tidak didukung di perangkat ini.'); }
    };
    rec.onend = function () {
      if (recActive) { recBase = recTa.value.replace(/\s+$/, '') + ' '; try { rec.start(); } catch (e) { recActive = false; setMicUI(null); } }
      else setMicUI(null);
    };
    try { recActive = true; rec.start(); setMicUI(btn); toast('info', 'Silakan berbicara…'); } catch (e) { recActive = false; setMicUI(null); }
  }

  /* ==========================================================
   *  AUTH (kata sandi pemilik) & PWA
   * ========================================================== */
  function loginErr(msg) {
    var f = $('#loginField'); f.classList.toggle('invalid', !!msg); $('#loginErr').textContent = msg || '';
  }
  function showLogin(msg) {
    $('#app').hidden = true; $('#gate').hidden = false;
    var u = DalilAPI.gasUrl(); $('#srvUrl').value = u; $('#srvBox').open = !u;
    loginErr(msg || '');
    setTimeout(function () { var p = $('#loginPw'); if (p && u) p.focus(); }, 50);
  }
  function showApp() { $('#gate').hidden = true; $('#app').hidden = false; }
  function authLost() { DalilAPI.clearToken(); showLogin('Sesi berakhir. Silakan masuk kembali.'); }
  function doLogin(ev) {
    ev.preventDefault();
    var url = $('#srvUrl').value.trim(); if (url !== DalilAPI.gasUrl()) DalilAPI.setUrl(url);
    var pw = $('#loginPw').value;
    if (!DalilAPI.gasUrl()) { $('#srvBox').open = true; loginErr('Isi URL backend yang valid (berakhiran /exec).'); return; }
    if (!pw) { loginErr('Masukkan kata sandi.'); return; }
    var b = $('#loginBtn'), old = b.innerHTML; b.disabled = true; b.innerHTML = '<span class="spin"></span> Memeriksa...'; loginErr('');
    DalilAPI.call('auth.login', { password: pw }).then(function (r) {
      DalilAPI.setToken(r.data.token, r.data.exp); $('#loginPw').value = ''; startApp();
    }).catch(function (e) { loginErr(e.message); })
      .then(function () { b.disabled = false; b.innerHTML = old; });
  }
  function wipeLocal() {
    DalilAPI.clearToken(); lsDel(CACHE_KEY); lsDel(OUTBOX_KEY); lsDel(DRAFT_KEY);
    S.outbox = []; S.dalil = []; S.kategori = []; S.pilihan = []; undoMap = {}; S.offline = false; S.failed = 0; syncChip();
  }
  function logout(semua) {
    var warn = S.outbox.length ? ' Ada ' + S.outbox.length + ' perubahan belum terkirim yang akan hilang.' : '';
    confirmBox(semua ? 'Keluar dari semua perangkat?' : 'Keluar?',
      (semua ? 'Semua perangkat harus masuk ulang.' : 'Data catatan di perangkat ini akan dihapus (tetap aman di server).') + warn, 'Keluar', true).then(function (ok) {
      if (!ok) return;
      var p = semua ? DalilAPI.call('auth.logout', { semua: true }).catch(function () { /* tetap keluar lokal */ }) : Promise.resolve();
      p.then(function () { wipeLocal(); showLogin(); });
    });
  }
  function changePw(ev) {
    ev.preventDefault();
    var o = $('#pwOld').value, n = $('#pwNew').value, n2 = $('#pwNew2').value;
    if (!o) { toast('warn', 'Isi kata sandi lama.'); return; }
    if (n !== n2) { toast('warn', 'Kata sandi baru tidak sama.'); return; }
    if (n.length < 10 || !/[A-Za-z]/.test(n) || !/\d/.test(n)) { toast('warn', 'Minimal 10 karakter dan mengandung huruf serta angka.'); return; }
    var b = $('#pwBtn'), old = b.innerHTML; b.disabled = true; b.innerHTML = '<span class="spin"></span>';
    DalilAPI.call('auth.ubahSandi', { lama: o, baru: n }).then(function (r) {
      DalilAPI.setToken(r.data.token, r.data.exp); $('#pwForm').reset();
      toast('success', 'Kata sandi diganti. Perangkat lain harus masuk ulang.');
    }).catch(function (e) { toast('error', e.message); })
      .then(function () { b.disabled = false; b.innerHTML = old; });
  }
  var deferredInstall = null;
  function registerPwa() {
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
      navigator.serviceWorker.register('sw.js').catch(function () { /* abaikan */ });
    }
    window.addEventListener('beforeinstallprompt', function (e) { e.preventDefault(); deferredInstall = e; $('#installBtn').hidden = false; });
    window.addEventListener('appinstalled', function () { deferredInstall = null; $('#installBtn').hidden = true; toast('success', 'Aplikasi terpasang.'); });
    $('#installBtn').addEventListener('click', function () {
      if (!deferredInstall) return;
      deferredInstall.prompt(); deferredInstall.userChoice.then(function () { deferredInstall = null; $('#installBtn').hidden = true; });
    });
    window.addEventListener('online', function () { S.offline = false; syncChip(); if (S.outbox.length) flush(); else if (DalilAPI.getToken()) loadData(true); });
    window.addEventListener('offline', function () { S.offline = true; syncChip(); });
  }
  function bindAuth() {
    $('#loginForm').addEventListener('submit', doLogin);
    $('#loginPw').addEventListener('input', function () { loginErr(''); });
    $('#pwToggle').addEventListener('click', function () {
      var p = $('#loginPw'), show = p.type === 'password'; p.type = show ? 'text' : 'password';
      $('#pwToggle i').className = 'bi ' + (show ? 'bi-eye-slash' : 'bi-eye');
    });
    $('#pwForm').addEventListener('submit', changePw);
    document.addEventListener('click', function (e) { var m = e.target.closest('.mic-btn'); if (m) { e.preventDefault(); toggleMic(m); } });
  }

  function ingest(b) {
    S.dalil = (b.dalil || []).map(prep);
    S.kategori = b.kategori || [];
    S.pilihan = (b.pilihan || []).map(function (p) { return { ID: p.ID, Nama: p.Nama, Item: Array.isArray(p.Item) ? p.Item : String(p.Item || '').split(',').filter(Boolean) }; });
    S.settings = Object.assign(S.settings, b.settings || {});
    S.me = b.me || {};
    S.urls = { folder: b.folderUrl || '', sheet: b.sheetUrl || '' };
    S.lastFetch = Date.now();
  }
  function afterIngest() {
    var email = S.me.email || '';
    $('#ownerMail').textContent = email || '—'; $('#avatar').textContent = (email[0] || 'P').toUpperCase();
    applyArab(Number(S.settings.ukuranArab) || 30);
    if (!lsGet('dalil_theme')) applyTheme(true); else applyTheme(lsGet('dalil_theme') === 'dark');
    fillKatFilter(); fillTagFilter(); syncFilterInputs();
  }
  function loadData(silent) {
    if (S.outbox.length) return Promise.resolve();
    return srv('getInitialData').then(function (r) {
      ingest(r.data); afterIngest(); saveCache(); S.offline = false; syncChip(); renderView(S.view);
    }).catch(function (e) {
      if (e.auth) { authLost(); return; }
      if (e.network) { S.offline = true; syncChip(); if (!silent) toast('warn', 'Offline: belum ada data tersimpan di perangkat ini.'); return; }
      if (!silent) toast('error', 'Gagal memuat data: ' + e.message);
    });
  }
  function startApp() {
    showApp();
    var c = null; try { c = JSON.parse(lsGet(CACHE_KEY) || 'null'); } catch (e) { c = null; }
    if (c && c.dalil) { ingest(c); afterIngest(); }
    go('dashboard', { reset: true });
    syncChip();
    if (S.outbox.length) flush(); else loadData(!!c);
  }
  function init() {
    bind(); bindAuth(); registerPwa(); syncChip();
    if (DalilAPI.getToken()) startApp(); else showLogin();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
