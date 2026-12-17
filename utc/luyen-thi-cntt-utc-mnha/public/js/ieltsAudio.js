/* ieltsAudio.js — AUDIO BÀI NGHE IELTS MÃ HOÁ: tải lên (admin) + tải/giải mã/phát (sinh viên).
 *
 * Giống ảnh mã hoá (quizEncImage.js) nhưng file audio lớn nên được CẮT KHUNG ≤ 2MB, mỗi khung mã hoá riêng (AES-256-GCM):
 *   khung = "QAU1"(4) | index(4,BE) | total(4,BE) | salt(16) | iv(12) | tag(16) | ciphertext     AAD = "QAU1"|index|total
 *   khoá  = máy chủ cấp theo salt (HKDF từ ENCRYPTION_MASTER_KEY; khoá gốc không rời máy chủ) — services/quizAudioCryptoService.js
 *
 *   IeltsAudio.upload(file, { base:'/admin/ielts/audio', onProgress(pct, msg) }) → Promise<manifest>
 *        manifest = { enc:true, id, frames:[url…], mime, bytes, name }  → lưu vào part.audio của đề
 *   IeltsAudio.load(manifest, { keysUrl:'/api/ielts-audio/keys', onProgress }) → Promise<blobUrl>   (gán vào <audio src>)
 *   IeltsAudio.lock(audioEl) → { unlock(), lock() }   chặn tua / đổi tốc độ (như quizAudioLock.js, cho NHIỀU player trên một trang)
 */
(function () {
    'use strict';
    var root = typeof window !== 'undefined' ? window : this;
    if (root.IeltsAudio) return;

    var MAGIC = [0x51, 0x41, 0x55, 0x31];                 // "QAU1"
    var HEAD = 56;
    var FRAME_BYTES = 2 * 1024 * 1024;
    var MAX_FRAMES = 40;
    var subtle = function () { return root.crypto && root.crypto.subtle; };

    function doFetch() { return (root.MnhaData && root.MnhaData.fetch) || (typeof fetch === 'function' ? fetch : root.fetch); }
    function toB64u(u8) {
        var s = ''; for (var i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]);
        return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    }
    function fromB64u(str) {
        var b = atob(String(str).replace(/-/g, '+').replace(/_/g, '/'));
        var u = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) u[i] = b.charCodeAt(i);
        return u;
    }
    function aadOf(index, total) {
        var a = new Uint8Array(12); a.set(MAGIC, 0);
        var dv = new DataView(a.buffer); dv.setUint32(4, index); dv.setUint32(8, total);
        return a;
    }
    function sniff(u) {
        if (u.length < 12) return '';
        var s4 = String.fromCharCode(u[0], u[1], u[2], u[3]);
        if (s4.slice(0, 3) === 'ID3') return 'audio/mpeg';
        if (u[0] === 0xff && (u[1] & 0xe0) === 0xe0) return (u[1] & 0x06) === 0 ? 'audio/aac' : 'audio/mpeg';
        if (s4 === 'RIFF' && String.fromCharCode(u[8], u[9], u[10], u[11]) === 'WAVE') return 'audio/wav';
        if (s4 === 'OggS') return 'audio/ogg';
        if (String.fromCharCode(u[4], u[5], u[6], u[7]) === 'ftyp') return 'audio/mp4';
        if (s4 === 'fLaC') return 'audio/flac';
        return '';
    }
    function jsonFetch(url, opt) {
        opt = opt || {};
        var o = { method: opt.method || 'POST', credentials: 'same-origin', cache: 'no-store', headers: { Accept: 'application/json' } };
        if (opt.json !== undefined) { o.headers['Content-Type'] = 'application/json'; o.body = JSON.stringify(opt.json); }
        if (opt.raw) { o.headers['Content-Type'] = 'application/octet-stream'; o.body = opt.raw; }
        return doFetch()(url, o).then(function (r) {
            return r.text().then(function (t) {
                var j = null; try { j = JSON.parse(t); } catch (e) { j = null; }
                if (!r.ok || !j || j.success === false) {
                    var err = new Error((j && j.message) || ('Máy chủ trả lỗi HTTP ' + r.status)); err.status = r.status; throw err;
                }
                return j;
            });
        });
    }
    function pool(items, limit, fn) {
        var out = new Array(items.length), next = 0, failed = null;
        function run() {
            if (failed || next >= items.length) return Promise.resolve();
            var i = next++;
            return Promise.resolve(fn(items[i], i)).then(function (v) { out[i] = v; return run(); }, function (e) { failed = e; throw e; });
        }
        var workers = []; for (var w = 0; w < Math.min(limit, items.length); w++) workers.push(run());
        return Promise.all(workers).then(function () { return out; });
    }
    function retry(fn, times) {
        return fn().catch(function (e) {
            if (times <= 0 || (e && e.status && e.status >= 400 && e.status < 500 && e.status !== 429)) throw e;
            return new Promise(function (r) { setTimeout(r, 700); }).then(function () { return retry(fn, times - 1); });
        });
    }

    // ================= TẢI LÊN =================
    /** Khung đã mã hoá → PUT thẳng GitHub (token tạm). Trả { url }. */
    function putDirect(base, meta, frame) {
        meta.size = frame.length;
        return jsonFetch(base + '/direct-init', { json: meta }).then(function (init) {
            return new Promise(function (ok, no) {
                var r = new FileReader();
                r.onload = function () { ok(String(r.result).split(',')[1] || ''); };
                r.onerror = function () { no(new Error('Không đọc được khung audio')); };
                r.readAsDataURL(new Blob([frame]));
            }).then(function (content) {
                var gh = init.gh;
                var url = 'https://api.github.com/repos/' + encodeURIComponent(gh.owner) + '/' + encodeURIComponent(gh.repo) + '/contents/' + init.path.split('/').map(encodeURIComponent).join('/');
                return fetch(url, {
                    method: 'PUT', headers: { Authorization: 'Bearer ' + gh.token, Accept: 'application/vnd.github+json', 'Content-Type': 'application/json' },
                    body: JSON.stringify({ message: '[Quiz audio enc] ' + init.path, content: content, branch: gh.branch })
                });
            }).then(function (res) {
                if (!res.ok) throw new Error('GitHub từ chối (HTTP ' + res.status + ')');
                return jsonFetch(base + '/direct-done', { json: { ticket: init.ticket } });
            });
        });
    }

    var directOff = false;      // chưa bật / không dùng được → khỏi thử lại trong phiên này
    function upload(file, opts) {
        opts = opts || {};
        var base = opts.base || '/admin/ielts/audio';
        var progress = opts.onProgress || function () {};
        if (!subtle()) return Promise.reject(new Error('Trình duyệt không hỗ trợ mã hoá (cần HTTPS).'));
        if (!file || !file.size) return Promise.reject(new Error('Chưa chọn file audio.'));
        var total = Math.ceil(file.size / FRAME_BYTES);
        if (total > MAX_FRAMES) return Promise.reject(new Error('Audio quá dài (tối đa ' + Math.round(MAX_FRAMES * FRAME_BYTES / 1048576) + 'MB).'));
        return file.slice(0, 16).arrayBuffer().then(function (head) {
            var mime = sniff(new Uint8Array(head));
            if (!mime) throw new Error('File không phải audio hợp lệ (mp3 / wav / ogg / m4a / aac / flac).');
            progress(2, 'Đang chuẩn bị…');
            return jsonFetch(base + '/begin', { json: { total: total, bytes: file.size, mime: mime, name: file.name } }).then(function (b) {
                var id = b.id, frames = new Array(total), done = 0;
                var idx = []; for (var i = 0; i < total; i++) idx.push(i);
                // xin khoá theo lô ≤ 16 salt
                var salts = idx.map(function () { var s = new Uint8Array(16); root.crypto.getRandomValues(s); return s; });
                var keys = new Array(total);
                var batches = []; for (var k = 0; k < total; k += 16) batches.push(k);
                return pool(batches, 2, function (start) {
                    var part = salts.slice(start, start + 16);
                    return jsonFetch(base + '/enc-key', { json: { salts: part.map(toB64u) } }).then(function (r) {
                        if (!r.keys || r.keys.length !== part.length) throw new Error('Máy chủ trả sai số khoá.');
                        r.keys.forEach(function (key, j) { keys[start + j] = key; });
                    });
                }).then(function () {
                    // mã hoá + up lần lượt (GitHub ghi commit tuần tự, tránh xung đột)
                    return idx.reduce(function (chain, i) {
                        return chain.then(function () {
                            return file.slice(i * FRAME_BYTES, (i + 1) * FRAME_BYTES).arrayBuffer().then(function (buf) {
                                return subtle().importKey('raw', fromB64u(keys[i]), { name: 'AES-GCM' }, false, ['encrypt']).then(function (ck) {
                                    var iv = new Uint8Array(12); root.crypto.getRandomValues(iv);
                                    return subtle().encrypt({ name: 'AES-GCM', iv: iv, additionalData: aadOf(i, total), tagLength: 128 }, ck, buf).then(function (enc) {
                                        var e = new Uint8Array(enc), ctLen = e.length - 16, out = new Uint8Array(HEAD + ctLen);
                                        out.set(aadOf(i, total), 0); out.set(salts[i], 12); out.set(iv, 28);
                                        out.set(e.subarray(ctLen), 40); out.set(e.subarray(0, ctLen), HEAD);
                                        return out;
                                    });
                                });
                            }).then(function (frame) {
                                progress(5 + Math.round(90 * done / total), 'Đang tải khung ' + (i + 1) + '/' + total + ' lên…');
                                function viaServer() {
                                    return retry(function () {
                                        return jsonFetch(base + '/frame?id=' + encodeURIComponent(id) + '&index=' + i + '&total=' + total, { raw: frame });
                                    }, 2);
                                }
                                var send = directOff ? viaServer() : putDirect(base, { id: id, index: i, total: total }, frame).catch(function (e) {
                                    if (e && (e.status === 422 || e.status === 429)) throw e;      // lỗi của file / hạn mức → dừng
                                    if (!e || e.status === 503 || e.status === 404) directOff = true;
                                    if (root.console) console.warn('[ieltsAudio] không up thẳng được → up qua máy chủ:', e && e.message);
                                    return viaServer();
                                });
                                return send.then(function (r) { frames[i] = r.url; done++; });
                            });
                        });
                    }, Promise.resolve());
                }).then(function () {
                    progress(100, 'Xong');
                    return { enc: true, id: id, frames: frames, mime: mime, bytes: file.size, name: String(file.name || '').slice(0, 120) };
                });
            });
        });
    }

    // ================= TẢI + GIẢI MÃ =================
    var cache = {};      // id → Promise<blobUrl>
    function load(manifest, opts) {
        opts = opts || {};
        if (!manifest) return Promise.reject(new Error('Không có audio.'));
        if (!manifest.enc) return Promise.resolve(manifest.url);
        if (cache[manifest.id]) return cache[manifest.id];
        var progress = opts.onProgress || function () {};
        var keysUrl = opts.keysUrl || '/api/ielts-audio/keys';
        var urls = manifest.frames || [], total = urls.length, got = 0;
        if (!subtle()) return Promise.reject(new Error('Trình duyệt không hỗ trợ giải mã (cần HTTPS).'));
        var p = pool(urls, 3, function (url, i) {
            return retry(function () {
                return doFetch()(url, { cache: 'force-cache', referrerPolicy: 'no-referrer' }).then(function (r) {
                    if (!r.ok) { var e = new Error('Không tải được khung audio ' + (i + 1) + ' (HTTP ' + r.status + ')'); e.status = r.status; throw e; }
                    return r.arrayBuffer();
                });
            }, 2).then(function (buf) {
                var u = new Uint8Array(buf);
                if (u.length <= HEAD || u[0] !== MAGIC[0] || u[1] !== MAGIC[1] || u[2] !== MAGIC[2] || u[3] !== MAGIC[3]) throw new Error('Khung audio ' + (i + 1) + ' không đúng định dạng mã hoá.');
                var dv = new DataView(u.buffer, u.byteOffset, u.byteLength);
                if (dv.getUint32(4) !== i || dv.getUint32(8) !== total) throw new Error('Khung audio ' + (i + 1) + ' sai thứ tự.');
                got++; progress(Math.round(70 * got / total), 'Đang tải audio… ' + got + '/' + total);
                return u;
            });
        }).then(function (frames) {
            var salts = frames.map(function (u) { return toB64u(u.subarray(12, 28)); });
            var keys = new Array(total), batches = []; for (var k = 0; k < total; k += 16) batches.push(k);
            return pool(batches, 2, function (start) {
                var part = salts.slice(start, start + 16);
                return jsonFetch(keysUrl, { json: { salts: part } }).then(function (r) {
                    if (!r.keys || r.keys.length !== part.length) throw new Error('Không xin được khoá giải mã audio.');
                    r.keys.forEach(function (key, j) { keys[start + j] = key; });
                });
            }).then(function () {
                var done = 0;
                return pool(frames, 3, function (u, i) {
                    var iv = u.slice(28, 40), tag = u.subarray(40, 56), ct = u.subarray(HEAD);
                    var data = new Uint8Array(ct.length + 16); data.set(ct, 0); data.set(tag, ct.length);
                    return subtle().importKey('raw', fromB64u(keys[i]), { name: 'AES-GCM' }, false, ['decrypt']).then(function (ck) {
                        return subtle().decrypt({ name: 'AES-GCM', iv: iv, additionalData: aadOf(i, total), tagLength: 128 }, ck, data);
                    }).then(function (plain) { done++; progress(70 + Math.round(30 * done / total), 'Đang giải mã…'); return new Uint8Array(plain); });
                });
            });
        }).then(function (plains) {
            return URL.createObjectURL(new Blob(plains, { type: manifest.mime || 'audio/mpeg' }));
        });
        cache[manifest.id] = p;
        p.catch(function () { delete cache[manifest.id]; });
        return p;
    }

    // ================= KHOÁ TUA (mỗi <audio> một bộ) =================
    function lock(a) {
        if (!a || a.getAttribute('data-audio-lock') === 'on') return a && a.__ieltsLock;
        a.setAttribute('data-audio-lock', 'on');
        var locked = true, good = 0, SEEK_TOL = 0.5, DRIFT_TOL = 2;
        function setTime(t) { try { a.currentTime = t; } catch (e) { /* chưa sẵn sàng */ } }
        a.addEventListener('seeking', function () { if (locked && Math.abs(a.currentTime - good) > SEEK_TOL) setTime(good); });
        a.addEventListener('timeupdate', function () {
            if (!locked) { good = a.currentTime; return; }
            if (a.seeking) return;
            if (Math.abs(a.currentTime - good) > DRIFT_TOL) setTime(good); else good = a.currentTime;
        });
        a.addEventListener('ratechange', function () { if (locked && a.playbackRate !== 1) a.playbackRate = 1; });
        a.addEventListener('ended', function () { good = 0; });
        a.addEventListener('emptied', function () { good = 0; });
        var api = { unlock: function () { locked = false; good = a.currentTime; }, lock: function () { locked = true; good = a.currentTime; }, isLocked: function () { return locked; } };
        a.__ieltsLock = api;
        return api;
    }

    root.IeltsAudio = { upload: upload, load: load, lock: lock, sniff: sniff, FRAME_BYTES: FRAME_BYTES };
})();
