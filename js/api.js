/**
 * SIMAS-TERPADU · api.js — klien REST ke GAS.
 * - POST text/plain (tanpa preflight CORS)
 * - Baca: cache stale-while-revalidate + penggabung batch (1 POST per tik)
 * - Tulis: invalidasi cache, lalu isi ulang dari _sesudah (tanpa panggilan tambahan)
 * - Token disimpan di sessionStorage (per tab)
 */
(function (w) {
  'use strict';

  var CFG = w.SIMAS_CONFIG || {};
  var TTL = 30000;
  var KUNCI_TOKEN = 'simas_token';
  var KUNCI_BOOT = 'simas_boot';

  function ApiError(code, message, fields) {
    this.code = code || 'SERVER';
    this.message = message || 'Terjadi kesalahan.';
    this.fields = fields || null;
  }
  ApiError.prototype = Object.create(Error.prototype);

  var Sesi = {
    token: function () { try { return sessionStorage.getItem(KUNCI_TOKEN) || ''; } catch (e) { return ''; } },
    simpanToken: function (t) { try { sessionStorage.setItem(KUNCI_TOKEN, t); } catch (e) { } },
    boot: function () { try { return JSON.parse(sessionStorage.getItem(KUNCI_BOOT) || 'null'); } catch (e) { return null; } },
    simpanBoot: function (b) { try { sessionStorage.setItem(KUNCI_BOOT, JSON.stringify(b)); } catch (e) { } },
    hapus: function () {
      try { sessionStorage.removeItem(KUNCI_TOKEN); sessionStorage.removeItem(KUNCI_BOOT); } catch (e) { }
    }
  };

  var cache = {};
  var inflight = {};
  var antre = null;

  function kunci(action, payload) { return action + '|' + JSON.stringify(payload || {}); }
  function delay(ms) { return new Promise(function (ok) { setTimeout(ok, ms); }); }

  /* Satu POST ke GAS. Baca & SERVER_BUSY diulang otomatis; tulis tidak pernah diulang saat jaringan putus. */
  function kirimReq(req, bolehUlang) {
    var url = String(CFG.GAS_API_URL || '');
    if (!/^https:\/\/script\.google\.com\/macros\/s\/[\w-]+\/exec$/.test(url)) {
      return Promise.reject(new ApiError('KONFIG', 'Alamat server belum diisi. Edit js/config.js: GAS_API_URL = URL /exec dari Apps Script, lalu unggah ulang.'));
    }
    var coba = 0;
    function jalan() {
      var ctrl = w.AbortController ? new AbortController() : null;
      var timer = setTimeout(function () { if (ctrl) ctrl.abort(); }, 45000);
      return fetch(CFG.GAS_API_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(req),
        signal: ctrl ? ctrl.signal : undefined
      }).then(function (r) {
        clearTimeout(timer);
        if (!r.ok) throw new ApiError('JARINGAN', 'Server tidak merespons (HTTP ' + r.status + ').');
        return r.text();
      }, function (err) {
        clearTimeout(timer);
        throw new ApiError('JARINGAN', err && err.name === 'AbortError'
          ? 'Server lambat merespons. Coba lagi.' : 'Tidak dapat terhubung ke server.');
      }).then(function (t) {
        var res;
        try { res = JSON.parse(t); } catch (e) { throw new ApiError('FORMAT', 'Respons server tidak valid. Periksa URL /exec.'); }
        return res;
      }).then(function (res) {
        if (!res.ok && res.error && res.error.code === 'SERVER_BUSY' && coba < 2) {
          coba++; return delay(700 * coba).then(jalan);
        }
        return res;
      }, function (err) {
        if (bolehUlang && coba < 2) { coba++; return delay(600 * coba).then(jalan); }
        throw err;
      });
    }
    return jalan();
  }

  function periksaRes(res, action) {
    if (res.tokenBaru) Sesi.simpanToken(res.tokenBaru);
    if (!res.ok) {
      var e = res.error || {};
      if (e.code === 'AUTH_REQUIRED' && action !== 'auth.login') {
        Sesi.hapus();
        w.dispatchEvent(new CustomEvent('simas:sesi-habis', { detail: e.message }));
      }
      throw new ApiError(e.code, e.message, e.fields);
    }
    return res;
  }

  /* Penggabung baca: semua baca dalam tik yang sama → satu 'batch' */
  function kurasAntre() {
    var q = antre;
    antre = null;
    for (var i = 0; i < q.length; i += 10) {
      (function (paket) {
        var req = {
          action: 'batch', token: Sesi.token(),
          payload: { calls: paket.map(function (j) { return { action: j.a, payload: j.p }; }) }
        };
        kirimReq(req, true).then(function (res) {
          if (!res.ok) throw new ApiError(res.error && res.error.code, res.error && res.error.message);
          res.data.forEach(function (r, idx) {
            var j = paket[idx];
            if (r.tokenBaru) Sesi.simpanToken(r.tokenBaru);
            if (r.ok) j.ok(r.data);
            else {
              if (r.error && r.error.code === 'AUTH_REQUIRED') periksaRes(r, j.a);
              j.gagal(new ApiError(r.error && r.error.code, r.error && r.error.message, r.error && r.error.fields));
            }
          });
        }).catch(function (er) { paket.forEach(function (j) { j.gagal(er); }); });
      })(q.slice(i, i + 10));
    }
  }

  function ambilBaru(action, payload) {
    return new Promise(function (ok, gagal) {
      if (!antre) { antre = []; setTimeout(kurasAntre, 0); }
      antre.push({ a: action, p: payload || {}, ok: ok, gagal: gagal });
    });
  }

  function segarkan(action, payload, k) {
    if (inflight[k]) return inflight[k];
    var p = ambilBaru(action, payload).then(function (d) {
      delete inflight[k];
      var lama = cache[k];
      cache[k] = { d: d, t: Date.now() };
      if (lama && JSON.stringify(lama.d) !== JSON.stringify(d)) {
        w.dispatchEvent(new CustomEvent('simas:data', { detail: { action: action } }));
      }
      return d;
    }, function (er) { delete inflight[k]; throw er; });
    inflight[k] = p;
    return p;
  }

  /* BACA: tampilkan cache seketika; revalidasi di latar bila basi. */
  function baca(action, payload) {
    var k = kunci(action, payload), e = cache[k];
    if (e && Date.now() - e.t < TTL) return Promise.resolve(e.d);
    if (e) { segarkan(action, payload, k).catch(function () { }); return Promise.resolve(e.d); }
    return segarkan(action, payload, k);
  }

  /* TULIS: kirim perubahan; daftar _sesudah langsung mengisi cache; cache lain dibuang. */
  function tulis(action, payload, sesudah) {
    var req = { action: action, token: Sesi.token(), payload: Object.assign({}, payload || {}) };
    if (sesudah) req.payload._sesudah = sesudah;
    return kirimReq(req, false).then(function (res) {
      periksaRes(res, action);
      if (res.data && res.data.token) Sesi.simpanToken(res.data.token);
      cache = {};
      var hasil = [];
      (res.sesudah || []).forEach(function (r, i) {
        var q = sesudah && sesudah[i];
        if (q && r.ok) cache[kunci(q[0], q[1])] = { d: r.data, t: Date.now() };
        hasil.push(r.ok ? r.data : null);
      });
      return { data: res.data, sesudah: hasil };
    });
  }

  function bersihkan() { cache = {}; inflight = {}; }

  w.SimasApi = {
    ApiError: ApiError,
    Sesi: Sesi,
    baca: baca,
    tulis: tulis,
    bersihkan: bersihkan
  };
})(window);
