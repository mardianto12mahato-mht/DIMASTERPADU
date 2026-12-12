/**
 * SIMAS-TERPADU · app.js — router hash, halaman, formulir, dan cetak.
 * Halaman memakai SimasApi.baca (SWR + batch) dan SimasApi.tulis (_sesudah).
 */
(function (w, d) {
  'use strict';

  var Api = w.SimasApi;
  var CFG = w.SIMAS_CONFIG || {};
  var root = d.getElementById('app');
  var S = { me: null, sekolah: {}, menu: [], badge: {}, gen: 0, ctx: null, segarBoot: false };

  /* ---------- utilitas ---------- */
  function esc(s) {
    return String(s === null || s === undefined ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function rp(n) { return 'Rp ' + Number(n || 0).toLocaleString('id-ID'); }
  function ang(n) { return Number(n || 0).toLocaleString('id-ID'); }
  var BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
  var HARI = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
  function tgl(s) {
    if (!s) return '-';
    var t = String(s).slice(0, 10).split('-');
    if (t.length < 3) return esc(s);
    return Number(t[2]) + ' ' + BULAN[Number(t[1]) - 1].slice(0, 3) + ' ' + t[0];
  }
  function hariTgl(s) {
    var dt = new Date(String(s).slice(0, 10) + 'T00:00:00');
    return HARI[dt.getDay()] + ', ' + dt.getDate() + ' ' + BULAN[dt.getMonth()] + ' ' + dt.getFullYear();
  }
  function hariIni() {
    var t = new Date(); return t.getFullYear() + '-' + ('0' + (t.getMonth() + 1)).slice(-2) + '-' + ('0' + t.getDate()).slice(-2);
  }
  var TONE = { Draft: 'draft', Disetujui: 'success', Terbit: 'success', Dibatalkan: 'danger', Lunas: 'success',
    'Belum Bayar': 'warning', Aktif: 'success', Ya: 'success', Tidak: 'draft', B: 'success', RR: 'warning', RB: 'danger' };
  function pill(s) { return '<span class="pill pill-' + (TONE[s] || 'draft') + '">' + esc(s || '-') + '</span>'; }

  function toast(msg, tone) {
    var t = d.createElement('div');
    t.className = 'toast toast-' + (tone || 'ok');
    t.setAttribute('role', 'status');
    t.textContent = msg;
    d.body.appendChild(t);
    setTimeout(function () { t.remove(); }, 2800);
  }
  function galat(e) { toast((e && e.message) || 'Terjadi kesalahan.', 'bad'); }

  function head(judul, sub, aksi) {
    return '<div class="page-h"><div><h1>' + esc(judul) + '</h1>' + (sub ? '<p>' + sub + '</p>' : '') + '</div>' +
      (aksi ? '<div class="page-a">' + aksi + '</div>' : '') + '</div>';
  }
  function card(judul, isi, aksi) {
    return '<section class="card">' + (judul ? '<div class="card-h"><h2>' + esc(judul) + '</h2>' + (aksi || '') + '</div>' : '') + isi + '</section>';
  }
  function kosong(pesan, aksi) {
    return '<div class="kosong"><p>' + esc(pesan) + '</p>' + (aksi || '') + '</div>';
  }
  function galatBlok(er) {
    return '<div class="kosong bad"><p>' + esc((er && er.message) || 'Data gagal dimuat.') + '</p>' +
      '<button class="btn" data-aksi="muatUlang">Coba lagi</button></div>';
  }

  function tabel(kolom, baris, aksiBaris) {
    if (!baris.length) return kosong('Belum ada data.');
    var h = '<div class="tblwrap" role="region" aria-label="Tabel data" tabindex="0"><table><thead><tr>' +
      kolom.map(function (k) { return '<th scope="col" class="' + (k.num ? 'num' : '') + '">' + esc(k.l) + '</th>'; }).join('') +
      (aksiBaris ? '<th scope="col"><span class="sr">Aksi</span></th>' : '') + '</tr></thead><tbody>';
    baris.forEach(function (r) {
      h += '<tr>' + kolom.map(function (k, i) {
        var isi = k.f(r);
        return i === 0 ? '<th scope="row" class="' + (k.num ? 'num' : '') + '">' + isi + '</th>'
          : '<td class="' + (k.num ? 'num' : '') + '">' + isi + '</td>';
      }).join('') + (aksiBaris ? '<td class="aksi">' + aksiBaris(r) + '</td>' : '') + '</tr>';
    });
    return h + '</tbody></table></div>';
  }

  /* ---------- modal & formulir ---------- */
  function fieldHtml(f, nilai) {
    var id = 'f_' + f.k, req = f.wajib ? ' required aria-required="true"' : '';
    var lbl = '<label for="' + id + '">' + esc(f.l) + (f.wajib ? ' <span class="req" aria-hidden="true">*</span>' : '') + '</label>';
    var ctl;
    if (f.tipe === 'select') {
      ctl = '<select id="' + id + '" name="' + f.k + '"' + req + '>' + f.opsi.map(function (o) {
        var v = o.v !== undefined ? o.v : o, l = o.l !== undefined ? o.l : o;
        return '<option value="' + esc(v) + '"' + (String(v) === String(nilai) ? ' selected' : '') + '>' + esc(l) + '</option>';
      }).join('') + '</select>';
    } else if (f.tipe === 'textarea') {
      ctl = '<textarea id="' + id + '" name="' + f.k + '" rows="3">' + esc(nilai) + '</textarea>';
    } else {
      ctl = '<input id="' + id + '" name="' + f.k + '" type="' + (f.tipe || 'text') + '" value="' + esc(nilai) + '"' +
        (f.ph ? ' placeholder="' + esc(f.ph) + '"' : '') + (f.inputmode ? ' inputmode="' + f.inputmode + '"' : '') +
        (f.maks ? ' maxlength="' + f.maks + '"' : '') + req + ' autocomplete="off">';
    }
    return '<div class="field" data-f="' + f.k + '">' + lbl + ctl + (f.bantu ? '<small>' + esc(f.bantu) + '</small>' : '') + '</div>';
  }

  function ambilForm(f) {
    var o = {};
    Array.prototype.forEach.call(f.querySelectorAll('[name]'), function (el) { o[el.name] = el.value; });
    return o;
  }

  function tampilGalatField(f, fields) {
    Array.prototype.forEach.call(f.querySelectorAll('.field-err'), function (e) { e.remove(); });
    Array.prototype.forEach.call(f.querySelectorAll('[aria-invalid]'), function (e) { e.removeAttribute('aria-invalid'); });
    Object.keys(fields || {}).forEach(function (k) {
      var el = f.querySelector('[name="' + k + '"]');
      if (!el) return;
      el.setAttribute('aria-invalid', 'true');
      var p = d.createElement('div'); p.className = 'field-err'; p.textContent = fields[k];
      el.parentNode.appendChild(p);
    });
  }

  function buka(judul, isi, onSimpan, opsi) {
    opsi = opsi || {};
    var o = d.createElement('div');
    o.className = 'dlg';
    o.innerHTML = '<div class="box" role="dialog" aria-modal="true" aria-labelledby="dlgJudul">' +
      '<div class="box-h"><h2 id="dlgJudul">' + esc(judul) + '</h2><button type="button" class="btn ghost" data-tutup aria-label="Tutup">✕</button></div>' +
      '<form class="box-b" novalidate>' + isi + '</form>' +
      '<div class="box-f"><button type="button" class="btn" data-tutup>' + esc(opsi.batal || 'Tutup') + '</button>' +
      (opsi.tanpaSimpan ? '' : '<button type="submit" form="dlgForm" class="btn primary">' + esc(opsi.tombol || 'Simpan') + '</button>') + '</div></div>';
    var f = o.querySelector('form');
    f.id = 'dlgForm';
    d.body.appendChild(o);
    var prev = d.activeElement;
    function tutup() {
      d.removeEventListener('keydown', esc_);
      o.remove();
      if (prev && prev.focus) prev.focus();
    }
    function esc_(e) { if (e.key === 'Escape') tutup(); }
    d.addEventListener('keydown', esc_);
    o.addEventListener('click', function (e) {
      if (e.target === o || e.target.closest('[data-tutup]')) return tutup();
      var a = e.target.closest('[data-aksi]');
      if (a && opsi.onAksi) opsi.onAksi(a.getAttribute('data-aksi'), { tutup: tutup, el: o }, a);
    });
    if (!opsi.tanpaSimpan) {
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        var btn = o.querySelector('button[type=submit]');
        btn.disabled = true;
        Promise.resolve().then(function () {
          return onSimpan(ambilForm(f), { tutup: tutup, galatField: function (x) { tampilGalatField(f, x); } });
        }).catch(function (er) {
          if (er && er.fields) tampilGalatField(f, er.fields);
          galat(er);
        }).then(function () { if (btn.isConnected) btn.disabled = false; });
      });
    }
    var first = f.querySelector('input:not([type=hidden]),select,textarea');
    if (first) first.focus();
    return { tutup: tutup, el: o };
  }

  function konfirmasi(judul, pesan, aksi, onYa) {
    buka(judul, '<p>' + esc(pesan) + '</p>', function (_, h) {
      return Promise.resolve(onYa()).then(function () { h.tutup(); });
    }, { tombol: aksi || 'Ya, lanjut' });
  }

  /* ---------- kerangka (sidebar & topbar) ---------- */
  var LABEL_MENU = { dashboard: 'Dashboard', amprah: 'Amprah & Kwitansi', belanja: 'Daftar Belanja', inventaris: 'Inventaris & KIR',
    surat: 'Surat & Agenda', kkg: 'Forum KKG', ptk: 'Guru & Tendik', siswa: 'Data Siswa', pengaturan: 'Pengaturan' };

  function kerangka() {
    root.innerHTML = '<a class="lompat" href="#isi">Lompat ke isi</a><div class="shell">' +
      '<aside class="side" id="side" aria-label="Navigasi utama">' +
      '<div class="brand"><span class="logo" aria-hidden="true">S</span><div><b id="bNama">SIMAS-TERPADU</b><small id="bSub">Administrasi Sekolah</small></div></div>' +
      '<nav id="nav" aria-label="Menu"></nav>' +
      '<div class="side-f"><button type="button" class="btn ghost" data-aksi="keluar">Keluar</button></div></aside>' +
      '<div class="main-col"><header class="top"><button type="button" class="btn ghost menu-btn" data-aksi="menu" aria-label="Buka menu" aria-controls="side" aria-expanded="false">☰</button>' +
      '<div class="unit" id="tUnit"></div><div class="user" id="tUser"></div></header>' +
      '<main id="isi" class="isi" tabindex="-1"></main></div></div>';
  }

  function renderShell() {
    if (!d.getElementById('side')) kerangka();
    var s = S.sekolah || {};
    d.getElementById('bNama').textContent = s.singkatan || 'SIMAS-TERPADU';
    d.getElementById('bSub').textContent = s.nama || 'Administrasi Sekolah';
    d.getElementById('tUnit').textContent = s.nama ? s.nama + (s.jenjang ? ' · ' + s.jenjang : '') : '';
    d.getElementById('tUser').textContent = S.me ? S.me.nama + ' · ' + S.me.peran.replace('_', ' ') : '';
    var nav = d.getElementById('nav');
    nav.innerHTML = (S.menu || []).map(function (m) {
      var b = m.id === 'amprah' && S.badge.amprah_draft ? ' <span class="badge" aria-label="' + S.badge.amprah_draft + ' draft menunggu">' + S.badge.amprah_draft + '</span>' : '';
      return '<a href="#/' + m.id + '" data-nav="' + m.id + '">' + esc(m.label || LABEL_MENU[m.id]) + b + '</a>';
    }).join('');
  }

  function tandaMenu(id) {
    Array.prototype.forEach.call(d.querySelectorAll('[data-nav]'), function (a) {
      if (a.getAttribute('data-nav') === id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    });
  }

  function applyBoot(b) {
    S.me = b.me; S.menu = b.menu || []; S.sekolah = b.sekolah || {}; S.badge = b.badge || {};
    Api.Sesi.simpanBoot(b);
    renderShell();
  }

  function muatBoot() {
    return Api.baca('auth.boot', {}).then(function (b) { applyBoot(b); return b; });
  }

  /* ---------- halaman ---------- */
  var HALAMAN = {};

  function bisaAkses(id) {
    return S.menu.some(function (m) { return m.id === id; });
  }

  function aktifkan(ctx) {
    S.ctx = ctx;
    return ctx;
  }

  /* Dashboard */
  HALAMAN.dashboard = {
    judul: 'Dashboard',
    render: function (ctx) {
      return Api.baca('dashboard.ringkasan', {}).then(function (r) {
        if (ctx.basi()) return;
        var kk = r.kkg_terdekat;
        ctx.el.innerHTML = head('Dashboard', 'Ringkasan operasional ' + esc(S.sekolah.nama || ''), '') +
          '<div class="kpi-grid">' +
          kpi('Amprah menunggu persetujuan', ang(r.amprah_draft), r.amprah_draft ? 'warning' : 'success', 'Draft di daftar amprah') +
          kpi('Belanja belum lunas', ang(r.belanja_belum_lunas), r.belanja_belum_lunas ? 'warning' : 'success', 'Status bayar Belum Bayar') +
          kpi('Aset layak pakai', (r.inventaris_layak_persen || 0) + '%', r.inventaris_layak_persen >= 80 ? 'success' : 'warning', ang(r.inventaris_unit) + ' unit terdata') +
          kpi('Agenda KKG terdekat', kk ? tgl(kk.tanggal) : '-', 'draft', kk ? esc(kk.materi) : 'Belum ada jadwal') +
          '</div>' +
          card('Amprah terbaru', tabel([
            { l: 'No. amprah', f: function (x) { return '<span class="mono">' + esc(x.no_amprah) + '</span>'; } },
            { l: 'Kegiatan', f: function (x) { return esc(x.kegiatan); } },
            { l: 'Total', num: true, f: function (x) { return rp(x.total); } },
            { l: 'Status', f: function (x) { return pill(x.status); } },
            { l: 'Tanggal', f: function (x) { return tgl(x.tanggal); } }
          ], r.amprah_terbaru || []), '');
      });
    }
  };

  function kpi(label, nilai, tone, sub) {
    return '<div class="kpi kpi-' + tone + '"><div class="kpi-l">' + esc(label) + '</div><div class="kpi-v num">' + nilai +
      '</div><div class="kpi-s">' + sub + '</div></div>';
  }

  /* CRUD generik untuk data master dan daftar */
  function crudHalaman(cfg) {
    return {
      judul: cfg.judul,
      render: function (ctx) {
        var pilihan = cfg.pilih ? cfg.pilih(ctx.arg) : cfg;
        return Api.baca(pilihan.list, {}).then(function (rows) {
          if (ctx.basi()) return;
          var tampil = rows.filter(function (r) { return r.dihapus !== 'Ya'; });
          if (pilihan.saring) tampil = tampil.filter(pilihan.saring(ctx.arg));
          var tabs = cfg.tabs ? '<nav class="tabs" aria-label="Pilihan">' + cfg.tabs.map(function (t) {
            return '<a href="#/' + cfg.id + '/' + t.id + '" class="' + (t.id === (ctx.arg || cfg.tabs[0].id) ? 'on' : '') + '">' + esc(t.l) + '</a>';
          }).join('') + '</nav>' : '';
          var bisaUbah = (pilihan.ubah || []).indexOf(S.me.peran) >= 0;
          var aksiKepala = bisaUbah ? '<button type="button" class="btn primary" data-aksi="tambah">+ Tambah</button>' : '';
          var aksiBaris = bisaUbah ? function (r) {
            return '<button type="button" class="btn sm" data-aksi="ubah" data-id="' + esc(r.id) + '">Ubah</button> ' +
              '<button type="button" class="btn sm danger-ghost" data-aksi="hapus" data-id="' + esc(r.id) + '">Hapus</button>';
          } : null;
          ctx.el.innerHTML = head(pilihan.judul || cfg.judul, cfg.sub || '', aksiKepala) + tabs +
            card('', tabel(pilihan.kolom, tampil, aksiBaris));
          ctx.aksi = function (a, el) {
            if (a === 'tambah') return formCrud(pilihan, null);
            if (a === 'ubah') return formCrud(pilihan, tampil.filter(function (r) { return r.id === el.getAttribute('data-id'); })[0]);
            if (a === 'hapus') return konfirmasi('Hapus data', 'Data akan disembunyikan dari daftar (arsip tetap tersimpan).', 'Hapus', function () {
              return Api.tulis(pilihan.hapus, { id: el.getAttribute('data-id') }, [[pilihan.list, {}]]).then(function () { toast('Data dihapus'); });
            });
          };
        });
      }
    };
  }

  function formCrud(cfg, row) {
    var isi = '<div class="grid2">' + cfg.form.map(function (f) {
      var nilai = row ? row[f.k] : (f.def !== undefined ? f.def : '');
      return fieldHtml(f, nilai);
    }).join('') + '</div>';
    buka(row ? 'Ubah ' + cfg.nama : 'Tambah ' + cfg.nama, isi, function (data, h) {
      if (row) data.id = row.id;
      return Api.tulis(cfg.simpan, data, [[cfg.list, {}]]).then(function () { h.tutup(); toast('Data tersimpan'); });
    });
  }

  var OPSI_STATUS_BAYAR = [{ v: 'Belum Bayar', l: 'Belum Bayar' }, { v: 'Lunas', l: 'Lunas' }];
  var OPSI_YA_TIDAK = [{ v: 'Ya', l: 'Ya' }, { v: 'Tidak', l: 'Tidak' }];
  var KATEGORI_BLJ = [{ id: '1', l: 'Belanja Barang' }, { id: '2', l: 'Belanja Modal Peralatan & Mesin' }, { id: '3', l: 'Belanja Aset Lainnya (Buku)' }];
  var RUANG = [{ v: 'Ruang Kelas', l: 'Ruang Kelas' }, { v: 'Ruang Guru & TU', l: 'Ruang Guru & TU' }, { v: 'Perpustakaan', l: 'Perpustakaan' },
    { v: 'Laboratorium', l: 'Laboratorium' }, { v: 'UKS & Fasilitas Umum', l: 'UKS & Fasilitas Umum' }];

  var CRUD_PTK = {
    id: 'ptk', judul: 'Guru & Tendik', nama: 'Guru/Tendik', list: 'ptk.list', simpan: 'ptk.simpan', hapus: 'ptk.hapus',
    ubah: ['ADMIN', 'STAF_TU'], sub: 'Data induk pendidik dan tenaga kependidikan. Dipakai sebagai daftar pegawai pada amprah.',
    kolom: [
      { l: 'Nama', f: function (r) { return esc(r.nama); } },
      { l: 'NIP', f: function (r) { return '<span class="mono">' + esc(r.nip || '-') + '</span>'; } },
      { l: 'Jabatan', f: function (r) { return esc(r.jabatan || '-'); } },
      { l: 'Status', f: function (r) { return esc(r.status_kepegawaian || '-'); } },
      { l: 'Aktif', f: function (r) { return pill(r.aktif || 'Ya'); } }
    ],
    form: [
      { k: 'nama', l: 'Nama lengkap', wajib: true },
      { k: 'nip', l: 'NIP', bantu: '18 digit, atau - bila tidak ada', inputmode: 'numeric' },
      { k: 'jabatan', l: 'Jabatan' },
      { k: 'pangkat', l: 'Pangkat/Golongan' },
      { k: 'status_kepegawaian', l: 'Status kepegawaian', tipe: 'select', opsi: ['PNS', 'PPPK', 'GTY', 'GTT', 'Honorer'].map(function (x) { return { v: x, l: x }; }) },
      { k: 'no_hp', l: 'No. HP', inputmode: 'tel' },
      { k: 'aktif', l: 'Status aktif', tipe: 'select', opsi: OPSI_YA_TIDAK, def: 'Ya' }
    ]
  };

  var CRUD_SISWA = {
    id: 'siswa', judul: 'Data Siswa', nama: 'Siswa', list: 'siswa.list', simpan: 'siswa.simpan', hapus: 'siswa.hapus',
    ubah: ['ADMIN', 'STAF_TU'], sub: 'Master siswa untuk surat keterangan dan persuratan kesiswaan.',
    kolom: [
      { l: 'Nama', f: function (r) { return esc(r.nama); } },
      { l: 'NISN', f: function (r) { return '<span class="mono">' + esc(r.nisn) + '</span>'; } },
      { l: 'Kelas', f: function (r) { return esc(r.kelas || '-'); } },
      { l: 'Orang tua', f: function (r) { return esc(r.nama_ortu || '-'); } }
    ],
    form: [
      { k: 'nama', l: 'Nama lengkap', wajib: true },
      { k: 'nisn', l: 'NISN', wajib: true, bantu: '10 digit', inputmode: 'numeric', maks: 10 },
      { k: 'kelas', l: 'Kelas', ph: 'mis. VI-A' },
      { k: 'jenis_kelamin', l: 'Jenis kelamin', tipe: 'select', opsi: [{ v: 'L', l: 'Laki-laki' }, { v: 'P', l: 'Perempuan' }] },
      { k: 'ttl', l: 'Tempat, tanggal lahir', ph: 'Kab. Contoh, 1 Jan 2015' },
      { k: 'nama_ortu', l: 'Nama orang tua/wali' },
      { k: 'alamat', l: 'Alamat', tipe: 'textarea' }
    ]
  };

  var CRUD_BELANJA = {
    id: 'belanja', judul: 'Daftar Belanja Barang', nama: 'transaksi belanja', list: 'belanja.list', simpan: 'belanja.simpan',
    hapus: 'belanja.hapus', ubah: ['ADMIN', 'BENDAHARA'], sub: 'Pencatatan pesanan, pengiriman, dan status bayar (SIPLah/BOSP).',
    tabs: [{ id: '1', l: 'Belanja Barang' }, { id: '2', l: 'Belanja Modal' }, { id: '3', l: 'Aset Lainnya' }],
    pilih: function () { return CRUD_BELANJA_CFG; },
    saring: function (arg) { return function (r) { return !arg || String(r.kategori_tab) === arg; }; },
    kolom: [
      { l: 'Kode', f: function (r) { return '<span class="mono">' + esc(r.kode_transaksi || '-') + '</span>'; } },
      { l: 'Rincian', f: function (r) { return esc(r.rincian); } },
      { l: 'Pesanan', num: true, f: function (r) { return ang(r.pesanan); } },
      { l: 'Datang', num: true, f: function (r) { return ang(r.datang); } },
      { l: 'Kurang', num: true, f: function (r) { return '<span class="' + (Number(r.kurang) ? 'txt-warn' : '') + '">' + ang(r.kurang) + '</span>'; } },
      { l: 'Jumlah nilai', num: true, f: function (r) { return rp(r.jumlah_nilai); } },
      { l: 'Status bayar', f: function (r) { return pill(r.status_bayar); } }
    ],
    form: [
      { k: 'kode_transaksi', l: 'Kode transaksi' },
      { k: 'kategori_tab', l: 'Kategori', wajib: true, tipe: 'select', opsi: KATEGORI_BLJ.map(function (k) { return { v: k.id, l: k.l }; }) },
      { k: 'sumber_dana', l: 'Sumber dana', tipe: 'select', opsi: ['BOSP Reguler', 'BOSP Daerah', 'BOSP Kinerja', 'Lainnya'].map(function (x) { return { v: x, l: x }; }), def: 'BOSP Reguler' },
      { k: 'tahun', l: 'Tahun anggaran', def: String(new Date().getFullYear()) },
      { k: 'rincian', l: 'Rincian barang/jasa', wajib: true },
      { k: 'pesanan', l: 'Jumlah pesanan', wajib: true, tipe: 'number', def: 0 },
      { k: 'datang', l: 'Jumlah datang', tipe: 'number', def: 0 },
      { k: 'harga_satuan', l: 'Harga satuan (Rp)', wajib: true, tipe: 'number', def: 0 },
      { k: 'tgl_pesan', l: 'Tanggal pesan', tipe: 'date' },
      { k: 'nomor_siplah', l: 'Nomor SIPLah' },
      { k: 'penyedia', l: 'Penyedia' },
      { k: 'status_bayar', l: 'Status bayar', tipe: 'select', opsi: OPSI_STATUS_BAYAR, def: 'Belum Bayar' },
      { k: 'tgl_bayar', l: 'Tanggal bayar', tipe: 'date' },
      { k: 'keterangan', l: 'Keterangan', tipe: 'textarea' }
    ]
  };
  var CRUD_BELANJA_CFG = { list: 'belanja.list', simpan: 'belanja.simpan', hapus: 'belanja.hapus', judul: 'Daftar Belanja Barang', kolom: CRUD_BELANJA.kolom, form: CRUD_BELANJA.form, nama: 'transaksi belanja', ubah: CRUD_BELANJA.ubah, saring: CRUD_BELANJA.saring };

  var CRUD_INV = {
    id: 'inventaris', judul: 'Inventaris & KIR', nama: 'barang', list: 'inv.list', simpan: 'inv.simpan', hapus: 'inv.hapus',
    ubah: ['ADMIN', 'BENDAHARA', 'STAF_TU'], sub: 'Buku induk inventaris dan kondisi barang per ruangan (SIBAS).',
    kolom: [
      { l: 'Kode', f: function (r) { return '<span class="mono">' + esc(r.kode_barang) + '</span>'; } },
      { l: 'Nama item', f: function (r) { return esc(r.nama_item); } },
      { l: 'Ruangan', f: function (r) { return esc(r.kategori_ruangan || '-'); } },
      { l: 'Unit', num: true, f: function (r) { return ang(r.jumlah); } },
      { l: 'Total nilai', num: true, f: function (r) { return rp(r.total_nilai); } },
      { l: 'Kondisi', f: function (r) { return pill(r.kondisi) + ' <span class="kecil">' + esc(r.status_kelayakan || '') + '</span>'; } }
    ],
    form: [
      { k: 'kode_barang', l: 'Kode barang', wajib: true },
      { k: 'nama_item', l: 'Nama item', wajib: true },
      { k: 'kategori_ruangan', l: 'Ruangan', tipe: 'select', opsi: RUANG },
      { k: 'tahun_perolehan', l: 'Tahun perolehan' },
      { k: 'sumber_dana', l: 'Sumber dana' },
      { k: 'jumlah', l: 'Jumlah unit', tipe: 'number', def: 1 },
      { k: 'harga_satuan', l: 'Harga satuan (Rp)', tipe: 'number', def: 0 },
      { k: 'kondisi', l: 'Kondisi', wajib: true, tipe: 'select', def: 'B', opsi: [{ v: 'B', l: 'B · Layak Pakai' }, { v: 'RR', l: 'RR · Perlu Perbaikan' }, { v: 'RB', l: 'RB · Usul Penghapusan' }] }
    ]
  };

  var CRUD_JADWAL = {
    id: 'kkg', judul: 'Forum KKG', nama: 'jadwal KKG', list: 'kkg.list', simpan: 'kkg.simpan', hapus: 'kkg.hapus',
    ubah: ['ADMIN', 'KEPSEK', 'STAF_TU'], sub: 'Jadwal pertemuan, materi, dan tutor forum KKG/KKKS.',
    kolom: [
      { l: 'Tanggal', f: function (r) { return tgl(r.tanggal); } },
      { l: 'Jam', f: function (r) { return esc(r.jam || '-'); } },
      { l: 'Materi', f: function (r) { return esc(r.materi); } },
      { l: 'Tutor', f: function (r) { return esc(r.tutor || '-'); } },
      { l: 'Tempat', f: function (r) { return esc(r.tempat || r.sekolah_tuan_rumah || '-'); } }
    ],
    form: [
      { k: 'tanggal', l: 'Tanggal', wajib: true, tipe: 'date' },
      { k: 'jam', l: 'Jam', ph: 'mis. 08.00–11.00' },
      { k: 'materi', l: 'Materi', wajib: true },
      { k: 'tutor', l: 'Tutor/narasumber' },
      { k: 'tempat', l: 'Tempat' },
      { k: 'sekolah_tuan_rumah', l: 'Sekolah tuan rumah' },
      { k: 'catatan', l: 'Catatan', tipe: 'textarea' }
    ]
  };

  var CRUD_JEJARING = {
    id: 'kkg', judul: 'Jejaring KKG/KKKS', nama: 'sekolah jejaring', list: 'jejaring.list', simpan: 'jejaring.simpan', hapus: 'jejaring.hapus',
    ubah: ['ADMIN', 'KEPSEK', 'STAF_TU'], sub: 'Sekolah anggota jejaring forum.',
    kolom: [
      { l: 'Sekolah', f: function (r) { return esc(r.nama_sekolah); } },
      { l: 'NPSN', f: function (r) { return '<span class="mono">' + esc(r.npsn || '-') + '</span>'; } },
      { l: 'Kepala sekolah', f: function (r) { return esc(r.kepala || '-'); } },
      { l: 'Alamat', f: function (r) { return esc(r.alamat || '-'); } }
    ],
    form: [
      { k: 'nama_sekolah', l: 'Nama sekolah', wajib: true },
      { k: 'npsn', l: 'NPSN', inputmode: 'numeric' },
      { k: 'kepala', l: 'Kepala sekolah' },
      { k: 'alamat', l: 'Alamat', tipe: 'textarea' },
      { k: 'aktif', l: 'Aktif', tipe: 'select', opsi: OPSI_YA_TIDAK, def: 'Ya' }
    ]
  };

  HALAMAN.ptk = crudHalaman(CRUD_PTK);
  HALAMAN.siswa = crudHalaman(CRUD_SISWA);
  HALAMAN.belanja = crudHalaman(CRUD_BELANJA);
  HALAMAN.inventaris = crudHalaman(CRUD_INV);
  HALAMAN.kkg = crudHalaman({
    id: 'kkg', judul: 'Forum KKG', sub: 'Jadwal pertemuan dan jejaring sekolah.',
    tabs: [{ id: 'jadwal', l: 'Jadwal & Materi' }, { id: 'jejaring', l: 'Jejaring Sekolah' }],
    pilih: function (arg) { return arg === 'jejaring' ? CRUD_JEJARING : CRUD_JADWAL; }
  });

  /* Amprah & kwitansi */
  var BULAN_OPSI = BULAN.map(function (b) { return { v: b, l: b }; });

  HALAMAN.amprah = {
    judul: 'Amprah & Kwitansi',
    render: function (ctx) {
      return Api.baca('amprah.list', {}).then(function (rows) {
        if (ctx.basi()) return;
        var bisaBuat = ['ADMIN', 'BENDAHARA'].indexOf(S.me.peran) >= 0;
        ctx.el.innerHTML = head('Amprah & Kwitansi Honor/Transport', 'Penyusunan amprah, persetujuan Kepala Sekolah (Setuju Bayar), dan penerbitan kwitansi F4.',
          bisaBuat ? '<button type="button" class="btn primary" data-aksi="buat">+ Buat amprah</button>' : '') +
          card('Daftar amprah', tabel([
            { l: 'No. amprah', f: function (r) { return '<span class="mono">' + esc(r.no_amprah) + '</span>'; } },
            { l: 'Kegiatan', f: function (r) { return esc(r.kegiatan); } },
            { l: 'Bulan', f: function (r) { return esc(r.bulan); } },
            { l: 'Total', num: true, f: function (r) { return rp(r.total); } },
            { l: 'Status', f: function (r) { return pill(r.status); } },
            { l: 'Dibuat', f: function (r) { return tgl(r.dibuat); } }
          ], rows, function (r) {
            return '<button type="button" class="btn sm" data-aksi="lihat" data-id="' + esc(r.id) + '">Lihat</button>';
          }));
        ctx.aksi = function (a, el) {
          if (a === 'buat') return formAmprah();
          if (a === 'lihat') return detailAmprah(el.getAttribute('data-id'));
        };
      });
    }
  };

  function formAmprah() {
    Api.baca('ptk.list', {}).then(function (ptk) {
      var aktif = ptk.filter(function (p) { return p.aktif !== 'Tidak' && p.dihapus !== 'Ya'; });
      if (!aktif.length) { toast('Tambahkan Guru/Tendik terlebih dahulu.', 'bad'); return; }
      var opsiPtk = aktif.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.nama) + '</option>'; }).join('');
      var barisHtml = function () {
        return '<div class="baris-amp" data-baris><div class="field"><label>Pegawai</label><select name="ptk_id" required>' + opsiPtk + '</select></div>' +
          '<div class="field"><label>Volume (hari/kali)</label><input name="volume" type="number" min="1" value="1" required></div>' +
          '<div class="field"><label>Harga satuan (Rp)</label><input name="harga_satuan" type="number" min="0" value="0" required></div>' +
          '<button type="button" class="btn ghost sm" data-aksi="hapusBaris" aria-label="Hapus baris">Hapus</button></div>';
      };
      var isi = '<div class="grid2">' +
        fieldHtml({ k: 'kegiatan', l: 'Kegiatan', wajib: true, ph: 'mis. Transport KKG Gugus 02' }, '') +
        fieldHtml({ k: 'bulan', l: 'Bulan', wajib: true, tipe: 'select', opsi: BULAN_OPSI }, BULAN[new Date().getMonth()]) +
        fieldHtml({ k: 'sumber_dana', l: 'Sumber dana', tipe: 'select', opsi: ['BOSP Reguler', 'BOSP Daerah', 'BOSP Kinerja', 'Lainnya'].map(function (x) { return { v: x, l: x }; }) }, 'BOSP Reguler') +
        fieldHtml({ k: 'kode_rekening', l: 'Kode rekening belanja', ph: 'mis. 5.1.02.04.01.0003' }, '') +
        '</div><h3 class="h3-sm">Daftar pegawai</h3><div id="daftarBaris">' + barisHtml() + '</div>' +
        '<button type="button" class="btn" data-aksi="tambahBaris">+ Tambah pegawai</button>' +
        '<p class="kecil" id="ringkasTotal" aria-live="polite"></p>';
      var m = buka('Buat amprah', isi, function (data, h) {
        var baris = Array.prototype.map.call(m.el.querySelectorAll('[data-baris]'), function (b) {
          return {
            ptk_id: b.querySelector('[name=ptk_id]').value,
            volume: b.querySelector('[name=volume]').value,
            harga_satuan: b.querySelector('[name=harga_satuan]').value
          };
        });
        data.baris = baris;
        return Api.tulis('amprah.buat', data, [['amprah.list', {}]]).then(function (r) {
          h.tutup();
          toast('Amprah ' + r.data.no_amprah + ' dibuat sebagai Draft');
        });
      }, {
        tombol: 'Simpan sebagai Draft',
        onAksi: function (a, h, el) {
          if (a === 'tambahBaris') m.el.querySelector('#daftarBaris').insertAdjacentHTML('beforeend', barisHtml());
          if (a === 'hapusBaris') {
            var semua = m.el.querySelectorAll('[data-baris]');
            if (semua.length > 1) el.closest('[data-baris]').remove();
          }
        }
      });
    }, galat);
  }

  function detailAmprah(id) {
    Api.baca('amprah.detail', { id: id }).then(function (r) {
      var h = r.header, bolehSetujui = S.me.peran === 'KEPSEK' && h.status === 'Draft' && h.dibuat_oleh !== S.me.id;
      var bolehKw = ['ADMIN', 'BENDAHARA'].indexOf(S.me.peran) >= 0 && h.status === 'Disetujui' && !r.kwitansi;
      var baris = tabel([
        { l: 'Nama', f: function (x) { return esc(x.nama_ptk); } },
        { l: 'Volume', num: true, f: function (x) { return ang(x.volume); } },
        { l: 'Harga', num: true, f: function (x) { return rp(x.harga_satuan); } },
        { l: 'Total', num: true, f: function (x) { return rp(x.total); } },
        { l: 'PPh 21', num: true, f: function (x) { return rp(x.pph21); } },
        { l: 'Diterima', num: true, f: function (x) { return rp(x.diterima); } }
      ], r.baris);
      var aksi = '';
      if (bolehSetujui) aksi += '<button type="button" class="btn ok" data-aksi="setujui">Setuju Bayar</button> ';
      if (bolehKw) aksi += '<button type="button" class="btn primary" data-aksi="kwitansi">Terbitkan kwitansi</button> ';
      if (r.kwitansi) aksi += '<a class="btn primary" href="#/kwitansi/' + esc(r.kwitansi.id) + '">Lihat kwitansi F4</a> ';
      var isi = '<dl class="info-grid"><div><dt>No. amprah</dt><dd class="mono">' + esc(h.no_amprah) + '</dd></div>' +
        '<div><dt>Kegiatan</dt><dd>' + esc(h.kegiatan) + '</dd></div><div><dt>Bulan</dt><dd>' + esc(h.bulan) + '</dd></div>' +
        '<div><dt>Sumber dana</dt><dd>' + esc(h.sumber_dana || '-') + '</dd></div><div><dt>Status</dt><dd>' + pill(h.status) + '</dd></div>' +
        '<div><dt>Total</dt><dd class="num">' + rp(h.total) + '</dd></div></dl>' + baris +
        (aksi ? '<div class="aksi-grup">' + aksi + '</div>' : '');
      buka('Amprah ' + h.no_amprah, isi, null, {
        tanpaSimpan: true, batal: 'Tutup',
        onAksi: function (a, hd) {
          if (a === 'setujui') {
            Api.tulis('amprah.setujui', { id: id }, [['amprah.detail', { id: id }], ['amprah.list', {}]]).then(function () {
              hd.tutup(); toast('Amprah disetujui. Nominal terkunci.');
            }).catch(galat);
          }
          if (a === 'kwitansi') {
            Api.tulis('kwitansi.buat', { amprah_id: id }, [['amprah.detail', { id: id }], ['amprah.list', {}]]).then(function (res) {
              hd.tutup(); toast('Kwitansi ' + res.data.no_kwitansi + ' terbit');
              location.hash = '#/kwitansi/' + res.data.id;
            }).catch(galat);
          }
        }
      });
    }).catch(galat);
  }

  function urlVerifikasi(kode) {
    var u = new URL(CFG.VERIFIKASI_URL || 'verifikasi.html', location.href);
    u.searchParams.set('k', kode);
    return u.toString();
  }

  function qrUrl(data) {
    return 'https://api.qrserver.com/v1/create-qr-code/?size=110x110&margin=0&data=' + encodeURIComponent(data);
  }

  HALAMAN.kwitansi = {
    judul: 'Kwitansi',
    render: function (ctx) {
      return Api.baca('kwitansi.get', { id: ctx.arg }).then(function (r) {
        if (ctx.basi()) return;
        var k = r.kwitansi, s = r.sekolah, kop = r.kop;
        var kodeLink = urlVerifikasi(k.kode_verifikasi);
        var baris = r.baris.map(function (x) { return '<tr><td>' + esc(x.nama_ptk) + '</td><td class="num">' + rp(x.diterima) + '</td></tr>'; }).join('');
        ctx.el.innerHTML = '<div class="no-print">' + head('Kwitansi ' + k.no_kwitansi, 'Format F4 landscape (215 × 330 mm). Gunakan Cetak untuk PDF.',
          '<button type="button" class="btn" data-aksi="cetak">Cetak / PDF</button> <a class="btn" href="#/amprah">Kembali</a>') + '</div>' +
          '<article class="f4 kwitansi" aria-label="Kwitansi pembayaran">' +
          '<header class="kop"><div class="kop-t">' + (kop.baris1 ? '<div>' + esc(kop.baris1) + '</div>' : '') +
          '<div class="kop-n">' + esc(s.dinas || 'Dinas Pendidikan') + '</div><div class="kop-s">' + esc(s.nama) + '</div>' +
          '<div class="kop-a">NPSN ' + esc(s.npsn) + (s.kab_kota ? ' · ' + esc(s.kab_kota) : '') + '</div></div></header>' +
          '<div class="garis-ganda" aria-hidden="true"></div>' +
          '<h2 class="judul-doc">KWITANSI PEMBAYARAN</h2>' +
          '<div class="kw-grid"><div class="kw-l">No. bukti</div><div class="mono">' + esc(k.no_kwitansi) + '</div>' +
          '<div class="kw-l">Sudah terima dari</div><div>Bendahara BOSP ' + esc(s.nama) + '</div>' +
          '<div class="kw-l">Uang sejumlah</div><div class="terbilang">' + esc(k.terbilang) + '</div>' +
          '<div class="kw-l">Untuk pembayaran</div><div>' + esc(k.untuk_pembayaran) + '</div></div>' +
          '<table class="kw-rinci"><thead><tr><th>Nama penerima</th><th class="num">Diterima</th></tr></thead><tbody>' + baris + '</tbody>' +
          '<tfoot><tr><th>Jumlah</th><th class="num">' + rp(k.jumlah) + '</th></tr></tfoot></table>' +
          '<div class="kw-ttd"><div><p>Mengetahui, Kepala Sekolah</p><div class="ttd-ruang"></div><b>' + esc(r.ttd.kepsek.nama) + '</b><small>NIP ' + esc(r.ttd.kepsek.nip) + '</small></div>' +
          '<div><p>Lunas dibayar, Bendahara BOSP</p><div class="ttd-ruang"></div><b>' + esc(r.ttd.bendahara.nama) + '</b><small>NIP ' + esc(r.ttd.bendahara.nip) + '</small></div>' +
          '<div class="qr-blok"><img src="' + qrUrl(kodeLink) + '" width="90" height="90" alt="QR verifikasi dokumen"><small>Verifikasi: ' + esc(k.kode_verifikasi) + '</small></div></div>' +
          '</article>';
        ctx.aksi = function (a) { if (a === 'cetak') w.print(); };
      });
    }
  };

  /* Persuratan TU */
  var FIELD_TEMPLATE = {
    ket_aktif_siswa: [{ k: 'nama', l: 'Nama siswa', wajib: true }, { k: 'kelas', l: 'Kelas' }, { k: 'keperluan', l: 'Keperluan', wajib: true }],
    tugas: [{ k: 'nama', l: 'Nama pegawai', wajib: true }, { k: 'kegiatan', l: 'Kegiatan', wajib: true }],
    undangan_rapat: [{ k: 'acara', l: 'Nama acara', wajib: true }, { k: 'tempat', l: 'Tempat' }, { k: 'waktu', l: 'Waktu' }],
    ket_aktif_ptk: [{ k: 'nama', l: 'Nama PTK', wajib: true }, { k: 'nip', l: 'NIP' }, { k: 'keperluan', l: 'Keperluan', wajib: true }]
  };

  HALAMAN.surat = {
    judul: 'Surat & Agenda',
    render: function (ctx) {
      var tab = ctx.arg || 'buat';
      if (S.me.peran === 'KEPSEK') tab = 'daftar';   // KEPSEK hanya memantau arsip surat
      var tabs = '<nav class="tabs" aria-label="Pilihan surat">' +
        [['buat', 'Buat surat'], ['daftar', 'Daftar surat']].map(function (t) {
          return '<a href="#/surat/' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</a>';
        }).join('') + '</nav>';
      return Promise.all([Api.baca('surat.templates', {}), Api.baca('surat.list', {}), Api.baca('sekolah.get', {})]).then(function (h) {
        if (ctx.basi()) return;
        var tmpl = h[0], daftar = h[1], sk = h[2];
        if (tab === 'daftar') {
          ctx.el.innerHTML = head('Surat & Agenda', 'Arsip surat keluar dan status verifikasi.', '') + tabs +
            card('Surat keluar', tabel([
              { l: 'Nomor', f: function (r) { return '<span class="mono">' + esc(r.nomor) + '</span>'; } },
              { l: 'Perihal', f: function (r) { return esc(r.perihal); } },
              { l: 'Tanggal', f: function (r) { return tgl(r.tanggal); } },
              { l: 'Status', f: function (r) { return pill(r.status); } }
            ], daftar, function (r) {
              return '<a class="btn sm" href="#/cetak-surat/' + esc(r.id) + '">Cetak</a> ' +
                (S.me.peran === 'ADMIN' && r.status === 'Terbit' ? '<button type="button" class="btn sm danger-ghost" data-aksi="batal" data-id="' + esc(r.id) + '">Batalkan</button>' : '');
            }));
          ctx.aksi = function (a, el) {
            if (a === 'batal') konfirmasi('Batalkan surat', 'Surat akan ditandai Dibatalkan dan tidak lagi tampil sah di halaman verifikasi.', 'Batalkan surat', function () {
              return Api.tulis('surat.batal', { id: el.getAttribute('data-id') }, [['surat.list', {}]]).then(function () { toast('Surat dibatalkan'); });
            });
          };
          return;
        }
        var opsi = tmpl.map(function (t) { return { v: t.id, l: t.label }; });
        var nilaiTgl = hariIni();
        ctx.el.innerHTML = head('Surat & Agenda', 'Surat dinas dengan nomor otomatis 400.3.x dan QR verifikasi publik.', '') + tabs +
          '<div class="split"><section class="card"><div class="card-h"><h2>Data surat</h2></div><form id="fSurat" class="box-b" novalidate>' +
          '<div class="grid2">' + fieldHtml({ k: 'template', l: 'Jenis surat', tipe: 'select', opsi: opsi, wajib: true }, tmpl[0].id) +
          fieldHtml({ k: 'tanggal', l: 'Tanggal surat', tipe: 'date', wajib: true }, nilaiTgl) +
          fieldHtml({ k: 'tujuan', l: 'Tujuan / kepada' }, '') +
          fieldHtml({ k: 'perihal', l: 'Perihal', wajib: true }, '') +
          fieldHtml({ k: 'penandatangan', l: 'Penandatangan', wajib: true }, sk.nama_kepsek || '') + '</div>' +
          '<h3 class="h3-sm">Isian sesuai jenis surat</h3><div class="grid2" id="isianDyn"></div>' +
          '<div class="aksi-grup"><button type="submit" class="btn primary">Terbitkan surat</button></div></form></section>' +
          '<section class="card"><div class="card-h"><h2>Pratinjau nomor</h2></div><div class="box-b" aria-live="polite">' +
          '<p class="kecil">Nomor akan dibuat saat surat diterbitkan.</p><p class="nomor-pv mono" id="nomorPv">—</p>' +
          '<p class="kecil" id="ketNomor"></p></div></section></div><div id="hasilSurat"></div>';

        var f = d.getElementById('fSurat');
        function isianUntuk(id) {
          var fl = FIELD_TEMPLATE[id] || [];
          d.getElementById('isianDyn').innerHTML = fl.map(function (x) { return fieldHtml(x, ''); }).join('');
        }
        function pratinjau() {
          var t = f.template.value, tgl2 = f.tanggal.value;
          var kls = (tmpl.filter(function (x) { return x.id === t; })[0] || {}).kls || '5';
          if (!tgl2) return;
          Api.baca('surat.nomor', { klasifikasi: kls, tanggal: tgl2 }).then(function (r) {
            d.getElementById('nomorPv').textContent = r.nomor;
          }).catch(function () { });
        }
        isianUntuk(tmpl[0].id);
        pratinjau();
        f.template.addEventListener('change', function () { isianUntuk(f.template.value); pratinjau(); });
        f.tanggal.addEventListener('change', function () {
          if (f.tanggal.value) d.getElementById('ketNomor').textContent = hariTgl(f.tanggal.value);
          pratinjau();
        });
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          var data = ambilForm(f), isian = {};
          (FIELD_TEMPLATE[data.template] || []).forEach(function (x) { isian[x.k] = data[x.k] || ''; });
          var t = data.template, kls = (tmpl.filter(function (x) { return x.id === t; })[0] || {}).kls || '5';
          var payload = {
            klasifikasi: kls, template: t, tujuan: data.tujuan, perihal: data.perihal, tanggal: data.tanggal,
            hari_tanggal: hariTgl(data.tanggal), penandatangan: data.penandatangan, isian: isian
          };
          var btn = f.querySelector('button[type=submit]'); btn.disabled = true;
          Api.tulis('surat.buat', payload, [['surat.list', {}]]).then(function (r) {
            var v = urlVerifikasi(r.data.kode_verifikasi);
            d.getElementById('hasilSurat').innerHTML = card('Surat diterbitkan', '<div class="hasil-surat">' +
              '<img src="' + qrUrl(v) + '" width="110" height="110" alt="QR verifikasi surat"><div>' +
              '<p class="kecil">Nomor surat</p><p class="mono nomor-besar">' + esc(r.data.nomor) + '</p>' +
              '<p><a href="' + esc(v) + '" target="_blank" rel="noopener">Buka halaman verifikasi</a></p>' +
              '<p><a class="btn primary" href="#/cetak-surat/' + esc(r.data.id) + '">Cetak surat</a></p></div></div>');
            toast('Surat ' + r.data.nomor + ' diterbitkan');
            pratinjau();
          }).catch(function (er) {
            if (er.fields) tampilGalatField(f, er.fields);
            galat(er);
          }).then(function () { btn.disabled = false; });
        });
      });
    }
  };

  HALAMAN['cetak-surat'] = {
    judul: 'Cetak surat',
    render: function (ctx) {
      return Promise.all([Api.baca('surat.list', {}), Api.baca('sekolah.get', {}), Api.baca('surat.templates', {})]).then(function (h) {
        if (ctx.basi()) return;
        var r = h[0].filter(function (x) { return x.id === ctx.arg; })[0];
        if (!r) { ctx.el.innerHTML = kosong('Surat tidak ditemukan.'); return; }
        var s = h[1], isi = r.isian || {};
        var kodeLink = urlVerifikasi(r.kode_verifikasi);
        ctx.el.innerHTML = '<div class="no-print">' + head('Cetak surat ' + r.nomor, 'Format A4 portrait. Gunakan Cetak untuk PDF.',
          '<button type="button" class="btn" data-aksi="cetak">Cetak / PDF</button> <a class="btn" href="#/surat/daftar">Kembali</a>') + '</div>' +
          '<article class="a4 surat" aria-label="Surat dinas">' +
          '<header class="kop"><div class="kop-t"><div class="kop-n">' + esc(s.dinas || 'Dinas Pendidikan') + '</div><div class="kop-s">' + esc(s.nama) + '</div>' +
          '<div class="kop-a">' + esc(s.alamat || '') + (s.kab_kota ? ' · ' + esc(s.kab_kota) : '') + '</div></div></header>' +
          '<div class="garis-ganda" aria-hidden="true"></div>' +
          '<p class="nomor-surat">Nomor : ' + esc(r.nomor) + '</p>' +
          '<h2 class="judul-doc">' + esc(judulTemplate(r.template)) + '</h2>' +
          '<div class="isi-surat">' + badanSurat(r.template, isi, r) + '</div>' +
          '<div class="ttd-surat"><div class="qr-blok"><img src="' + qrUrl(kodeLink) + '" width="90" height="90" alt="QR verifikasi surat"><small>Verifikasi: ' + esc(r.kode_verifikasi) + '</small></div>' +
          '<div class="ttd-kanan"><p>' + esc(r.hari_tanggal || hariTgl(r.tanggal)) + '</p><p>Kepala Sekolah,</p><div class="ttd-ruang"></div><b>' + esc(r.penandatangan) + '</b></div></div>' +
          '</article>';
        ctx.aksi = function (a) { if (a === 'cetak') w.print(); };
      });
    }
  };

  function judulTemplate(id) {
    return { ket_aktif_siswa: 'SURAT KETERANGAN AKTIF BELAJAR', tugas: 'SURAT TUGAS', undangan_rapat: 'UNDANGAN RAPAT', ket_aktif_ptk: 'SURAT KETERANGAN AKTIF' }[id] || 'SURAT DINAS';
  }

  function badanSurat(id, x, r) {
    var p = '<p>';
    if (id === 'tugas') return p + 'Kepala sekolah menugaskan <b>' + esc(x.nama) + '</b> untuk melaksanakan kegiatan <b>' + esc(x.kegiatan) + '</b>.</p>' + p + 'Demikian surat tugas ini dibuat untuk dilaksanakan dengan sebaik-baiknya.</p>';
    if (id === 'undangan_rapat') return p + 'Dengan hormat, kami mengundang Bapak/Ibu untuk menghadiri <b>' + esc(x.acara) + '</b>, pada <b>' + esc(x.waktu) + '</b>, bertempat di <b>' + esc(x.tempat) + '</b>.</p>' + p + 'Atas perhatian dan kehadirannya, kami ucapkan terima kasih.</p>';
    var nama = id === 'ket_aktif_siswa' ? 'Siswa' : 'PTK';
    var kel = id === 'ket_aktif_siswa' ? '<p>Yang bertanda tangan di bawah ini, Kepala sekolah menerangkan bahwa:</p>' +
      '<table class="ket"><tr><td>Nama</td><td>: <b>' + esc(x.nama) + '</b></td></tr><tr><td>Kelas</td><td>: ' + esc(x.kelas || '-') + '</td></tr></table>' :
      '<p>Yang bertanda tangan di bawah ini, Kepala sekolah menerangkan bahwa:</p>' +
      '<table class="ket"><tr><td>Nama</td><td>: <b>' + esc(x.nama) + '</b></td></tr><tr><td>NIP</td><td>: ' + esc(x.nip || '-') + '</td></tr></table>';
    return kel + p + 'Adalah benar aktif pada tahun ajaran ' + esc(String(r.tanggal).slice(0, 4)) + ' dan dibuat untuk keperluan <b>' + esc(x.keperluan) + '</b>.</p>' + p + 'Demikian surat keterangan ini dibuat untuk dapat dipergunakan sebagaimana mestinya.</p>';
  }

  /* Pengaturan: sekolah & pengguna */
  var SEKOLAH_FORM = [
    { k: 'npsn', l: 'NPSN', wajib: true, inputmode: 'numeric' },
    { k: 'nama', l: 'Nama satuan pendidikan', wajib: true },
    { k: 'singkatan', l: 'Singkatan (tampil di sidebar)' },
    { k: 'jenjang', l: 'Jenjang', wajib: true, tipe: 'select', opsi: ['SD', 'MI', 'SMP', 'MTs', 'SMA', 'MA', 'SMK'].map(function (x) { return { v: x, l: x }; }) },
    { k: 'status', l: 'Status', wajib: true, tipe: 'select', opsi: ['Negeri', 'Swasta'].map(function (x) { return { v: x, l: x }; }) },
    { k: 'alamat', l: 'Alamat lengkap', tipe: 'textarea' },
    { k: 'kab_kota', l: 'Kabupaten/Kota' },
    { k: 'provinsi', l: 'Provinsi' },
    { k: 'dinas', l: 'Dinas pendidikan / kop atas', bantu: 'Contoh: Dinas Pendidikan Kabupaten Contoh' },
    { k: 'kop_baris1', l: 'Baris kop tambahan (opsional)' },
    { k: 'tahun_aktif', l: 'Tahun anggaran aktif', wajib: true, inputmode: 'numeric' },
    { k: 'pagu_bosp', l: 'Pagu BOSP setahun (Rp)', tipe: 'number' },
    { k: 'nama_kepsek', l: 'Nama kepala sekolah' },
    { k: 'nip_kepsek', l: 'NIP kepala sekolah', inputmode: 'numeric' },
    { k: 'nama_bendahara', l: 'Nama bendahara BOSP' },
    { k: 'nip_bendahara', l: 'NIP bendahara', inputmode: 'numeric' },
    { k: 'kode_surat', l: 'Kode sekolah untuk nomor surat', bantu: 'Contoh: SDN039TU. Dipakai di nomor 400.3.x' },
    { k: 'pph21_persen', l: 'Tarif PPh 21 (%)', tipe: 'number', bantu: 'Isi sesuai ketentuan juknis; 0 bila tidak dipotong' },
    { k: 'pph21_batas', l: 'Batas nilai kena PPh 21 (Rp)', tipe: 'number' }
  ];

  HALAMAN.pengaturan = {
    judul: 'Pengaturan',
    render: function (ctx) {
      var tab = ctx.arg || 'sekolah';
      var tabs = '<nav class="tabs" aria-label="Pengaturan">' + [['sekolah', 'Identitas sekolah'], ['pengguna', 'Pengguna & peran']]
        .map(function (t) { return '<a href="#/pengaturan/' + t[0] + '" class="' + (t[0] === tab ? 'on' : '') + '">' + t[1] + '</a>'; }).join('') + '</nav>';
      if (tab === 'pengguna') {
        return Promise.all([Api.baca('pengguna.list', {}), Api.baca('ptk.list', {})]).then(function (h) {
          if (ctx.basi()) return;
          var rows = h[0];
          ctx.el.innerHTML = head('Pengaturan', 'Akun dan peran. Hanya ADMIN yang dapat mengubah.', '<button type="button" class="btn primary" data-aksi="tambah">+ Tambah pengguna</button>') + tabs +
            card('Pengguna', tabel([
              { l: 'Nama', f: function (r) { return esc(r.nama); } },
              { l: 'Email', f: function (r) { return esc(r.email); } },
              { l: 'Peran', f: function (r) { return '<span class="mono">' + esc(r.peran) + '</span>'; } },
              { l: 'Aktif', f: function (r) { return pill(r.aktif); } },
              { l: 'Login terakhir', f: function (r) { return tgl(r.login_terakhir); } }
            ], rows, function (r) {
              return '<button type="button" class="btn sm" data-aksi="ubah" data-id="' + esc(r.id) + '">Ubah</button>';
            }));
          ctx.aksi = function (a, el) {
            if (a === 'tambah') return formPengguna(null, h[1]);
            if (a === 'ubah') return formPengguna(rows.filter(function (r) { return r.id === el.getAttribute('data-id'); })[0], h[1]);
          };
        });
      }
      return Api.baca('sekolah.get', {}).then(function (s) {
        if (ctx.basi()) return;
        var bisa = S.me.peran === 'ADMIN';
        ctx.el.innerHTML = head('Pengaturan', 'Identitas sekolah dipakai pada kop surat, kwitansi, dan verifikasi.', '') + tabs +
          card('Identitas sekolah', '<form id="fSekolah" class="box-b" novalidate><div class="grid2">' +
            SEKOLAH_FORM.map(function (f) { return fieldHtml(f, s[f.k]); }).join('') + '</div>' +
            (bisa ? '<div class="aksi-grup"><button type="submit" class="btn primary">Simpan identitas</button></div>' : '<p class="kecil">Hanya ADMIN yang dapat mengubah.</p>') + '</form>');
        var f = d.getElementById('fSekolah');
        if (!bisa) { Array.prototype.forEach.call(f.querySelectorAll('input,select,textarea'), function (el) { el.disabled = true; }); return; }
        f.addEventListener('submit', function (e) {
          e.preventDefault();
          var data = ambilForm(f), btn = f.querySelector('button[type=submit]');
          btn.disabled = true;
          Api.tulis('sekolah.simpan', data, [['sekolah.get', {}], ['auth.boot', {}]]).then(function (r) {
            if (r.sesudah[1]) applyBoot(r.sesudah[1]);
            toast('Identitas sekolah disimpan');
          }).catch(function (er) { if (er.fields) tampilGalatField(f, er.fields); galat(er); }).then(function () { btn.disabled = false; });
        });
      });
    }
  };

  function formPengguna(row, ptk) {
    var opsiPtk = [{ v: '', l: '— tidak terkait —' }].concat(ptk.map(function (p) { return { v: p.id, l: p.nama }; }));
    var isi = '<div class="grid2">' +
      fieldHtml({ k: 'nama', l: 'Nama', wajib: true }, row ? row.nama : '') +
      fieldHtml({ k: 'email', l: 'Email (akun Google atau login)', wajib: true, tipe: 'email' }, row ? row.email : '') +
      fieldHtml({ k: 'peran', l: 'Peran', wajib: true, tipe: 'select', opsi: ['ADMIN', 'KEPSEK', 'BENDAHARA', 'STAF_TU', 'GURU', 'KOMITE'].map(function (x) { return { v: x, l: x }; }) }, row ? row.peran : 'STAF_TU') +
      fieldHtml({ k: 'aktif', l: 'Status', tipe: 'select', opsi: [{ v: 'Ya', l: 'Aktif' }, { v: 'Tidak', l: 'Nonaktif' }] }, row ? row.aktif : 'Ya') +
      fieldHtml({ k: 'ptk_id', l: 'Dikaitkan dengan PTK', tipe: 'select', opsi: opsiPtk }, row ? row.ptk_id : '') +
      fieldHtml({ k: 'pin', l: row ? 'PIN baru (kosongkan bila tidak diubah)' : 'PIN awal (6 digit)', maks: 6, inputmode: 'numeric', wajib: !row, bantu: 'Pengguna masuk dengan email dan PIN ini.' }, '') +
      '</div>';
    buka(row ? 'Ubah pengguna' : 'Tambah pengguna', isi, function (data, h) {
      if (row) data.id = row.id;
      return Api.tulis('pengguna.simpan', data, [['pengguna.list', {}]]).then(function () { h.tutup(); toast('Pengguna tersimpan'); });
    });
  }

  /* ---------- login ---------- */
  function tampilLogin() {
    S.me = null;
    S.menu = [];
    root.innerHTML = '<main class="login" id="isi-login"><section class="login-card" aria-labelledby="lgJudul">' +
      '<div class="brand-l"><span class="logo" aria-hidden="true">S</span><div><b>SIMAS-TERPADU</b><small>Administrasi Sekolah Terpadu</small></div></div>' +
      '<h1 id="lgJudul">Masuk</h1><p class="kecil">Gunakan email dan PIN 6 digit dari admin sekolah.</p>' +
      '<p class="kecil" id="lgBantuan">Login pertama: email = akun Google pemilik proyek Apps Script. PIN awal tercetak di Log eksekusi saat setupAppEnvironment dijalankan (atau jalankan resetPinAdmin() untuk PIN baru).</p>' +
      '<form id="fLogin" novalidate><div class="field"><label for="lgEmail">Email</label>' +
      '<input id="lgEmail" name="email" type="email" required autocomplete="username" autofocus></div>' +
      '<div class="field"><label for="lgPin">PIN</label><input id="lgPin" name="pin" type="password" inputmode="numeric" maxlength="6" required autocomplete="current-password"></div>' +
      '<p class="galat-blok" id="lgGalat" role="alert" hidden></p>' +
      '<button type="submit" class="btn primary blok">Masuk</button></form></section></main>';
    var f = d.getElementById('fLogin');
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var btn = f.querySelector('button'), g = d.getElementById('lgGalat');
      g.hidden = true; btn.disabled = true; btn.textContent = 'Memeriksa…';
      Api.tulis('auth.login', { email: f.email.value, pin: f.pin.value }, [['auth.boot', {}]]).then(function (r) {
        var boot = r.sesudah[0];
        if (!boot) return muatBoot().then(function () { location.hash = '#/dashboard'; });
        applyBoot(boot);
        if (location.hash === '#/dashboard') rute();
        else location.hash = '#/dashboard';   // hashchange memanggil rute()
      }).catch(function (er) {
        g.textContent = er.message || 'Masuk gagal.'; g.hidden = false;
        f.pin.value = ''; f.pin.focus();
      }).then(function () { btn.disabled = false; btn.textContent = 'Masuk'; });
    });
  }

  /* ---------- router ---------- */
  function rute() {
    var h = (location.hash || '').replace(/^#\/?/, '');
    var bagian = h.split('/'), id = bagian[0] || 'dashboard', arg = bagian[1] || '';
    if (!Api.Sesi.token()) return tampilLogin();

    if (!S.me) {
      var tersimpan = Api.Sesi.boot();
      if (tersimpan) applyBoot(tersimpan);
      else return muatBoot().then(rute, function (er) {
        if (er && er.code === 'AUTH_REQUIRED') return tampilLogin();
        root.innerHTML = '<main class="isi kosong bad" id="isi"><p>' + esc(er.message || 'Gagal memuat.') + '</p></main>';
      });
    }
    if (!S.segarBoot) {
      S.segarBoot = true;
      Api.baca('auth.boot', {}).then(applyBoot, function () { });
    }
    if (id === 'login') { location.hash = '#/dashboard'; return; }
    if (!HALAMAN[id]) { location.hash = '#/dashboard'; return; }
    if (id !== 'cetak-surat' && id !== 'kwitansi' && !bisaAkses(id) && id !== 'dashboard') {
      toast('Anda tidak memiliki akses ke halaman itu.', 'bad');
      location.hash = '#/dashboard';
      return;
    }
    if (!d.getElementById('side')) renderShell();
    tandaMenu(id);
    tampilHalaman(HALAMAN[id], arg, id);
  }

  function tampilHalaman(P, arg, id) {
    var g = ++S.gen;
    var isi = d.getElementById('isi');
    isi.setAttribute('aria-busy', 'true');
    var ctx = {
      arg: arg, el: isi, id: id, aksi: null,
      basi: function () { return g !== S.gen; }
    };
    S.ctx = ctx;
    var tSk = setTimeout(function () {
      if (g === S.gen) isi.innerHTML = '<div class="skel" aria-hidden="true"><div class="sk h"></div><div class="sk"></div><div class="sk"></div></div>';
    }, 90);
    Promise.resolve().then(function () { return P.render(ctx); }).then(function () {
      clearTimeout(tSk);
      if (g === S.gen) isi.removeAttribute('aria-busy');
    }, function (er) {
      clearTimeout(tSk);
      if (g !== S.gen) return;
      if (er && er.code === 'AUTH_REQUIRED') return tampilLogin();
      isi.innerHTML = galatBlok(er);
      isi.removeAttribute('aria-busy');
    });
  }

  /* Klik global: aksi halaman & muat ulang */
  var segarTimer = null;
  d.addEventListener('click', function (e) {
    var a = e.target.closest('[data-aksi]');
    if (!a) {
      if (e.target.closest('a[href^="#/"]') && w.innerWidth < 900) d.getElementById('side').classList.remove('open');
      return;
    }
    var nama = a.getAttribute('data-aksi');
    if (nama === 'keluar') return keluar();
    if (nama === 'menu') {
      var side = d.getElementById('side'), buka2 = side.classList.toggle('open');
      a.setAttribute('aria-expanded', buka2 ? 'true' : 'false');
      return;
    }
    if (nama === 'muatUlang') return rute();
    if (S.ctx && S.ctx.aksi) S.ctx.aksi(nama, a, e);
  });

  function keluar() {
    Api.tulis('auth.logout', {}, null).catch(function () { }).then(function () {
      Api.Sesi.hapus(); Api.bersihkan(); S.segarBoot = false;
      location.hash = '#/login';
      tampilLogin();
    });
  }

  /* Data berubah di latar → muat ulang halaman aktif (tidak mengganggu modal) */
  w.addEventListener('simas:data', function () {
    clearTimeout(segarTimer);
    segarTimer = setTimeout(function () {
      if (S.ctx && !d.querySelector('.dlg') && S.ctx.id) {
        var P = HALAMAN[S.ctx.id];
        if (P) P.render(S.ctx).catch(function () { });
      }
    }, 150);
  });

  w.addEventListener('simas:sesi-habis', function () {
    S.me = null; Api.Sesi.hapus();
    toast('Sesi berakhir. Silakan masuk kembali.', 'bad');
    location.hash = '#/login';
    tampilLogin();
  });

  w.addEventListener('hashchange', function () {
    if (!/^#\/login/.test(location.hash)) rute();
  });

  /* Layar awal */
  rute();
})(window, document);
