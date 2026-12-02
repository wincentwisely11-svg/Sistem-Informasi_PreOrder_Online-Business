/* audit-core.js — inti audit log admin: penyimpanan + pencatatan login/logout.
   Berdiri sendiri (hanya butuh localStorage & PO_AUTH) sehingga bisa dimuat di index.html maupun admin.html.
   Catatan hanya bisa ditambah, tidak ada fungsi ubah/hapus. */
window.PO = window.PO || {};
PO.audit = (function () {
  var KEY = 'batchin.audit.v1';
  var MAX = 3000;

  var CATEGORIES = {
    auth: 'Akun',
    order: 'Pesanan',
    inbox: 'Pesanan masuk',
    batch: 'Batch',
    product: 'Produk',
    finance: 'Keuangan',
    settings: 'Pengaturan',
    data: 'Data',
    export: 'Ekspor'
  };

  function read() {
    try { var r = JSON.parse(window.localStorage.getItem(KEY)); return Array.isArray(r) ? r : []; } catch (err) { return []; }
  }
  function write(list) {
    try { window.localStorage.setItem(KEY, JSON.stringify(list)); return true; } catch (err) { return false; }
  }

  function currentActor() {
    var s = null;
    try { s = window.PO_AUTH && PO_AUTH.getSession(); } catch (err) {}
    if (s && s.role === 'admin') return { name: s.name || 'Admin', email: s.email || '' };
    return null;
  }

  /* opts.actor: paksa nama pelaku (dipakai untuk percobaan login gagal). Tanpa opts, hanya sesi admin yang dicatat. */
  function log(category, action, detail, opts) {
    opts = opts || {};
    var who = opts.actor ? { name: opts.actor, email: '' } : currentActor();
    if (!who) return null;
    var list = read();
    var entry = {
      id: 'AUD-' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
      at: new Date().toISOString(),
      actor: who.name,
      email: who.email,
      category: category,
      action: action,
      detail: String(detail || '')
    };
    list.push(entry);
    if (list.length > MAX) list = list.slice(list.length - MAX);
    if (!write(list)) {
      list = list.slice(Math.floor(list.length / 2));
      write(list);
    }
    /* bila halaman Audit Log sedang terbuka, segarkan agar entri terbaru langsung tampil */
    try { if (location.hash === '#audit' && window.PO && PO.app && PO.app.refresh) PO.app.refresh(); } catch (err) {}
    return entry;
  }

  function list() { return read(); }

  /* ---- catat login / logout admin ---- */
  if (window.PO_AUTH) {
    var origLogin = PO_AUTH.login, origLogout = PO_AUTH.logout;
    var admin = PO_AUTH.ADMIN_ACCOUNT || {};
    if (typeof origLogin === 'function') {
      PO_AUTH.login = function (identifier, password) {
        var res = origLogin.apply(this, arguments);
        try {
          if (res && res.ok && res.role === 'admin') {
            log('auth', 'Login admin', 'Berhasil masuk ke dashboard admin.');
          } else if (res && !res.ok) {
            var id = String(identifier || '').trim().toLowerCase();
            if (id && (id === String(admin.email || '').toLowerCase() || id === String(admin.username || '').toLowerCase())) {
              log('auth', 'Login admin gagal', 'Percobaan masuk dengan password salah untuk akun ' + id + '.', { actor: admin.name || id });
            }
          }
        } catch (err) {}
        return res;
      };
    }
    if (typeof origLogout === 'function') {
      PO_AUTH.logout = function () {
        try { log('auth', 'Logout admin', 'Keluar dari dashboard admin.'); } catch (err) {}
        return origLogout.apply(this, arguments);
      };
    }
  }

  return { KEY: KEY, CATEGORIES: CATEGORIES, log: log, list: list };
})();
