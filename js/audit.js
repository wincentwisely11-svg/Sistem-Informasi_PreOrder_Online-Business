/* audit.js — memasang pencatat audit pada aksi admin (tanpa mengubah store/view lama) + halaman "Audit Log".
   Prinsip: setiap fungsi aksi dibungkus; perilaku aslinya tidak berubah, hasilnya hanya dicatat. */
window.PO = window.PO || {};
PO.views = PO.views || {};

(function () {
  var U = PO.util, S = PO.store, UI = PO.ui, IB = PO.inbox, A = PO.audit, h = U.h;
  var rp = U.rupiah;

  function safe(fn) { return function () { try { return fn.apply(null, arguments); } catch (err) { /* pencatatan tidak boleh mengganggu aksi */ } }; }

  /* before(args) -> konteks sebelum aksi; after(result, ctx, args) -> mencatat */
  function hook(obj, name, before, after) {
    var orig = obj && obj[name];
    if (typeof orig !== 'function') return;
    var b = safe(before || function () { return null; }), a = safe(after);
    obj[name] = function () {
      var ctx = b.apply(null, arguments);
      var res = orig.apply(this, arguments);
      a(res, ctx, Array.prototype.slice.call(arguments));
      return res;
    };
  }

  function prodName(id) { var p = S.productById(id); return p ? p.name : id; }
  function orderTag(o) { return o ? o.code + ' (' + o.customer.name + ')' : '—'; }
  function snap(o) { return o ? { code: o.code, customer: o.customer.name, status: o.status, payment: o.payment, paid: o.paidAmount, due: o.dueDate, proof: o.proofStatus, total: o.total } : null; }

  var STATUS = { unpaid: 'Belum bayar', dp: 'DP / Belum Lunas', paid: 'Lunas' };
  function statusLabel(k) { try { return PO.data.statusMeta(k).label; } catch (err) { return k; } }

  /* ---------- pesanan ---------- */
  hook(S, 'createOrder', null, function (order, _c, args) {
    var input = args[0] || {};
    if (input.source && input.source !== 'manual') return; /* dari pesanan masuk: dicatat saat diterima */
    A.log('order', 'Membuat pesanan', order.code + ' · ' + order.customer.name + ' · ' + prodName(order.productId) + ' × ' + order.qty + ' · total ' + rp(order.total));
  });

  hook(S, 'changeStatus', function (id) { return snap(S.orderById(id)); }, function (res, before, args) {
    if (!res || !before) return;
    A.log('order', 'Mengubah status pesanan', before.code + ' (' + before.customer + '): ' + statusLabel(before.status) + ' → ' + statusLabel(args[1]) + (args[2] ? ' · ' + args[2] : ''));
  });

  hook(S, 'cancelOrder', function (id) { return snap(S.orderById(id)); }, function (res, before, args) {
    if (!res || !before) return;
    A.log('order', 'Membatalkan pesanan', before.code + ' (' + before.customer + ') · alasan: ' + (args[1] || 'Dibatalkan oleh pemilik'));
  });

  hook(S, 'setPayment', function (id) { return snap(S.orderById(id)); }, function (res, before) {
    if (!res || !before) return;
    A.log('order', 'Memperbarui pembayaran', before.code + ' (' + before.customer + '): ' + STATUS[before.payment] + ' ' + rp(before.paid) + ' → ' + STATUS[res.payment] + ' ' + rp(res.paidAmount) + ' via ' + res.paymentMethod);
  });

  hook(S, 'setProof', function (id) { return snap(S.orderById(id)); }, function (res, before) {
    if (!res || !before) return;
    var map = { none: 'dihapus', pending: 'diunggah / menunggu verifikasi', verified: 'diverifikasi', rejected: 'ditolak' };
    A.log('order', 'Bukti pembayaran ' + (map[res.proofStatus] || 'diperbarui'), before.code + ' (' + before.customer + ')');
  });

  hook(S, 'updateOrder', function (id) { return snap(S.orderById(id)); }, function (res, before, args) {
    if (!res || !before) return;
    var patch = args[1] || {};
    if (patch.dueDate && patch.dueDate !== before.due) {
      A.log('order', 'Mengubah estimasi siap', before.code + ' (' + before.customer + '): ' + U.dateID(before.due) + ' → ' + U.dateID(patch.dueDate));
    } else {
      var keys = Object.keys(patch).filter(function (k) { return k !== 'timeline'; });
      if (keys.length) A.log('order', 'Mengubah data pesanan', before.code + ' · field: ' + keys.join(', '));
    }
  });

  hook(S, 'deleteOrder', function (id) { return snap(S.orderById(id)); }, function (_r, before) {
    if (before) A.log('order', 'Menghapus pesanan', before.code + ' (' + before.customer + ') · total ' + rp(before.total));
  });

  /* ---------- batch ---------- */
  hook(S, 'formBatch', null, function (res, _c, args) {
    if (res) A.log('batch', 'Membentuk batch', res.code + ' · ' + prodName(args[0]) + ' · ' + res.count + ' pesanan, ' + res.qty + ' unit' + (args[1] ? ' (dipaksa manual)' : ''));
  });
  hook(S, 'autoBatchAll', null, function (res) {
    (res || []).forEach(function (r) { A.log('batch', 'Batch terbentuk otomatis', r.code + ' · ' + r.count + ' pesanan, ' + r.qty + ' unit'); });
  });

  /* ---------- produk ---------- */
  var PFIELD = { name: 'Nama', category: 'Kategori', price: 'Harga jual', hpp: 'HPP', batchQuota: 'Kuota batch', unit: 'Satuan', poOpen: 'Status PO', poCloseDate: 'Tutup PO', readyDate: 'Estimasi siap', active: 'Aktif' };
  function fmtVal(k, v) {
    if (k === 'price' || k === 'hpp') return rp(v);
    if (k === 'poOpen') return v === false ? 'Tutup' : 'Buka';
    if (k === 'active') return v ? 'Ya' : 'Tidak';
    return v === '' || v === undefined || v === null ? '—' : String(v);
  }

  hook(S, 'addProduct', null, function (p) {
    if (p) A.log('product', 'Menambah produk', p.name + ' · harga ' + rp(p.price) + ' · HPP ' + rp(p.hpp));
  });

  hook(S, 'updateProduct', function (id) { var p = S.productById(id); return p ? JSON.parse(JSON.stringify(p)) : null; }, function (res, before, args) {
    if (!res || !before) return;
    var patch = args[1] || {}, changes = [];
    Object.keys(patch).forEach(function (k) {
      if (k === 'image') { if ((patch.image || '') !== (before.image || '')) changes.push('Gambar diubah'); return; }
      if (!PFIELD[k] || fmtVal(k, patch[k]) === fmtVal(k, before[k])) return;
      changes.push(PFIELD[k] + ': ' + fmtVal(k, before[k]) + ' → ' + fmtVal(k, patch[k]));
    });
    if (changes.length) A.log('product', 'Mengubah produk', before.name + ' · ' + changes.join(' · '));
  });

  hook(S, 'deleteProduct', function (id) { var p = S.productById(id); return p ? p.name : id; }, function (res, name) {
    if (res && res.ok) A.log('product', 'Menghapus produk', name);
  });

  /* ---------- keuangan ---------- */
  hook(S, 'addExpense', null, function (e) {
    if (e) A.log('finance', 'Menambah pengeluaran', e.category + ' · ' + rp(e.amount) + (e.note ? ' · ' + e.note : '') + (e.batchCode ? ' · ' + e.batchCode : ''));
  });
  hook(S, 'deleteExpense', function (id) {
    var e = S.get().expenses.filter(function (x) { return x.id === id; })[0];
    return e ? { id: e.id, category: e.category, amount: e.amount, note: e.note } : null;
  }, function (_r, e) {
    if (e) A.log('finance', 'Menghapus pengeluaran', e.id + ' · ' + e.category + ' · ' + rp(e.amount) + (e.note ? ' · ' + e.note : ''));
  });

  /* ---------- pengaturan & data ---------- */
  hook(S, 'updateSettings', function () { return Object.assign({}, S.get().settings); }, function (res, before, args) {
    var patch = args[0] || {}, changes = [];
    Object.keys(patch).forEach(function (k) {
      if (patch[k] === before[k]) return;
      if (k === 'photo') { changes.push('Foto profil diubah'); return; }
      var o = String(before[k] === undefined ? '—' : before[k]), n = String(patch[k]);
      changes.push(k + ': ' + U.truncate(o, 40) + ' → ' + U.truncate(n, 40));
    });
    if (changes.length) A.log('settings', 'Mengubah pengaturan', changes.join(' · '));
  });

  hook(S, 'applyPreset', null, function (_r, _c, args) { A.log('data', 'Mengganti data dengan preset', 'Preset: ' + args[0] + ' (seluruh pesanan, produk, & pengeluaran diganti).'); });
  hook(S, 'resetDemo', null, function () { A.log('data', 'Reset data demo', 'Seluruh data dikembalikan ke data contoh.'); });
  hook(S, 'clearAll', null, function () { A.log('data', 'Menghapus semua pesanan & pengeluaran', 'Pengosongan seluruh data pesanan dan pengeluaran.'); });

  /* ---------- pesanan masuk ---------- */
  hook(IB, 'update', function (id) { return IB.list().filter(function (r) { return r.id === id; })[0] || null; }, function (_r, before, args) {
    var patch = args[1] || {};
    if (!before) return;
    if (patch.status === 'accepted') A.log('inbox', 'Menerima pesanan masuk', before.id + ' (' + before.name + ') → ' + (patch.orderId || '—') + ' · ' + prodName(before.productId) + ' × ' + before.qty);
    else if (patch.status === 'rejected') A.log('inbox', 'Menolak pesanan masuk', before.id + ' (' + before.name + ') · alasan: ' + (patch.rejectReason || '—'));
  });
  hook(IB, 'add', null, function (rec) {
    if (rec && rec.source === 'whatsapp') A.log('inbox', 'Mengimpor pesanan dari WhatsApp', rec.id + ' (' + rec.name + ') · ' + prodName(rec.productId) + ' × ' + rec.qty);
  });

  /* ---------- ekspor ---------- */
  hook(UI, 'downloadCsv', null, function (_r, _c, args) { A.log('export', 'Mengunduh CSV', String(args[0] || 'data.csv')); });

  /* =================== Halaman Audit Log =================== */
  var f = { q: '', cat: 'all', limit: 100 };

  function catBadge(key) {
    var cls = { auth: 'badge-info', order: 'badge-ok', inbox: 'badge-ok', batch: 'badge-ok', product: 'badge-warn', finance: 'badge-warn', settings: 'badge-mute', data: 'badge-danger', export: 'badge-mute' }[key] || 'badge-mute';
    return h('span', { class: 'badge ' + cls }, A.CATEGORIES[key] || key);
  }

  function filtered() {
    var q = f.q.trim().toLowerCase();
    return A.list().slice().reverse().filter(function (e) {
      if (f.cat !== 'all' && e.category !== f.cat) return false;
      if (!q) return true;
      return (e.actor + ' ' + e.action + ' ' + e.detail).toLowerCase().indexOf(q) >= 0;
    });
  }

  function render() {
    var all = filtered();
    var body = h('div');
    var count = h('span', { class: 'strong' }, all.length + ' aktivitas');

    function paint() {
      var rows = filtered();
      count.textContent = rows.length + ' aktivitas';
      U.clear(body);
      if (!rows.length) {
        body.appendChild(UI.empty('lock', 'Belum ada aktivitas', 'Aktivitas admin akan tercatat otomatis di sini.'));
        return;
      }
      body.appendChild(h('div', { class: 'table-wrap' }, h('table', { class: 'table' },
        h('thead', null, h('tr', null, ['Waktu', 'Admin', 'Kategori', 'Aktivitas', 'Detail'].map(function (t) { return h('th', null, t); }))),
        h('tbody', null, rows.slice(0, f.limit).map(function (e) {
          return h('tr', null,
            h('td', { class: 'nowrap small mono' }, U.dateTimeID(e.at)),
            h('td', { class: 'nowrap' }, e.actor),
            h('td', null, catBadge(e.category)),
            h('td', { class: 'strong' }, e.action),
            h('td', { class: 'small' }, e.detail));
        })))));
      if (rows.length > f.limit) {
        body.appendChild(h('div', { style: 'text-align:center;padding:12px' }, UI.btn('Tampilkan lebih banyak', null, 'btn-ghost btn-sm', function () { f.limit += 100; paint(); })));
      }
    }

    var search = h('input', { class: 'input', placeholder: 'Cari admin, aktivitas, atau detail', value: f.q, onInput: function (e) { f.q = e.target.value; f.limit = 100; paint(); } });
    var catOpts = [{ value: 'all', label: 'Semua kategori' }].concat(Object.keys(A.CATEGORIES).map(function (k) { return { value: k, label: A.CATEGORIES[k] }; }));
    var cat = UI.select(catOpts, f.cat);
    cat.addEventListener('change', function () { f.cat = cat.value; f.limit = 100; paint(); });
    cat.style.marginLeft = 'auto';
    cat.style.maxWidth = '220px';

    paint();

    function exportLog() {
      var rows = [['Waktu', 'Admin', 'Email', 'Kategori', 'Aktivitas', 'Detail']];
      filtered().forEach(function (e) { rows.push([U.dateTimeID(e.at), e.actor, e.email, A.CATEGORIES[e.category] || e.category, e.action, e.detail]); });
      UI.downloadCsv('batchin-audit-log.csv', rows);
    }

    return h('div', null,
      UI.pageHead('Audit Log', 'Riwayat seluruh aktivitas admin. Catatan bersifat permanen dan tidak bisa diubah atau dihapus dari dashboard.', [UI.btn('Unduh CSV', 'download', 'btn-ghost', exportLog)]),
      h('div', { class: 'toolbar' }, h('div', { class: 'search' }, PO.icons.el('search'), search), cat),
      h('div', { class: 'card' }, h('div', { class: 'card-head' }, count), body));
  }

  PO.views.audit = { render: render };
})();
