/* ============================================================
 * pptxPlayer.js — Đọc và TRÌNH CHIẾU file .pptx ngay trên trình duyệt (không cần Office, không gửi file ra ngoài)
 *
 * Hỗ trợ:
 *   • Bố cục: slide / layout / master (vị trí, nền, chữ kế thừa từ placeholder), theme màu + font
 *   • Hình: chữ nhật, bo góc, elip, đường, mũi tên, tam giác, hình thoi, ngũ giác, lục giác, sao, freeform (custGeom)…
 *   • Chữ: cỡ, đậm/nghiêng/gạch chân, màu, font, căn lề, bullet, giãn dòng, vị trí chữ trong khung, autofit co chữ
 *   • Ảnh (có cắt xén, xoay, lật; PNG/JPG/GIF/SVG/WebP/BMP và cả EMF/WMF/EMZ/WMZ — tự dựng lại thành SVG), nhóm (group), bảng, nền (màu / gradient / ảnh)
 *   • CHUYỂN CẢNH: fade, push, cover, pull(uncover), wipe, split, zoom, circle, diamond, plus, cut, random + nhóm p14 (gần đúng)
 *   • HIỆU ỨNG: entrance / exit / emphasis / motion path — appear, fly in/out, fade, wipe, zoom, box, circle, diamond, split, spin,
 *     grow/shrink, pulse… theo ĐÚNG thứ tự click / cùng lúc / sau hiệu ứng trước và độ trễ, độ dài trong file; hiệu ứng theo đoạn văn
 *   • Tự chuyển slide theo thời gian (advTm) — tuỳ chọn
 * [BỔ SUNG] FONT NHÚNG (p:embeddedFontLst): nạp font trong file (EOT không nén) hoặc lấy đúng họ font từ Google Fonts khi EOT nén MTX (Google Slides) — xem loadEmbeddedFonts.
 * [BỔ SUNG] Biểu đồ (c:chart): cột/thanh (clustered/stacked/percent), đường, vùng, tròn, vành khuyên → vẽ thành SVG nhúng trong slide (vd. slide 42, 59).
 * [BỔ SUNG] SmartArt: vẽ bản vẽ dựng sẵn của PowerPoint (ppt/diagrams/drawingN.xml) — xem renderSmartArt.
 * Chưa hỗ trợ (hiển thị khung trống/gần đúng): biểu đồ dạng radar/scatter/bubble/3D, SmartArt không có bản vẽ dựng sẵn, video/âm thanh nhúng, WordArt, hiệu ứng blinds/checker/strips/wheel/wedge
 * (được thay bằng fade), một số hình hiếm.
 *
 * Dùng:  var deck = await PptxPlayer.load(arrayBuffer, JSZip);
 *        var player = new PptxPlayer.Player(containerEl, deck, { onChange: fn });  await player.show(0);
 *        player.next(); player.prev(); player.goto(i); player.resize(); player.setZoom(1.35); player.destroy();
 *
 * ------------------------------------------------------------
 * HƯỚNG DẪN LÀM FILE .PPTX ĐỂ DÙNG HẾT TÍNH NĂNG (bản rút gọn cũng hiện ở trang up: /slides/dashboard/new — views/studyfiles/form.pug)
 * ------------------------------------------------------------
 * 1) LỜI GIẢNG TỰ ĐỌC — viết trong GHI CHÚ (Notes) của slide, mỗi đoạn bắt đầu bằng [ … ]   (xem loadNarration, Narrator)
 *      [Mở slide – giới thiệu] nội dung…        đọc khi slide vừa hiện (cũng nhận "[Intro …]", "[Mở đầu …]")
 *      [Click 3 – ý thứ ba] nội dung…           đọc khi bấm hiệu ứng thứ 3
 *      [Click 2 – ví dụ | en] A process is…     "| mã" cuối ngoặc = ngôn ngữ đọc (vi en zh ja ko de fr es it pt ru th id hi ar tr nl pl uk sv el cs ms;
 *                                               có thể kèm vùng zh-TW, en-US); không ghi → tự đoán theo chữ viết (Lang.detect)
 *      Đoạn Ghi chú không có [ … ] ở đầu bị bỏ qua. Nút 🔊/🔇 trên thanh công cụ bật–tắt (nhớ ở localStorage 'pp_narration').
 *      Thứ tự đọc (Narrator): (a) giọng TTS của trình duyệt (speechSynthesis); (b) thiếu giọng ngôn ngữ đó → Google Dịch translate_tts
 *      (<audio> trong iframe no-referrer; tắt bằng opts.googleTts=false hoặc window.PPTX_GOOGLE_TTS=false).
 * 2) NÚT ĐỌC TO / PHÁT ÂM trên slide — đặt vào <p:cNvPr title="tts:{JSON}"> của một HÌNH ẢNH (vd. icon loa)   (xem attachSpeak, Speech)
 *      {"t":"stepfahthuh riz","mp3":"audio/p_stepfather_is.mp3","lang":"en-US"}   mp3 = tệp NHÚNG trong .pptx (ppt/audio/…; hoặc link https) — phát đúng giọng đã thu sẵn; thiếu tệp/lỗi thì đọc "t" bằng giọng trình duyệt
 *      {"t":"sheep","r":0.9}   {"t":"Hi!","v":"m|f"}   {"t":"你好","lang":"zh"}   {"seq":[{…},{…}]}   {"t":"uh","ph":"ə"} (âm IPA → Web Audio)   {"label":"Nghe thử"}
 * 3) ÂM THANH — ảnh có hyperlink tới tệp trực tiếp https://….(mp3|wav|ogg|oga|m4a|aac) → phát bằng <audio> (xem attachYouTube → Speech.audio).
 *    ÂM THANH GOOGLE DRIVE — ảnh có hyperlink drive.google.com/file/d/<ID>/view và title/tên có đuôi .mp3|.wav|… (hoặc chữ audio/nghe/listen/sound) → hiện CỬA SỔ NỔI kéo được
 *    (thu gọn / ẩn / hiện; bấm biểu tượng loa để hiện-ẩn) chứa trình phát Drive (iframe /preview) (xem attachDriveAudio). Tệp Drive phải chia sẻ "Bất kỳ ai có đường liên kết".
 * 4) VIDEO — ảnh có hyperlink YouTube (watch?v= / youtu.be / embed / shorts / live, có &t=) hoặc a:videoFile YouTube → phát tại chỗ (iframe) + nút ↗ YouTube.
 *    Ảnh có hyperlink web thường → mở tab mới. Âm thanh/video NHÚNG THẲNG trong file chưa hỗ trợ — hãy dùng link.
 * 5) CHUYỂN CẢNH / HIỆU ỨNG / TỰ CHUYỂN SLIDE (advTm) — làm bình thường bằng PowerPoint, player đọc theo đúng file (xem danh sách ở đầu file).
 * 6) Lưu ý khi up: nếu server đặt PPTX_CONVERTER_URL thì public/js/studyFileForm.js tự đổi .pptx → PDF trước khi up → xem như PDF,
 *    KHÔNG còn hiệu ứng / lời giảng / nút phát âm. Muốn dùng những thứ trên hãy để trống PPTX_CONVERTER_URL.
 * ============================================================ */
(function (global) {
    'use strict';

    var NS_A = 'http://schemas.openxmlformats.org/drawingml/2006/main';
    var NS_P = 'http://schemas.openxmlformats.org/presentationml/2006/main';
    var NS_R = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
    var NS_MC = 'http://schemas.openxmlformats.org/markup-compatibility/2006';
    var NS_P14 = 'http://schemas.microsoft.com/office/powerpoint/2010/main';
    var EMU = 9525;                        // 1px (96dpi) = 9525 EMU
    var PT = 12700 / 9525;                 // 1pt = 1.3333px

    // ------------------------------------------------------------
    // XML helpers
    // ------------------------------------------------------------
    function parseXml(str) {
        var d = new DOMParser().parseFromString(str, 'application/xml');
        if (d.getElementsByTagName('parsererror').length) throw new Error('XML không hợp lệ');
        return d.documentElement;
    }
    function kids(n, ns, name) {
        var out = [];
        if (!n) return out;
        for (var c = n.firstElementChild; c; c = c.nextElementSibling) {
            if ((!name || c.localName === name) && (!ns || c.namespaceURI === ns)) out.push(c);
        }
        return out;
    }
    function kid(n, ns, name) { return kids(n, ns, name)[0] || null; }
    function path(n) {                       // kid(kid(n,…),…) — path('a:b','a:c'): bỏ qua tiền tố, dùng localName
        var cur = n;
        for (var i = 1; i < arguments.length && cur; i++) {
            var seg = arguments[i];
            var local = seg.split(':').pop();
            var found = null;
            for (var c = cur.firstElementChild; c; c = c.nextElementSibling) { if (c.localName === local) { found = c; break; } }
            cur = found;
        }
        return cur;
    }
    function desc(n, name) {                // mọi hậu duệ theo localName
        var out = [];
        if (!n) return out;
        var all = n.getElementsByTagName('*');
        for (var i = 0; i < all.length; i++) if (all[i].localName === name) out.push(all[i]);
        return out;
    }
    function num(v, d) { var x = parseFloat(v); return isNaN(x) ? d : x; }
    function attrNum(n, a, d) { return n && n.hasAttribute(a) ? num(n.getAttribute(a), d) : d; }

    function resolvePath(base, target) {
        if (target.charAt(0) === '/') return target.slice(1);
        var parts = base.split('/'); parts.pop();
        target.split('/').forEach(function (seg) {
            if (seg === '..') parts.pop(); else if (seg !== '.') parts.push(seg);
        });
        return parts.join('/');
    }

    // ------------------------------------------------------------
    // Màu
    // ------------------------------------------------------------
    var PRESET_COLORS = { black: '000000', white: 'FFFFFF', red: 'FF0000', green: '008000', blue: '0000FF', yellow: 'FFFF00', gray: '808080', grey: '808080', orange: 'FFA500', purple: '800080', cyan: '00FFFF', magenta: 'FF00FF', lime: '00FF00', navy: '000080', teal: '008080', maroon: '800000', silver: 'C0C0C0', darkBlue: '00008B', darkGreen: '006400', darkRed: '8B0000', lightGray: 'D3D3D3', darkGray: 'A9A9A9' };

    function hex2rgb(h) { h = String(h).replace('#', ''); if (h.length === 3) h = h.replace(/./g, '$&$&'); return [parseInt(h.substr(0, 2), 16) || 0, parseInt(h.substr(2, 2), 16) || 0, parseInt(h.substr(4, 2), 16) || 0]; }
    function rgb2hsl(r, g, b) {
        r /= 255; g /= 255; b /= 255;
        var max = Math.max(r, g, b), min = Math.min(r, g, b), h = 0, s = 0, l = (max + min) / 2;
        if (max !== min) {
            var d = max - min; s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
            if (max === r) h = (g - b) / d + (g < b ? 6 : 0); else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
            h /= 6;
        }
        return [h, s, l];
    }
    function hsl2rgb(h, s, l) {
        function f(p, q, t) { if (t < 0) t += 1; if (t > 1) t -= 1; if (t < 1 / 6) return p + (q - p) * 6 * t; if (t < 1 / 2) return q; if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6; return p; }
        if (s === 0) { var v = Math.round(l * 255); return [v, v, v]; }
        var q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
        return [Math.round(f(p, q, h + 1 / 3) * 255), Math.round(f(p, q, h) * 255), Math.round(f(p, q, h - 1 / 3) * 255)];
    }

    /** node = phần tử chứa 1 phần tử màu (a:solidFill, a:schemeClr…) hoặc chính phần tử màu. → { rgb:[r,g,b], a:0..1 } | null */
    function readColor(node, T) {
        if (!node) return null;
        var names = { srgbClr: 1, schemeClr: 1, sysClr: 1, prstClr: 1, hslClr: 1, scrgbClr: 1 };
        var c = names[node.localName] ? node : null;
        if (!c) { for (var k = node.firstElementChild; k; k = k.nextElementSibling) if (names[k.localName]) { c = k; break; } }
        if (!c) return null;
        var rgb = [0, 0, 0], a = 1;
        switch (c.localName) {
            case 'srgbClr': rgb = hex2rgb(c.getAttribute('val') || '000000'); break;
            case 'sysClr': rgb = hex2rgb(c.getAttribute('lastClr') || (c.getAttribute('val') === 'window' ? 'FFFFFF' : '000000')); break;
            case 'prstClr': rgb = hex2rgb(PRESET_COLORS[c.getAttribute('val')] || '000000'); break;
            case 'scrgbClr': rgb = [attrNum(c, 'r', 0), attrNum(c, 'g', 0), attrNum(c, 'b', 0)].map(function (x) { return Math.round(x / 100000 * 255); }); break;
            case 'hslClr': rgb = hsl2rgb(attrNum(c, 'hue', 0) / 21600000, attrNum(c, 'sat', 0) / 100000, attrNum(c, 'lum', 0) / 100000); break;
            case 'schemeClr':
                var v = c.getAttribute('val');
                if (v === 'phClr') { if (T && T.phClr) { rgb = T.phClr.rgb.slice(); a = T.phClr.a; } break; }
                var map = (T && T.clrMap) || {};
                var key = map[v] || v;
                var col = T && T.theme && T.theme.colors[key];
                rgb = col ? col.slice() : [0, 0, 0];
                break;
        }
        for (var m = c.firstElementChild; m; m = m.nextElementSibling) {
            var val = attrNum(m, 'val', 0) / 100000;
            switch (m.localName) {
                case 'alpha': a = val; break;
                case 'lumMod': case 'lumOff': case 'satMod': case 'satOff': {
                    var hsl = rgb2hsl(rgb[0], rgb[1], rgb[2]);
                    if (m.localName === 'lumMod') hsl[2] = Math.min(1, hsl[2] * val);
                    else if (m.localName === 'lumOff') hsl[2] = Math.min(1, Math.max(0, hsl[2] + val));
                    else if (m.localName === 'satMod') hsl[1] = Math.min(1, hsl[1] * val);
                    else hsl[1] = Math.min(1, Math.max(0, hsl[1] + val));
                    rgb = hsl2rgb(hsl[0], hsl[1], hsl[2]); break;
                }
                case 'tint': rgb = rgb.map(function (x) { return Math.round(x * val + 255 * (1 - val)); }); break;
                case 'shade': rgb = rgb.map(function (x) { return Math.round(x * val); }); break;
                case 'lum': { var h2 = rgb2hsl(rgb[0], rgb[1], rgb[2]); rgb = hsl2rgb(h2[0], h2[1], val); break; }
                case 'inv': rgb = rgb.map(function (x) { return 255 - x; }); break;
                case 'gray': { var g = Math.round(0.3 * rgb[0] + 0.59 * rgb[1] + 0.11 * rgb[2]); rgb = [g, g, g]; break; }
            }
        }
        return { rgb: rgb, a: a };
    }
    function css(c) { return c ? 'rgba(' + c.rgb[0] + ',' + c.rgb[1] + ',' + c.rgb[2] + ',' + c.a + ')' : 'transparent'; }

    // ------------------------------------------------------------
    // Metafile (EMF / WMF) → SVG
    // PowerPoint lưu ảnh vector dán từ Office / Illustrator / Visio / EPS… dưới dạng .emf / .wmf. Trình duyệt KHÔNG đọc được hai định dạng này
    // (<img> trỏ tới blob EMF chỉ ra khung trống) nên ở đây tự đọc dãy lệnh GDI rồi dựng lại thành SVG, chạy hoàn toàn trên trình duyệt.
    //   • EMF: đường (path) / bezier / đa giác / hình chữ nhật / elip / cung / hình bo góc, bút & cọ (đặc, rỗng, kẻ sọc, mẫu bitmap), nét đứt,
    //     clip (path / vùng / chữ nhật), world transform + các chế độ ánh xạ, bitmap DIB (mọi độ sâu bit, RLE, PNG/JPEG nhúng, alpha), chữ, gradient.
    //   • WMF (có / không có header placeable): tập lệnh tương đương.
    // Không hỗ trợ: EMF+ "Only" (không có lệnh GDI dự phòng), raster-op đặc biệt (XOR/INVERT…) — các lệnh này bị bỏ qua, phần còn lại vẫn được vẽ.
    // ------------------------------------------------------------
    var Metafile = (function () {
        var PI = Math.PI;

        function n3(v) { return String(Math.round(v * 1000) / 1000); }
        function nm(v) { return String(+(+v).toPrecision(9)); }           // ma trận cần nhiều chữ số hơn toạ độ
        function xe(s) { return String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
        function hh(v) { v &= 255; return (v < 16 ? '0' : '') + v.toString(16); }
        function cref(c) { return '#' + hh(c) + hh(c >> 8) + hh(c >> 16); }       // COLORREF 0x00BBGGRR → #rrggbb
        function b64(u8) {
            if (typeof Buffer !== 'undefined' && Buffer.from) return Buffer.from(u8.buffer, u8.byteOffset, u8.byteLength).toString('base64');
            var s = '', i, CH = 0x8000;
            for (i = 0; i < u8.length; i += CH) s += String.fromCharCode.apply(null, u8.subarray(i, i + CH));
            return btoa(s);
        }

        // ---------- PNG (dùng canvas khi có; không thì tự ghi PNG không nén) ----------
        var crcT = null;
        function crc32(u8) {
            var i, n, k, c;
            if (!crcT) { crcT = new Int32Array(256); for (n = 0; n < 256; n++) { c = n; for (k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); crcT[n] = c; } }
            c = -1; for (i = 0; i < u8.length; i++) c = crcT[(c ^ u8[i]) & 255] ^ (c >>> 8);
            return (c ^ -1) >>> 0;
        }
        function pngChunk(type, data) {
            var out = new Uint8Array(12 + data.length), dv = new DataView(out.buffer), i;
            dv.setUint32(0, data.length);
            for (i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
            out.set(data, 8);
            dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
            return out;
        }
        function pngStored(w, h, rgba) {
            var rowLen = w * 4 + 1, raw = new Uint8Array(rowLen * h), y, i;
            for (y = 0; y < h; y++) raw.set(rgba.subarray(y * w * 4, (y + 1) * w * 4), y * rowLen + 1);
            var nb = Math.max(1, Math.ceil(raw.length / 65535)), z = new Uint8Array(2 + raw.length + nb * 5 + 4), p = 2, o = 0, b;
            z[0] = 0x78; z[1] = 0x01;
            for (b = 0; b < nb; b++) {
                var n = Math.min(65535, raw.length - o);
                z[p++] = b === nb - 1 ? 1 : 0; z[p++] = n & 255; z[p++] = n >> 8; z[p++] = (~n) & 255; z[p++] = ((~n) >> 8) & 255;
                z.set(raw.subarray(o, o + n), p); p += n; o += n;
            }
            var s1 = 1, s2 = 0;
            for (i = 0; i < raw.length;) { var e = Math.min(i + 5552, raw.length); for (; i < e; i++) { s1 += raw[i]; s2 += s1; } s1 %= 65521; s2 %= 65521; }
            z[p++] = s2 >> 8; z[p++] = s2 & 255; z[p++] = s1 >> 8; z[p++] = s1 & 255;
            var ihdr = new Uint8Array(13), dv = new DataView(ihdr.buffer);
            dv.setUint32(0, w); dv.setUint32(4, h); ihdr[8] = 8; ihdr[9] = 6;
            var parts = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk('IHDR', ihdr), pngChunk('IDAT', z), pngChunk('IEND', new Uint8Array(0))];
            var tot = 0; parts.forEach(function (q) { tot += q.length; });
            var res = new Uint8Array(tot), q0 = 0; parts.forEach(function (q) { res.set(q, q0); q0 += q.length; });
            return res;
        }
        function rgbaToUri(w, h, rgba) {
            if (typeof document !== 'undefined' && document.createElement) {
                try {
                    var c = document.createElement('canvas'); c.width = w; c.height = h;
                    var cx = c.getContext('2d'), id = cx.createImageData(w, h);
                    id.data.set(rgba); cx.putImageData(id, 0, 0);
                    var u = c.toDataURL('image/png');
                    if (u && u.length > 30) return u;
                } catch (e) { /* rơi xuống bộ ghi PNG thuần */ }
            }
            return 'data:image/png;base64,' + b64(pngStored(w, h, rgba));
        }

        // ---------- DIB (BITMAPINFO + bit) → ảnh ----------
        function maskInfo(m) {
            m = m >>> 0; if (!m) return null;
            var s = 0, bits = 0; while (!((m >>> s) & 1)) s++; while ((m >>> (s + bits)) & 1) bits++;
            return { m: m, s: s, bits: bits };
        }
        function mget(v, mi) { if (!mi) return 255; var x = (v & mi.m) >>> mi.s; return mi.bits === 8 ? x : Math.round(x * 255 / ((1 << mi.bits) - 1)); }

        /** dv: DataView của cả bản ghi/tệp; trả về { w, h, uri, bottomUp } hoặc null. opts: { alpha: dùng kênh alpha 32bit, key: COLORREF làm trong suốt } */
        function decodeDib(dv, bmiOff, cbBmi, bitsOff, cbBits, opts) {
            opts = opts || {};
            var u8 = new Uint8Array(dv.buffer, dv.byteOffset, dv.byteLength);
            if (bmiOff < 0 || bmiOff + 12 > u8.length) return null;
            var hs = dv.getUint32(bmiOff, true), w, h, bpp, comp = 0, clrUsed = 0, x, y, i;
            if (hs === 12) { w = dv.getUint16(bmiOff + 4, true); h = dv.getInt16(bmiOff + 6, true); bpp = dv.getUint16(bmiOff + 10, true); }
            else { w = dv.getInt32(bmiOff + 4, true); h = dv.getInt32(bmiOff + 8, true); bpp = dv.getUint16(bmiOff + 14, true); comp = dv.getUint32(bmiOff + 16, true); clrUsed = dv.getUint32(bmiOff + 32, true); }
            var ah = Math.abs(h), topDown = h < 0;
            if (w <= 0 || ah <= 0 || w > 32768 || ah > 32768) return null;
            if (bitsOff + cbBits > u8.length) cbBits = Math.max(0, u8.length - bitsOff);
            if (comp === 4 || comp === 5) {           // JPEG / PNG nhúng nguyên trong DIB
                return { w: w, h: ah, uri: 'data:image/' + (comp === 4 ? 'jpeg' : 'png') + ';base64,' + b64(u8.subarray(bitsOff, bitsOff + cbBits)), bottomUp: false };
            }
            // mặt nạ bit (16/32 bpp)
            var rM = null, gM = null, bM = null, aM = null, palOff = bmiOff + hs;
            if (comp === 3 || comp === 6 || (hs >= 52 && (bpp === 16 || bpp === 32) && comp !== 0)) {
                var mo = hs >= 52 ? bmiOff + 40 : bmiOff + hs;
                rM = maskInfo(dv.getUint32(mo, true)); gM = maskInfo(dv.getUint32(mo + 4, true)); bM = maskInfo(dv.getUint32(mo + 8, true));
                if (hs >= 56) aM = maskInfo(dv.getUint32(bmiOff + 52, true)); else if (comp === 6) aM = maskInfo(dv.getUint32(mo + 12, true));
                if (hs < 52) palOff += comp === 6 ? 16 : 12;
            }
            var nCol = clrUsed || (bpp <= 8 ? (1 << bpp) : 0), pe = hs === 12 ? 3 : 4, pal = [];
            for (i = 0; i < nCol; i++) {
                var po = palOff + i * pe;
                if (po + pe > u8.length) break;
                pal.push([u8[po + 2], u8[po + 1], u8[po], 255]);
            }
            var rgba = new Uint8ClampedArray(w * ah * 4), stride = ((w * bpp + 31) >>> 5) << 2;
            var kr = -1, kg = -1, kb = -1;
            if (opts.key != null) { kr = opts.key & 255; kg = (opts.key >> 8) & 255; kb = (opts.key >> 16) & 255; }

            function put(o, r, g, b, a) {
                if (r === kr && g === kg && b === kb) a = 0;
                rgba[o] = r; rgba[o + 1] = g; rgba[o + 2] = b; rgba[o + 3] = a;
            }
            if (comp === 1 || comp === 2) {           // RLE8 / RLE4 (luôn bottom-up)
                var idx = new Int16Array(w * ah).fill(-1), p = bitsOff, end = bitsOff + cbBits, cx = 0, cy = 0, c, v, n, k;
                while (p + 1 < end && cy < ah) {
                    c = u8[p++]; v = u8[p++];
                    if (c > 0) {
                        for (k = 0; k < c; k++) {
                            var pv = comp === 1 ? v : ((k & 1) ? (v & 15) : (v >> 4));
                            if (cx < w) idx[cy * w + cx] = pv; cx++;
                        }
                    } else if (v === 0) { cx = 0; cy++; }
                    else if (v === 1) break;
                    else if (v === 2) { cx += u8[p++]; cy += u8[p++]; }
                    else {
                        n = v;
                        var nb = comp === 1 ? n : ((n + 1) >> 1);
                        for (k = 0; k < n; k++) {
                            var q = comp === 1 ? u8[p + k] : ((k & 1) ? (u8[p + (k >> 1)] & 15) : (u8[p + (k >> 1)] >> 4));
                            if (cx < w && cy < ah) idx[cy * w + cx] = q; cx++;
                        }
                        p += nb + (nb & 1);
                    }
                }
                for (y = 0; y < ah; y++) for (x = 0; x < w; x++) {
                    var ix = idx[y * w + x], o = ((ah - 1 - y) * w + x) * 4, pc = ix >= 0 ? pal[ix] : null;
                    if (pc) put(o, pc[0], pc[1], pc[2], 255);
                }
                return { w: w, h: ah, uri: rgbaToUri(w, ah, rgba), bottomUp: true };
            }
            for (y = 0; y < ah; y++) {
                var row = topDown ? y : ah - 1 - y, base = bitsOff + row * stride;
                if (base + stride > bitsOff + cbBits + 3 && base >= u8.length) continue;
                for (x = 0; x < w; x++) {
                    var o2 = (y * w + x) * 4, px, r, g, b, a = 255;
                    switch (bpp) {
                        case 1: px = (u8[base + (x >> 3)] >> (7 - (x & 7))) & 1; break;
                        case 4: px = (u8[base + (x >> 1)] >> ((x & 1) ? 0 : 4)) & 15; break;
                        case 8: px = u8[base + x]; break;
                        case 16:
                            if (base + x * 2 + 1 >= u8.length) continue;
                            v = dv.getUint16(base + x * 2, true);
                            if (rM) { r = mget(v, rM); g = mget(v, gM); b = mget(v, bM); a = aM ? mget(v, aM) : 255; }
                            else { r = ((v >> 10) & 31) * 255 / 31; g = ((v >> 5) & 31) * 255 / 31; b = (v & 31) * 255 / 31; }
                            put(o2, r, g, b, a); continue;
                        case 24:
                            if (base + x * 3 + 2 >= u8.length) continue;
                            put(o2, u8[base + x * 3 + 2], u8[base + x * 3 + 1], u8[base + x * 3], 255); continue;
                        case 32:
                            if (base + x * 4 + 3 >= u8.length) continue;
                            if (rM) { v = dv.getUint32(base + x * 4, true); r = mget(v, rM); g = mget(v, gM); b = mget(v, bM); a = aM ? mget(v, aM) : 255; }
                            else { b = u8[base + x * 4]; g = u8[base + x * 4 + 1]; r = u8[base + x * 4 + 2]; a = u8[base + x * 4 + 3]; }
                            if (!opts.alpha) a = 255;
                            else if (a > 0 && a < 255) { r = Math.min(255, r * 255 / a); g = Math.min(255, g * 255 / a); b = Math.min(255, b * 255 / a); }   // bỏ premultiply
                            put(o2, r, g, b, a); continue;
                        default: continue;
                    }
                    var pc2 = pal[px]; if (pc2) put(o2, pc2[0], pc2[1], pc2[2], 255);
                }
            }
            return { w: w, h: ah, uri: rgbaToUri(w, ah, rgba), bottomUp: true };
        }
        /** DIB gói liền (WMF): header + bảng màu + bit nằm kế nhau → tính cbBmi để dùng chung decodeDib. */
        function dibPacked(dv, off, end) {
            var hs = dv.getUint32(off, true), bpp, comp = 0, clr = 0;
            if (hs === 12) { bpp = dv.getUint16(off + 10, true); }
            else { bpp = dv.getUint16(off + 14, true); comp = dv.getUint32(off + 16, true); clr = dv.getUint32(off + 32, true); }
            var nCol = clr || (bpp <= 8 ? (1 << bpp) : 0), extra = (hs === 40 && (comp === 3 || comp === 6)) ? (comp === 6 ? 16 : 12) : 0;
            var cb = hs + extra + nCol * (hs === 12 ? 3 : 4);
            return { bmiOff: off, cbBmi: cb, bitsOff: off + cb, cbBits: Math.max(0, end - off - cb) };
        }

        // ---------- Font / chữ ----------
        var SYM_UP = 'ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ', SYM_LO = 'αβχδεφγηιϕκλμνοπθρστυϖωξψζ';
        var SYM_X = { 0xA3: '≤', 0xB3: '≥', 0xB1: '±', 0xB4: '×', 0xB8: '÷', 0xB9: '≠', 0xBB: '≈', 0xA5: '∞', 0xD6: '√', 0xE5: '∑', 0xF2: '∫', 0xB7: '•', 0xAE: '→', 0xAC: '←', 0xAD: '↑', 0xAF: '↓', 0xDE: '⇒', 0xDB: '⇔', 0xCE: '∈', 0xB6: '∂', 0xD1: '∇', 0xC7: '∩', 0xC8: '∪', 0xCC: '⊂', 0xC9: '⊃', 0xD5: '∏', 0xB0: '°', 0x22: '∀', 0x24: '∃', 0x2D: '−', 0x2A: '∗', 0x5C: '∴', 0x40: '≅', 0x7E: '∼', 0xD7: '⋅' };
        function symbolMap(str) {
            var o = '', i, c;
            for (i = 0; i < str.length; i++) {
                c = str.charCodeAt(i);
                if (c >= 0xF000) c -= 0xF000;
                if (c >= 65 && c <= 90) o += SYM_UP.charAt(c - 65);
                else if (c >= 97 && c <= 122) o += SYM_LO.charAt(c - 97);
                else o += SYM_X[c] || String.fromCharCode(c);
            }
            return o;
        }
        var CHARSET_ENC = { 0: 'windows-1252', 128: 'shift_jis', 129: 'euc-kr', 134: 'gb2312', 136: 'big5', 161: 'windows-1253', 162: 'windows-1254', 163: 'windows-1258', 177: 'windows-1255', 178: 'windows-1256', 186: 'windows-1257', 204: 'windows-1251', 222: 'windows-874', 238: 'windows-1250' };
        function decodeAnsi(u8, charset) {
            try { if (typeof TextDecoder !== 'undefined') return new TextDecoder(CHARSET_ENC[charset] || 'windows-1252').decode(u8); } catch (e) { /* encoding lạ */ }
            var s = '', i; for (i = 0; i < u8.length; i++) s += String.fromCharCode(u8[i]); return s;
        }
        function utf16(dv, off, n) { var s = '', i; for (i = 0; i < n; i++) s += String.fromCharCode(dv.getUint16(off + i * 2, true)); return s; }
        function fontCss(f) {
            var fam = f.face ? "'" + f.face.replace(/['"\\]/g, '') + "'" : '';
            var gen = (f.pitch & 3) === 1 ? 'monospace' : ({ 16: 'serif', 32: 'sans-serif', 48: 'monospace', 64: 'cursive', 80: 'fantasy' }[f.pitch & 0xF0] || 'sans-serif');
            return (fam ? fam + ',' : '') + gen;
        }

        // ---------- Đối tượng GDI mặc định ----------
        var STOCK_BRUSH = [{ k: 'brush', style: 0, color: '#ffffff' }, { k: 'brush', style: 0, color: '#c0c0c0' }, { k: 'brush', style: 0, color: '#808080' }, { k: 'brush', style: 0, color: '#404040' }, { k: 'brush', style: 0, color: '#000000' }, { k: 'brush', style: 1 }];
        var STOCK_PEN = [{ k: 'pen', style: 0, width: 0, color: '#ffffff', cosmetic: true, cap: 'butt', join: 'round' }, { k: 'pen', style: 0, width: 0, color: '#000000', cosmetic: true, cap: 'butt', join: 'round' }, { k: 'pen', style: 5 }];
        var DEFAULT_FONT = { k: 'font', height: -12, esc: 0, weight: 400, italic: false, underline: false, strike: false, charset: 0, face: '', pitch: 0 };

        // ---------- Phép biến đổi ----------
        function compose(f, s) {          // áp f rồi mới áp s (ma trận kiểu SVG [a b c d e f])
            return [s[0] * f[0] + s[2] * f[1], s[1] * f[0] + s[3] * f[1], s[0] * f[2] + s[2] * f[3], s[1] * f[2] + s[3] * f[3], s[0] * f[4] + s[2] * f[5] + s[4], s[1] * f[4] + s[3] * f[5] + s[5]];
        }
        function M(a, m, x, y) { a.push('M' + n3(m[0] * x + m[2] * y + m[4]) + ' ' + n3(m[1] * x + m[3] * y + m[5])); }
        function L(a, m, x, y) { a.push('L' + n3(m[0] * x + m[2] * y + m[4]) + ' ' + n3(m[1] * x + m[3] * y + m[5])); }
        function C(a, m, x1, y1, x2, y2, x3, y3) {
            a.push('C' + n3(m[0] * x1 + m[2] * y1 + m[4]) + ' ' + n3(m[1] * x1 + m[3] * y1 + m[5]) + ' ' + n3(m[0] * x2 + m[2] * y2 + m[4]) + ' ' + n3(m[1] * x2 + m[3] * y2 + m[5]) + ' ' + n3(m[0] * x3 + m[2] * y3 + m[4]) + ' ' + n3(m[1] * x3 + m[3] * y3 + m[5]));
        }

        // ============================================================
        // Gdi: trạng thái thiết bị (DC) + dựng SVG theo toạ độ thiết bị
        // ============================================================
        function Gdi(dev, view, hair) {
            this.dev = dev; this.view = view; this.hair = hair || 1;
            this.body = []; this.defs = []; this.uid = 0; this.open = []; this.pats = {};
            this.objs = []; this.stack = []; this.cx = 0; this.cy = 0; this.path = null; this.pathDone = null; this.drawn = 0; this._m = null; this.emfPlus = false;
            this.st = { mapMode: 1, wo: [0, 0], we: [1, 1], vo: [0, 0], ve: [1, 1], xf: [1, 0, 0, 1, 0, 0], pen: STOCK_PEN[1], brush: STOCK_BRUSH[0], font: DEFAULT_FONT, tc: '#000000', bc: '#ffffff', bm: 2, fill: 1, align: 0, clip: [], miter: 10, arcDir: 1, dcPen: '#000000', dcBrush: '#ffffff' };
        }
        Gdi.prototype.touch = function () { this._m = null; };
        Gdi.prototype.id = function (p) { return (p || 'm') + (++this.uid); };
        Gdi.prototype.mat = function () {
            if (this._m) return this._m;
            var s = this.st, d = this.dev, px = d.w / d.mw, py = d.h / d.mh, sx = 1, sy = 1;
            switch (s.mapMode) {
                case 2: sx = px * 0.1; sy = -py * 0.1; break;
                case 3: sx = px * 0.01; sy = -py * 0.01; break;
                case 4: sx = px * 0.254; sy = -py * 0.254; break;
                case 5: sx = px * 0.0254; sy = -py * 0.0254; break;
                case 6: sx = px * 25.4 / 1440; sy = -py * 25.4 / 1440; break;
                case 7: case 8: sx = s.we[0] ? s.ve[0] / s.we[0] : 1; sy = s.we[1] ? s.ve[1] / s.we[1] : 1; break;
            }
            var x = s.xf;
            return (this._m = [sx * x[0], sy * x[1], sx * x[2], sy * x[3], sx * (x[4] - s.wo[0]) + s.vo[0], sy * (x[5] - s.wo[1]) + s.vo[1]]);
        };
        Gdi.prototype.save = function () {
            var s = this.st, c = {}, k;
            for (k in s) c[k] = s[k];
            c.wo = s.wo.slice(); c.we = s.we.slice(); c.vo = s.vo.slice(); c.ve = s.ve.slice(); c.xf = s.xf.slice(); c.clip = s.clip.slice();
            this.stack.push(c);
        };
        Gdi.prototype.restore = function (n) {
            n = n || -1;
            var i = n < 0 ? this.stack.length + n : n - 1;      // n<0: tương đối; n>0: tuyệt đối (1-based)
            if (i < 0 || i >= this.stack.length) return;
            this.st = this.stack[i]; this.stack.length = i; this.touch();
        };
        /** Đóng/mở các <g clip-path> cho khớp vùng clip hiện hành (giữ phần đầu chung để khỏi mở lại). */
        Gdi.prototype.sync = function () {
            var want = this.st.clip, open = this.open, i = 0;
            while (i < open.length && i < want.length && open[i] === want[i]) i++;
            while (open.length > i) { this.body.push('</g>'); open.pop(); }
            for (; i < want.length; i++) { this.body.push('<g clip-path="url(#' + want[i] + ')">'); open.push(want[i]); }
        };
        Gdi.prototype.setClip = function (mode, d, rule) {
            // mode: 1 AND, 2 OR, 3 XOR, 4 DIFF, 5 COPY. d rỗng + COPY = bỏ clip.
            var s = this.st;
            if (mode === 5 && !d) { s.clip = []; return; }
            if (!d) return;
            var id = this.id('c');
            if (mode === 4) {
                var v = this.view;
                d = 'M' + n3(v.x - 1) + ' ' + n3(v.y - 1) + 'h' + n3(v.w + 2) + 'v' + n3(v.h + 2) + 'h' + n3(-v.w - 2) + 'z ' + d; rule = 1;
            } else if (mode === 2 || mode === 3) return;       // hợp / loại trừ: hiếm gặp, giữ nguyên clip cũ
            this.defs.push('<clipPath id="' + id + '"><path d="' + d + '" clip-rule="' + (rule === 1 ? 'evenodd' : 'nonzero') + '"/></clipPath>');
            if (mode === 5) s.clip = [id]; else s.clip = s.clip.concat([id]);
        };

        // ----- bút / cọ -----
        Gdi.prototype.brushPaint = function (b) {
            if (b.style === 0) return b.color;
            var key, id, s = this.st;
            if (b.style === 2) {                              // kẻ sọc
                key = 'h' + b.hatch + b.color + (s.bm === 2 ? s.bc : '');
                if (this.pats[key]) return 'url(#' + this.pats[key] + ')';
                id = this.id('p'); this.pats[key] = id;
                var H = 'M0 4H8', V = 'M4 0V8', F = 'M0 0L8 8', B = 'M0 8L8 0', dd = [H, V, F, B, H + V, F + B][b.hatch] || H;
                this.defs.push('<pattern id="' + id + '" patternUnits="userSpaceOnUse" width="8" height="8">' + (s.bm === 2 ? '<rect width="8" height="8" fill="' + s.bc + '"/>' : '') + '<path d="' + dd + '" stroke="' + b.color + '" stroke-width="1" fill="none"/></pattern>');
                return 'url(#' + id + ')';
            }
            if (b.dib) {
                key = b.dib.key;
                if (this.pats[key]) return 'url(#' + this.pats[key] + ')';
                id = this.id('p'); this.pats[key] = id;
                this.defs.push('<pattern id="' + id + '" patternUnits="userSpaceOnUse" width="' + b.dib.w + '" height="' + b.dib.h + '"><image width="' + b.dib.w + '" height="' + b.dib.h + '" preserveAspectRatio="none" xlink:href="' + b.dib.uri + '"/></pattern>');
                return 'url(#' + id + ')';
            }
            return b.color || '#000000';
        };
        Gdi.prototype.fillAttr = function () {
            var b = this.st.brush;
            if (!b || b.style === 1) return 'fill="none"';
            return 'fill="' + this.brushPaint(b) + '"' + (this.st.fill === 1 ? ' fill-rule="evenodd"' : '');
        };
        Gdi.prototype.strokeAttr = function (m) {
            var p = this.st.pen;
            if (!p || p.style === 5) return 'stroke="none"';
            var sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])), w = (p.cosmetic || !p.width) ? this.hair : p.width * sc;
            var o = 'stroke="' + p.color + '" stroke-width="' + nm(w) + '"';
            if (p.cap && p.cap !== 'butt') o += ' stroke-linecap="' + p.cap + '"';
            if (p.join && p.join !== 'miter') o += ' stroke-linejoin="' + p.join + '"';
            if (p.join === 'miter') o += ' stroke-miterlimit="' + n3(this.st.miter) + '"';
            var ds = p.style & 15, u = Math.max(w, this.hair), da = null;
            if (ds === 1) da = [4, 2]; else if (ds === 2) da = [1, 2]; else if (ds === 3) da = [4, 2, 1, 2]; else if (ds === 4) da = [4, 2, 1, 2, 1, 2];
            if (da) o += ' stroke-dasharray="' + da.map(function (v) { return nm(v * u); }).join(' ') + '"';
            else if (ds === 7 && p.dashes && p.dashes.length) o += ' stroke-dasharray="' + p.dashes.map(function (v) { return nm(Math.max(v * sc, 0.01)); }).join(' ') + '"';
            return o;
        };
        Gdi.prototype.paint = function (d, fill, stroke) {
            var m = this.mat(), f = fill ? this.fillAttr() : 'fill="none"', s = stroke ? this.strokeAttr(m) : 'stroke="none"';
            if (f === 'fill="none"' && s === 'stroke="none"') return;
            this.drawn++; this.sync();
            this.body.push('<path d="' + d + '" ' + f + ' ' + s + '/>');
        };
        /** Thêm một nhóm lệnh path: trong khung BEGINPATH thì gộp vào path, ngoài khung thì vẽ ngay. */
        Gdi.prototype.emit = function (a, fill, stroke) {
            if (this.path) { for (var i = 0; i < a.length; i++) this.path.a.push(a[i]); this.path.open = false; return; }
            this.paint(a.join(' '), fill, stroke);
        };
        Gdi.prototype.moveTo = function (x, y) { this.cx = x; this.cy = y; if (this.path) this.path.open = false; };
        Gdi.prototype.startFig = function (tgt, m) {
            if (this.path) { if (this.path.open) return; this.path.open = true; this.path.sx = this.cx; this.path.sy = this.cy; }
            M(tgt, m, this.cx, this.cy);
        };
        Gdi.prototype.lineTo = function (pts) {
            var m = this.mat(), a = [], tgt = this.path ? this.path.a : a, i;
            this.startFig(tgt, m);
            for (i = 0; i + 1 < pts.length; i += 2) L(tgt, m, pts[i], pts[i + 1]);
            if (pts.length >= 2) { this.cx = pts[pts.length - 2]; this.cy = pts[pts.length - 1]; }
            if (!this.path) this.paint(a.join(' '), false, true);
        };
        Gdi.prototype.bezTo = function (pts) {
            var m = this.mat(), a = [], tgt = this.path ? this.path.a : a, i;
            this.startFig(tgt, m);
            for (i = 0; i + 5 < pts.length; i += 6) C(tgt, m, pts[i], pts[i + 1], pts[i + 2], pts[i + 3], pts[i + 4], pts[i + 5]);
            if (pts.length >= 6) { this.cx = pts[pts.length - 2]; this.cy = pts[pts.length - 1]; }
            if (!this.path) this.paint(a.join(' '), false, true);
        };
        Gdi.prototype.bezier = function (pts) {          // POLYBEZIER: điểm đầu là điểm xuất phát
            var m = this.mat(), a = [], i;
            if (pts.length < 8) return;
            M(a, m, pts[0], pts[1]);
            for (i = 2; i + 5 < pts.length; i += 6) C(a, m, pts[i], pts[i + 1], pts[i + 2], pts[i + 3], pts[i + 4], pts[i + 5]);
            this.emit(a, false, true);
        };
        Gdi.prototype.poly = function (pts, closed, fill, stroke) {
            var m = this.mat(), a = [], n = pts.length >> 1, i;
            if (n < 1) return;
            M(a, m, pts[0], pts[1]);
            for (i = 1; i < n; i++) L(a, m, pts[2 * i], pts[2 * i + 1]);
            if (closed) a.push('Z');
            this.emit(a, fill, stroke);
        };
        Gdi.prototype.polyDraw = function (pts, types) {
            var m = this.mat(), a = [], i, n = types.length, t;
            for (i = 0; i < n; i++) {
                t = types[i] & ~1;
                if (t === 6) { M(a, m, pts[2 * i], pts[2 * i + 1]); this.cx = pts[2 * i]; this.cy = pts[2 * i + 1]; }
                else if (t === 2) { if (!a.length) M(a, m, this.cx, this.cy); L(a, m, pts[2 * i], pts[2 * i + 1]); this.cx = pts[2 * i]; this.cy = pts[2 * i + 1]; }
                else if (t === 4 && i + 2 < n) { if (!a.length) M(a, m, this.cx, this.cy); C(a, m, pts[2 * i], pts[2 * i + 1], pts[2 * i + 2], pts[2 * i + 3], pts[2 * i + 4], pts[2 * i + 5]); i += 2; this.cx = pts[2 * i]; this.cy = pts[2 * i + 1]; }
                if (types[i] & 1) a.push('Z');
            }
            this.emit(a, true, true);
        };
        Gdi.prototype.closeFig = function () {
            if (this.path && this.path.open) { this.path.a.push('Z'); this.path.open = false; this.cx = this.path.sx; this.cy = this.path.sy; }
        };
        // ----- hình học: cung / elip -----
        Gdi.prototype.arcSegs = function (a, m, cx, cy, rx, ry, t0, da, moveFirst) {
            var n = Math.max(1, Math.ceil(Math.abs(da) / (PI / 2) - 1e-9)), step = da / n, k = 4 / 3 * Math.tan(step / 4), i, t1;
            var x0 = cx + rx * Math.cos(t0), y0 = cy + ry * Math.sin(t0);
            if (moveFirst) M(a, m, x0, y0); else L(a, m, x0, y0);
            var ex = x0, ey = y0;
            for (i = 0; i < n; i++) {
                t1 = t0 + step;
                ex = cx + rx * Math.cos(t1); ey = cy + ry * Math.sin(t1);
                C(a, m, cx + rx * (Math.cos(t0) - k * Math.sin(t0)), cy + ry * (Math.sin(t0) + k * Math.cos(t0)), cx + rx * (Math.cos(t1) + k * Math.sin(t1)), cy + ry * (Math.sin(t1) - k * Math.cos(t1)), ex, ey);
                t0 = t1;
            }
            return [ex, ey];
        };
        Gdi.prototype.arcSweep = function (t0, t1) {
            var m = this.mat(), flip = (m[0] * m[3] - m[1] * m[2]) < 0, dec = (this.st.arcDir === 1) !== flip, da = t1 - t0;
            if (dec) { while (da > 0) da -= 2 * PI; while (da <= -2 * PI) da += 2 * PI; }
            else { while (da < 0) da += 2 * PI; while (da >= 2 * PI) da -= 2 * PI; }
            if (Math.abs(da) < 1e-9) da = dec ? -2 * PI : 2 * PI;
            return da;
        };
        Gdi.prototype.ellipse = function (l, t, r, b) {
            var m = this.mat(), a = [];
            this.arcSegs(a, m, (l + r) / 2, (t + b) / 2, Math.abs(r - l) / 2, Math.abs(b - t) / 2, 0, 2 * PI, true); a.push('Z');
            this.emit(a, true, true);
        };
        Gdi.prototype.rect = function (l, t, r, b) {
            var m = this.mat(), a = [];
            M(a, m, l, t); L(a, m, r, t); L(a, m, r, b); L(a, m, l, b); a.push('Z');
            this.emit(a, true, true);
        };
        Gdi.prototype.roundRect = function (l, t, r, b, cw, ch) {
            var m = this.mat(), a = [], x0 = Math.min(l, r), x1 = Math.max(l, r), y0 = Math.min(t, b), y1 = Math.max(t, b);
            var rx = Math.min(Math.abs(cw) / 2, (x1 - x0) / 2), ry = Math.min(Math.abs(ch) / 2, (y1 - y0) / 2);
            M(a, m, x0 + rx, y0);
            this.arcSegs(a, m, x1 - rx, y0 + ry, rx, ry, -PI / 2, PI / 2, false);
            this.arcSegs(a, m, x1 - rx, y1 - ry, rx, ry, 0, PI / 2, false);
            this.arcSegs(a, m, x0 + rx, y1 - ry, rx, ry, PI / 2, PI / 2, false);
            this.arcSegs(a, m, x0 + rx, y0 + ry, rx, ry, PI, PI / 2, false);
            a.push('Z');
            this.emit(a, true, true);
        };
        /** kind: 'arc' | 'pie' | 'chord' | 'arcto' */
        Gdi.prototype.arcShape = function (kind, l, t, r, b, xs, ys, xe_, ye) {
            var m = this.mat(), a = [], cx = (l + r) / 2, cy = (t + b) / 2, rx = Math.abs(r - l) / 2 || 1e-6, ry = Math.abs(b - t) / 2 || 1e-6;
            var t0 = Math.atan2((ys - cy) / ry, (xs - cx) / rx), t1 = Math.atan2((ye - cy) / ry, (xe_ - cx) / rx), da = this.arcSweep(t0, t1), end;
            if (kind === 'arcto') {
                var tgt = this.path ? this.path.a : a; this.startFig(tgt, m);
                end = this.arcSegs(tgt, m, cx, cy, rx, ry, t0, da, false); this.cx = end[0]; this.cy = end[1];
                if (!this.path) this.paint(a.join(' '), false, true);
                return;
            }
            end = this.arcSegs(a, m, cx, cy, rx, ry, t0, da, true);
            if (kind === 'pie') { L(a, m, cx, cy); a.push('Z'); } else if (kind === 'chord') a.push('Z');
            this.emit(a, kind !== 'arc', true);
        };
        Gdi.prototype.angleArc = function (x, y, r, a0, sw) {
            var m = this.mat(), a = [], flip = (m[0] * m[3] - m[1] * m[2]) < 0, sg = flip ? 1 : -1, tgt = this.path ? this.path.a : a;
            this.startFig(tgt, m);
            var end = this.arcSegs(tgt, m, x, y, r, r, sg * a0 * PI / 180, sg * sw * PI / 180, false);
            this.cx = end[0]; this.cy = end[1];
            if (!this.path) this.paint(a.join(' '), false, true);
        };
        // ----- vùng (region) -----
        Gdi.prototype.rectsPath = function (rects) {
            var m = this.mat(), a = [];
            rects.forEach(function (q) { M(a, m, q[0], q[1]); L(a, m, q[2], q[1]); L(a, m, q[2], q[3]); L(a, m, q[0], q[3]); a.push('Z'); });
            return a.join(' ');
        };
        // ----- bitmap -----
        Gdi.prototype.blit = function (img, xd, yd, wd, hd, xs, ys, ws, hs, o) {
            if (!img || !wd || !hd) return;
            o = o || {};
            if (ws == null) { xs = 0; ys = 0; ws = img.w; hs = img.h; }
            ws = Math.abs(ws); hs = Math.abs(hs);
            if (!ws || !hs) return;
            if (img.bottomUp) ys = img.h - ys - hs;          // gốc toạ độ nguồn của DIB bottom-up nằm ở góc dưới trái
            var m = this.mat(), sgx = wd < 0 ? -1 : 1, sgy = hd < 0 ? -1 : 1;
            var t = [m[0] * sgx, m[1] * sgx, m[2] * sgy, m[3] * sgy, m[4] + m[0] * xd + m[2] * yd, m[5] + m[1] * xd + m[3] * yd];
            this.drawn++; this.sync();
            var extra = (o.opacity != null && o.opacity < 1 ? ' opacity="' + n3(o.opacity) + '"' : '') + (o.blend ? ' style="mix-blend-mode:' + o.blend + '"' : '');
            this.body.push('<g transform="matrix(' + t.map(nm).join(' ') + ')"' + extra + '><svg width="' + nm(Math.abs(wd)) + '" height="' + nm(Math.abs(hd)) + '" viewBox="' + xs + ' ' + ys + ' ' + ws + ' ' + hs + '" preserveAspectRatio="none"><image width="' + img.w + '" height="' + img.h + '" preserveAspectRatio="none" xlink:href="' + img.uri + '"/></svg></g>');
        };
        // ----- chữ -----
        Gdi.prototype.text = function (x, y, str, dx, rcl, eto) {
            var s = this.st, f = s.font || DEFAULT_FONT, m = this.mat();
            if (!str) return;
            if (s.align & 1) { x = this.cx; y = this.cy; }
            var sxm = Math.sqrt(m[0] * m[0] + m[1] * m[1]), sym = Math.sqrt(m[2] * m[2] + m[3] * m[3]);
            var fs = (f.height < 0 ? -f.height : (f.height ? f.height * 0.85 : 12)) * sym;
            if (!(fs > 0)) return;
            if (/symbol/i.test(f.face) || f.charset === 2) str = symbolMap(str);
            var rx = m[0] * x + m[2] * y + m[4], ry = m[1] * x + m[3] * y + m[5];
            var rot = Math.atan2(m[1], m[0]) * 180 / PI - (f.esc || 0) / 10, h = s.align & 6, v = s.align & 24, i;
            this.drawn++; this.sync();
            if ((eto & 2) && rcl) { var a = [], mm = m; M(a, mm, rcl[0], rcl[1]); L(a, mm, rcl[2], rcl[1]); L(a, mm, rcl[2], rcl[3]); L(a, mm, rcl[0], rcl[3]); a.push('Z'); this.body.push('<path d="' + a.join(' ') + '" fill="' + s.bc + '"/>'); }
            var xs = '', anchor = h === 0 ? 'start' : (h === 2 ? 'end' : 'middle'), total = 0;
            if (dx && dx.length >= str.length) {
                var cum = 0, arr = [];
                for (i = 0; i < str.length; i++) { arr.push(cum); cum += dx[i] * sxm; }
                total = cum;
                var shift = h === 0 ? 0 : (h === 2 ? -total : -total / 2);
                xs = ' x="' + arr.map(function (q) { return n3(q + shift); }).join(' ') + '"'; anchor = 'start';
            }
            var yo = v === 24 ? 0 : (v === 8 ? -fs * 0.2 : fs * 0.8);
            var at = ' font-family="' + xe(fontCss(f)) + '" font-size="' + n3(fs) + '"' + (f.weight >= 600 ? ' font-weight="700"' : '') + (f.italic ? ' font-style="italic"' : '') + (f.underline || f.strike ? ' text-decoration="' + (f.underline ? 'underline ' : '') + (f.strike ? 'line-through' : '') + '"' : '');
            this.body.push('<text transform="translate(' + n3(rx) + ' ' + n3(ry) + ') rotate(' + n3(rot) + ')"' + (xs || ' x="0"') + ' y="' + n3(yo) + '" text-anchor="' + anchor + '" fill="' + s.tc + '"' + at + ' xml:space="preserve">' + xe(str) + '</text>');
            if ((s.align & 1) && dx && sxm) { var sum = 0; for (i = 0; i < str.length; i++) sum += dx[i]; this.cx = x + sum; }
        };
        // ----- gradient (GRADIENTFILL) -----
        Gdi.prototype.gradRect = function (v0, v1, vertical) {
            var m = this.mat(), a = [], id = this.id('g'), x0 = Math.min(v0.x, v1.x), x1 = Math.max(v0.x, v1.x), y0 = Math.min(v0.y, v1.y), y1 = Math.max(v0.y, v1.y);
            var p0 = vertical ? [(x0 + x1) / 2, v0.y] : [v0.x, (y0 + y1) / 2], p1 = vertical ? [(x0 + x1) / 2, v1.y] : [v1.x, (y0 + y1) / 2];
            var q0 = [m[0] * p0[0] + m[2] * p0[1] + m[4], m[1] * p0[0] + m[3] * p0[1] + m[5]], q1 = [m[0] * p1[0] + m[2] * p1[1] + m[4], m[1] * p1[0] + m[3] * p1[1] + m[5]];
            this.defs.push('<linearGradient id="' + id + '" gradientUnits="userSpaceOnUse" x1="' + n3(q0[0]) + '" y1="' + n3(q0[1]) + '" x2="' + n3(q1[0]) + '" y2="' + n3(q1[1]) + '"><stop offset="0" stop-color="' + v0.c + '"/><stop offset="1" stop-color="' + v1.c + '"/></linearGradient>');
            M(a, m, x0, y0); L(a, m, x1, y0); L(a, m, x1, y1); L(a, m, x0, y1); a.push('Z');
            this.drawn++; this.sync();
            this.body.push('<path d="' + a.join(' ') + '" fill="url(#' + id + ')"/>');
        };
        Gdi.prototype.svg = function () {
            while (this.open.length) { this.body.push('</g>'); this.open.pop(); }
            var v = this.view;
            return '<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="' + n3(v.w) + '" height="' + n3(v.h) + '" viewBox="' + n3(v.x) + ' ' + n3(v.y) + ' ' + n3(v.w) + ' ' + n3(v.h) + '" preserveAspectRatio="none">' +
                (this.defs.length ? '<defs>' + this.defs.join('') + '</defs>' : '') + this.body.join('') + '</svg>';
        };
        // ----- bảng đối tượng -----
        Gdi.prototype.selectObj = function (ih) {
            var s = this.st;
            if (ih & 0x80000000) {                           // đối tượng "stock"
                var i = ih & 0x7fffffff;
                if (i <= 5) s.brush = STOCK_BRUSH[i];
                else if (i === 18) s.brush = { k: 'brush', style: 0, color: s.dcBrush };
                else if (i === 6 || i === 7 || i === 8) s.pen = STOCK_PEN[i - 6];
                else if (i === 19) s.pen = { k: 'pen', style: 0, width: 0, color: s.dcPen, cosmetic: true, cap: 'butt', join: 'round' };
                else if (i >= 10 && i <= 17) s.font = DEFAULT_FONT;
                return;
            }
            var o = this.objs[ih]; if (!o) return;
            if (o.k === 'pen') s.pen = o; else if (o.k === 'brush') s.brush = o; else if (o.k === 'font') s.font = o;
        };

        // ============================================================
        // Bộ đọc EMF
        // ============================================================
        function readPts(dv, off, n, is16) {
            var out = new Array(n * 2), i;
            if (is16) for (i = 0; i < n * 2; i++) out[i] = dv.getInt16(off + i * 2, true);
            else for (i = 0; i < n * 2; i++) out[i] = dv.getInt32(off + i * 4, true);
            return out;
        }
        function rgnRects(dv, off) {
            var n = dv.getUint32(off + 8, true), out = [], i, b;
            for (i = 0; i < n; i++) { b = off + 32 + i * 16; out.push([dv.getInt32(b, true), dv.getInt32(b + 4, true), dv.getInt32(b + 8, true), dv.getInt32(b + 12, true)]); }
            return out;
        }
        function emfToSvg(u8) {
            var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), len = u8.length;
            if (len < 88 || dv.getUint32(0, true) !== 1) return null;
            var bl = dv.getInt32(8, true), bt = dv.getInt32(12, true), br = dv.getInt32(16, true), bb = dv.getInt32(20, true);
            var fl = dv.getInt32(24, true), ft = dv.getInt32(28, true), fr = dv.getInt32(32, true), fb = dv.getInt32(36, true);
            var dw = dv.getInt32(72, true), dh = dv.getInt32(76, true), mw = dv.getInt32(80, true), mh = dv.getInt32(84, true);
            if (dw <= 0 || dh <= 0 || mw <= 0 || mh <= 0) { dw = 1280; dh = 1024; mw = 338; mh = 270; }
            var kx = dw / mw / 100, ky = dh / mh / 100;             // rclFrame tính bằng 0.01mm → đơn vị thiết bị
            var view = { x: fl * kx, y: ft * ky, w: (fr - fl) * kx, h: (fb - ft) * ky };
            if (!(view.w > 0 && view.h > 0)) view = { x: bl, y: bt, w: br - bl + 1, h: bb - bt + 1 };
            if (!(view.w > 0 && view.h > 0)) return null;
            var g = new Gdi({ w: dw, h: dh, mw: mw, mh: mh }, view, 1);
            var off = 0, errs = 0;
            while (off + 8 <= len) {
                var type = dv.getUint32(off, true), size = dv.getUint32(off + 4, true);
                if (size < 8 || off + size > len) break;
                try { emfRecord(g, dv, u8, off, type, size); } catch (e) { errs++; }
                off += size;
                if (type === 14) break;
            }
            if (g.drawn === 0) return null;                          // rỗng / EMF+ Only → để phía trên báo "không hiển thị được"
            return g.svg();
        }
        function emfRecord(g, dv, u8, off, type, size) {
            var s = g.st, i, n, p, is16, pts, m;
            function I(o) { return dv.getInt32(off + o, true); }
            function U(o) { return dv.getUint32(off + o, true); }
            function F(o) { return dv.getFloat32(off + o, true); }
            function dib(oBmi, cbBmi, oBits, cbBits, opts) {
                if (!cbBmi || !cbBits) return null;
                return decodeDib(dv, off + oBmi, cbBmi, off + oBits, cbBits, opts);
            }
            switch (type) {
                // --- trạng thái ---
                case 17: s.mapMode = U(8); g.touch(); break;
                case 9: s.we = [I(8), I(12)]; g.touch(); break;
                case 10: s.wo = [I(8), I(12)]; g.touch(); break;
                case 11: s.ve = [I(8), I(12)]; g.touch(); break;
                case 12: s.vo = [I(8), I(12)]; g.touch(); break;
                case 31: if (I(12) && I(20)) { s.ve = [s.ve[0] * I(8) / I(12), s.ve[1] * I(16) / I(20)]; g.touch(); } break;
                case 32: if (I(12) && I(20)) { s.we = [s.we[0] * I(8) / I(12), s.we[1] * I(16) / I(20)]; g.touch(); } break;
                case 35: s.xf = [F(8), F(12), F(16), F(20), F(24), F(28)]; g.touch(); break;
                case 36:
                    var x = [F(8), F(12), F(16), F(20), F(24), F(28)], md = U(32);
                    if (md === 1) s.xf = [1, 0, 0, 1, 0, 0]; else if (md === 2) s.xf = compose(x, s.xf); else if (md === 3) s.xf = compose(s.xf, x); else if (md === 4) s.xf = x;
                    g.touch(); break;
                case 18: s.bm = U(8); break;
                case 19: s.fill = U(8); break;
                case 22: s.align = U(8); break;
                case 24: s.tc = cref(U(8)); break;
                case 25: s.bc = cref(U(8)); break;
                case 57: s.arcDir = U(8); break;
                case 58: s.miter = U(8) || 10; break;
                case 33: g.save(); break;
                case 34: g.restore(I(8)); break;
                case 37: g.selectObj(U(8)); break;
                case 40: g.objs[U(8)] = null; break;
                // --- tạo đối tượng ---
                case 38: {
                    var w0 = I(16), st0 = U(12);
                    g.objs[U(8)] = { k: 'pen', style: st0 & 15, width: w0, color: cref(U(24)), cosmetic: false, cap: w0 > 1 ? 'round' : 'butt', join: 'round' };
                    break;
                }
                case 95: {
                    var ps = U(28), wd = U(32), geo = (ps & 0xF0000) === 0x10000, cb = U(48), cap = ps & 0xF00, jn = ps & 0xF000, dsh = [];
                    for (i = 0; i < cb && i < 16; i++) dsh.push(U(52 + i * 4));
                    var pen = { k: 'pen', style: ps & 15, width: wd, color: cref(U(40)), cosmetic: !geo, cap: geo ? (cap === 0x100 ? 'square' : cap === 0x200 ? 'butt' : 'round') : 'butt', join: geo ? (jn === 0x1000 ? 'bevel' : jn === 0x2000 ? 'miter' : 'round') : 'round', dashes: dsh };
                    if (U(36) === 1) pen.style = 5;                  // bút có cọ rỗng
                    g.objs[U(8)] = pen; break;
                }
                case 39: g.objs[U(8)] = { k: 'brush', style: U(12) === 1 ? 1 : (U(12) === 2 ? 2 : 0), color: cref(U(16)), hatch: U(20) }; break;
                case 94: case 93: {
                    var d0 = dib(U(16), U(20), U(24), U(28), {});
                    g.objs[U(8)] = d0 ? { k: 'brush', style: 3, color: '#808080', dib: { w: d0.w, h: d0.h, uri: d0.uri, key: 'd' + U(8) + '_' + g.uid + '_' + off } } : { k: 'brush', style: 0, color: '#808080' };
                    break;
                }
                case 82: {
                    g.objs[U(8)] = { k: 'font', height: I(12), esc: I(20), weight: I(28), italic: u8[off + 32] !== 0, underline: u8[off + 33] !== 0, strike: u8[off + 34] !== 0, charset: u8[off + 35], pitch: u8[off + 39], face: utf16(dv, off + 40, 32).replace(/\u0000.*$/, '') };
                    break;
                }
                // --- đường / đa giác ---
                case 27: g.moveTo(I(8), I(12)); break;
                case 54: g.lineTo([I(8), I(12)]); break;
                case 2: case 85: case 3: case 86: case 4: case 87: case 5: case 88: case 6: case 89:
                    is16 = type >= 85; n = U(24); pts = readPts(dv, off + 28, n, is16);
                    switch (type - (is16 ? 83 : 0)) {
                        case 2: g.bezier(pts); break;
                        case 3: g.poly(pts, true, true, true); break;
                        case 4: g.poly(pts, false, false, true); break;
                        case 5: g.bezTo(pts); break;
                        case 6: g.lineTo(pts); break;
                    }
                    break;
                case 7: case 8: case 90: case 91: {
                    is16 = type >= 90; var np = U(24), cnts = [], q = off + 32;
                    for (i = 0; i < np; i++) cnts.push(U(32 + i * 4));
                    q = off + 32 + np * 4;
                    var closed = (type === 8 || type === 91);
                    for (i = 0; i < np; i++) {
                        pts = readPts(dv, q, cnts[i], is16); q += cnts[i] * (is16 ? 4 : 8);
                        if (closed) g.poly(pts, true, true, true); else g.poly(pts, false, false, true);
                    }
                    break;
                }
                case 56: case 92: {
                    is16 = type === 92; n = U(24); pts = readPts(dv, off + 28, n, is16);
                    var types = [], tb = off + 28 + n * (is16 ? 4 : 8);
                    for (i = 0; i < n; i++) types.push(u8[tb + i]);
                    g.polyDraw(pts, types); break;
                }
                case 43: g.rect(I(8), I(12), I(16), I(20)); break;
                case 42: g.ellipse(I(8), I(12), I(16), I(20)); break;
                case 44: g.roundRect(I(8), I(12), I(16), I(20), I(24), I(28)); break;
                case 45: g.arcShape('arc', I(8), I(12), I(16), I(20), I(24), I(28), I(32), I(36)); break;
                case 46: g.arcShape('chord', I(8), I(12), I(16), I(20), I(24), I(28), I(32), I(36)); break;
                case 47: g.arcShape('pie', I(8), I(12), I(16), I(20), I(24), I(28), I(32), I(36)); break;
                case 55: g.arcShape('arcto', I(8), I(12), I(16), I(20), I(24), I(28), I(32), I(36)); break;
                case 41: g.angleArc(I(8), I(12), U(16), F(20), F(24)); break;
                // --- khung path ---
                case 59: g.path = { a: [], open: false, sx: 0, sy: 0 }; break;
                case 60: if (g.path) { g.pathDone = g.path; g.path = null; } break;
                case 68: g.path = null; g.pathDone = null; break;
                case 61: g.closeFig(); break;
                case 62: case 63: case 64:
                    if (g.pathDone && g.pathDone.a.length) g.paint(g.pathDone.a.join(' '), type !== 64, type !== 62);
                    g.pathDone = null; break;
                case 67:
                    if (g.pathDone) { g.setClip(U(8), g.pathDone.a.join(' '), s.fill); g.pathDone = null; }
                    break;
                // --- clip ---
                case 30: { var rr = [[I(8), I(12), I(16), I(20)]]; g.setClip(1, g.rectsPath(rr), 2); break; }
                case 29: { var rr2 = [[I(8), I(12), I(16), I(20)]]; g.setClip(4, g.rectsPath(rr2), 2); break; }
                case 75: {
                    var cbr = U(8), mode = U(12);
                    if (!cbr) { if (mode === 5) s.clip = []; }
                    else g.setClip(mode, g.rectsPath(rgnRects(dv, off + 16)), 2);
                    break;
                }
                case 71: case 74: {                              // FILLRGN / PAINTRGN
                    var cr = U(24), bo = type === 71 ? 32 : 28;
                    if (cr) {
                        var old = s.brush, d1 = g.rectsPath(rgnRects(dv, off + bo));
                        if (type === 71) { var o = g.objs[U(28)]; if (o && o.k === 'brush') s.brush = o; }
                        g.paint(d1, true, false); s.brush = old;
                    }
                    break;
                }
                // --- bitmap ---
                case 81: {                                        // STRETCHDIBITS
                    var im = dib(U(48), U(52), U(56), U(60), {}), rop = U(68);
                    if (im) g.blit(im, I(24), I(28), I(72), I(76), I(32), I(36), I(40), I(44), { blend: rop === 0x008800C6 ? 'multiply' : rop === 0x00EE0086 ? 'screen' : null });
                    break;
                }
                case 80: {                                        // SETDIBITSTODEVICE
                    var im2 = dib(U(48), U(52), U(56), U(60), {});
                    if (im2) g.blit(im2, I(24), I(28), I(40), I(44), I(32), I(36), I(40), I(44));
                    break;
                }
                case 76: case 77: {                               // BITBLT / STRETCHBLT
                    var rop2 = U(40), cxs = type === 77 ? I(100) : I(32), cys = type === 77 ? I(104) : I(36);
                    var im3 = dib(U(84), U(88), U(92), U(96), {});
                    if (im3) g.blit(im3, I(24), I(28), I(32), I(36), I(44), I(48), cxs, cys, { blend: rop2 === 0x008800C6 ? 'multiply' : rop2 === 0x00EE0086 ? 'screen' : null });
                    else if (rop2 === 0x00F00021 || rop2 === 0x00000042 || rop2 === 0x00FF0062) {      // PATCOPY / BLACKNESS / WHITENESS: tô khối màu
                        var old2 = s.brush, oldp = s.pen;
                        if (rop2 === 0x42) s.brush = STOCK_BRUSH[4]; else if (rop2 === 0xFF0062) s.brush = STOCK_BRUSH[0];
                        s.pen = STOCK_PEN[2]; g.rect(I(24), I(28), I(24) + I(32), I(28) + I(36)); s.brush = old2; s.pen = oldp;
                    }
                    break;
                }
                case 114: case 116: {                             // ALPHABLEND / TRANSPARENTBLT
                    var bf = U(40), isAlpha = type === 114, af = (bf >>> 24) & 255, ca = (bf >>> 16) & 255;
                    var im4 = dib(U(84), U(88), U(92), U(96), { alpha: isAlpha && (af & 1) === 1, key: isAlpha ? null : bf });
                    if (im4) g.blit(im4, I(24), I(28), I(32), I(36), I(44), I(48), I(100), I(104), { opacity: isAlpha ? ca / 255 : 1 });
                    break;
                }
                case 118: {                                       // GRADIENTFILL
                    var nv = U(24), nt = U(28), mdg = U(32), vs = [], q2 = off + 36;
                    for (i = 0; i < nv; i++) { var vb = off + 36 + i * 16; vs.push({ x: dv.getInt32(vb, true), y: dv.getInt32(vb + 4, true), c: '#' + hh(dv.getUint16(vb + 8, true) >> 8) + hh(dv.getUint16(vb + 10, true) >> 8) + hh(dv.getUint16(vb + 12, true) >> 8) }); }
                    q2 = off + 36 + nv * 16;
                    for (i = 0; i < nt; i++) {
                        if (mdg < 2) { var a0 = vs[dv.getUint32(q2 + i * 8, true)], a1 = vs[dv.getUint32(q2 + i * 8 + 4, true)]; if (a0 && a1) g.gradRect(a0, a1, mdg === 1); }
                        else {
                            var t0 = vs[dv.getUint32(q2 + i * 12, true)], t1 = vs[dv.getUint32(q2 + i * 12 + 4, true)], t2 = vs[dv.getUint32(q2 + i * 12 + 8, true)];
                            if (t0 && t1 && t2) { var ob = s.brush, op = s.pen; s.brush = { k: 'brush', style: 0, color: t0.c }; s.pen = STOCK_PEN[2]; g.poly([t0.x, t0.y, t1.x, t1.y, t2.x, t2.y], true, true, false); s.brush = ob; s.pen = op; }
                        }
                    }
                    break;
                }
                // --- chữ ---
                case 83: case 84: {                               // EXTTEXTOUTA / W
                    var wide = type === 84, nch = U(44), offStr = U(48), opt = U(52), offDx = U(72), str;
                    if (wide) str = utf16(dv, off + offStr, nch);
                    else str = decodeAnsi(u8.subarray(off + offStr, off + offStr + nch), s.font ? s.font.charset : 0);
                    var dxs = null;
                    if (offDx && offDx + nch * 4 <= size) {
                        dxs = []; var pdy = (opt & 0x2000) ? 2 : 1;
                        for (i = 0; i < nch; i++) dxs.push(dv.getInt32(off + offDx + i * 4 * pdy, true));
                    }
                    if (opt & 0x10) break;                         // ETO_GLYPH_INDEX: không ánh xạ được chỉ số glyph
                    g.text(I(36), I(40), str, dxs, [I(56), I(60), I(64), I(68)], opt);
                    break;
                }
                case 70: if (U(8) >= 4 && u8[off + 12] === 0x45 && u8[off + 13] === 0x4D && u8[off + 14] === 0x46 && u8[off + 15] === 0x2B) g.emfPlus = true; break;
                default: break;                                    // lệnh còn lại không ảnh hưởng hình
            }
        }

        // ============================================================
        // Bộ đọc WMF
        // ============================================================
        function wmfToSvg(u8) {
            var dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), len = u8.length, p = 0, bl = 0, bt = 0, br = 0, bb = 0, inch = 0, placeable = false;
            if (len < 18) return null;
            if (dv.getUint32(0, true) === 0x9AC6CDD7) {
                placeable = true; bl = dv.getInt16(6, true); bt = dv.getInt16(8, true); br = dv.getInt16(10, true); bb = dv.getInt16(12, true); inch = dv.getUint16(14, true); p = 22;
            }
            var hs = dv.getUint16(p + 2, true) * 2;
            p += hs || 18;
            var view = placeable ? { x: Math.min(bl, br), y: Math.min(bt, bb), w: Math.abs(br - bl), h: Math.abs(bb - bt) } : null;
            if (view && !(view.w > 0 && view.h > 0)) view = null;
            // Không có placeable: dùng cửa sổ logic do SETWINDOWORG/EXT khai báo (quét trước)
            var wox = 0, woy = 0, wex = 0, wey = 0, q = p, rs, fn;
            while (q + 6 <= len) {
                rs = dv.getUint32(q, true) * 2; fn = dv.getUint16(q + 4, true);
                if (rs < 6 || q + rs > len) break;
                if (fn === 0x020B) { woy = dv.getInt16(q + 6, true); wox = dv.getInt16(q + 8, true); }
                else if (fn === 0x020C) { wey = dv.getInt16(q + 6, true); wex = dv.getInt16(q + 8, true); }
                if (fn === 0) break; q += rs;
            }
            if (!view) { if (!wex || !wey) return null; view = { x: Math.min(wox, wox + wex), y: Math.min(woy, woy + wey), w: Math.abs(wex), h: Math.abs(wey) }; }
            var g = new Gdi({ w: 1, h: 1, mw: 1, mh: 1 }, view, inch ? inch / 96 : Math.max(view.w, view.h) / 600);
            var s = g.st; s.mapMode = 8; s.wo = [view.x, view.y]; s.we = [view.w, view.h]; s.vo = [view.x, view.y]; s.ve = [view.w, view.h];
            if (wex && wey) { s.we = [wex, wey]; s.wo = [wox, woy]; }
            g.touch();
            function newObj(o) { var i = 0; while (g.objs[i]) i++; g.objs[i] = o; }
            var errs = 0;
            q = p;
            while (q + 6 <= len) {
                rs = dv.getUint32(q, true) * 2; fn = dv.getUint16(q + 4, true);
                if (rs < 6 || q + rs > len) break;
                if (fn === 0) break;
                try { wmfRecord(g, dv, u8, q, rs, fn, newObj); } catch (e) { errs++; }
                q += rs;
            }
            if (g.drawn === 0) return null;
            return g.svg();
        }
        function wmfRecord(g, dv, u8, q, rs, fn, newObj) {
            var s = g.st, o = q + 6, i, n;
            function S(k) { return dv.getInt16(o + k * 2, true); }
            function W(k) { return dv.getUint16(o + k * 2, true); }
            function D(k) { return dv.getUint32(o + k * 2, true); }
            function pts16(at, cnt) { var r = [], j; for (j = 0; j < cnt * 2; j++) r.push(dv.getInt16(at + j * 2, true)); return r; }
            switch (fn) {
                case 0x0103: s.mapMode = W(0); g.touch(); break;
                case 0x020B: s.wo = [S(1), S(0)]; g.touch(); break;
                case 0x020C: s.we = [S(1), S(0)]; g.touch(); break;
                case 0x020F: s.wo = [s.wo[0] - S(1), s.wo[1] - S(0)]; g.touch(); break;
                case 0x0410: if (S(0) && S(2)) { s.we = [s.we[0] * S(3) / S(2), s.we[1] * S(1) / S(0)]; g.touch(); } break;
                case 0x001E: g.save(); break;
                case 0x0127: g.restore(S(0)); break;
                case 0x0102: s.bm = W(0); break;
                case 0x0106: s.fill = W(0); break;
                case 0x012E: s.align = W(0); break;
                case 0x0209: s.tc = cref(D(0)); break;
                case 0x0201: s.bc = cref(D(0)); break;
                case 0x012D: g.selectObj(W(0)); break;
                case 0x01F0: g.objs[W(0)] = null; break;
                case 0x02FA: { var w0 = S(1); newObj({ k: 'pen', style: W(0) & 15, width: w0, color: cref(D(3)), cosmetic: false, cap: w0 > 1 ? 'round' : 'butt', join: 'round' }); break; }
                case 0x02FC: newObj({ k: 'brush', style: W(0) === 1 ? 1 : (W(0) === 2 ? 2 : 0), color: cref(D(1)), hatch: W(3) }); break;
                case 0x02FB: {
                    var fo = o, face = '';
                    for (i = 0; i < 32; i++) { var ch = u8[fo + 18 + i]; if (!ch) break; face += String.fromCharCode(ch); }
                    newObj({ k: 'font', height: dv.getInt16(fo, true), esc: dv.getInt16(fo + 4, true), weight: dv.getInt16(fo + 8, true), italic: u8[fo + 10] !== 0, underline: u8[fo + 11] !== 0, strike: u8[fo + 12] !== 0, charset: u8[fo + 13], pitch: u8[fo + 17], face: face });
                    break;
                }
                case 0x00F7: case 0x01F9: case 0x06FF: case 0x0142: newObj({ k: 'other' }); break;
                case 0x0214: g.moveTo(S(1), S(0)); break;
                case 0x0213: g.lineTo([S(1), S(0)]); break;
                case 0x0324: n = S(0); g.poly(pts16(o + 2, n), true, true, true); break;
                case 0x0325: n = S(0); g.poly(pts16(o + 2, n), false, false, true); break;
                case 0x0538: {
                    var np = S(0), cnt = [], at;
                    for (i = 0; i < np; i++) cnt.push(W(1 + i));
                    at = o + 2 + np * 2;
                    for (i = 0; i < np; i++) { g.poly(pts16(at, cnt[i]), true, true, true); at += cnt[i] * 4; }
                    break;
                }
                case 0x041B: g.rect(S(3), S(2), S(1), S(0)); break;
                case 0x0418: g.ellipse(S(3), S(2), S(1), S(0)); break;
                case 0x061C: g.roundRect(S(5), S(4), S(3), S(2), S(1), S(0)); break;
                case 0x0817: g.arcShape('arc', S(7), S(6), S(5), S(4), S(3), S(2), S(1), S(0)); break;
                case 0x081A: g.arcShape('pie', S(7), S(6), S(5), S(4), S(3), S(2), S(1), S(0)); break;
                case 0x0830: g.arcShape('chord', S(7), S(6), S(5), S(4), S(3), S(2), S(1), S(0)); break;
                case 0x0416: g.setClip(1, g.rectsPath([[S(3), S(2), S(1), S(0)]]), 2); break;
                case 0x0415: g.setClip(4, g.rectsPath([[S(3), S(2), S(1), S(0)]]), 2); break;
                case 0x0521: {                                    // TEXTOUT
                    var sl = S(0), sb = u8.subarray(o + 2, o + 2 + sl), at2 = o + 2 + ((sl + 1) & ~1);
                    g.text(dv.getInt16(at2 + 2, true), dv.getInt16(at2, true), decodeAnsi(sb, s.font ? s.font.charset : 0), null, null, 0);
                    break;
                }
                case 0x0A32: {                                    // EXTTEXTOUT
                    var ty = S(0), tx = S(1), tl = S(2), opt = W(3), at3 = o + 8, rc = null;
                    if (opt & 6) { rc = [S(4), S(5), S(6), S(7)]; at3 += 8; }
                    var str = decodeAnsi(u8.subarray(at3, at3 + tl), s.font ? s.font.charset : 0), dxa = null, da = at3 + ((tl + 1) & ~1);
                    if (da + tl * 2 <= q + rs) { dxa = []; for (i = 0; i < tl; i++) dxa.push(dv.getInt16(da + i * 2, true)); }
                    g.text(tx, ty, str, dxa, rc, opt);
                    break;
                }
                case 0x0F43: {                                    // STRETCHDIB
                    var rop = D(0), ds = dibPacked(dv, o + 22, q + rs);
                    var im = decodeDib(dv, ds.bmiOff, ds.cbBmi, ds.bitsOff, ds.cbBits, {});
                    if (im) g.blit(im, S(10), S(9), S(8), S(7), S(6), S(5), S(4), S(3), { blend: rop === 0x008800C6 ? 'multiply' : rop === 0x00EE0086 ? 'screen' : null });
                    break;
                }
                case 0x0B41: {                                    // DIBSTRETCHBLT
                    if (rs <= 6 + 20) break;
                    var rop2 = D(0), ds2 = dibPacked(dv, o + 20, q + rs);
                    var im2 = decodeDib(dv, ds2.bmiOff, ds2.cbBmi, ds2.bitsOff, ds2.cbBits, {});
                    if (im2) g.blit(im2, S(9), S(8), S(7), S(6), S(5), S(4), S(3), S(2), { blend: rop2 === 0x008800C6 ? 'multiply' : rop2 === 0x00EE0086 ? 'screen' : null });
                    break;
                }
                case 0x0D33: {                                    // SETDIBTODEV
                    var ds3 = dibPacked(dv, o + 18, q + rs);
                    var im3 = decodeDib(dv, ds3.bmiOff, ds3.cbBmi, ds3.bitsOff, ds3.cbBits, {});
                    if (im3) g.blit(im3, S(8), S(7), S(6), S(5), S(4), S(3), S(6), S(5));
                    break;
                }
                default: break;
            }
        }

        // ============================================================
        // Nhận dạng & API
        // ============================================================
        /** Đoán loại tệp theo nội dung: 'emf' | 'wmf' | 'gzip' | mime ảnh | null */
        function sniff(u8) {
            var n = u8.length;
            if (n < 4) return null;
            if (n >= 44 && u8[0] === 1 && u8[1] === 0 && u8[2] === 0 && u8[3] === 0 && u8[40] === 0x20 && u8[41] === 0x45 && u8[42] === 0x4D && u8[43] === 0x46) return 'emf';
            if (u8[0] === 0xD7 && u8[1] === 0xCD && u8[2] === 0xC6 && u8[3] === 0x9A) return 'wmf';
            if ((u8[0] === 1 || u8[0] === 2) && u8[1] === 0 && u8[2] === 9 && u8[3] === 0 && (u8[4] === 0 || u8[4] === 1 || u8[4] === 3) && u8[5] === 3) return 'wmf';
            if (u8[0] === 0x1F && u8[1] === 0x8B) return 'gzip';
            if (u8[0] === 0x89 && u8[1] === 0x50 && u8[2] === 0x4E && u8[3] === 0x47) return 'image/png';
            if (u8[0] === 0xFF && u8[1] === 0xD8 && u8[2] === 0xFF) return 'image/jpeg';
            if (u8[0] === 0x47 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x38) return 'image/gif';
            if (u8[0] === 0x42 && u8[1] === 0x4D) return 'image/bmp';
            if (n > 12 && u8[0] === 0x52 && u8[1] === 0x49 && u8[2] === 0x46 && u8[3] === 0x46 && u8[8] === 0x57 && u8[9] === 0x45 && u8[10] === 0x42 && u8[11] === 0x50) return 'image/webp';
            if (n > 12 && u8[4] === 0x66 && u8[5] === 0x74 && u8[6] === 0x79 && u8[7] === 0x70 && u8[8] === 0x61 && u8[9] === 0x76 && u8[10] === 0x69) return 'image/avif';
            return null;
        }
        /** Chuyển bytes EMF/WMF thành chuỗi SVG; null nếu không phải metafile hoặc không dựng được hình. */
        function toSvg(u8) {
            var kind = sniff(u8);
            try {
                if (kind === 'emf') return emfToSvg(u8);
                if (kind === 'wmf') return wmfToSvg(u8);
            } catch (e) { if (typeof console !== 'undefined') console.warn('[pptxPlayer] Không giải mã được metafile:', e); }
            return null;
        }
        return { toSvg: toSvg, sniff: sniff };
    })();

    // ------------------------------------------------------------
    // Nạp file
    // ------------------------------------------------------------
    function Zip(zip) { this.zip = zip; this.cache = {}; this.blobs = {}; }
    Zip.prototype.text = function (p) {
        var self = this;
        if (self.cache[p]) return self.cache[p];
        var f = self.zip.file(p);
        self.cache[p] = f ? f.async('string') : Promise.resolve(null);
        return self.cache[p];
    };
    Zip.prototype.xml = function (p) { return this.text(p).then(function (t) { return t ? parseXml(t) : null; }); };
    Zip.prototype.rels = function (p) {
        var dir = p.split('/'); var file = dir.pop();
        var rp = dir.concat(['_rels', file + '.rels']).join('/');
        return this.xml(rp).then(function (root) {
            var out = {};
            kids(root, null, 'Relationship').forEach(function (r) {
                out[r.getAttribute('Id')] = { type: (r.getAttribute('Type') || '').split('/').pop(), target: (/^[a-z][a-z0-9+.\-]*:/i.test(r.getAttribute('Target') || '') || r.getAttribute('TargetMode') === 'External') ? (r.getAttribute('Target') || '') : resolvePath(p, r.getAttribute('Target') || ''), mode: r.getAttribute('TargetMode') };
            });
            return out;
        });
    };
    var MIME = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jpe: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif', svg: 'image/svg+xml', webp: 'image/webp', bmp: 'image/bmp', avif: 'image/avif', ico: 'image/x-icon' };
    /** [BỔ SUNG] Âm thanh NHÚNG trong .pptx (tts:{"mp3":"audio/xxx.mp3"}). Tìm theo thứ tự: đúng đường dẫn, ppt/<p>, ppt/audio/<p>, ppt/media/<p>.
     *  Trả về Promise<blob URL | null> (null = không có tệp / đọc lỗi → nút tự đọc bằng giọng trình duyệt). Link http(s) trả nguyên. */
    var AUDIO_MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', oga: 'audio/ogg', m4a: 'audio/mp4', aac: 'audio/aac' };
    Zip.prototype.audioUrl = function (name) {
        var self = this, n = String(name || '').replace(/^\/+/, '');
        if (/^https?:\/\//i.test(n)) return Promise.resolve(n);
        var key = 'audio:' + n;
        if (self.blobs[key]) return self.blobs[key];
        var f = null, c = [n, 'ppt/' + n, 'ppt/audio/' + n, 'ppt/media/' + n];
        for (var i = 0; i < c.length && !f; i++) f = self.zip.file(c[i]);
        if (!f) { self.blobs[key] = Promise.resolve(null); return self.blobs[key]; }
        var ext = (n.split('.').pop() || '').toLowerCase();
        self.blobs[key] = f.async('arraybuffer').then(function (buf) {
            return URL.createObjectURL(new Blob([buf], { type: AUDIO_MIME[ext] || 'audio/mpeg' }));
        }).catch(function (e) { if (global.console) console.warn('[pptxPlayer] Lỗi đọc âm thanh ' + n, e); return null; });
        return self.blobs[key];
    };
    /** .emz / .wmz (EMF/WMF nén gzip): giải nén bằng DecompressionStream nếu trình duyệt có. */
    function gunzipIfNeeded(buf) {
        var u8 = new Uint8Array(buf);
        if (!(u8[0] === 0x1F && u8[1] === 0x8B) || typeof DecompressionStream === 'undefined' || typeof Response === 'undefined') return Promise.resolve(buf);
        return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer().catch(function () { return buf; });
    }
    /**
     * Trả về blob URL dùng được cho <img> / SVG <image>, hoặc null nếu không hiển thị được.
     * Loại ảnh được nhận dạng theo NỘI DUNG tệp (không tin đuôi tệp). EMF/WMF được dựng lại thành SVG vì trình duyệt không đọc được.
     */
    Zip.prototype.blobUrl = function (p) {
        var self = this;
        if (self.blobs[p]) return self.blobs[p];
        var f = self.zip.file(p);
        if (!f) { self.blobs[p] = Promise.resolve(null); return self.blobs[p]; }
        var ext = (p.split('.').pop() || '').toLowerCase();
        self.blobs[p] = f.async('arraybuffer').then(gunzipIfNeeded).then(function (buf) {
            var u8 = new Uint8Array(buf), kind = Metafile.sniff(u8);
            if (kind === 'emf' || kind === 'wmf') {
                var svg = Metafile.toSvg(u8);
                if (!svg) { if (global.console) console.warn('[pptxPlayer] Không dựng được ảnh ' + kind.toUpperCase() + ': ' + p); return null; }
                return URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }));
            }
            var mime = (kind && kind.indexOf('image/') === 0) ? kind : MIME[ext];
            if (!mime) { if (global.console) console.warn('[pptxPlayer] Định dạng ảnh chưa hỗ trợ: ' + p); return null; }
            return URL.createObjectURL(new Blob([u8], { type: mime }));
        }).catch(function (e) { if (global.console) console.warn('[pptxPlayer] Lỗi đọc ảnh ' + p, e); return null; });
        return self.blobs[p];
    };

    function parseTheme(root) {
        var t = { colors: {}, major: null, minor: null, fills: [], lines: [] };
        if (!root) return t;
        var cs = desc(root, 'clrScheme')[0];
        kids(cs).forEach(function (c) {
            var k = c.localName, v = c.firstElementChild;
            if (!v) return;
            t.colors[k] = v.localName === 'sysClr' ? hex2rgb(v.getAttribute('lastClr') || '000000') : hex2rgb(v.getAttribute('val') || '000000');
        });
        var fs = desc(root, 'fontScheme')[0];
        if (fs) {
            var mj = path(fs, 'a:majorFont', 'a:latin'), mn = path(fs, 'a:minorFont', 'a:latin');
            t.major = mj && mj.getAttribute('typeface'); t.minor = mn && mn.getAttribute('typeface');
        }
        var fmt = desc(root, 'fmtScheme')[0];
        if (fmt) {
            t.fills = kids(kid(fmt, NS_A, 'fillStyleLst'));
            t.lines = kids(kid(fmt, NS_A, 'lnStyleLst'));
            t.bgFills = kids(kid(fmt, NS_A, 'bgFillStyleLst'));
        }
        return t;
    }

    function clrMapOf(master) {
        var m = {}, cm = kid(master, NS_P, 'clrMap');
        if (cm) for (var i = 0; i < cm.attributes.length; i++) m[cm.attributes[i].name] = cm.attributes[i].value;
        if (!m.bg1) { m = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2', accent1: 'accent1', accent2: 'accent2', accent3: 'accent3', accent4: 'accent4', accent5: 'accent5', accent6: 'accent6', hlink: 'hlink', folHlink: 'folHlink' }; }
        return m;
    }


    // ------------------------------------------------------------
    // [BỔ SUNG] FONT NHÚNG trong file (p:embeddedFontLst) — Google Slides / PowerPoint "nhúng phông chữ"
    //   • .fntdata là EOT (Embedded OpenType). EOT không nén (hoặc chỉ XOR) → giải thẳng ra TTF rồi nạp bằng FontFace.
    //   • EOT nén MicroType Express (cờ 0x4, kiểu Google Slides xuất) không giải được trên trình duyệt → tải đúng họ
    //     phông đó từ Google Fonts (đặt lại tên theo tên trong file, vd. "Fira Sans Medium" → Fira Sans).
    //   • Không có font nào dùng được → chữ vẫn hiện bằng font dự phòng như trước (không lỗi).
    //   Player.show() chờ deck.fontsReady (tối đa EMB_FONT_TIMEOUT) rồi mới dựng slide để cỡ chữ / xuống dòng / autofit tính đúng.
    // ------------------------------------------------------------
    var EMB_FONT_TIMEOUT = 7000;
    var embFontDone = {};                    // tên font → Promise (một font chỉ nạp một lần cho cả trang)
    function fontSig(u8, o) { return (u8[o] << 24 | u8[o + 1] << 16 | u8[o + 2] << 8 | u8[o + 3]) >>> 0; }
    function isFontData(u8) {
        if (!u8 || u8.length < 12) return false;
        var g = fontSig(u8, 0);
        return g === 0x00010000 || g === 0x4F54544F || g === 0x74727565 || g === 0x774F4646 || g === 0x774F4632 || g === 0x74746366;   // TTF · OTF · 'true' · WOFF · WOFF2 · TTC
    }
    /** .fntdata (EOT) hoặc font thô → ArrayBuffer font dùng được, hoặc null (EOT nén MTX / hỏng). */
    function eotToFont(buf) {
        var u8 = new Uint8Array(buf);
        if (isFontData(u8)) return buf;
        if (u8.length < 82) return null;
        var dv = new DataView(buf);
        if (dv.getUint16(34, true) !== 0x504C) return null;        // MagicNumber của EOT
        var fontSize = dv.getUint32(4, true), flags = dv.getUint32(12, true);
        if (flags & 0x4) return null;                              // TTEMBED_TTCOMPRESSED (MTX)
        if (!fontSize || fontSize > u8.length) return null;
        var data = u8.slice(u8.length - fontSize);                 // dữ liệu font nằm CUỐI tệp
        if (flags & 0x10000000) for (var i = 0; i < data.length; i++) data[i] ^= 0x50;   // TTEMBED_XORENCRYPTDATA
        return isFontData(data) ? data.buffer : null;
    }
    function googleBase(name) {
        return String(name).replace(/\s+(Thin|Hairline|ExtraLight|UltraLight|Light|Regular|Medium|SemiBold|DemiBold|ExtraBold|UltraBold|Bold|Black|Heavy)$/i, '').trim() || String(name);
    }
    function googleFontFallback(name) {
        if (typeof fetch === 'undefined' || typeof document === 'undefined') return Promise.resolve(false);
        var fam = encodeURIComponent(googleBase(name)).replace(/%20/g, '+'), alias = String(name).replace(/['"\\;{}]/g, '');
        function get(axis) {
            return fetch('https://fonts.googleapis.com/css2?family=' + fam + axis + '&display=swap', { mode: 'cors' }).then(function (r) {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.text();
            });
        }
        return get(':ital,wght@0,400;0,700;1,400;1,700').catch(function () { return get(''); }).then(function (css) {
            if (!css || css.indexOf('@font-face') < 0) return false;
            css = css.replace(/font-family\s*:\s*[^;]+;/g, "font-family:'" + alias + "';");
            var st = document.createElement('style'); st.setAttribute('data-pptx-font', alias); st.textContent = css; document.head.appendChild(st);
            if (!document.fonts || !document.fonts.load) return true;
            var sample = 'AaBbÀàÁáẠạẢảÃãĂăÂâĐđÊêÔôƠơƯư0123';
            return Promise.all(['400', 'italic 400', '700', 'italic 700'].map(function (w) {
                return document.fonts.load(w + ' 16px "' + alias + '"', sample).catch(function () { return []; });
            })).then(function () { return true; });
        }).catch(function (e) { if (global.console) console.warn('[pptxPlayer] Không tải được font "' + name + '" từ Google Fonts:', e && e.message); return false; });
    }
    function loadEmbeddedFonts(Z, pres, prels) {
        var lst = kid(pres, NS_P, 'embeddedFontLst');
        if (!lst || typeof FontFace === 'undefined' || typeof document === 'undefined' || !document.fonts) return Promise.resolve();
        var VARS = [['regular', 'normal', '400'], ['bold', 'normal', '700'], ['italic', 'italic', '400'], ['boldItalic', 'italic', '700']];
        var jobs = kids(lst, NS_P, 'embeddedFont').map(function (ef) {
            var face = kid(ef, NS_P, 'font'), name = face && face.getAttribute('typeface');
            if (!name) return Promise.resolve();
            if (embFontDone[name]) return embFontDone[name];
            var ps = VARS.map(function (v) {
                var n = kid(ef, NS_P, v[0]), rid = n && n.getAttributeNS(NS_R, 'id'), rel = rid && prels[rid];
                var f = rel && Z.zip.file(rel.target);
                if (!f) return Promise.resolve(null);
                return f.async('arraybuffer').then(function (buf) {
                    var ttf = eotToFont(buf);
                    if (!ttf) return false;
                    var ff = new FontFace(name, ttf, { weight: v[2], style: v[1] });
                    return ff.load().then(function () { document.fonts.add(ff); return true; });
                }).catch(function (e) { if (global.console) console.warn('[pptxPlayer] Font nhúng "' + name + '" (' + v[0] + ') không đọc được:', e && e.message); return false; });
            });
            embFontDone[name] = Promise.all(ps).then(function (ok) {
                if (ok.some(function (x) { return x === true; })) return;     // đã nạp được từ chính file
                if (!ok.some(function (x) { return x === false; })) return;   // file không khai báo biến thể nào
                return googleFontFallback(name);                               // MTX / hỏng → Google Fonts
            });
            return embFontDone[name];
        });
        return Promise.all(jobs).then(function () { });
    }

    /** Đọc cả file → deck (chưa dựng DOM). */
    function load(buf, JSZip) {
        return JSZip.loadAsync(buf).then(function (zip) {
            var Z = new Zip(zip);
            return Z.xml('ppt/presentation.xml').then(function (pres) {
                if (!pres) throw new Error('Không phải file .pptx hợp lệ (thiếu ppt/presentation.xml).');
                return Z.rels('ppt/presentation.xml').then(function (prels) {
                    var sz = kid(pres, NS_P, 'sldSz');
                    var deck = { raw: zip, zip: Z, width: attrNum(sz, 'cx', 9144000) / EMU, height: attrNum(sz, 'cy', 6858000) / EMU, slides: [], defaultText: kid(pres, NS_P, 'defaultTextStyle'), _themes: {}, _masters: {}, _layouts: {} };
                    deck.fontsReady = loadEmbeddedFonts(Z, pres, prels).catch(function () { });   // [BỔ SUNG] font nhúng — Player.show() chờ trước khi dựng slide
                    var ids = kids(kid(pres, NS_P, 'sldIdLst'), NS_P, 'sldId');
                    var jobs = ids.map(function (s, i) {
                        var rid = s.getAttributeNS(NS_R, 'id');
                        var rel = prels[rid];
                        return rel ? loadSlide(deck, rel.target, i + 1) : null;
                    }).filter(Boolean);
                    return Promise.all(jobs).then(function (slides) {
                        deck.slides = slides.filter(function (s) { return !s.hidden; });
                        deck.slides.forEach(function (s, i) { s.index = i; });
                        if (!deck.slides.length) throw new Error('File .pptx không có slide nào.');
                        return deck;
                    });
                });
            });
        });
    }

    function loadMaster(deck, p) {
        if (deck._masters[p]) return deck._masters[p];
        deck._masters[p] = deck.zip.xml(p).then(function (root) {
            return deck.zip.rels(p).then(function (rels) {
                var themeRel = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (r) { return r.type === 'theme'; })[0];
                var themeP = deck.zip.xml(themeRel ? themeRel.target : '__none__').then(parseTheme);
                return themeP.then(function (theme) { return { path: p, root: root, rels: rels, theme: theme, clrMap: clrMapOf(root) }; });
            });
        });
        return deck._masters[p];
    }
    function loadLayout(deck, p) {
        if (deck._layouts[p]) return deck._layouts[p];
        deck._layouts[p] = deck.zip.xml(p).then(function (root) {
            return deck.zip.rels(p).then(function (rels) {
                var mRel = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (r) { return r.type === 'slideMaster'; })[0];
                return loadMaster(deck, mRel.target).then(function (master) { return { path: p, root: root, rels: rels, master: master }; });
            });
        });
        return deck._layouts[p];
    }
    /** [BỔ SUNG] LỜI GIẢNG trong Ghi chú (Notes) của slide. Mỗi đoạn có dạng:
     *    [Mở slide – …] nội dung…     → đọc khi slide vừa hiện (chưa bấm)
     *    [Click 3 – …] nội dung…      → đọc khi bấm hiệu ứng thứ 3
     *  Thêm "| vi" hoặc "| en" cuối ngoặc để chỉ rõ ngôn ngữ đọc, vd. [Click 2 – dòng 2 | vi].
     *  Đoạn không có "[...]" ở đầu (tiêu đề, ghi chú thường) bị bỏ qua. Trả về { 0:{t,lang}, 1:{t,lang}, … } hoặc null. */
    function loadNarration(deck, rels) {
        var nr = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (r) { return r.type === 'notesSlide'; })[0];
        if (!nr) return Promise.resolve(null);
        return deck.zip.xml(nr.target).then(function (root) {
            if (!root) return null;
            var out = {}, any = false;
            desc(root, 'sp').forEach(function (sp) {
                var ph = path(sp, 'p:nvSpPr', 'p:nvPr', 'p:ph');
                if (!ph || ph.getAttribute('type') !== 'body') return;
                desc(sp, 'p').forEach(function (pp) {
                    var t = desc(pp, 't').map(function (x) { return x.textContent; }).join('');
                    var m = /^\s*\[([^\]]*)\]\s*([\s\S]*)$/.exec(t);
                    if (!m || !m[2].trim()) return;
                    var c = /Click\s*(\d+)/i.exec(m[1]);
                    var key = c ? parseInt(c[1], 10) : (/M[ởo]\s*(slide|đầu)|Intro/i.test(m[1]) ? 0 : null);
                    if (key === null) return;
                    // ngôn ngữ: ghi rõ ở cuối ngoặc, vd. "[Click 2 – … | vi]", "| en", "| zh", "| ja", "| de", "| zh-TW"…; không ghi thì tự đoán theo chữ viết
                    var lm = /\|\s*([A-Za-z]{2,3}(?:-[A-Za-z]{2,4})?)\s*$/.exec(m[1]);
                    var lang = lm ? Lang.norm(lm[1]) : Lang.detect(m[2]);
                    out[key] = { t: m[2].trim(), lang: lang }; any = true;
                });
            });
            return any ? out : null;
        }).catch(function () { return null; });
    }
    function loadSlide(deck, p, n) {
        return Promise.all([deck.zip.xml(p), deck.zip.rels(p)]).then(function (r) {
            var root = r[0], rels = r[1];
            var lRel = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (x) { return x.type === 'slideLayout'; })[0];
            return loadLayout(deck, lRel.target).then(function (layout) {
                return loadNarration(deck, rels).then(function (narr) {
                    return {
                        path: p, root: root, rels: rels, layout: layout, master: layout.master, number: n,
                        hidden: root.getAttribute('show') === '0',
                        transition: parseTransition(root), timing: parseTiming(root), rendered: null,
                        narr: narr                                   // [BỔ SUNG] lời giảng theo bước: { 0: mở slide, 1: bấm 1, 2: bấm 2… } hoặc null
                    };
                });
            });
        });
    }

    // ------------------------------------------------------------
    // Chuyển cảnh (parse)
    // ------------------------------------------------------------
    var TRANS_P14 = { vortex: 'push', switch: 'push', flip: 'push', ripple: 'fade', honeycomb: 'fade', glitter: 'fade', flash: 'fade', shred: 'fade', prism: 'fade', orbit: 'fade', ferris: 'push', gallery: 'push', conveyor: 'push', pan: 'push', warp: 'fade', flythrough: 'zoom', doors: 'split', window: 'split', reveal: 'fade', wheelReverse: 'fade' };
    function parseTransition(root) {
        var cands = desc(root, 'transition');
        if (!cands.length) return null;
        // ưu tiên bản chuẩn (con trực tiếp của p:sld hoặc trong mc:Fallback); nếu không có thì lấy bản đầu tiên
        var pick = null;
        cands.forEach(function (t) {
            var par = t.parentNode;
            if (!pick && (par === root || (par.localName === 'Fallback'))) pick = t;
        });
        pick = pick || cands[0];
        var el = pick.firstElementChild;
        var type = el ? el.localName : 'cut';
        var dur = null;
        var d14 = pick.getAttributeNS(NS_P14, 'dur');
        if (d14) dur = num(d14, null);
        if (type in TRANS_P14) type = TRANS_P14[type];
        var spd = pick.getAttribute('spd');
        if (dur === null) dur = spd === 'fast' ? 500 : spd === 'slow' ? 1000 : 750;
        return {
            type: type, dir: el && el.getAttribute('dir'), orient: el && el.getAttribute('orient'), thruBlk: el && el.getAttribute('thruBlk') === '1',
            dur: dur, advClick: pick.getAttribute('advClick') !== '0',
            advTm: pick.hasAttribute('advTm') ? num(pick.getAttribute('advTm'), null) : null
        };
    }

    // ------------------------------------------------------------
    // Hiệu ứng (parse p:timing)
    // ------------------------------------------------------------
    function condDelay(cTn) {
        var l = kid(cTn, NS_P, 'stCondLst'), d = 0, indef = false, onBegin = false;
        kids(l, NS_P, 'cond').forEach(function (c) {
            var v = c.getAttribute('delay');
            if (v === 'indefinite') indef = true; else if (v) d = Math.max(d, num(v, 0));
            if (c.getAttribute('evt') === 'onBegin') onBegin = true;
        });
        return { delay: d, indefinite: indef, onBegin: onBegin };
    }
    function parseMotionPath(s, W, H) {
        var tok = String(s || '').trim().split(/\s+/), pts = [], i = 0, cur = [0, 0];
        function pt(x, y) { return [parseFloat(x) * W, parseFloat(y) * H]; }
        while (i < tok.length) {
            var c = tok[i++];
            if (c === 'M' || c === 'L') { cur = pt(tok[i], tok[i + 1]); i += 2; pts.push(cur); }
            else if (c === 'C') {
                var p0 = cur, p1 = pt(tok[i], tok[i + 1]), p2 = pt(tok[i + 2], tok[i + 3]), p3 = pt(tok[i + 4], tok[i + 5]); i += 6;
                for (var k = 1; k <= 8; k++) {
                    var t = k / 8, u = 1 - t;
                    pts.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
                }
                cur = p3;
            }
            else if (c === 'E' || c === 'Z' || c === 'z') { /* kết thúc */ }
            else if (!isNaN(parseFloat(c))) { /* số lạc */ }
        }
        return pts;
    }
    function parseTiming(root, seq) {
        var tm = desc(root, 'timing')[0];
        if (!tm) return { steps: [], auto: false, hiddenInit: {} };
        var main = null;
        var inter = [];
        desc(tm, 'cTn').forEach(function (c) { var t = c.getAttribute('nodeType'); if (!main && t === 'mainSeq') main = c; else if (t === 'interactiveSeq') inter.push(c); });
        if (seq) main = seq;
        if (!main && !inter.length) return { steps: [], auto: false, hiddenInit: {} };
        var stepPars = main ? kids(kid(main, NS_P, 'childTnLst'), NS_P, 'par') : [];
        var steps = [], auto = false, firstSeen = {}, hiddenInit = {};
        stepPars.forEach(function (sp, si) {
            var outer = kid(sp, NS_P, 'cTn');
            var oc = condDelay(outer);
            if (si === 0 && !oc.indefinite) auto = true; else if (si === 0 && oc.onBegin) auto = true;
            var effects = [];
            kids(kid(outer, NS_P, 'childTnLst'), NS_P, 'par').forEach(function (gp) {
                var gT = kid(gp, NS_P, 'cTn'), gd = condDelay(gT).delay;
                kids(kid(gT, NS_P, 'childTnLst'), NS_P, 'par').forEach(function (ep) {
                    var eT = kid(ep, NS_P, 'cTn');
                    if (!eT || !eT.hasAttribute('presetClass')) return;
                    var ed = condDelay(eT).delay;
                    var behaviors = kids(kid(eT, NS_P, 'childTnLst'));
                    var spid = null, para = null, dur = 0, extra = {};
                    behaviors.forEach(function (b) {
                        var tgt = desc(b, 'spTgt')[0];
                        if (tgt && spid === null) {
                            spid = tgt.getAttribute('spid');
                            var pr = desc(tgt, 'pRg')[0];
                            if (pr) para = [attrNum(pr, 'st', 0), attrNum(pr, 'end', 0)];
                        }
                        var bT = path(b, 'p:cBhvr', 'p:cTn') || (b.localName === 'cmd' ? null : null);
                        var d = bT ? attrNum(bT, 'dur', 0) : 0;
                        if (b.localName === 'set' && d <= 1) d = 0;
                        dur = Math.max(dur, d);
                        if (b.localName === 'animMotion') extra.path = b.getAttribute('path');
                        if (b.localName === 'animRot') extra.rot = attrNum(b, 'by', 0) / 60000;
                        if (b.localName === 'animScale') { var by = kid(b, NS_P, 'by'); if (by) extra.scale = [attrNum(by, 'x', 100000) / 100000, attrNum(by, 'y', 100000) / 100000]; }
                        if (b.localName === 'animEffect') extra.filter = b.getAttribute('filter');
                    });
                    if (spid === null) return;
                    effects.push({
                        spid: spid, para: para, cls: eT.getAttribute('presetClass'), preset: attrNum(eT, 'presetID', 0), subtype: attrNum(eT, 'presetSubtype', 0),
                        node: eT.getAttribute('nodeType'), start: gd + ed, dur: dur, extra: extra
                    });
                    var key = spid + (para ? ':' + para[0] : '');
                    if (!(key in firstSeen)) { firstSeen[key] = true; if (eT.getAttribute('presetClass') === 'entr') hiddenInit[key] = { spid: spid, para: para }; }
                });
            });
            if (effects.length) steps.push({ effects: effects });
        });
        var triggers = {};   // trigger: chuỗi hiệu ứng chỉ chạy khi bấm vào một hình
        if (!seq) inter.forEach(function (c) {
            var t = desc(c, 'cond').filter(function (x) { return x.getAttribute('evt') === 'onClick' && desc(x, 'spTgt').length; })[0];
            if (!t) return;
            var sub = parseTiming(root, c), id = desc(t, 'spTgt')[0].getAttribute('spid');
            triggers[id] = (triggers[id] || []).concat(sub.steps);
            Object.keys(sub.hiddenInit).forEach(function (k) { if (!(k in firstSeen)) hiddenInit[k] = sub.hiddenInit[k]; });
        });
        return { steps: steps, auto: auto && steps.length > 0, hiddenInit: hiddenInit, triggers: triggers };
    }

    // ------------------------------------------------------------
    // Dựng slide → DOM
    // ------------------------------------------------------------
    var gradSeq = 0;
    var SVGNS = 'http://www.w3.org/2000/svg';
    function svgEl(name, attrs) { var e = document.createElementNS(SVGNS, name); for (var k in attrs) e.setAttribute(k, attrs[k]); return e; }

    function normPh(t) {
        if (t === 'ctrTitle') return 'title';
        if (!t || t === 'body' || t === 'obj' || t === 'subTitle' || t === 'tbl' || t === 'chart' || t === 'pic' || t === 'media' || t === 'dgm' || t === 'clipArt') return 'body';
        return t;
    }
    function phInfo(sp) {
        var ph = path(sp, 'p:nvSpPr', 'p:nvPr', 'p:ph') || path(sp, 'p:nvPicPr', 'p:nvPr', 'p:ph') || path(sp, 'p:nvGraphicFramePr', 'p:nvPr', 'p:ph');
        if (!ph) return null;
        return { type: ph.getAttribute('type'), idx: ph.hasAttribute('idx') ? ph.getAttribute('idx') : null };
    }
    function treeShapes(root) {
        var tree = path(root, 'p:cSld', 'p:spTree');
        return kids(tree).filter(function (n) { return n.namespaceURI === NS_P && /^(sp|pic|grpSp|graphicFrame|cxnSp)$/.test(n.localName); });
    }
    function findPh(shapes, ph, loose) {
        if (!ph) return null;
        var i, s, p;
        if (ph.idx !== null) {
            for (i = 0; i < shapes.length; i++) { p = phInfo(shapes[i]); if (p && p.idx === ph.idx && (loose || normPh(p.type) === normPh(ph.type))) return shapes[i]; }
        }
        for (i = 0; i < shapes.length; i++) { p = phInfo(shapes[i]); if (p && normPh(p.type) === normPh(ph.type) && (ph.idx === null || p.idx === null || loose)) return shapes[i]; }
        return null;
    }

    function xfrmOf(shape) {
        var x = path(shape, 'p:spPr', 'a:xfrm') || path(shape, 'p:grpSpPr', 'a:xfrm') || path(shape, 'p:xfrm');
        if (!x) return null;
        var off = kid(x, NS_A, 'off'), ext = kid(x, NS_A, 'ext');
        if (!off || !ext) return null;
        var o = {
            x: attrNum(off, 'x', 0) / EMU, y: attrNum(off, 'y', 0) / EMU, w: attrNum(ext, 'cx', 0) / EMU, h: attrNum(ext, 'cy', 0) / EMU,
            rot: attrNum(x, 'rot', 0) / 60000, flipH: x.getAttribute('flipH') === '1', flipV: x.getAttribute('flipV') === '1'
        };
        var chOff = kid(x, NS_A, 'chOff'), chExt = kid(x, NS_A, 'chExt');
        if (chOff && chExt) { o.chX = attrNum(chOff, 'x', 0) / EMU; o.chY = attrNum(chOff, 'y', 0) / EMU; o.chW = attrNum(chExt, 'cx', 0) / EMU; o.chH = attrNum(chExt, 'cy', 0) / EMU; }
        return o;
    }

    function Ctx(deck, slide, player) {
        this.deck = deck; this.slide = slide; this.master = slide.master; this.layout = slide.layout;
        this.theme = slide.master.theme; this.clrMap = slide.master.clrMap;
        this.layoutShapes = treeShapes(slide.layout.root); this.masterShapes = treeShapes(slide.master.root);
        this.player = player; this.spMap = {}; this.pending = [];
    }
    Ctx.prototype.T = function (phClr) { return { theme: this.theme, clrMap: this.clrMap, phClr: phClr || null }; };

    // --- Văn bản: chuỗi kế thừa kiểu ---
    function lvlProps(lstStyle, lvl) {
        // trả về { pPr: attrs, defRPr: node, node: lvlNpPr }
        var n = lstStyle && path(lstStyle, 'a:lvl' + lvl + 'pPr');
        return n || null;
    }
    function mergePPr(into, n) {
        if (!n) return into;
        ['algn', 'marL', 'marR', 'indent'].forEach(function (k) { if (n.hasAttribute(k)) into[k] = n.getAttribute(k); });
        for (var c = n.firstElementChild; c; c = c.nextElementSibling) {
            if (c.localName === 'lnSpc' || c.localName === 'spcBef' || c.localName === 'spcAft') into[c.localName] = c;
            else if (/^bu(Char|AutoNum|None|Blip)$/.test(c.localName)) { into.bu = c; }
            else if (c.localName === 'buClr') into.buClr = c;
            else if (c.localName === 'buSzPct') into.buSzPct = c;
            else if (c.localName === 'buFont') into.buFont = c;
            else if (c.localName === 'defRPr') mergeRPr(into.r, c);
        }
        return into;
    }
    function mergeRPr(into, n) {
        if (!n) return into;
        ['sz', 'b', 'i', 'u', 'strike', 'baseline', 'cap', 'spc'].forEach(function (k) { if (n.hasAttribute(k)) into[k] = n.getAttribute(k); });
        for (var c = n.firstElementChild; c; c = c.nextElementSibling) {
            if (c.localName === 'solidFill') into.fill = c;
            else if (c.localName === 'latin') into.font = c.getAttribute('typeface');
            else if (c.localName === 'sym') into.sym = c.getAttribute('typeface');
            else if (c.localName === 'highlight') into.highlight = c;
        }
        return into;
    }
    function txStyleNode(master, kind) {
        var ts = path(master.root, 'p:txStyles');
        return ts && kid(ts, NS_P, kind);
    }
    /** chuỗi lstStyle áp cho 1 shape (thấp → cao) */
    Ctx.prototype.textChain = function (shape, ph) {
        var chain = [];
        var d = this.deck.defaultText; if (d) chain.push(d);
        if (ph) {
            var t = normPh(ph.type);
            chain.push(txStyleNode(this.master, t === 'title' ? 'titleStyle' : t === 'body' ? 'bodyStyle' : 'otherStyle'));
            var lp = findPh(this.layoutShapes, ph, false), mp = findPh(this.masterShapes, { type: ph.type, idx: null }, false);
            if (mp) chain.push(path(mp, 'p:txBody', 'a:lstStyle'));
            if (lp) chain.push(path(lp, 'p:txBody', 'a:lstStyle'));
        }
        chain.push(path(shape, 'p:txBody', 'a:lstStyle'));
        return chain.filter(Boolean);
    };

    Ctx.prototype.paraProps = function (chain, lvl, pPr, fontRefColor) {
        var out = { r: {} };
        chain.forEach(function (ls, i) {
            // màu chữ theo p:style/fontRef của hình (vd. chữ trắng trong hình có nền) thắng mặc định của presentation, nhưng thua cấu hình riêng của hình/đoạn/run
            if (fontRefColor && i === chain.length - 1) delete out.r.fill;
            mergePPr(out, lvlProps(ls, lvl));
        });
        if (fontRefColor && chain.length === 0) delete out.r.fill;
        if (pPr) mergePPr(out, pPr);
        out.fontRefColor = fontRefColor || null;
        return out;
    };

    Ctx.prototype.fontFamily = function (name) {
        var th = this.theme;
        if (!name) name = th.minor;
        if (name === '+mj-lt') name = th.major; else if (name === '+mn-lt') name = th.minor;
        if (!name || name.charAt(0) === '+') name = th.minor || 'Calibri';
        return '"' + name.replace(/"/g, '') + '", Calibri, "Segoe UI", Arial, sans-serif';
    };

    Ctx.prototype.styleRefColor = function (shape, which) {
        var st = kid(shape, NS_P, 'style'); if (!st) return null;
        var ref = kid(st, NS_A, which); if (!ref) return null;
        return readColor(ref, this.T());
    };

    Ctx.prototype.renderText = function (shape, box, ph, opts) {
        var tb = kid(shape, NS_P, 'txBody') || kid(shape, NS_A, 'txBody');
        var lp = ph ? findPh(this.layoutShapes, ph, false) : null, mp = ph ? findPh(this.masterShapes, { type: ph.type, idx: null }, false) : null;
        var bodyPr = (tb && kid(tb, NS_A, 'bodyPr')) || null;
        function bp(attr, def) {
            var srcs = [bodyPr, lp && path(lp, 'p:txBody', 'a:bodyPr'), mp && path(mp, 'p:txBody', 'a:bodyPr')];
            for (var i = 0; i < srcs.length; i++) if (srcs[i] && srcs[i].hasAttribute(attr)) return srcs[i].getAttribute(attr);
            return def;
        }
        if (!tb) return null;
        var paras = kids(tb, NS_A, 'p');
        var chain = this.textChain(shape, ph);
        var fontRefColor = this.styleRefColor(shape, 'fontRef');
        var fs = 1;
        var af = bodyPr && kid(bodyPr, NS_A, 'normAutofit');
        // normAutofit có thể kế thừa từ layout/master (PowerPoint tự co chữ cho vừa khung)
        var autoShrink = false;
        [bodyPr, lp && path(lp, 'p:txBody', 'a:bodyPr'), mp && path(mp, 'p:txBody', 'a:bodyPr')].some(function (src) {
            if (!src) return false;
            if (kid(src, NS_A, 'normAutofit')) { autoShrink = true; return true; }
            if (kid(src, NS_A, 'noAutofit') || kid(src, NS_A, 'spAutoFit')) return true;
            return false;
        });
        // Khung nội dung (không phải tiêu đề/số trang/ngày/chân trang) cũng tự co khi chữ tràn — dù file không bật autofit. Tiêu đề giữ nguyên.
        if (ph && !/^(title|ctrTitle|subTitle|sldNum|dt|ftr)$/.test(ph.type || '')) autoShrink = true;
        if (af && af.hasAttribute('fontScale')) fs = num(af.getAttribute('fontScale'), 100000) / 100000;
        var lnRed = af && af.hasAttribute('lnSpcReduction') ? num(af.getAttribute('lnSpcReduction'), 0) / 100000 : 0;

        var wrap = document.createElement('div');
        wrap.className = 'pp-text';
        if (autoShrink) wrap.setAttribute('data-autofit', '1');
        // mọi khung chữ (trừ tiêu đề / số trang / ngày / chân trang) chỉnh được cỡ chữ bằng A− / A+, kể cả slide thiết kế sẵn không có placeholder
        if (!(ph && /^(title|ctrTitle|sldNum|dt|ftr)$/.test(ph.type || ''))) wrap.setAttribute('data-ts', '1');
        var L = num(bp('lIns', 91440), 91440) / EMU, T = num(bp('tIns', 45720), 45720) / EMU, R = num(bp('rIns', 91440), 91440) / EMU, B = num(bp('bIns', 45720), 45720) / EMU;
        var anchor = bp('anchor', 't');
        var st = wrap.style;
        st.position = 'absolute'; st.left = '0'; st.top = '0'; st.width = box.w + 'px'; st.height = box.h + 'px';
        st.boxSizing = 'border-box'; st.padding = T + 'px ' + R + 'px ' + B + 'px ' + L + 'px';
        st.display = 'flex'; st.flexDirection = 'column';
        st.justifyContent = anchor === 'ctr' ? 'center' : anchor === 'b' ? 'flex-end' : 'flex-start';
        var vert = bp('vert', 'horz');
        if (vert === 'vert' || vert === 'eaVert') { st.writingMode = 'vertical-rl'; }
        else if (vert === 'vert270') { st.writingMode = 'vertical-rl'; st.transform = 'rotate(180deg)'; }
        if (bp('wrap', 'square') === 'none') st.whiteSpace = 'nowrap';
        var self = this, autoNum = {};

        paras.forEach(function (p, pi) {
            var pPr = kid(p, NS_A, 'pPr');
            var lvl = (pPr && pPr.hasAttribute('lvl') ? num(pPr.getAttribute('lvl'), 0) : 0) + 1;
            var pp = self.paraProps(chain, lvl, pPr, fontRefColor);
            var div = document.createElement('div');
            div.className = 'pp-p'; div.setAttribute('data-p', String(pi));
            var ds = div.style;
            ds.margin = '0'; ds.minHeight = '1em'; ds.flexShrink = '0'; ds.wordBreak = 'break-word'; ds.overflowWrap = 'anywhere';
            var algn = pp.algn || 'l';
            ds.textAlign = algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' ? 'justify' : 'left';
            var marL = num(pp.marL, 0) / EMU, indent = num(pp.indent, 0) / EMU;
            ds.paddingLeft = marL + 'px'; ds.textIndent = indent + 'px';
            ds.position = 'relative';                                  // ★ để đo vị trí tab (offsetLeft tính từ mép đoạn)
            var tabStops = [];                                         // ★ tab stop (px) của đoạn: <a:tabLst><a:tab pos algn/>
            (function () { var tl = pPr && kid(pPr, NS_A, 'tabLst'); if (!tl) return; kids(tl, NS_A, 'tab').forEach(function (tb2) { var ps = num(tb2.getAttribute('pos'), -1); if (ps >= 0) tabStops.push(ps / EMU); }); tabStops.sort(function (a, b) { return a - b; }); })();
            div.__tabStops = tabStops;
            var baseSz = pp.r.sz ? num(pp.r.sz, 1800) / 100 : 18;
            // khoảng cách
            function spc(n) { if (!n) return 0; var pc = path(n, 'a:spcPct'), pt = path(n, 'a:spcPts'); return pc ? { pct: num(pc.getAttribute('val'), 0) / 100000 } : pt ? { px: num(pt.getAttribute('val'), 0) / 100 * PT } : 0; }
            var sb = spc(pp.spcBef), sa = spc(pp.spcAft), ls = spc(pp.lnSpc);
            var exactLs = !!(ls && ls.px !== undefined);               // ★ giãn dòng cố định (spcPts): cần strut cùng font với chữ để dòng không phình
            ds.marginTop = pi === 0 ? '0' : (sb ? (sb.px !== undefined ? sb.px : sb.pct * baseSz * fs * PT * 1.2) : 0) + 'px';
            ds.marginBottom = (sa ? (sa.px !== undefined ? sa.px : sa.pct * baseSz * fs * PT * 1.2) : 0) + 'px';
            ds.lineHeight = ls ? (ls.px !== undefined ? ls.px + 'px' : Math.max(0.5, (ls.pct - lnRed)) * 1.2) : (1.2 - lnRed * 1.2);

            // bullet
            var buNode = pp.bu, hasText = false, bulletText = '', symbolFont = false;
            var runs = [];
            kids(p).forEach(function (c) { if (/^(r|br|fld)$/.test(c.localName)) runs.push(c); });
            runs.forEach(function (r) { if (r.localName !== 'br' && (path(r, 'a:t') || {}).textContent) hasText = true; });
            if (buNode && buNode.localName === 'buChar' && hasText) {
                bulletText = Array.from(buNode.getAttribute('char') || '•')[0] || '•';     // PowerPoint chỉ vẽ ký tự ĐẦU của buChar (SmartArt ghi char="••"; vẽ cả 2 thì tràn khỏi thụt lề và xuống dòng riêng)
                var symFont = pp.buFont && pp.buFont.getAttribute('typeface'), symCh = symbolBullet(symFont, bulletText);
                if (symCh) { bulletText = symCh; symbolFont = true; }
            }
            else if (buNode && buNode.localName === 'buAutoNum' && hasText) {
                autoNum[lvl] = (autoNum[lvl] || 0) + 1;
                for (var k in autoNum) if (+k > lvl) autoNum[k] = 0;
                var type = buNode.getAttribute('type') || 'arabicPeriod', n = autoNum[lvl] + (num(buNode.getAttribute('startAt'), 1) - 1);
                bulletText = (/alpha/i.test(type) ? String.fromCharCode(96 + ((n - 1) % 26) + 1) : /roman/i.test(type) ? ['i', 'ii', 'iii', 'iv', 'v', 'vi', 'vii', 'viii', 'ix', 'x'][(n - 1) % 10] : String(n)) + (/Paren/.test(type) ? ')' : /Period/.test(type) ? '.' : '');
                if (/UcAlpha|UcRoman/.test(type)) bulletText = bulletText.toUpperCase();
            }
            else if (!buNode || buNode.localName === 'buNone') { /* không bullet */ }
            if (hasText && !(buNode && /^bu(Char|AutoNum)$/.test(buNode.localName))) autoNum[lvl] = 0;

            function runStyle(el, rp) {
                var s = el.style;
                var sz = (rp.sz ? num(rp.sz, 1800) / 100 : 18) * fs;
                s.fontSize = (sz * PT) + 'px';
                if (rp.b === '1') s.fontWeight = '700';
                if (rp.i === '1') s.fontStyle = 'italic';
                var deco = [];
                if (rp.u && rp.u !== 'none') deco.push('underline');
                if (rp.strike && rp.strike !== 'noStrike') deco.push('line-through');
                if (deco.length) s.textDecoration = deco.join(' ');
                if (rp.cap === 'all') s.textTransform = 'uppercase'; else if (rp.cap === 'small') s.fontVariant = 'small-caps';
                if (rp.spc) s.letterSpacing = (num(rp.spc, 0) / 100 * PT) + 'px';
                if (rp.baseline) { var bl = num(rp.baseline, 0); if (bl) { s.verticalAlign = bl > 0 ? 'super' : 'sub'; s.fontSize = (sz * PT * 0.66) + 'px'; } }
                var col = rp.fill ? readColor(rp.fill, self.T()) : (pp.fontRefColor || null);
                if (!col) col = readColor({ localName: 'schemeClr', firstElementChild: null, getAttribute: function () { return 'tx1'; }, hasAttribute: function () { return true; } }, self.T());
                s.color = css(col);
                s.fontFamily = self.fontFamily(rp.font);
                if (rp.highlight) s.backgroundColor = css(readColor(rp.highlight, self.T()));
            }

            if (bulletText) {
                var bu = document.createElement('span');
                bu.textContent = bulletText;
                var bw = indent < 0 ? -indent : 0;
                bu.style.display = 'inline-block'; bu.style.width = bw ? bw + 'px' : 'auto'; bu.style.textIndent = '0';
                if (!bw) bu.style.marginRight = '0.4em';
                var brp = JSON.parse(JSON.stringify({ sz: pp.r.sz, font: null })); brp.fill = pp.buClr || pp.r.fill; brp.b = null;
                var r0 = runs.filter(function (r) { return r.localName === 'r'; })[0], rp0 = r0 && kid(r0, NS_A, 'rPr');
                if (rp0 && rp0.getAttribute('sz')) brp.sz = rp0.getAttribute('sz');       // bullet theo cỡ chữ của đoạn chữ đầu (SmartArt đặt sz ở từng run, không ở mức đoạn)
                runStyle(bu, brp);
                if (symbolFont) bu.style.fontFamily = '"Segoe UI Symbol", "Noto Sans Symbols2", "Noto Sans Symbols", "DejaVu Sans", Arial, sans-serif';
                else if (pp.buFont && pp.buFont.getAttribute('typeface') && !/^\+/.test(pp.buFont.getAttribute('typeface'))) bu.style.fontFamily = '"' + pp.buFont.getAttribute('typeface') + '", Arial, sans-serif';
                if (pp.buSzPct) bu.style.fontSize = (parseFloat(bu.style.fontSize) * num(pp.buSzPct.getAttribute('val'), 100000) / 100000) + 'px';
                div.appendChild(bu);
            }
            var any = false;
            runs.forEach(function (r) {
                if (r.localName === 'br') { div.appendChild(document.createElement('br')); any = true; return; }
                var rp = {}; for (var kk in pp.r) rp[kk] = pp.r[kk];
                mergeRPr(rp, kid(r, NS_A, 'rPr'));
                var span = document.createElement('span');
                var t = (path(r, 'a:t') || {}).textContent || '';
                if (r.localName === 'fld' && /slidenum/i.test(r.getAttribute('type') || '')) t = String(self.slide.number);
                span.style.whiteSpace = 'pre-wrap';
                var rawT = t;
                t = symbolText(rp.font, rp.sym, t);              // [BỔ SUNG] ∈ ∪ ∩ σ ∏ ≤ ≥ …
                if (t.indexOf('\t') >= 0) {                        // ★ ký tự Tab: thay bằng khoảng trống co giãn tới tab stop kế tiếp
                    t.split('\t').forEach(function (part, pidx) {
                        if (pidx > 0) { var tabEl = document.createElement('span'); tabEl.className = 'pp-tab'; tabEl.style.display = 'inline-block'; tabEl.style.width = '0'; tabEl.style.whiteSpace = 'pre'; span.appendChild(tabEl); div.__hasTab = true; }
                        if (part) span.appendChild(document.createTextNode(part));
                    });
                } else span.textContent = t;
                runStyle(span, rp);
                if (t !== rawT) span.style.fontFamily = '"Cambria Math", "Segoe UI Symbol", "Noto Sans Math", "Noto Sans Symbols2", "DejaVu Sans", "Times New Roman", serif';
                var hl = kid(kid(r, NS_A, 'rPr'), NS_A, 'hlinkClick');
                if (hl) {                                           // ★ chữ có liên kết ngoài: bấm mở tab mới
                    var hrel = self.slideRels && self.slideRels[hl.getAttributeNS(NS_R, 'id')];
                    if (hrel && /^https?:\/\//i.test(hrel.target)) {
                        span.style.cursor = 'pointer'; span.title = 'Mở liên kết: ' + hrel.target;
                        span.addEventListener('click', function (e) { e.stopPropagation(); window.open(hrel.target, '_blank', 'noopener,noreferrer'); });
                    }
                }
                if (!any && exactLs) { ds.fontFamily = span.style.fontFamily; ds.fontSize = span.style.fontSize; }   // ★ strut của dòng cùng font/cỡ với chữ → dòng không bị cao hơn line-height (không phụ thuộc CSS trang nhúng)
                div.appendChild(span); any = true;
            });
            if (!any) {                          // đoạn trống: giữ chiều cao theo endParaRPr
                var rp2 = {}; for (var k2 in pp.r) rp2[k2] = pp.r[k2];
                mergeRPr(rp2, kid(p, NS_A, 'endParaRPr'));
                var sp = document.createElement('span'); sp.innerHTML = '&nbsp;'; runStyle(sp, rp2); if (exactLs) { ds.fontFamily = sp.style.fontFamily; ds.fontSize = sp.style.fontSize; } div.appendChild(sp);
            }
            // [BỔ SUNG] Nới 3px bề rộng cho đoạn canh trái: tránh từ cuối bị rớt dòng do sai số đo chữ (làm hình ⋈ đặt rời bị lệch khỏi chữ)
            if (ds.textAlign === 'left' && !parseFloat(ds.marginRight)) ds.marginRight = '-3px';
            wrap.appendChild(div);
        });
        return wrap;
    };


    // ------------------------------------------------------------
    // Bullet dùng font ký hiệu (Wingdings, Wingdings 2/3, Symbol, Webdings): trình duyệt không có các font này nên
    // ký tự gốc ("q", "Ø", "§"…) hiện nguyên chữ. Đổi sang ký tự Unicode tương ứng.
    // ------------------------------------------------------------
    var SYMBOL_BULLETS = {
        wingdings: { 'l': '\u25CF', 'm': '\u274D', 'n': '\u25A0', 'o': '\u25A1', 'p': '\u25A1', 'q': '\u2751', 'r': '\u2752', 's': '\u2B27', 't': '\u29EB', 'u': '\u25C6', 'v': '\u2756', 'w': '\u2B25', 'x': '\u2327',
            '\u00A7': '\u25AA', '\u00A1': '\u25CB', '\u00A8': '\u25FB', '\u00D8': '\u27A2', '\u00DE': '\u21E8', '\u00E8': '\u2794', '\u00E0': '\u2794', '\u00FC': '\u2713', '\u00FB': '\u2717', '\u00FD': '\u2612', '\u00FE': '\u2611',
            'J': '\u263A', 'K': '\uD83D\uDE10', 'L': '\u2639', 'F': '\u2691', 'N': '\u2620', 'P': '\u2756', '\u00B7': '\u2022', '\u00AB': '\u2605', '\u00AC': '\u2606', 'S': '\u2744', 'T': '\u271E', '\u00D5': '\u21E8' },
        wingdings2: { 'P': '\u25CF', 'Q': '\u25CB', 'R': '\u25A0', 'S': '\u25A1', '\u00A3': '\u25CF', '\u00A4': '\u25C9', '\u00A5': '\u25CE', '\u00AB': '\u2605', '\u00AC': '\u2606', '\u00F8': '\u2714', '\u00FC': '\u2714', '\u00FB': '\u2718', '\u00FE': '\u2611', '\u00FD': '\u2612' },
        wingdings3: { 'p': '\u25B2', 'q': '\u25BC', 'u': '\u25B6', 't': '\u25C0', '\u00A7': '\u25B6', '\u00D8': '\u25B6', '\u0075': '\u25B6', '\u0076': '\u25C0', 'f': '\u25B6', 'g': '\u25C0' },
        symbol: { '\u00B7': '\u2022', '\u00A8': '\u2666', '\u00D8': '\u2205', '-': '\u2013', '\u00DE': '\u21D2', '\u00AE': '\u2192', '\u00B0': '\u00B0', 'o': '\u25CB', '\u00A7': '\u2663' },
        webdings: { 'i': '\u25CF', 'g': '\u25CF', '4': '\u25B6', '3': '\u25C0', 'a': '\u2713', '\u00FC': '\u2713' }
    };
    function symbolBullet(font, ch) {
        var key = String(font || '').toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!/^(wingdings[23]?|symbol|webdings)$/.test(key)) return null;
        var code = ch ? ch.charCodeAt(0) : 0;
        if (code >= 0xF000 && code <= 0xF0FF) ch = String.fromCharCode(code - 0xF000);   // PowerPoint hay lưu ký hiệu ở vùng riêng U+F0xx
        var map = SYMBOL_BULLETS[key] || {};
        return map[ch] || (ch && ch.charCodeAt(0) > 0x2000 ? ch : '\u2022');
    }

    // [BỔ SUNG] Chữ trong đoạn văn dùng font ký hiệu (Symbol, Wingdings, Webdings) → đổi sang Unicode để hiện đúng khi máy không có font.
    // Bảng mã font Symbol đầy đủ: 0x20–0x7E và 0xA0–0xFE.
    var SYMBOL_LOW = ' !∀#∃%&∋()∗+,−./0123456789:;<=>?≅ΑΒΧΔΕΦΓΗΙϑΚΛΜΝΟΠΘΡΣΤΥςΩΞΨΖ[∴]⊥_‾αβχδεφγηιϕκλμνοπθρστυϖωξψζ{|}∼';
    var SYMBOL_HIGH = '€ϒ′≤⁄∞ƒ♣♦♥♠↔←↑→↓°±″≥×∝∂•÷≠≡≈…⏐⎯↵ℵℑℜ℘⊗⊕∅∩∪⊃⊇⊄⊂⊆∈∉∠∇®©™∏√⋅¬∧∨⇔⇐⇑⇒⇓◊⟨®©™∑⎛⎜⎝⎡⎢⎣⎧⎨⎩⎪ ⟩∫⌠⎮⌡⎞⎟⎠⎤⎥⎦⎫⎬⎭';
    function symbolText(font, symFont, text) {
        var isSym = /^(symbol|wingdings( ?[23])?|webdings)$/i;
        var main = isSym.test(font || '') ? font : null, sym = isSym.test(symFont || '') ? symFont : null;
        if (!main && !sym) return text;
        return text.replace(/[\s\S]/g, function (ch) {
            var code = ch.charCodeAt(0), pua = code >= 0xF020 && code <= 0xF0FF;
            var face = pua ? (sym || main) : main;            // a:sym chỉ áp cho ký tự vùng riêng U+F0xx
            if (!face) return ch;
            var c = pua ? code - 0xF000 : code;
            if (c <= 0x20 || c > 0xFF) return c === 0x20 ? ' ' : ch;
            if (/^symbol$/i.test(face)) {
                var u = c < 0x7F ? SYMBOL_LOW.charAt(c - 0x20) : (c >= 0xA0 && c <= 0xFE ? SYMBOL_HIGH.charAt(c - 0xA0) : '');
                return u || ch;
            }
            return symbolBullet(face, ch) || ch;
        });
    }

    // --- Hình học ---
    function polyPoints(prst, w, h, adj) {
        var P = function (arr) { return arr.map(function (p) { return (p[0] * w) + ',' + (p[1] * h); }).join(' '); };
        var a = adj || {};
        switch (prst) {
            case 'triangle': return P([[0.5, 0], [1, 1], [0, 1]]);
            case 'rtTriangle': return P([[0, 0], [1, 1], [0, 1]]);
            case 'diamond': case 'flowChartDecision': return P([[0.5, 0], [1, 0.5], [0.5, 1], [0, 0.5]]);
            case 'parallelogram': return P([[0.25, 0], [1, 0], [0.75, 1], [0, 1]]);
            case 'trapezoid': return P([[0.2, 0], [0.8, 0], [1, 1], [0, 1]]);
            case 'pentagon': case 'regularPentagon': return P([[0.5, 0], [1, 0.38], [0.81, 1], [0.19, 1], [0, 0.38]]);
            case 'hexagon': return P([[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]]);
            case 'octagon': return P([[0.29, 0], [0.71, 0], [1, 0.29], [1, 0.71], [0.71, 1], [0.29, 1], [0, 0.71], [0, 0.29]]);
            case 'homePlate': return P([[0, 0], [0.8, 0], [1, 0.5], [0.8, 1], [0, 1]]);
            case 'chevron': return P([[0, 0], [0.7, 0], [1, 0.5], [0.7, 1], [0, 1], [0.3, 0.5]]);
            case 'rightArrow': return P([[0, 0.25], [0.6, 0.25], [0.6, 0], [1, 0.5], [0.6, 1], [0.6, 0.75], [0, 0.75]]);
            case 'leftArrow': return P([[1, 0.25], [0.4, 0.25], [0.4, 0], [0, 0.5], [0.4, 1], [0.4, 0.75], [1, 0.75]]);
            case 'upArrow': return P([[0.25, 1], [0.25, 0.4], [0, 0.4], [0.5, 0], [1, 0.4], [0.75, 0.4], [0.75, 1]]);
            case 'downArrow': return P([[0.25, 0], [0.75, 0], [0.75, 0.6], [1, 0.6], [0.5, 1], [0, 0.6], [0.25, 0.6]]);
            case 'plus': case 'mathPlus': return P([[0.33, 0], [0.67, 0], [0.67, 0.33], [1, 0.33], [1, 0.67], [0.67, 0.67], [0.67, 1], [0.33, 1], [0.33, 0.67], [0, 0.67], [0, 0.33], [0.33, 0.33]]);
            case 'star4': return P([[0.5, 0], [0.62, 0.38], [1, 0.5], [0.62, 0.62], [0.5, 1], [0.38, 0.62], [0, 0.5], [0.38, 0.38]]);
            case 'star5': return P([[0.5, 0], [0.62, 0.38], [1, 0.38], [0.69, 0.62], [0.81, 1], [0.5, 0.77], [0.19, 1], [0.31, 0.62], [0, 0.38], [0.38, 0.38]]);
            case 'flowChartPreparation': return P([[0.2, 0], [0.8, 0], [1, 0.5], [0.8, 1], [0.2, 1], [0, 0.5]]);
            case 'flowChartInputOutput': return P([[0.2, 0], [1, 0], [0.8, 1], [0, 1]]);
            case 'flowChartManualOperation': return P([[0, 0], [1, 0], [0.8, 1], [0.2, 1]]);
            case 'flowChartMerge': return P([[0, 0], [1, 0], [0.5, 1]]);
            case 'flowChartExtract': return P([[0.5, 0], [1, 1], [0, 1]]);
            // [BỔ SUNG] đồng hồ cát: xoay 90° thành ký hiệu kết nối ⋈
            case 'flowChartCollate': return P([[0, 0], [1, 0], [0.5, 0.5], [1, 1], [0, 1], [0.5, 0.5]]);
            case 'flowChartTerminator': return null;
            default: return undefined;
        }
    }
    function roundRectPath(w, h, r) {
        r = Math.min(r, w / 2, h / 2);
        return 'M' + r + ',0 H' + (w - r) + ' A' + r + ',' + r + ' 0 0 1 ' + w + ',' + r + ' V' + (h - r) + ' A' + r + ',' + r + ' 0 0 1 ' + (w - r) + ',' + h + ' H' + r + ' A' + r + ',' + r + ' 0 0 1 0,' + (h - r) + ' V' + r + ' A' + r + ',' + r + ' 0 0 1 ' + r + ',0 Z';
    }
    function custGeomPath(cg, w, h) {
        var out = [];
        kids(path(cg, 'a:pathLst'), NS_A, 'path').forEach(function (p) {
            var pw = attrNum(p, 'w', 0) || w, ph = attrNum(p, 'h', 0) || h;
            var sx = w / pw, sy = h / ph, d = '';
            function pt(n) { return (attrNum(n, 'x', 0) * sx) + ',' + (attrNum(n, 'y', 0) * sy); }
            kids(p).forEach(function (c) {
                var pts = kids(c, NS_A, 'pt');
                if (c.localName === 'moveTo') d += 'M' + pt(pts[0]) + ' ';
                else if (c.localName === 'lnTo') d += 'L' + pt(pts[0]) + ' ';
                else if (c.localName === 'cubicBezTo') d += 'C' + pts.map(pt).join(' ') + ' ';
                else if (c.localName === 'quadBezTo') d += 'Q' + pts.map(pt).join(' ') + ' ';
                else if (c.localName === 'close') d += 'Z ';
            });
            out.push({ d: d, fill: p.getAttribute('fill') !== 'none', stroke: p.getAttribute('stroke') !== '0' });
        });
        return out;
    }

    Ctx.prototype.fillSpec = function (spPr, shape, ph, defs) {
        // trả về { kind:'none' } | { kind:'solid', c } | { kind:'grad', id }
        var self = this;
        function fromNode(n) {
            if (!n) return null;
            switch (n.localName) {
                case 'noFill': return { kind: 'none' };
                case 'solidFill': return { kind: 'solid', c: readColor(n, self.T()) };
                case 'gradFill': return self.gradient(n, defs, null);
                case 'pattFill': return { kind: 'solid', c: readColor(kid(n, NS_A, 'fgClr'), self.T()) };
                case 'blipFill': return self.blipFill(n);       // ★ ảnh làm nền shape (Google Slides xuất ảnh dạng này) — trước đây bị vẽ thành ô xám
                case 'grpFill': return null;
            }
            return null;
        }
        var order = [spPr];
        if (ph) {
            var lp = findPh(this.layoutShapes, ph, false), mp = findPh(this.masterShapes, { type: ph.type, idx: null }, false);
            if (lp) order.push(kid(lp, NS_P, 'spPr')); if (mp) order.push(kid(mp, NS_P, 'spPr'));
        }
        for (var i = 0; i < order.length; i++) {
            var sp = order[i]; if (!sp) continue;
            for (var c = sp.firstElementChild; c; c = c.nextElementSibling) {
                if (/^(noFill|solidFill|gradFill|pattFill|blipFill|grpFill)$/.test(c.localName)) { var r = fromNode(c); if (r) return r; }
            }
        }
        // theo p:style > a:fillRef
        var st = kid(shape, NS_P, 'style'), fr = st && kid(st, NS_A, 'fillRef');
        if (fr) {
            var idx = num(fr.getAttribute('idx'), 0);
            if (idx === 0) return { kind: 'none' };
            var ph2 = readColor(fr, this.T());
            var style = this.theme.fills[idx - 1];
            if (style && style.localName === 'solidFill') return { kind: 'solid', c: readColor(style, this.T(ph2)) };
            if (style && style.localName === 'gradFill') return this.gradient(style, defs, ph2);
            return ph2 ? { kind: 'solid', c: ph2 } : null;
        }
        return { kind: 'none' };
    };

    /** Đọc <a:blipFill> của shape: ảnh (rel), phần cắt (srcRect) và độ trong (alphaModFix). Tìm rel theo phần chứa nút (slide/layout/master). */
    Ctx.prototype.blipFill = function (n) {
        var blip = kid(n, NS_A, 'blip'), rid = blip && blip.getAttributeNS(NS_R, 'embed');
        var doc = n.ownerDocument, rels = null;
        if (doc === this.slide.root.ownerDocument) rels = this.slideRels;
        else if (doc === this.layout.root.ownerDocument) rels = this.layout.rels;
        else if (doc === this.master.root.ownerDocument) rels = this.master.rels;
        var sr = kid(n, NS_A, 'srcRect'), am = blip && kid(blip, NS_A, 'alphaModFix');
        function g(a) { return sr ? attrNum(sr, a, 0) / 100000 : 0; }
        return { kind: 'blip', rel: (rels && rid && rels[rid]) || null, l: g('l'), t: g('t'), r: g('r'), b: g('b'), alpha: am ? attrNum(am, 'amt', 100000) / 100000 : 1 };
    };
    /** Biến blipFill thành <pattern> SVG phủ đúng khung shape (stretch + cắt srcRect); ảnh nạp bất đồng bộ qua pending. */
    Ctx.prototype.blipPattern = function (f, defs, w, h) {
        if (!f.rel) return { kind: 'none' };
        var id = 'ppi' + (++gradSeq);
        var iw = Math.max(1 - f.l - f.r, 0.01), ih = Math.max(1 - f.t - f.b, 0.01);
        var pat = svgEl('pattern', { id: id, patternUnits: 'userSpaceOnUse', x: 0, y: 0, width: w, height: h });
        var im = svgEl('image', { x: -f.l / iw * w, y: -f.t / ih * h, width: w / iw, height: h / ih, preserveAspectRatio: 'none' });
        if (f.alpha < 1) im.setAttribute('opacity', f.alpha);
        pat.appendChild(im); defs.appendChild(pat);
        this.pending.push(this.deck.zip.blobUrl(f.rel.target).then(function (u) {
            if (u) { im.setAttribute('href', u); im.setAttributeNS('http://www.w3.org/1999/xlink', 'xlink:href', u); }
        }));
        return { kind: 'pat', id: id };
    };

    Ctx.prototype.gradient = function (n, defs, phClr) {
        var self = this, id = 'ppg' + (++gradSeq);
        var stops = kids(kid(n, NS_A, 'gsLst'), NS_A, 'gs');
        if (!stops.length) return { kind: 'none' };
        var lin = kid(n, NS_A, 'lin'), pathN = kid(n, NS_A, 'path');
        var g;
        if (pathN) g = svgEl('radialGradient', { id: id, cx: '50%', cy: '50%', r: '70%' });
        else {
            var ang = lin ? attrNum(lin, 'ang', 0) / 60000 : 90, rad = ang * Math.PI / 180;
            var x = Math.cos(rad) / 2, y = Math.sin(rad) / 2;
            g = svgEl('linearGradient', { id: id, x1: (50 - x * 100) + '%', y1: (50 - y * 100) + '%', x2: (50 + x * 100) + '%', y2: (50 + y * 100) + '%' });
        }
        stops.forEach(function (s) {
            var c = readColor(s, self.T(phClr));
            g.appendChild(svgEl('stop', { offset: (attrNum(s, 'pos', 0) / 1000) + '%', 'stop-color': 'rgb(' + c.rgb.join(',') + ')', 'stop-opacity': String(c.a) }));
        });
        defs.appendChild(g);
        return { kind: 'grad', id: id };
    };

    Ctx.prototype.lineSpec = function (spPr, shape, defs) {
        var ln = spPr && kid(spPr, NS_A, 'ln'), self = this;
        var w = null, c = null, dash = null, none = false, head = null, tail = null, headSz = null, tailSz = null;
        function applyLn(l) {
            if (!l) return;
            if (l.hasAttribute('w')) w = attrNum(l, 'w', 0) / EMU;
            var nf = kid(l, NS_A, 'noFill'), sf = kid(l, NS_A, 'solidFill'), gf = kid(l, NS_A, 'gradFill');
            if (nf) none = true;
            if (sf) { c = readColor(sf, self.T()); none = false; }
            if (gf) { var g = kid(kid(gf, NS_A, 'gsLst'), NS_A, 'gs'); if (g) { c = readColor(g, self.T()); none = false; } }
            var pd = kid(l, NS_A, 'prstDash'); if (pd) dash = pd.getAttribute('val');
            var he = kid(l, NS_A, 'headEnd'), te = kid(l, NS_A, 'tailEnd');
            if (he && he.getAttribute('type') && he.getAttribute('type') !== 'none') { head = he.getAttribute('type'); headSz = { w: he.getAttribute('w') || 'med', l: he.getAttribute('len') || 'med' }; }
            if (te && te.getAttribute('type') && te.getAttribute('type') !== 'none') { tail = te.getAttribute('type'); tailSz = { w: te.getAttribute('w') || 'med', l: te.getAttribute('len') || 'med' }; }
        }
        var st = kid(shape, NS_P, 'style'), lr = st && kid(st, NS_A, 'lnRef');
        if (lr) {
            var idx = num(lr.getAttribute('idx'), 0);
            if (idx > 0) {
                var base = this.theme.lines[idx - 1];
                var pc = readColor(lr, this.T());
                if (base) { w = attrNum(base, 'w', 9525) / EMU; var sf0 = kid(base, NS_A, 'solidFill'); c = sf0 ? readColor(sf0, this.T(pc)) : pc; }
                else { c = pc; w = 1; }
            } else none = true;
        }
        applyLn(ln);
        // ⚠️ ĐỪNG SỬA LẠI (lỗi viền đen quanh mọi khung chữ, đã sửa 2026-11-12):
        // PPTX do html2pptx/pptxgenjs tạo ra ghi `<a:ln/>` RỖNG (không màu, không <a:noFill/>, không <p:style>) cho hộp chữ/hình.
        // Theo chuẩn OOXML + PowerPoint, `<a:ln/>` rỗng = KHÔNG CÓ VIỀN. Bản cũ chỉ `return null` khi `!c && !ln`
        // rồi gán màu ĐEN mặc định khi `!c` → mọi khung chữ bị viền đen (chồng nhãn 2|3, 7|8, 16|17 trên biểu đồ Gantt, khung tiêu đề, đề bài…).
        // Quy tắc: chỉ vẽ viền khi CÓ MÀU thật (từ <a:ln><a:solidFill|gradFill> hoặc <p:style><a:lnRef idx>0). Không có màu → null. KHÔNG tự thêm màu đen.
        if (none || !c) return null;
        return { w: w === null ? 1 : Math.max(w, 0.5), c: c, dash: dash, head: head, tail: tail, headSz: headSz, tailSz: tailSz };
    };

    var DASH = { dash: '6 3', sysDash: '3 2', dot: '1.5 2', sysDot: '1.5 1.5', lgDash: '9 4', dashDot: '6 3 1.5 3', lgDashDot: '9 4 1.5 4', lgDashDotDot: '9 4 1.5 4 1.5 4' };

    Ctx.prototype.shapeGeometry = function (shape, box, ph, isLine) {
        var spPr = kid(shape, NS_P, 'spPr');
        var w = Math.max(box.w, 0.01), h = Math.max(box.h, 0.01);
        var pg0 = spPr && kid(spPr, NS_A, 'prstGeom'), prst0 = pg0 ? pg0.getAttribute('prst') : '';
        var lineish = isLine || /^(line|straightConnector1|bentConnector[2-5]|curvedConnector[2-5]|lineInv)$/.test(prst0);
        // Đường nối thẳng đứng/nằm ngang có cx hoặc cy = 0: svg rộng 0.01px bị Chromium bỏ qua → không thấy đường. Cho khung svg ≥ 1px, nét vẫn vẽ đúng toạ độ cũ.
        var sw = lineish ? Math.max(w, 1) : w, sh = lineish ? Math.max(h, 1) : h;
        var svg = svgEl('svg', { width: sw, height: sh, viewBox: '0 0 ' + sw + ' ' + sh });
        svg.style.cssText = 'position:absolute;left:0;top:0;overflow:visible';
        var defs = svgEl('defs', {}); svg.appendChild(defs);
        var fill = this.fillSpec(spPr, shape, ph, defs), line = this.lineSpec(spPr, shape, defs);
        if (fill && fill.kind === 'blip') fill = this.blipPattern(fill, defs, w, h);
        var cg = spPr && kid(spPr, NS_A, 'custGeom'), pg = spPr && kid(spPr, NS_A, 'prstGeom');
        var prst = pg ? pg.getAttribute('prst') : (cg ? 'custom' : 'rect');
        var adjNode = pg && kid(kid(pg, NS_A, 'avLst'), NS_A, 'gd');
        var adj1 = adjNode ? num((adjNode.getAttribute('fmla') || '').replace(/[^0-9-]/g, ''), null) : null;
        var adjN = {};   // adj1, adj2, adj3 theo tên (đường nối gấp khúc cần nhiều tham số)
        if (pg) kids(kid(pg, NS_A, 'avLst'), NS_A, 'gd').forEach(function (gd) { adjN[gd.getAttribute('name')] = num((gd.getAttribute('fmla') || '').replace(/[^0-9-]/g, ''), null); });
        var fillAttr = fill && fill.kind === 'solid' ? 'rgb(' + fill.c.rgb.join(',') + ')' : fill && (fill.kind === 'grad' || fill.kind === 'pat') ? 'url(#' + fill.id + ')' : 'none';
        var fillOp = fill && fill.kind === 'solid' ? fill.c.a : 1;
        var common = { fill: fillAttr, 'fill-opacity': fillOp };
        if (line) { common.stroke = 'rgb(' + line.c.rgb.join(',') + ')'; common['stroke-opacity'] = line.c.a; common['stroke-width'] = line.w; if (line.dash && DASH[line.dash]) common['stroke-dasharray'] = DASH[line.dash]; common['stroke-linejoin'] = 'round'; }
        else common.stroke = 'none';

        var el = null;
        if (cg) {
            custGeomPath(cg, w, h).forEach(function (p) {
                var e = svgEl('path', Object.assign({}, common, { d: p.d })); if (!p.fill) e.setAttribute('fill', 'none'); if (!p.stroke) e.setAttribute('stroke', 'none'); svg.appendChild(e);
            });
        } else if (isLine || /^(line|straightConnector1|bentConnector[2-5]|curvedConnector[2-5]|lineInv)$/.test(prst)) {
            var ln2 = line || { w: 1, c: { rgb: [0, 0, 0], a: 1 } };
            var seg = null;
            if (prst === 'bentConnector2') seg = 'M0,0 L' + w + ',0 L' + w + ',' + h;
            else if (prst === 'bentConnector3') { var ax = w * (adj1 !== null ? adj1 : 50000) / 100000; seg = 'M0,0 L' + ax + ',0 L' + ax + ',' + h + ' L' + w + ',' + h; }
            else if (prst === 'bentConnector4') {
                var bx1 = w * (adjN.adj1 != null ? adjN.adj1 : 50000) / 100000, by2 = h * (adjN.adj2 != null ? adjN.adj2 : 50000) / 100000;
                seg = 'M0,0 L' + bx1 + ',0 L' + bx1 + ',' + by2 + ' L' + w + ',' + by2 + ' L' + w + ',' + h;
            } else if (prst === 'bentConnector5') {
                var cx1 = w * (adjN.adj1 != null ? adjN.adj1 : 50000) / 100000, cy2 = h * (adjN.adj2 != null ? adjN.adj2 : 50000) / 100000, cx3 = w * (adjN.adj3 != null ? adjN.adj3 : 50000) / 100000;
                seg = 'M0,0 L' + cx1 + ',0 L' + cx1 + ',' + cy2 + ' L' + cx3 + ',' + cy2 + ' L' + cx3 + ',' + h + ' L' + w + ',' + h;
            }
            var lAttrs = { stroke: 'rgb(' + ln2.c.rgb.join(',') + ')', 'stroke-opacity': ln2.c.a, 'stroke-width': ln2.w };
            var l = seg ? svgEl('path', Object.assign({ d: seg, fill: 'none', 'stroke-linejoin': 'miter' }, lAttrs)) : svgEl('line', Object.assign({ x1: 0, y1: 0, x2: w, y2: h }, lAttrs));
            if (ln2.dash && DASH[ln2.dash]) l.setAttribute('stroke-dasharray', DASH[ln2.dash]);
            var mid = 'ppm' + (++gradSeq);
            // Cỡ mũi tên theo PowerPoint: sm=2, med=3, lg=5 × bề dày nét (nét mỏng hơn 2pt vẫn tính như 2pt). Trước đây = 8 × bề dày → to gấp ~2,7 lần.
            var ARROW = { sm: 2, med: 3, lg: 5 }, abase = Math.max(ln2.w, 2.67);
            function marker(type, atEnd, sz) {
                var mw = (ARROW[sz && sz.w] || 3) * abase, ml = (ARROW[sz && sz.l] || 3) * abase;
                var m = svgEl('marker', { id: mid + (atEnd ? 't' : 'h'), viewBox: '0 0 8 8', preserveAspectRatio: 'none', markerWidth: ml, markerHeight: mw, refX: 6, refY: 4, orient: 'auto-start-reverse', markerUnits: 'userSpaceOnUse' });
                m.appendChild(svgEl('path', { d: type === 'oval' ? 'M1,4 a3,3 0 1,0 6,0 a3,3 0 1,0 -6,0' : 'M0,0 L8,4 L0,8 Z', fill: 'rgb(' + ln2.c.rgb.join(',') + ')' }));
                defs.appendChild(m); return 'url(#' + mid + (atEnd ? 't' : 'h') + ')';
            }
            if (ln2.tail) l.setAttribute('marker-end', marker(ln2.tail, true, ln2.tailSz));
            if (ln2.head) l.setAttribute('marker-start', marker(ln2.head, false, ln2.headSz));
            svg.appendChild(l);
        } else if (prst === 'ellipse' || prst === 'flowChartConnector') {
            svg.appendChild(svgEl('ellipse', Object.assign({}, common, { cx: w / 2, cy: h / 2, rx: w / 2, ry: h / 2 })));
        } else if (prst === 'roundRect' || prst === 'flowChartTerminator' || prst === 'round2SameRect' || prst === 'round1Rect' || prst === 'snipRoundRect') {
            var r = prst === 'flowChartTerminator' ? Math.min(w, h) / 2 : Math.min(w, h) * (adj1 !== null ? adj1 : 16667) / 100000;
            svg.appendChild(svgEl('path', Object.assign({}, common, { d: roundRectPath(w, h, r) })));
        } else if (prst === 'pieWedge') {
            // 1/4 hình tròn tâm ở góc dưới-phải (SmartArt "Cycle matrix"): cung từ (0,h) lên (w,0), rồi về tâm (w,h)
            svg.appendChild(svgEl('path', Object.assign({}, common, { d: 'M0,' + h + ' A' + w + ',' + h + ' 0 0 1 ' + w + ',0 L' + w + ',' + h + ' Z' })));
        } else if (prst === 'circularArrow') {
            // Mũi tên vòng (xấp xỉ định nghĩa preset): thân là vành khuyên dày th từ góc adj4 đến adj3 theo chiều kim đồng hồ, đầu mũi tên rộng 2×thh, mũi ở adj3+adj2
            var cA = function (v, d0) { return (v != null ? v : d0); }, ss = Math.min(w, h);
            var a5 = Math.max(0, Math.min(25000, cA(adjN.adj5, 12500))), a1 = Math.max(0, Math.min(a5 * 2, cA(adjN.adj1, 12500)));
            var en = Math.max(1, Math.min(21599999, cA(adjN.adj3, 20457681))) / 60000, st = Math.max(0, Math.min(21599999, cA(adjN.adj4, 10800000))) / 60000, hd = cA(adjN.adj2, 1142319) / 60000;
            var th = ss * a1 / 100000, thh = ss * a5 / 100000, ccx = w / 2, ccy = h / 2;
            var rcx = w / 2 - thh, rcy = h / 2 - thh;                       // bán kính đường tim
            var PT = function (ang, rx, ry) { var r = ang * Math.PI / 180; return (ccx + rx * Math.cos(r)) + ',' + (ccy + ry * Math.sin(r)); };
            var sweepA = ((en - st) % 360 + 360) % 360, large = sweepA > 180 ? 1 : 0;
            var dArrow = 'M' + PT(st, rcx + th / 2, rcy + th / 2) + ' A' + (rcx + th / 2) + ',' + (rcy + th / 2) + ' 0 ' + large + ' 1 ' + PT(en, rcx + th / 2, rcy + th / 2) +
                ' L' + PT(en, rcx + thh, rcy + thh) + ' L' + PT(en + hd, rcx, rcy) + ' L' + PT(en, rcx - thh, rcy - thh) + ' L' + PT(en, rcx - th / 2, rcy - th / 2) +
                ' A' + (rcx - th / 2) + ',' + (rcy - th / 2) + ' 0 ' + large + ' 0 ' + PT(st, rcx - th / 2, rcy - th / 2) + ' Z';
            svg.appendChild(svgEl('path', Object.assign({}, common, { d: dArrow })));
        } else {
            var pts = polyPoints(prst, w, h);
            if (pts) svg.appendChild(svgEl('polygon', Object.assign({}, common, { points: pts })));
            else svg.appendChild(svgEl('rect', Object.assign({}, common, { x: 0, y: 0, width: w, height: h })));
        }
        return svg;
    };

    // --- Một shape ---
    Ctx.prototype.resolveBox = function (shape) {
        var x = xfrmOf(shape);
        if (x) return x;
        var ph = phInfo(shape);
        if (ph) {
            var lp = findPh(this.layoutShapes, ph, false) || findPh(this.layoutShapes, ph, true);
            var lx = lp && xfrmOf(lp);
            if (lx) return lx;
            var mp = findPh(this.masterShapes, { type: (lp && phInfo(lp) ? phInfo(lp).type : ph.type), idx: null }, false);
            var mx = mp && xfrmOf(mp);
            if (mx) return mx;
        }
        return { x: 0, y: 0, w: 0, h: 0, rot: 0, flipH: false, flipV: false };
    };

    Ctx.prototype.renderShape = function (shape, parentEl, opts, map) {
        var self = this, ln = shape.localName;
        var cNvPr = path(shape, 'p:nvSpPr', 'p:cNvPr') || path(shape, 'p:nvPicPr', 'p:cNvPr') || path(shape, 'p:nvGrpSpPr', 'p:cNvPr') || path(shape, 'p:nvGraphicFramePr', 'p:cNvPr') || path(shape, 'p:nvCxnSpPr', 'p:cNvPr');
        if (cNvPr && cNvPr.getAttribute('hidden') === '1') return null;
        var spid = cNvPr ? cNvPr.getAttribute('id') : null;
        var ph = phInfo(shape);
        var box = this.resolveBox(shape);
        // Con của nhóm: toạ độ nằm trong không gian chOff/chExt → đổi sang px của nhóm cha (PowerPoint chỉ co giãn HÌNH HỌC,
        // không co giãn cỡ chữ / bề dày nét — trước đây scale() cả nhóm làm chữ & nét to lên hàng nghìn lần khi chExt rất nhỏ).
        if (map) box = Object.assign({}, box, { x: (box.x - map.cx) * map.sx, y: (box.y - map.cy) * map.sy, w: box.w * map.sx, h: box.h * map.sy });

        var outer = document.createElement('div');
        outer.className = 'pp-sh';
        var os = outer.style;
        os.position = 'absolute'; os.left = box.x + 'px'; os.top = box.y + 'px'; os.width = box.w + 'px'; os.height = box.h + 'px';
        var inner = document.createElement('div');
        inner.className = 'pp-in';
        var is = inner.style;
        is.position = 'absolute'; is.left = '0'; is.top = '0'; is.width = '100%'; is.height = '100%';
        var tf = [];
        if (box.rot) tf.push('rotate(' + box.rot + 'deg)');
        if (box.flipH || box.flipV) tf.push('scale(' + (box.flipH ? -1 : 1) + ',' + (box.flipV ? -1 : 1) + ')');
        if (tf.length) is.transform = tf.join(' ');
        outer.appendChild(inner);

        if (ln === 'grpSp') {
            var g = document.createElement('div');
            var hasCh = box.chW > 0 && box.chH > 0;
            var cmap = hasCh ? { cx: box.chX || 0, cy: box.chY || 0, sx: box.w / box.chW, sy: box.h / box.chH } : { cx: 0, cy: 0, sx: 1, sy: 1 };
            g.style.cssText = 'position:absolute;left:0;top:0;width:' + box.w + 'px;height:' + box.h + 'px';
            kids(shape).forEach(function (c) { if (c.namespaceURI === NS_P && /^(sp|pic|grpSp|graphicFrame|cxnSp)$/.test(c.localName)) self.renderShape(c, g, undefined, cmap); });
            inner.appendChild(g);
        } else if (ln === 'pic') {
            this.renderPicture(shape, box, inner);
        } else if (ln === 'graphicFrame') {
            this.renderFrame(shape, box, inner);
        } else {
            var isCxn = ln === 'cxnSp';
            inner.appendChild(this.shapeGeometry(shape, box, ph, isCxn));
            var tx = this.renderText(shape, box, ph);
            if (tx && !isCxn) {
                var hasAnyText = tx.textContent.replace(/\u00a0/g, '').trim().length > 0 || (kid(shape, NS_P, 'txBody') && desc(kid(shape, NS_P, 'txBody'), 'r').length);
                if (hasAnyText) inner.appendChild(tx);
            }
        }
        // chiều dọc cho đường kẻ: line có flipV/rot đã xử lý ở transform
        parentEl.appendChild(outer);
        if (spid && !opts) this.spMap[spid] = outer;
        else if (spid && this.spMap[spid] === undefined) this.spMap[spid] = outer;
        return outer;
    };

    /** Địa chỉ YouTube (watch?v=, youtu.be/, /embed/, /shorts/, /live/) → { id, start(giây) } hoặc null. */
    function parseYouTube(url) {
        var u; try { u = new URL(String(url), 'https://x.invalid'); } catch (e) { return null; }
        var h = u.hostname.replace(/^(www|m|music)\./, ''), id = null, m;
        if (h === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
        else if (h === 'youtube.com' || h === 'youtube-nocookie.com') {
            if (u.pathname === '/watch') id = u.searchParams.get('v');
            else if ((m = /^\/(embed|shorts|live|v)\/([^/?#]+)/.exec(u.pathname))) id = m[2];
        }
        if (!id || !/^[A-Za-z0-9_-]{6,20}$/.test(id)) return null;
        var t = u.searchParams.get('t') || u.searchParams.get('start') || '', start = 0, tm = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
        if (tm) start = (+tm[1] || 0) * 3600 + (+tm[2] || 0) * 60 + (+tm[3] || 0);
        return { id: id, start: start };
    }
    /** Ảnh có liên kết/nhúng YouTube (Google Slides xuất video thành ảnh + hlinkClick; PowerPoint dùng a:videoFile) → nút phát tại chỗ. */
    Ctx.prototype.attachYouTube = function (pic, holder) {
        var cNv = path(pic, 'p:nvPicPr', 'p:cNvPr'), nvPr = path(pic, 'p:nvPicPr', 'p:nvPr');
        var hl = cNv && kid(cNv, NS_A, 'hlinkClick'), vf = nvPr && kid(nvPr, NS_A, 'videoFile');
        var rels = this.slideRels || {}, url = '';
        var rid1 = hl && hl.getAttributeNS(NS_R, 'id'), rid2 = vf && vf.getAttributeNS(NS_R, 'link');
        if (rid1 && rels[rid1]) url = rels[rid1].target;
        var yt = parseYouTube(url);
        if (!yt && rid2 && rels[rid2]) { url = rels[rid2].target; yt = parseYouTube(url); }
        if (!yt) {                                                   // ★ ảnh có liên kết thường (vd. biểu tượng loa → Google Drive): bấm mở tab mới
            var link = rid1 && rels[rid1] ? rels[rid1].target : '';
            if (/^https?:\/\/[^#]*\.(mp3|wav|ogg|oga|m4a|aac)(\?|#|$)/i.test(link)) {   // ★ liên kết tới tệp âm thanh trực tiếp → phát tại chỗ
                makeButton(holder, 'Nghe âm thanh', function () { Speech.audio(link, holder); });
                return;
            }
            if (/^https?:\/\//i.test(link)) {
                holder.style.cursor = 'pointer'; holder.setAttribute('role', 'link');
                holder.setAttribute('aria-label', 'Mở liên kết: ' + link); holder.title = 'Mở liên kết: ' + link;
                holder.addEventListener('click', function (e) {
                    e.stopPropagation(); e.preventDefault();         // không để thao tác "bấm = sang slide kế"
                    window.open(link, '_blank', 'noopener,noreferrer');
                });
            }
            return;
        }
        var title = (cNv && cNv.getAttribute('title')) || 'Video YouTube';
        holder.style.cursor = 'pointer'; holder.setAttribute('role', 'button'); holder.setAttribute('aria-label', 'Phát video: ' + title); holder.title = 'Bấm để phát video';
        var btn = document.createElement('div');
        btn.style.cssText = 'position:absolute;left:50%;top:50%;width:68px;height:48px;margin:-24px 0 0 -34px;border-radius:12px;background:rgba(220,38,38,.92);box-shadow:0 2px 10px rgba(0,0,0,.4);display:flex;align-items:center;justify-content:center';
        btn.innerHTML = '<svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14l11-7z" fill="#fff"/></svg>';
        var open = document.createElement('a');
        open.href = 'https://www.youtube.com/watch?v=' + yt.id + (yt.start ? '&t=' + yt.start + 's' : ''); open.target = '_blank'; open.rel = 'noopener noreferrer'; open.textContent = '↗ YouTube';
        open.style.cssText = 'position:absolute;right:8px;bottom:8px;padding:3px 8px;border-radius:6px;background:rgba(0,0,0,.6);color:#fff;font:600 12px/1.4 system-ui,sans-serif;text-decoration:none';
        open.addEventListener('click', function (e) { e.stopPropagation(); });
        holder.appendChild(btn); holder.appendChild(open);
        holder.addEventListener('click', function (e) {
            e.stopPropagation(); e.preventDefault();                 // không để thao tác "bấm = sang slide kế"
            if (holder.querySelector('iframe')) return;
            var ifr = document.createElement('iframe');
            ifr.src = 'https://www.youtube.com/embed/' + yt.id + '?autoplay=1&rel=0&playsinline=1' + (yt.start ? '&start=' + yt.start : '');
            ifr.title = title; ifr.setAttribute('allowfullscreen', '');
            ifr.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen';
            ifr.referrerPolicy = 'strict-origin-when-cross-origin';
            ifr.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;border:0;background:#000;z-index:2';
            holder.innerHTML = ''; holder.appendChild(ifr);
            holder.style.cursor = 'default'; holder.removeAttribute('title'); holder.removeAttribute('role');
        });
    };

    // ============================================================
    // [BỔ SUNG] TỔNG HỢP ÂM ĐƠN LẺ (IPA) bằng Web Audio — dùng cho nút "Nghe riêng âm /…/".
    //   Web Speech chỉ đọc được CHỮ (đọc "uh", "puh" thành tên chữ cái) nên âm riêng phải tự tạo:
    //   nguyên âm = sóng thanh quản qua 3 bộ cộng hưởng (formant); âm xát = nhiễu lọc; âm tắc = nổ + nguyên âm ngắn; v.v.
    //   Không phụ thuộc giọng của máy/trình duyệt.
    // ============================================================
    var PH = (function () {
        var V = { 'iː': [280, 2250, 2890], 'ɪ': [400, 1920, 2560], 'e': [550, 1770, 2490], 'æ': [690, 1660, 2490], 'ɑː': [710, 1100, 2540], 'ɒ': [590, 880, 2540],
            'ɔː': [450, 740, 2640], 'ʊ': [450, 1030, 2380], 'uː': [310, 870, 2250], 'ʌ': [640, 1190, 2390], 'ɜː': [500, 1350, 1700], 'ə': [500, 1500, 2500], 'a': [720, 1300, 2500] };
        var D = { 'ɪə': ['ɪ', 'ə'], 'eɪ': ['e', 'ɪ'], 'ʊə': ['ʊ', 'ə'], 'ɔɪ': ['ɔː', 'ɪ'], 'əʊ': ['ə', 'ʊ'], 'eə': ['e', 'ə'], 'aɪ': ['a', 'ɪ'], 'aʊ': ['a', 'ʊ'] };
        var LONG = { 'iː': 1, 'uː': 1, 'ɜː': 1, 'ɔː': 1, 'ɑː': 1 };
        // [kiểu lọc, tần số, Q, âm lượng, hữu thanh?]
        var FR = { s: ['highpass', 5500, 0.7, 1, 0], z: ['highpass', 5500, 0.7, 1, 1], 'ʃ': ['bandpass', 3200, 0.9, 1, 0], 'ʒ': ['bandpass', 3200, 0.9, 1, 1],
            f: ['bandpass', 5000, 0.3, 0.5, 0], v: ['bandpass', 5000, 0.3, 0.5, 1], 'θ': ['bandpass', 6500, 0.3, 0.4, 0], 'ð': ['bandpass', 6500, 0.3, 0.4, 1] };
        var ST = { p: [800, 0], b: [800, 1], t: [4500, 0], d: [4000, 1], k: [1800, 0], g: [1800, 1] };
        var NA = { m: [250, 1100, 2100], n: [250, 1500, 2600], 'ŋ': [250, 1000, 2300] };
        var nbuf = null;
        function noiseBuf(ctx) {
            if (nbuf && nbuf.sampleRate === ctx.sampleRate) return nbuf;
            var n = ctx.sampleRate, b = ctx.createBuffer(1, n, ctx.sampleRate), d = b.getChannelData(0);
            for (var i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
            return (nbuf = b);
        }
        /** Lên lịch phát âm ph vào nút dest. Trả về thời lượng (giây) kể từ lúc gọi, hoặc 0 nếu không có âm đó. */
        function render(ctx, ph, dest) {
            var base = ctx.currentTime, T = base + 0.03, end = T;
            function env(t0, dur, peak) {
                var g = ctx.createGain(), a = Math.min(0.04, dur / 3), r = Math.min(0.09, dur / 3);
                g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(peak, t0 + a);
                g.gain.setValueAtTime(peak, Math.max(t0 + a, t0 + dur - r)); g.gain.linearRampToValueAtTime(0, t0 + dur);
                g.connect(dest); if (t0 + dur > end) end = t0 + dur; return g;
            }
            function voiced(t0, dur, fa, fb, peak, f0a, f0b) {
                var o = ctx.createOscillator(); o.type = 'sawtooth';
                o.frequency.setValueAtTime(f0a || 128, t0); o.frequency.linearRampToValueAtTime(f0b || 110, t0 + dur);
                var g = env(t0, dur, peak), Q = [9, 11, 13], W = [1, 0.55, 0.3];
                for (var k = 0; k < 3; k++) {
                    var f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = Q[k];
                    f.frequency.setValueAtTime(fa[k], t0); f.frequency.linearRampToValueAtTime(fb[k], t0 + dur * 0.9);
                    var w = ctx.createGain(); w.gain.value = W[k]; o.connect(f); f.connect(w); w.connect(g);
                }
                o.start(t0); o.stop(t0 + dur + 0.05);
            }
            function noise(t0, dur, type, freq, Q, peak) {
                var s = ctx.createBufferSource(); s.buffer = noiseBuf(ctx); s.loop = true;
                var f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = Q;
                s.connect(f); f.connect(env(t0, dur, peak)); s.start(t0); s.stop(t0 + dur + 0.05);
            }
            function buzz(t0, dur, peak) { voiced(t0, dur, [180, 900, 2500], [180, 900, 2500], peak, 125, 112); }   // "thanh âm" thấp của âm hữu thanh
            var s = V[ph], d, a, b, q, st, t1, vc, n;
            if (s) { d = LONG[ph] ? 0.95 : 0.55; voiced(T, d, s, s, 1.0, 130, 105); }
            else if (D[ph]) { a = V[D[ph][0]]; b = V[D[ph][1]]; voiced(T, 1.0, a, b, 1.0, 130, 105); }
            else if (FR[ph]) { q = FR[ph]; noise(T, 0.8, q[0], q[1], q[2], q[3]); if (q[4]) buzz(T, 0.8, 0.5); }
            else if (ph === 'h') noise(T, 0.7, 'bandpass', 1500, 0.8, 0.9);
            else if (ST[ph]) {
                st = ST[ph]; t1 = T + 0.12;
                if (st[1]) buzz(T, 0.1, 0.25);
                noise(t1, 0.025, 'bandpass', st[0], 1.2, 1.5);
                if (!st[1]) noise(t1 + 0.02, 0.07, 'bandpass', 1500, 0.8, 0.5);
                voiced(t1 + 0.03, 0.28, V['ə'], V['ə'], 0.7, 125, 105);
            }
            else if (ph === 'tʃ' || ph === 'dʒ') {
                vc = ph === 'dʒ'; t1 = T + 0.1;
                if (vc) buzz(T, 0.1, 0.25);
                noise(t1, 0.02, 'bandpass', 3500, 1, 1.2);
                noise(t1 + 0.015, 0.2, 'bandpass', 3200, 0.9, 1.0); if (vc) buzz(t1 + 0.015, 0.2, 0.4);
                voiced(t1 + 0.18, 0.25, V['ə'], V['ə'], 0.6, 125, 105);
            }
            else if (NA[ph]) { n = NA[ph]; voiced(T, 0.85, n, n, 1.0, 125, 110); }
            else if (ph === 'l') { n = [360, 1300, 2900]; voiced(T, 0.8, n, n, 1.0, 125, 110); }
            else if (ph === 'r') { n = [420, 1250, 1650]; voiced(T, 0.8, n, n, 1.0, 125, 110); }
            else if (ph === 'w') voiced(T, 0.6, [300, 700, 2200], V['ə'], 1.0, 125, 108);
            else if (ph === 'j') voiced(T, 0.6, [270, 2250, 3000], V['ə'], 1.0, 125, 108);
            else return 0;
            return end + 0.1 - base;
        }
        function ok(ph) { return !!(V[ph] || D[ph] || FR[ph] || ST[ph] || NA[ph] || /^(h|tʃ|dʒ|l|r|w|j)$/.test(ph)); }
        return { render: render, ok: ok };
    })();

    // ============================================================
    // [BỔ SUNG] NÚT PHÁT ÂM (biểu tượng loa / nút ▶ trong slide)
    //   Ảnh có  <p:cNvPr title='tts:{...}'>  → bấm là ĐỌC TO bằng giọng đọc của trình duyệt (Web Speech API, ưu tiên en-GB):
    //     {"t":"sheep","r":0.9}                  đọc 1 từ/câu, r = tốc độ (1 = bình thường, 0.5 = chậm)
    //     {"t":"Hi!","v":"m"}                    v = m (giọng nam, vd. Ryan) | f (giọng nữ, vd. Sonia)
    //     {"t":"你好","lang":"zh"}                lang = ngôn ngữ đọc: vi en zh ja ko de fr es it pt ru th id hi ar tr nl pl… (có thể zh-TW, en-US…); không ghi = tiếng Anh như cũ
    //     {"seq":[{"t":"Hi!","v":"m"},{...}]}    đọc lần lượt nhiều câu (hội thoại); bấm lần nữa để dừng
    //     {"t":"uh","ph":"ə"}                    ph = âm IPA đơn lẻ → TỰ TỔNG HỢP bằng Web Audio (không đọc chữ). Không có ph thì lấy từ nhãn "Nghe riêng âm /ə/"
    //   Ảnh có hlinkClick tới tệp âm thanh trực tiếp (.mp3 .wav .ogg .m4a…) → phát tệp đó bằng <audio>.
    //   Bấm nút KHÔNG làm chuyển slide (chặn click/chạm/phím lan ra khung trình chiếu).
    // ============================================================
    // ============================================================
    // [BỔ SUNG] ĐA NGÔN NGỮ cho giọng đọc: mã ngôn ngữ (vi, en, zh, ja, ko, de, fr, es, it, pt, ru, th, id, hi, ar, tr, nl, pl…),
    //   có thể kèm vùng (zh-TW, en-US, pt-PT). Dùng chung cho lời giảng trong Ghi chú và cho nút "tts:{"t":"你好","lang":"zh"}".
    // ============================================================
    var Lang = (function () {
        var LOCALE = { en: 'en-GB', vi: 'vi-VN', zh: 'zh-CN', ja: 'ja-JP', ko: 'ko-KR', de: 'de-DE', fr: 'fr-FR', es: 'es-ES', it: 'it-IT', pt: 'pt-BR', ru: 'ru-RU', th: 'th-TH', id: 'id-ID', hi: 'hi-IN', ar: 'ar-SA', tr: 'tr-TR', nl: 'nl-NL', pl: 'pl-PL', uk: 'uk-UA', sv: 'sv-SE', el: 'el-GR', cs: 'cs-CZ', ms: 'ms-MY' };
        var NAME = { en: 'tiếng Anh', vi: 'tiếng Việt', zh: 'tiếng Trung', ja: 'tiếng Nhật', ko: 'tiếng Hàn', de: 'tiếng Đức', fr: 'tiếng Pháp', es: 'tiếng Tây Ban Nha', it: 'tiếng Ý', pt: 'tiếng Bồ Đào Nha', ru: 'tiếng Nga', th: 'tiếng Thái', id: 'tiếng Indonesia', hi: 'tiếng Hindi', ar: 'tiếng Ả Rập', tr: 'tiếng Thổ Nhĩ Kỳ', nl: 'tiếng Hà Lan', pl: 'tiếng Ba Lan', uk: 'tiếng Ukraina', sv: 'tiếng Thụy Điển', el: 'tiếng Hy Lạp', cs: 'tiếng Séc', ms: 'tiếng Mã Lai' };
        var ALIAS = { cn: 'zh', chi: 'zh', jp: 'ja', jpn: 'ja', kr: 'ko', kor: 'ko', vn: 'vi', vie: 'vi', ger: 'de', deu: 'de', fra: 'fr', fre: 'fr', spa: 'es', eng: 'en', rus: 'ru' };
        function norm(code) {
            var p = String(code || '').replace('_', '-').split('-'), b = p[0].toLowerCase();
            b = ALIAS[b] || b;
            if (!p[1]) return b;
            return b + '-' + (p[1].length === 4 ? p[1].charAt(0).toUpperCase() + p[1].slice(1).toLowerCase() : p[1].toUpperCase());
        }
        function base(tag) { return String(tag).split('-')[0]; }
        function locale(tag) { return String(tag).indexOf('-') > 0 ? tag : (LOCALE[tag] || tag); }
        function name(tag) { return NAME[base(tag)] || ('ngôn ngữ "' + tag + '"'); }
        /** Đoán ngôn ngữ theo chữ viết khi không ghi rõ (Latin không dấu đặc trưng → en). */
        function detect(text) {
            var t = String(text || '');
            if (/[\u3040-\u30ff]/.test(t)) return 'ja';
            if (/[\uac00-\ud7af]/.test(t)) return 'ko';
            if (/[\u0e00-\u0e7f]/.test(t)) return 'th';
            if (/[\u0600-\u06ff]/.test(t)) return 'ar';
            if (/[\u0900-\u097f]/.test(t)) return 'hi';
            if (/[\u0400-\u04ff]/.test(t)) return 'ru';
            if (/[\u4e00-\u9fff]/.test(t)) return 'zh';
            if (/[ăâđơưạảãấầẩẫậắằẳẵặẹẻẽếềểễệỉĩịọỏõốồổỗộớờởỡợụủũứừửữựỳỵỷỹ]/i.test(t)) return 'vi';
            if (/[äöüß]/i.test(t)) return 'de';
            return 'en';
        }
        function vnorm(v) { return String(v.lang || '').toLowerCase().replace('_', '-'); }
        function nice(list) {
            return list.filter(function (v) { return /natural|online|neural/i.test(v.name); })[0]
                || list.filter(function (v) { return /google|premium|enhanced/i.test(v.name); })[0] || list[0] || null;
        }
        /** Chọn giọng cho `tag`: khớp cả vùng (zh-TW) trước, rồi tới ngôn ngữ gốc (zh-*). null nếu máy không có. */
        function pick(vs, tag) {
            var b = base(tag), loc = locale(tag).toLowerCase(), c;
            if (b === 'vi') {
                c = vs.filter(function (v) { var n = vnorm(v); return n === 'vi' || n.indexOf('vi-') === 0 || /vietnam|việt|hoaimy|hoai my|namminh|nam minh/i.test(v.name); });
                if (c.length) return nice(c);
            }
            c = vs.filter(function (v) { return vnorm(v) === loc; });
            if (c.length) return nice(c);
            var dl = (LOCALE[b] || '').toLowerCase();                  // không có đúng vùng → ưu tiên vùng mặc định (vd. zh-CN) trước khi lấy giọng khác (zh-HK = tiếng Quảng)
            c = dl ? vs.filter(function (v) { return vnorm(v) === dl; }) : [];
            if (c.length) return nice(c);
            c = vs.filter(function (v) { var n = vnorm(v); return n === b || n.indexOf(b + '-') === 0; });
            return nice(c);
        }
        /** Chrome nạp danh sách giọng BẤT ĐỒNG BỘ: getVoices() lần đầu thường rỗng → phải đợi 'voiceschanged'. */
        function loadVoices(synth) {
            return new Promise(function (res) {
                var v = []; try { v = synth.getVoices() || []; } catch (e) { /* bỏ qua */ }
                if (v.length) return res(v);
                var done = false;
                function fin() {
                    if (done) return; done = true;
                    try { synth.removeEventListener('voiceschanged', fin); } catch (e) { /* bỏ qua */ }
                    var w = []; try { w = synth.getVoices() || []; } catch (e) { /* bỏ qua */ }
                    res(w);
                }
                try { synth.addEventListener('voiceschanged', fin); } catch (e) { /* bỏ qua */ }
                setTimeout(fin, 2000);
            });
        }
        return { norm: norm, base: base, locale: locale, name: name, detect: detect, pick: pick, loadVoices: loadVoices };
    })();

    var Speech = (function () {
        var synth = (typeof window !== 'undefined' && window.speechSynthesis) || null;
        var keep = [];                       // giữ tham chiếu utterance (Chrome có thể thu dọn → mất onend)
        var cur = { token: 0, holder: null, audio: null, ac: null, gain: null, timer: 0 };
        var AC = (typeof window !== 'undefined') && (window.AudioContext || window.webkitAudioContext) || null;
        var MALE = /ryan|daniel|george|oliver|thomas|arthur|james|alfie|\bmale\b|\bman\b/i;
        var FEMALE = /sonia|libby|hazel|susan|serena|kate|maisie|mia|olivia|female|woman/i;
        function voiceList() { try { return synth ? synth.getVoices() || [] : []; } catch (e) { return []; } }
        function pickVoice(kind) {
            var all = voiceList(), vs = all.filter(function (v) { return /^en[-_]GB/i.test(v.lang); });
            if (!vs.length) vs = all.filter(function (v) { return /^en/i.test(v.lang); });
            if (!vs.length) return { voice: null, pitch: kind === 'm' ? 0.8 : kind === 'f' ? 1.15 : 1 };
            var re = kind === 'm' ? MALE : kind === 'f' ? FEMALE : null, other = kind === 'm' ? FEMALE : MALE, v = null;
            if (re) {
                v = vs.filter(function (x) { return re.test(x.name); })[0] || null;
                if (!v) {                                   // không có tên khớp → lấy giọng khác giọng "ngược giới" rồi chỉnh cao độ
                    v = vs.filter(function (x) { return !other.test(x.name); })[0] || vs[0];
                    return { voice: v, pitch: kind === 'm' ? 0.8 : 1.15 };
                }
                return { voice: v, pitch: 1 };
            }
            // không chỉ định giới: ưu tiên giọng "Natural"/"Google UK" cho tự nhiên
            v = vs.filter(function (x) { return /natural|google uk|premium|enhanced/i.test(x.name); })[0] || vs[0];
            return { voice: v, pitch: 1 };
        }
        function mark(holder, on) {
            if (!holder) return;
            holder.style.transition = 'transform .12s';
            holder.style.transform = on ? 'scale(1.12)' : '';
            holder.style.filter = on ? 'brightness(1.15) drop-shadow(0 0 6px rgba(124,58,237,.7))' : '';
            holder.setAttribute('aria-pressed', on ? 'true' : 'false');
        }
        function stop() {
            cur.token++;
            try { if (synth && (synth.speaking || synth.pending)) synth.cancel(); } catch (e) { /* bỏ qua */ }
            if (cur.audio) { try { cur.audio.pause(); } catch (e) { /* bỏ qua */ } cur.audio = null; }
            if (cur.timer) { clearTimeout(cur.timer); cur.timer = 0; }
            if (cur.gain) { try { cur.gain.gain.cancelScheduledValues(0); cur.gain.gain.value = 0; cur.gain.disconnect(); } catch (e) { /* bỏ qua */ } cur.gain = null; }
            keep.length = 0;
            mark(cur.holder, false); cur.holder = null;
        }
        /** Âm đơn lẻ: spec.ph (IPA) hoặc suy ra từ nhãn "Nghe riêng âm /ɜː/". Không phải âm đơn → null. */
        function phonemeOf(spec) {
            var ph = spec && typeof spec.ph === 'string' ? spec.ph : '';
            if (!ph && spec && typeof spec.label === 'string') { var m = /riêng âm\s*\/([^\/]+)\//i.exec(spec.label); if (m) ph = m[1]; }
            ph = ph.replace(/^\/|\/$/g, '').trim();
            return ph && PH.ok(ph) ? ph : null;
        }
        function playPhoneme(ph, holder) {
            if (!AC) return false;
            try {
                if (!cur.ac || cur.ac.state === 'closed') cur.ac = new AC();
                var ac = cur.ac; if (ac.state === 'suspended' && ac.resume) ac.resume();
                var g = ac.createGain(); g.gain.value = 0.55; g.connect(ac.destination);
                var dur = PH.render(ac, ph, g); if (!dur) { g.disconnect(); return false; }
                cur.gain = g; cur.holder = holder; mark(holder, true);
                var token = cur.token;
                cur.timer = setTimeout(function () { if (token === cur.token) { cur.timer = 0; mark(holder, false); cur.holder = null; if (cur.gain === g) { try { g.disconnect(); } catch (e) { /* bỏ qua */ } cur.gain = null; } } }, Math.ceil(dur * 1000));
                return true;
            } catch (e) { if (global.console) console.warn('[pptxPlayer] Không tổng hợp được âm /' + ph + '/', e); return false; }
        }
        function utter(item, token, done) {
            var u = new window.SpeechSynthesisUtterance(String(item.t || ''));
            var pv;
            if (item.lang) {                                             // [BỔ SUNG] {"t":"你好","lang":"zh"} → giọng đúng ngôn ngữ (zh, ja, de, vi, fr, ko…)
                var tg = Lang.norm(item.lang), lv = Lang.pick(voiceList(), tg);
                pv = { voice: lv, pitch: 1 };
                if (lv) { u.voice = lv; u.lang = lv.lang; } else u.lang = Lang.locale(tg);
            } else {
                pv = pickVoice(item.v);
                if (pv.voice) { u.voice = pv.voice; u.lang = pv.voice.lang; } else u.lang = 'en-GB';
            }
            u.rate = item.r > 0 ? Math.max(0.1, Math.min(2, item.r)) : 1;
            u.pitch = pv.pitch; u.volume = 1;
            var fin = function () { var i = keep.indexOf(u); if (i >= 0) keep.splice(i, 1); if (token === cur.token) done(); };
            u.onend = fin; u.onerror = fin;
            keep.push(u);
            synth.speak(u);
        }
        /** [BỔ SUNG] Phát tệp mp3 nhúng (item._src). Lỗi / thiếu tệp → đọc item.t bằng giọng trình duyệt (nếu có) rồi đi tiếp. */
        function canTts() { return !!synth && typeof window.SpeechSynthesisUtterance !== 'undefined'; }
        function speakText(item, token, done) {
            if (!item.t || !canTts()) { done(); return; }
            utter(item, token, done);
        }
        function playUrl(url, item, token, done) {
            var a = new Audio(url), ended = false;
            cur.audio = a;
            function fin(ok) {
                if (ended) return; ended = true;
                if (cur.audio === a) cur.audio = null;
                if (token !== cur.token) return;
                if (ok) done(); else speakText(item, token, done);
            }
            a.onended = function () { fin(true); };
            a.onerror = function () { fin(false); };
            var p = a.play(); if (p && p.catch) p.catch(function () { fin(false); });
        }
        function speak(spec, holder) {
            if (cur.holder === holder && cur.holder) { stop(); return; }   // bấm lại chính nút đang đọc → dừng
            stop();
            var ph1 = phonemeOf(spec);                                   // ★ âm đơn lẻ → tự tổng hợp, KHÔNG nhờ Web Speech (nó đọc thành tên chữ cái)
            if (ph1 && playPhoneme(ph1, holder)) return;
            var items = spec.seq && spec.seq.length ? spec.seq : [spec], token = cur.token, i = 0;
            var hasSrc = items.some(function (x) { return !!x._src; });
            if (!hasSrc && !canTts()) {
                if (holder) holder.title = 'Trình duyệt này không hỗ trợ đọc to (Web Speech). Hãy dùng Chrome / Edge / Safari.';
                if (global.console) console.warn('[pptxPlayer] Trình duyệt không hỗ trợ speechSynthesis');
                return;
            }
            cur.holder = holder; mark(holder, true);
            function next() {
                if (token !== cur.token) return;
                if (i >= items.length) { mark(holder, false); cur.holder = null; return; }
                var it = items[i++];
                if (it._src) it._src.then(function (url) {
                    if (token !== cur.token) return;
                    if (url) playUrl(url, it, token, next); else speakText(it, token, next);
                });
                else speakText(it, token, next);
            }
            // một số trình duyệt (Chrome) cần nhịp nhỏ sau cancel() mới đọc được; getVoices() có thể rỗng lần đầu
            var go = function () { next(); };
            if (!hasSrc && !voiceList().length && synth.addEventListener) {
                var fired = false, t = function () { if (fired) return; fired = true; go(); };
                try { synth.addEventListener('voiceschanged', t, { once: true }); } catch (e) { /* bỏ qua */ }
                setTimeout(t, 250);
            } else go();
        }
        function audio(url, holder) {
            if (cur.holder === holder && cur.holder) { stop(); return; }
            stop();
            var a = new Audio(url); cur.audio = a; cur.holder = holder; mark(holder, true);
            var token = cur.token;
            a.onended = a.onerror = function () { if (token === cur.token) { mark(holder, false); cur.holder = null; cur.audio = null; } };
            var p = a.play(); if (p && p.catch) p.catch(function () { if (token === cur.token) { mark(holder, false); cur.holder = null; cur.audio = null; } });
        }
        return { speak: speak, audio: audio, stop: stop };
    })();

    /** Biến khung ảnh thành nút bấm thật: chuột, chạm, bàn phím; KHÔNG để sự kiện lan ra làm chuyển slide. */
    function makeButton(holder, label, fn) {
        holder.style.cursor = 'pointer'; holder.style.zIndex = '5'; holder.style.pointerEvents = 'auto';
        holder.style.touchAction = 'manipulation';
        holder.setAttribute('role', 'button'); holder.setAttribute('tabindex', '0');
        holder.setAttribute('aria-label', label); holder.title = label;
        var stopBubble = function (e) { e.stopPropagation(); };
        ['mousedown', 'mouseup', 'touchstart', 'touchend', 'pointerdown', 'pointerup', 'dblclick'].forEach(function (n) { holder.addEventListener(n, stopBubble, { passive: true }); });
        holder.addEventListener('click', function (e) { e.stopPropagation(); e.preventDefault(); fn(); });
        holder.addEventListener('keydown', function (e) {
            e.stopPropagation();
            if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); fn(); }
        });
    }
    /** Ảnh có title="tts:{json}" → nút đọc to. Trả về true nếu đã gắn. */
    Ctx.prototype.attachSpeak = function (pic, holder) {
        var cNv = path(pic, 'p:nvPicPr', 'p:cNvPr'), ttl = cNv && cNv.getAttribute('title');
        if (!ttl || ttl.indexOf('tts:') !== 0) return false;
        var spec;
        try { spec = JSON.parse(ttl.slice(4)); } catch (e) { if (global.console) console.warn('[pptxPlayer] tts: JSON lỗi', ttl); return false; }
        var zip = this.deck && this.deck.zip;                          // [BỔ SUNG] {"t":"…","mp3":"audio/xxx.mp3"} → phát tệp nhúng trong .pptx; thiếu tệp thì đọc "t" bằng giọng trình duyệt
        (spec.seq && spec.seq.length ? spec.seq : [spec]).forEach(function (it) {
            if (it && typeof it.mp3 === 'string' && it.mp3 && zip) it._src = zip.audioUrl(it.mp3);
        });
        var label = spec.label || (spec.seq ? 'Nghe cả hội thoại' : 'Nghe: ' + (spec.t || ''));
        makeButton(holder, label, function () { Speech.speak(spec, holder); });
        return true;
    };

    // ============================================================
    // [BỔ SUNG] ÂM THANH GOOGLE DRIVE → CỬA SỔ NỔI (như tab/window) chứa trình phát của chính Drive, kéo di chuyển được
    //   Ảnh (biểu tượng loa) có hyperlink dạng  https://drive.google.com/file/d/<ID>/view  VÀ có title/tên gợi ý là âm thanh
    //   (vd. "Activity 4.MP3", "Audio pronunciation.MP3", hoặc chứa chữ audio / nghe / listen / sound) thì:
    //     • dựng một cửa sổ nhỏ nổi trên slide, bên trong là trình phát Drive  https://drive.google.com/file/d/<ID>/preview  (iframe;
    //       có sóng âm, play/pause, tua, thời lượng, âm lượng). Dùng trình phát của Drive vì <audio src=direct-link> hay bị Drive từ chối
    //       (403 / chặn hotlink / cookie bên thứ ba) — bản 2026-12-18 đầu từng dùng direct link nên hay báo lỗi, đã bỏ;
    //     • thanh tiêu đề: KÉO để di chuyển sang chỗ khác (chuột/chạm), nút – thu gọn chỉ còn thanh tiêu đề (nhấp đúp tiêu đề cũng được),
    //       nút ↗ mở trên Drive, nút ✕ ẩn cửa sổ. Thu gọn/ẩn KHÔNG dừng phát; bấm biểu tượng loa trên slide để hiện/ẩn lại cửa sổ;
    //     • vị trí + trạng thái thu gọn/ẩn được nhớ theo từng tệp (driveWin) khi qua slide khác rồi quay lại;
    //     • mở slide khác thì cửa sổ biến mất và dừng phát. Link Drive không phải âm thanh vẫn mở tab mới như cũ.
    //   Cần chia sẻ tệp ở chế độ "Bất kỳ ai có đường liên kết" (hoặc người xem đăng nhập Google có quyền).
    //   Trang nhúng có CSP chặt cần frame-src https://drive.google.com (bản repository-mnha: controllers/files.controller.js).
    // ============================================================
    var AUDIO_HINT = /\.(mp3|wav|ogg|oga|m4a|aac)\b|audio|âm thanh|nghe|listen|sound/i;
    function driveFileId(link) {
        var u; try { u = new URL(link); } catch (e) { return ''; }
        if (!/^(drive|docs)\.google\.com$/i.test(u.hostname)) return '';
        var m = /^\/file\/(?:u\/\d+\/)?d\/([A-Za-z0-9_-]{10,})/.exec(u.pathname);
        if (m) return m[1];
        if (u.hostname.toLowerCase() === 'drive.google.com' && /^\/(open|uc|download)$/.test(u.pathname)) {
            var id = u.searchParams.get('id'); if (id && /^[A-Za-z0-9_-]{10,}$/.test(id)) return id;
        }
        return '';
    }
    var driveWin = {};                                                // nhớ vị trí/thu gọn/ẩn theo ID tệp Drive: { id: {left, top, min, hid} }
    Ctx.prototype.attachDriveAudio = function (pic, holder, box, outer) {
        var cNv = path(pic, 'p:nvPicPr', 'p:cNvPr'), hl = cNv && kid(cNv, NS_A, 'hlinkClick');
        var rid = hl && hl.getAttributeNS(NS_R, 'id'), rel = rid && this.slideRels && this.slideRels[rid];
        var link = rel ? rel.target : '', id = driveFileId(link);
        if (!id || !outer) return false;
        var title = (cNv.getAttribute('title') || cNv.getAttribute('descr') || '').trim();
        if (!AUDIO_HINT.test(title)) return false;                    // link Drive nhưng không phải âm thanh → để nhánh "mở tab mới"
        var label = title.replace(/\.(mp3|wav|ogg|oga|m4a|aac)$/i, '') || 'Âm thanh';
        var deckW = (this.deck && this.deck.width) || 1920, deckH = (this.deck && this.deck.height) || 1080;
        var pw = Math.round(Math.max(320, Math.min(520, deckW * 0.28))), BODY_H = 150, BAR_H = 40;
        var stt = driveWin[id];
        if (!stt) {                                                   // vị trí đầu tiên: ngay dưới biểu tượng (hoặc phía trên nếu sát đáy), canh vào trong slide
            var l = box.w / 2 - pw / 2, ax = box.x + l;
            if (ax + pw > deckW - 8) l = deckW - 8 - pw - box.x; if (box.x + l < 8) l = 8 - box.x;
            var t = (box.y + box.h + 8 + BAR_H + BODY_H > deckH) ? -(BAR_H + BODY_H + 8) : box.h + 8;
            stt = driveWin[id] = { left: l, top: t, min: false, hid: false };
        }
        var win = document.createElement('div'); win.className = 'pp-drive-audio';
        win.style.cssText = 'position:absolute;z-index:7;box-sizing:border-box;width:' + pw + 'px;background:#fff;border:1px solid #6366f1;border-radius:12px;overflow:hidden;' +
            'box-shadow:0 6px 22px rgba(0,0,0,.35);font:600 19px/1.2 system-ui,sans-serif;pointer-events:auto;cursor:default;text-align:left;touch-action:none';
        win.setAttribute('role', 'dialog'); win.setAttribute('aria-label', 'Trình phát âm thanh: ' + label);
        var bar = document.createElement('div');
        bar.style.cssText = 'display:flex;align-items:center;gap:6px;height:' + BAR_H + 'px;padding:0 6px 0 12px;background:#4338ca;color:#fff;cursor:grab;user-select:none;-webkit-user-select:none;touch-action:none';
        bar.title = 'Kéo để di chuyển · nhấp đúp để thu gọn';
        var cap = document.createElement('div'); cap.textContent = '🔊 ' + label;
        cap.style.cssText = 'flex:1;min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
        function tb(txt, tip, fn) {
            var b = document.createElement('button'); b.type = 'button'; b.textContent = txt; b.title = tip; b.setAttribute('aria-label', tip);
            b.style.cssText = 'flex:none;width:30px;height:30px;border:0;border-radius:8px;background:rgba(255,255,255,.16);color:#fff;font:700 18px/1 system-ui,sans-serif;cursor:pointer;padding:0';
            b.addEventListener('pointerdown', function (e) { e.stopPropagation(); });                 // bấm nút không kích hoạt kéo
            b.addEventListener('click', function (e) { e.stopPropagation(); e.preventDefault(); fn(); });
            return b;
        }
        var bMin = tb('–', 'Thu gọn / mở rộng', function () { toggleMin(); });
        var bOpen = tb('↗', 'Mở trên Google Drive', function () { window.open(link, '_blank', 'noopener,noreferrer'); });
        var bHide = tb('✕', 'Ẩn cửa sổ (vẫn phát; bấm biểu tượng loa để hiện lại)', function () { setHidden(true); });
        bar.appendChild(cap); bar.appendChild(bMin); bar.appendChild(bOpen); bar.appendChild(bHide);
        var body = document.createElement('div'); body.style.cssText = 'overflow:hidden;height:' + BODY_H + 'px;background:#0f172a';
        var f = document.createElement('iframe');
        f.src = 'https://drive.google.com/file/d/' + id + '/preview';
        f.title = 'Trình phát Google Drive: ' + label;
        f.setAttribute('allow', 'autoplay; encrypted-media'); f.setAttribute('allowfullscreen', '');
        f.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups allow-forms');
        f.setAttribute('referrerpolicy', 'no-referrer');
        f.style.cssText = 'display:block;width:100%;height:' + BODY_H + 'px;border:0';
        body.appendChild(f); win.appendChild(bar); win.appendChild(body);
        function place() { win.style.left = stt.left + 'px'; win.style.top = stt.top + 'px'; }
        // Thu gọn/ẩn KHÔNG dùng display:none cho iframe (một số trình duyệt dừng phát) → dùng chiều cao 0 / visibility:hidden
        function applyMin() { body.style.height = stt.min ? '0' : BODY_H + 'px'; bMin.textContent = stt.min ? '□' : '–'; win.style.borderRadius = '12px'; }
        function applyHid() { win.style.visibility = stt.hid ? 'hidden' : 'visible'; win.style.pointerEvents = stt.hid ? 'none' : 'auto'; holder.setAttribute('aria-pressed', stt.hid ? 'false' : 'true'); holder.style.filter = stt.hid ? '' : 'drop-shadow(0 0 6px rgba(99,102,241,.8))'; }
        function toggleMin() { stt.min = !stt.min; applyMin(); }
        function setHidden(h) { stt.hid = h; applyHid(); }
        place(); applyMin(); applyHid();
        // thanh điều khiển / cửa sổ KHÔNG được làm chuyển slide hoặc kích hoạt phím tắt của trình chiếu
        ['click', 'mousedown', 'mouseup', 'touchstart', 'touchend', 'keydown', 'keyup', 'wheel', 'contextmenu'].forEach(function (n) {
            win.addEventListener(n, function (e) { e.stopPropagation(); }, { passive: true });
        });
        bar.addEventListener('dblclick', function (e) { e.stopPropagation(); toggleMin(); });
        // KÉO thanh tiêu đề (chuột + chạm + bút). Slide bị co giãn bằng transform nên chia độ dời cho tỉ lệ hiện tại.
        var drag = null;
        bar.addEventListener('pointerdown', function (e) {
            e.stopPropagation();
            if (e.button !== undefined && e.button !== 0) return;
            var r = win.getBoundingClientRect(), sc = win.offsetWidth ? r.width / win.offsetWidth : 1;
            drag = { x: e.clientX, y: e.clientY, l: stt.left, t: stt.top, sc: sc || 1, id: e.pointerId };
            try { bar.setPointerCapture(e.pointerId); } catch (x) { /* bỏ qua */ }
            bar.style.cursor = 'grabbing'; e.preventDefault();
        });
        bar.addEventListener('pointermove', function (e) {
            if (!drag || e.pointerId !== drag.id) return;
            var l = drag.l + (e.clientX - drag.x) / drag.sc, t = drag.t + (e.clientY - drag.y) / drag.sc;
            // giữ thanh tiêu đề luôn nằm trong slide (còn ≥ 90px bề ngang) để không kéo mất cửa sổ
            l = Math.max(-box.x - pw + 90, Math.min(deckW - box.x - 90, l));
            t = Math.max(-box.y, Math.min(deckH - box.y - BAR_H, t));
            stt.left = l; stt.top = t; place();
        });
        function endDrag(e) { if (!drag || (e && e.pointerId !== drag.id)) return; try { bar.releasePointerCapture(drag.id); } catch (x) { /* bỏ qua */ } drag = null; bar.style.cursor = 'grab'; }
        bar.addEventListener('pointerup', endDrag); bar.addEventListener('pointercancel', endDrag);
        outer.appendChild(win);
        // bấm biểu tượng loa = hiện / ẩn cửa sổ
        makeButton(holder, 'Hiện / ẩn trình phát: ' + label, function () { setHidden(!stt.hid); if (!stt.hid && stt.min) { stt.min = false; applyMin(); } });
        return true;
    };

    Ctx.prototype.renderPicture = function (pic, box, inner) {
        var self = this;
        var blip = path(pic, 'p:blipFill', 'a:blip');
        if (!blip) return;
        var rid = blip.getAttributeNS(NS_R, 'embed');
        var rel = this.slideRels && this.slideRels[rid];
        var holder = document.createElement('div');
        holder.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:hidden';
        var img = document.createElement('img');
        img.alt = ''; img.draggable = false;
        var src = path(pic, 'p:blipFill', 'a:srcRect');
        var l = src ? attrNum(src, 'l', 0) / 100000 : 0, t = src ? attrNum(src, 't', 0) / 100000 : 0, r = src ? attrNum(src, 'r', 0) / 100000 : 0, b = src ? attrNum(src, 'b', 0) / 100000 : 0;
        var iw = 1 - l - r, ih = 1 - t - b;
        img.style.cssText = 'position:absolute;max-width:none;width:' + (100 / Math.max(iw, 0.01)) + '%;height:' + (100 / Math.max(ih, 0.01)) + '%;left:' + (-l / Math.max(iw, 0.01) * 100) + '%;top:' + (-t / Math.max(ih, 0.01) * 100) + '%;object-fit:fill;user-select:none';
        holder.appendChild(img);
        inner.appendChild(holder);
        var spPr = kid(pic, NS_P, 'spPr'), pg = spPr && kid(spPr, NS_A, 'prstGeom');
        if (pg && pg.getAttribute('prst') === 'ellipse') holder.style.borderRadius = '50%';
        else if (pg && pg.getAttribute('prst') === 'roundRect') holder.style.borderRadius = (Math.min(box.w, box.h) * 0.16667) + 'px';
        var line = this.lineSpec(spPr, pic, null);
        if (line && spPr && kid(spPr, NS_A, 'ln')) holder.style.outline = line.w + 'px solid ' + css(line.c);
        // Ảnh không đọc/giải mã được → hiện khung báo lỗi (có tên tệp) thay vì để trống, để người dùng biết ảnh nào hỏng.
        function failed(target) {
            if (img.parentNode) img.parentNode.removeChild(img);
            holder.style.background = 'rgba(0,0,0,0.04)';
            holder.style.display = 'flex'; holder.style.alignItems = 'center'; holder.style.justifyContent = 'center';
            var lb = document.createElement('div');
            lb.style.cssText = 'color:#9ca3af;font:12px sans-serif;text-align:center;padding:4px';
            lb.textContent = '(Không hiển thị được ảnh' + (target ? ' ' + target.split('/').pop() : '') + ')';
            holder.appendChild(lb);
        }
        if (rel) {
            img.onerror = function () { failed(rel.target); };
            this.pending.push(self.deck.zip.blobUrl(rel.target).then(function (u) { if (u) img.src = u; else failed(rel.target); }));
        }
        if (!this.attachSpeak(pic, holder) && !this.attachDriveAudio(pic, holder, box, inner.parentNode)) this.attachYouTube(pic, holder);
    };

    // ============================================================
    // [BỔ SUNG] BIỂU ĐỒ (c:chart) → vẽ thành SVG nhúng ngay trong slide
    //   Trước đây biểu đồ chỉ hiện khung "(Biểu đồ — chưa hỗ trợ hiển thị)" (vd. slide 42, 59).
    //   Hỗ trợ: cột/thanh (clustered, stacked, percentStacked, gapWidth, overlap), đường, vùng, tròn, vành khuyên;
    //   màu từng chuỗi / từng cột (dPt), nhãn số liệu, tiêu đề, chú giải, lưới, min/max/majorUnit, định dạng số.
    //   Loại khác (radar, scatter, bubble, 3D…) vẫn hiện khung báo như cũ.
    // ============================================================
    var CHART_PALETTE = ['accent1', 'accent2', 'accent3', 'accent4', 'accent5', 'accent6'];
    var _measureCtx = null;
    function chartTextW(str, px, bold, face) {
        try {
            if (!_measureCtx) _measureCtx = document.createElement('canvas').getContext('2d');
            _measureCtx.font = (bold ? 'bold ' : '') + px + 'px ' + (face || 'sans-serif');
            return _measureCtx.measureText(str).width;
        } catch (e) { return String(str).length * px * 0.56; }
    }
    function chartFmt(v, code) {
        if (v === null || v === undefined || isNaN(v)) return '';
        code = code || 'General';
        var pct = /%/.test(code);
        var m = /0(?:\.(0+))?/.exec(code.replace(/"[^"]*"/g, ''));
        var dec = m && m[1] ? m[1].length : (code === 'General' || !m ? null : 0);
        var x = pct ? v * 100 : v, s;
        if (dec === null) s = String(Math.round(x * 1e6) / 1e6);
        else s = x.toFixed(dec);
        if (/#,##0|,#/.test(code)) { var p = s.split('.'); p[0] = p[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); s = p.join('.'); }
        return s + (pct ? '%' : '');
    }
    function chartNice(min, max, maxTicks) {
        if (max === min) { max = min + 1; }
        var span = max - min, rough = span / Math.max(2, maxTicks || 6);
        var pow = Math.pow(10, Math.floor(Math.log(rough) / Math.LN10)), f = rough / pow;
        var step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * pow;
        return { min: Math.floor(min / step + 1e-9) * step, max: Math.ceil(max / step - 1e-9) * step, step: step };
    }
    function chartTxPr(node, fallbackPx, fallbackClr) {
        var d = node ? desc(node, 'defRPr')[0] : null;
        var o = { px: fallbackPx, bold: false, clr: fallbackClr, ital: false };
        if (d) {
            if (d.hasAttribute('sz')) o.px = attrNum(d, 'sz', 1200) / 100 * PT;
            if (d.getAttribute('b') === '1') o.bold = true;
            if (d.getAttribute('i') === '1') o.ital = true;
            o.sf = kid(d, NS_A, 'solidFill');
        }
        return o;
    }

    Ctx.prototype.chartSvg = function (cs, W, H) {
        var self = this, T = this.T();
        var face = (this.theme && this.theme.minor) ? ('"' + this.theme.minor + '",') : '';
        face += 'system-ui,"Segoe UI",Arial,sans-serif';
        function v(n, name, d) { var c = n && kid(n, null, name); return c && c.hasAttribute('val') ? c.getAttribute('val') : d; }
        function color(sf, fb) { var c = sf ? readColor(sf, T) : null; return c ? css(c) : fb; }
        function palette(i) { return css(readColor({ localName: 'schemeClr', firstElementChild: null, getAttribute: function () { return CHART_PALETTE[i % 6]; }, hasAttribute: function () { return true; } }, T)); }
        function fillOf(spPr) { var sf = spPr && kid(spPr, NS_A, 'solidFill'); return sf ? css(readColor(sf, T)) : null; }
        function strokeOf(spPr) {
            var ln = spPr && kid(spPr, NS_A, 'ln'); if (!ln) return null;
            var sf = kid(ln, NS_A, 'solidFill'); if (!sf) return kid(ln, NS_A, 'noFill') ? { none: true } : null;
            return { c: css(readColor(sf, T)), w: ln.hasAttribute('w') ? attrNum(ln, 'w', 9525) / EMU : 1 };
        }

        var chart = kid(cs, null, 'chart'); if (!chart) return null;
        var plot = kid(chart, null, 'plotArea'); if (!plot) return null;
        var base = chartTxPr(kid(cs, null, 'txPr'), 12 * PT, null);
        var baseClr = color(base.sf, '#404040');

        // --- nhóm biểu đồ ---
        var TYPES = ['barChart', 'bar3DChart', 'lineChart', 'line3DChart', 'areaChart', 'area3DChart', 'pieChart', 'pie3DChart', 'doughnutChart'];
        var groups = kids(plot).filter(function (n) { return TYPES.indexOf(n.localName) >= 0; });
        if (!groups.length) return null;
        var unsupported = kids(plot).filter(function (n) { return /Chart$/.test(n.localName) && TYPES.indexOf(n.localName) < 0; });
        if (unsupported.length) return null;
        var g0 = groups[0], kind = g0.localName.replace('3D', '');
        var isPie = kind === 'pieChart' || kind === 'doughnutChart';

        function ptsOf(cache) {
            var out = [], n = cache ? attrNum(kid(cache, null, 'ptCount'), 'val', 0) : 0;
            kids(cache, null, 'pt').forEach(function (p) { var i = attrNum(p, 'idx', 0); var t = kid(p, null, 'v'); out[i] = t ? t.textContent : null; n = Math.max(n, i + 1); });
            out.length = n; return out;
        }
        function cacheOf(ref) { if (!ref) return null; var r = kid(ref, null, 'strRef') || kid(ref, null, 'numRef') || kid(ref, null, 'multiLvlStrRef'); var c = r && (kid(r, null, 'strCache') || kid(r, null, 'numCache') || kid(r, null, 'multiLvlStrCache')); return c; }
        var series = [];
        groups.forEach(function (g) {
            kids(g, null, 'ser').forEach(function (s) {
                var nameC = cacheOf(kid(s, null, 'tx')), nm = nameC ? (ptsOf(nameC)[0] || '') : '';
                var catC = cacheOf(kid(s, null, 'cat')), valC = cacheOf(kid(s, null, 'val'));
                var vals = ptsOf(valC).map(function (x) { var f = parseFloat(x); return x === null || x === undefined || isNaN(f) ? null : f; });
                var cats = ptsOf(catC);
                var dpt = {}; kids(s, null, 'dPt').forEach(function (d) { dpt[attrNum(kid(d, null, 'idx'), 'val', 0)] = kid(d, null, 'spPr'); });
                series.push({ g: g, kind: g.localName.replace('3D', ''), node: s, name: nm, vals: vals, cats: cats, dpt: dpt, spPr: kid(s, null, 'spPr'), dl: kid(s, null, 'dLbls'), order: series.length });
            });
        });
        if (!series.length) return null;
        var nCat = 0; series.forEach(function (s) { nCat = Math.max(nCat, s.vals.length, s.cats.length); });
        var cats = []; for (var ci = 0; ci < nCat; ci++) { var cv = null; series.forEach(function (s) { if (cv === null && s.cats[ci] != null) cv = s.cats[ci]; }); cats.push(cv === null ? String(ci + 1) : cv); }
        var varyColors = v(g0, 'varyColors', '1') === '1';
        var single = series.length === 1;
        function colorOf(s, i, isPt) {
            var pt = s.dpt[i], f = pt ? fillOf(pt) : null; if (f) return f;
            var sf = fillOf(s.spPr);
            if (isPie || (single && varyColors && !sf && s.kind === 'barChart')) return palette(i);
            if (sf) return sf;
            if (s.kind === 'lineChart') { var st = strokeOf(s.spPr); if (st && st.c) return st.c; }
            return palette(s.order);
        }

        // --- SVG + vùng bố trí ---
        var svg = svgEl('svg', { width: W, height: H, viewBox: '0 0 ' + W + ' ' + H });
        svg.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible';
        var csSp = kid(cs, null, 'spPr'), bg = fillOf(csSp);
        if (bg) svg.appendChild(svgEl('rect', { x: 0, y: 0, width: W, height: H, fill: bg }));
        function text(str, x, y, o) {
            var t = svgEl('text', { x: x, y: y, 'font-size': o.px, 'text-anchor': o.anchor || 'middle', fill: o.clr || baseClr, 'font-family': face });
            if (o.bold) t.setAttribute('font-weight', '700'); if (o.ital) t.setAttribute('font-style', 'italic');
            if (o.dy) t.setAttribute('dy', o.dy); if (o.rot) t.setAttribute('transform', 'rotate(' + o.rot + ' ' + x + ' ' + y + ')');
            t.textContent = str; svg.appendChild(t); return t;
        }
        var pad = 8, top = pad, bottom = H - pad, left = pad, right = W - pad;

        // tiêu đề
        var titleNode = kid(chart, null, 'title'), titleStr = null, tpx = 16 * PT, tb = false, tclr = baseClr;
        if (titleNode) {
            var rich = kid(kid(titleNode, null, 'tx'), null, 'rich');
            if (rich) {
                titleStr = desc(rich, 't').map(function (t) { return t.textContent; }).join('');
                var tp = chartTxPr(rich, 18.6 * PT / PT * (PT / PT) * 1, null); var rp = desc(rich, 'rPr')[0] || desc(rich, 'defRPr')[0];
                tpx = rp && rp.hasAttribute('sz') ? attrNum(rp, 'sz', 1400) / 100 * PT : 14 * PT * 1.0; tb = rp ? rp.getAttribute('b') === '1' : true;
                tclr = color(rp && kid(rp, NS_A, 'solidFill'), baseClr);
            }
        } else if (v(chart, 'autoTitleDeleted', '0') !== '1' && single && !isPie) { titleStr = series[0].name; tpx = 18 * PT; tb = false; }
        if (titleStr) { text(titleStr, W / 2, top + tpx, { px: tpx, bold: tb, clr: tclr }); top += tpx * 1.5 + 4; }

        // chú giải
        var legend = kid(chart, null, 'legend'), lpos = legend ? v(legend, 'legendPos', 'r') : null;
        if (legend) {
            var lt = chartTxPr(kid(legend, null, 'txPr'), base.px, baseClr), lclr = color(lt.sf, baseClr), lpx = lt.px;
            var items = (isPie || (single && varyColors && series[0].kind === 'barChart' && !fillOf(series[0].spPr))) ? cats.map(function (c, i) { return { n: c, c: colorOf(series[0], i) }; })
                : series.map(function (s, i) { return { n: s.name, c: colorOf(s, 0) }; });
            var sw = lpx * 0.9, gap = lpx * 1.2;
            if (lpos === 'b' || lpos === 't') {
                var widths = items.map(function (it) { return sw + 6 + chartTextW(it.n, lpx, false, face) + gap; });
                var tot = widths.reduce(function (a, b) { return a + b; }, 0) - gap, x0 = (W - Math.min(tot, W - 2 * pad)) / 2, y0 = lpos === 'b' ? bottom - lpx * 0.3 : top + lpx;
                if (tot > W - 2 * pad) x0 = pad;
                items.forEach(function (it, i) {
                    svg.appendChild(svgEl('rect', { x: x0, y: y0 - sw + 1, width: sw, height: sw, fill: it.c }));
                    text(it.n, x0 + sw + 6, y0, { px: lpx, clr: lclr, anchor: 'start' }); x0 += widths[i];
                });
                if (lpos === 'b') bottom -= lpx * 1.9; else top += lpx * 1.9;
            } else {
                var lw = Math.max.apply(null, items.map(function (it) { return chartTextW(it.n, lpx, false, face); })) + sw + 14;
                var xx = lpos === 'l' ? left : right - lw, yy = top + (bottom - top) / 2 - items.length * lpx * 0.8;
                items.forEach(function (it, i) {
                    svg.appendChild(svgEl('rect', { x: xx, y: yy + i * lpx * 1.6 - sw + 1, width: sw, height: sw, fill: it.c }));
                    text(it.n, xx + sw + 6, yy + i * lpx * 1.6, { px: lpx, clr: lclr, anchor: 'start' });
                });
                if (lpos === 'l') left += lw + 8; else right -= lw + 8;
            }
        }

        function dlOf(s) { return s.dl || kid(s.g, null, 'dLbls'); }
        function dlShow(dl) { if (!dl) return false; if (kid(dl, null, 'delete') && v(dl, 'delete', '0') === '1') return false; return v(dl, 'showVal', '0') === '1' || v(dl, 'showPercent', '0') === '1' || v(dl, 'showCatName', '0') === '1'; }

        // ================= TRÒN / VÀNH KHUYÊN =================
        if (isPie) {
            var s0 = series[0], total = 0; s0.vals.forEach(function (x) { if (x > 0) total += x; });
            var cx = (left + right) / 2, cy = (top + bottom) / 2, R = Math.min(right - left, bottom - top) / 2 - 6;
            var hole = kind === 'doughnutChart' ? attrNum(kid(g0, null, 'holeSize'), 'val', 50) / 100 : 0;
            var first = attrNum(kid(g0, null, 'firstSliceAng'), 'val', 0) * Math.PI / 180, a0 = first - Math.PI / 2;
            var dl0 = dlOf(s0);
            s0.vals.forEach(function (x, i) {
                if (!(x > 0)) return;
                var a1 = a0 + x / total * Math.PI * 2, large = a1 - a0 > Math.PI ? 1 : 0;
                function P(r, a) { return [cx + r * Math.cos(a), cy + r * Math.sin(a)]; }
                var p0 = P(R, a0), p1 = P(R, a1), d;
                if (x === total) { d = 'M' + (cx - R) + ',' + cy + 'a' + R + ',' + R + ' 0 1,0 ' + 2 * R + ',0a' + R + ',' + R + ' 0 1,0 ' + (-2 * R) + ',0'; if (hole) { var rr = R * hole; d += 'M' + (cx - rr) + ',' + cy + 'a' + rr + ',' + rr + ' 0 1,1 ' + 2 * rr + ',0a' + rr + ',' + rr + ' 0 1,1 ' + (-2 * rr) + ',0'; } }
                else if (hole) { var q0 = P(R * hole, a0), q1 = P(R * hole, a1); d = 'M' + p0 + 'A' + R + ',' + R + ' 0 ' + large + ',1 ' + p1 + 'L' + q1 + 'A' + R * hole + ',' + R * hole + ' 0 ' + large + ',0 ' + q0 + 'Z'; }
                else d = 'M' + cx + ',' + cy + 'L' + p0 + 'A' + R + ',' + R + ' 0 ' + large + ',1 ' + p1 + 'Z';
                var sl = svgEl('path', { d: d, fill: colorOf(s0, i), stroke: '#fff', 'stroke-width': 1.5, 'fill-rule': 'evenodd' }); svg.appendChild(sl);
                if (dlShow(dl0)) {
                    var am = (a0 + a1) / 2, rl = hole ? R * (1 + hole) / 2 : R * 0.65, lp = P(rl, am), parts = [];
                    if (v(dl0, 'showCatName', '0') === '1') parts.push(cats[i]);
                    if (v(dl0, 'showVal', '0') === '1') parts.push(chartFmt(x, kid(dl0, null, 'numFmt') ? kid(dl0, null, 'numFmt').getAttribute('formatCode') : 'General'));
                    if (v(dl0, 'showPercent', '0') === '1') parts.push(Math.round(x / total * 100) + '%');
                    var dt = chartTxPr(kid(dl0, null, 'txPr'), base.px, baseClr);
                    text(parts.join(', '), lp[0], lp[1] + dt.px * 0.35, { px: dt.px, bold: dt.bold, clr: color(dt.sf, '#fff') });
                }
                a0 = a1;
            });
            return svg;
        }

        // ================= TRỤC =================
        var catAx = kid(plot, null, 'catAx') || kid(plot, null, 'dateAx'), valAx = kid(plot, null, 'valAx');
        var horiz = kind === 'barChart' && v(g0, 'barDir', 'col') === 'bar';
        var grouping = v(g0, 'grouping', kind === 'barChart' ? 'clustered' : 'standard');
        var stacked = /tacked/i.test(grouping), pctStack = /percentStacked/i.test(grouping);
        var barSeries = series.filter(function (s) { return s.kind === 'barChart'; });

        // phạm vi giá trị
        var dmin = 0, dmax = 0, any = false;
        if (stacked) {
            for (var i2 = 0; i2 < nCat; i2++) { var pos = 0, neg = 0; series.forEach(function (s) { var x = s.vals[i2]; if (x == null) return; any = true; if (x >= 0) pos += x; else neg += x; }); dmax = Math.max(dmax, pctStack ? 1 : pos); dmin = Math.min(dmin, pctStack ? 0 : neg); }
        } else series.forEach(function (s) { s.vals.forEach(function (x) { if (x == null) return; any = true; dmax = Math.max(dmax, x); dmin = Math.min(dmin, x); }); });
        if (pctStack) dmax = 1;
        var sc = valAx && kid(valAx, null, 'scaling');
        var smin = sc && kid(sc, null, 'min') ? attrNum(kid(sc, null, 'min'), 'val', 0) : null, smax = sc && kid(sc, null, 'max') ? attrNum(kid(sc, null, 'max'), 'val', 0) : null;
        var vmin = smin, vmax = smax, vstep = valAx && kid(valAx, null, 'majorUnit') ? attrNum(kid(valAx, null, 'majorUnit'), 'val', 0) : 0;
        if (vmin === null || vmax === null || !vstep) {
            var nn = chartNice(vmin !== null ? vmin : dmin, vmax !== null ? vmax : dmax * (kind === 'barChart' || true ? 1.0 : 1), 6);
            if (vmin === null) vmin = nn.min; if (vmax === null) vmax = nn.max; if (!vstep) vstep = nn.step;
        }
        if (vmax <= vmin) vmax = vmin + 1;

        var vTx = chartTxPr(valAx && kid(valAx, null, 'txPr'), base.px, baseClr), cTx = chartTxPr(catAx && kid(catAx, null, 'txPr'), base.px, baseClr);
        var vClr = color(vTx.sf, baseClr), cClr = color(cTx.sf, baseClr);
        var vCode = valAx && kid(valAx, null, 'numFmt') ? kid(valAx, null, 'numFmt').getAttribute('formatCode') : 'General';
        var vDel = valAx && v(valAx, 'delete', '0') === '1', cDel = catAx && v(catAx, 'delete', '0') === '1';
        var ticks = []; for (var tv = vmin; tv <= vmax + vstep * 1e-6; tv += vstep) ticks.push(Math.round(tv / vstep * 1e6) / 1e6 * vstep);
        var vLabW = vDel ? 0 : Math.max.apply(null, ticks.map(function (t) { return chartTextW(chartFmt(t, vCode), vTx.px, false, face); })) + 8;

        // chiều rộng/cao vùng vẽ
        var gapTop = 4, catLabH = 0, catLines = [];
        var pl, pr, pt, pb;
        if (!horiz) {
            pl = left + vLabW + 2; pr = right - 4; pt = top + gapTop + 4;
            var slotW = (pr - pl) / Math.max(1, nCat), maxW = Math.max(20, slotW - 6);
            catLines = cats.map(function (c) {            // tự xuống dòng nhãn nhóm cho vừa bề rộng
                var words = String(c).split(/\s+/), lines = [], cur = '';
                words.forEach(function (w) { var tt = cur ? cur + ' ' + w : w; if (cur && chartTextW(tt, cTx.px, cTx.bold, face) > maxW) { lines.push(cur); cur = w; } else cur = tt; });
                if (cur) lines.push(cur); return lines;
            });
            var nl = Math.max.apply(null, catLines.map(function (l) { return l.length; }).concat([1]));
            catLabH = cDel ? 0 : nl * cTx.px * 1.2 + 8;
            pb = bottom - catLabH - 2;
        } else {
            var cw = Math.max.apply(null, cats.map(function (c) { return chartTextW(String(c), cTx.px, cTx.bold, face); })) + 10;
            pl = left + (cDel ? 0 : cw); pr = right - 8; pt = top + gapTop + 4; pb = bottom - (vDel ? 0 : vTx.px * 1.4 + 6);
        }
        var plotW = pr - pl, plotH = pb - pt;
        function Vp(val) { var f = (val - vmin) / (vmax - vmin); return horiz ? pl + f * plotW : pb - f * plotH; }   // giá trị → toạ độ
        var catSlot = (horiz ? plotH : plotW) / Math.max(1, nCat);
        function Cp(i) { return horiz ? pt + plotH - (i + 0.5) * catSlot : pl + (i + 0.5) * catSlot; }

        // lưới + nhãn trục giá trị
        var mg = valAx && kid(valAx, null, 'majorGridlines');
        ticks.forEach(function (t) {
            var p = Vp(t);
            if (mg) { var st = strokeOf(kid(mg, null, 'spPr')) || { c: '#d9d9d9', w: 1 }; if (!st.none) svg.appendChild(svgEl(horiz ? 'line' : 'line', horiz ? { x1: p, y1: pt, x2: p, y2: pb, stroke: st.c, 'stroke-width': st.w } : { x1: pl, y1: p, x2: pr, y2: p, stroke: st.c, 'stroke-width': st.w })); }
            if (!vDel) { if (horiz) text(chartFmt(t, vCode), p, pb + vTx.px * 1.2 + 2, { px: vTx.px, clr: vClr }); else text(chartFmt(t, vCode), pl - 6, p + vTx.px * 0.35, { px: vTx.px, clr: vClr, anchor: 'end' }); }
        });
        // trục: đường nền (tại giá trị 0 hoặc đáy)
        var zero = Vp(Math.max(vmin, Math.min(0, vmax)));
        var axSt = strokeOf(catAx && kid(catAx, null, 'spPr')) || { c: '#8a8a8a', w: 1 };
        if (!axSt.none) svg.appendChild(svgEl('line', horiz ? { x1: zero, y1: pt, x2: zero, y2: pb, stroke: axSt.c, 'stroke-width': axSt.w } : { x1: pl, y1: zero, x2: pr, y2: zero, stroke: axSt.c, 'stroke-width': axSt.w }));
        // nhãn nhóm
        if (!cDel) cats.forEach(function (c, i) {
            if (horiz) text(String(c), pl - 6, Cp(i) + cTx.px * 0.35, { px: cTx.px, bold: cTx.bold, clr: cClr, anchor: 'end' });
            else catLines[i].forEach(function (ln, k) { text(ln, Cp(i), pb + 4 + cTx.px * 1.0 + k * cTx.px * 1.2, { px: cTx.px, bold: cTx.bold, clr: cClr }); });
        });

        // ================= VẼ CHUỖI =================
        var posAcc = [], negAcc = [], labels = [];
        function addLabel(s, i, x, y, val, pos, shapeBox) {
            var dl = dlOf(s); if (!dlShow(dl)) return;
            var nf = kid(dl, null, 'numFmt'), code = nf ? nf.getAttribute('formatCode') : 'General';
            var dt = chartTxPr(kid(dl, null, 'txPr'), base.px, baseClr);
            var parts = []; if (v(dl, 'showSerName', '0') === '1') parts.push(s.name); if (v(dl, 'showCatName', '0') === '1') parts.push(cats[i]);
            if (v(dl, 'showVal', '0') === '1') parts.push(chartFmt(pctStack ? val : val, code));
            labels.push({ str: parts.join(', '), x: x, y: y, dt: dt, pos: v(dl, 'dLblPos', pos), clr: color(dt.sf, baseClr), shape: shapeBox });
        }
        var bGap = barSeries.length && kid(barSeries[0].g, null, 'gapWidth') ? attrNum(kid(barSeries[0].g, null, 'gapWidth'), 'val', 150) / 100 : 1.5;
        var bOv = barSeries.length && kid(barSeries[0].g, null, 'overlap') ? attrNum(kid(barSeries[0].g, null, 'overlap'), 'val', 0) / 100 : (stacked ? 1 : 0);
        var nB = stacked ? 1 : barSeries.length;
        var bw = catSlot / (nB - (nB - 1) * bOv + bGap), clusterW = bw * (nB - (nB - 1) * bOv);
        var lineIdx = 0;
        series.forEach(function (s) {
            if (s.kind === 'barChart') {
                var bi = stacked ? 0 : barSeries.indexOf(s);
                s.vals.forEach(function (x, i) {
                    if (x == null) return;
                    var a, b, val = x;
                    if (stacked) {
                        var tot = pctStack ? series.reduce(function (acc, q) { return acc + Math.abs(q.vals[i] || 0); }, 0) || 1 : 1;
                        val = pctStack ? x / tot : x;
                        if (val >= 0) { a = posAcc[i] || 0; b = a + val; posAcc[i] = b; } else { a = negAcc[i] || 0; b = a + val; negAcc[i] = b; }
                    } else { a = 0; b = x; }
                    var c0 = Cp(i) + (horiz ? -1 : 1) * 0;   // tâm nhóm
                    var off = -clusterW / 2 + bi * bw * (1 - bOv);
                    var pa = Vp(Math.max(vmin, Math.min(vmax, a))), pbv = Vp(Math.max(vmin, Math.min(vmax, b)));
                    var rect;
                    if (horiz) { var yTop = Cp(i) - (-off) - bw; rect = { x: Math.min(pa, pbv), y: Cp(i) - (off + bw), w: Math.abs(pbv - pa), h: bw }; }
                    else rect = { x: Cp(i) + off, y: Math.min(pa, pbv), w: bw, h: Math.abs(pbv - pa) };
                    var fill = colorOf(s, i), st = strokeOf(s.dpt[i] || s.spPr);
                    var r = svgEl('rect', { x: rect.x, y: rect.y, width: Math.max(0, rect.w), height: Math.max(0, rect.h), fill: fill });
                    if (st && !st.none) { r.setAttribute('stroke', st.c); r.setAttribute('stroke-width', st.w); }
                    svg.appendChild(r);
                    var lx = rect.x + rect.w / 2, ly = rect.y + rect.h / 2;
                    addLabel(s, i, lx, ly, x, stacked ? 'ctr' : 'outEnd', { rect: rect, neg: val < 0, horiz: horiz });
                });
            } else if (s.kind === 'lineChart' || s.kind === 'areaChart') {
                var pts = [], col = colorOf(s, 0), st2 = strokeOf(s.spPr), lw = st2 && st2.w ? st2.w : 2.25 * PT;
                s.vals.forEach(function (x, i) { if (x == null) { pts.push(null); return; } pts.push([horiz ? Vp(x) : Cp(i), horiz ? Cp(i) : Vp(x)]); });
                if (s.kind === 'areaChart') {
                    var d = '', run = []; pts.concat([null]).forEach(function (p) { if (p) run.push(p); else if (run.length) { d += 'M' + run[0][0] + ',' + zero + run.map(function (q) { return 'L' + q[0] + ',' + q[1]; }).join('') + 'L' + run[run.length - 1][0] + ',' + zero + 'Z'; run = []; } });
                    svg.appendChild(svgEl('path', { d: d, fill: col, 'fill-opacity': 0.75 }));
                } else {
                    var dd = '', pen = false; pts.forEach(function (p) { if (!p) { pen = false; return; } dd += (pen ? 'L' : 'M') + p[0] + ',' + p[1]; pen = true; });
                    var smooth = v(s.node, 'smooth', '0') === '1'; void smooth;
                    svg.appendChild(svgEl('path', { d: dd, fill: 'none', stroke: col, 'stroke-width': lw, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
                    var mk = kid(s.node, null, 'marker'), msym = mk ? v(mk, 'symbol', 'circle') : (kid(s.g, null, 'marker') && v(s.g, 'marker', '1') === '0' ? 'none' : 'circle');
                    if (msym !== 'none') pts.forEach(function (p) { if (p) svg.appendChild(svgEl('circle', { cx: p[0], cy: p[1], r: Math.max(3, lw * 1.4), fill: col, stroke: '#fff', 'stroke-width': 1 })); });
                }
                s.vals.forEach(function (x, i) { if (x != null && pts[i]) addLabel(s, i, pts[i][0], pts[i][1], x, 't', { rect: { x: pts[i][0], y: pts[i][1], w: 0, h: 0 }, neg: false, horiz: false }); });
                lineIdx++;
            }
        });
        // nhãn số liệu vẽ sau cùng để nằm trên các cột
        labels.forEach(function (L) {
            var px = L.dt.px, r = L.shape.rect, pos = L.pos, x = L.x, y = L.y, anchor = 'middle', dy = px * 0.35;
            if (L.shape.horiz) {
                if (pos === 'outEnd') { x = L.shape.neg ? r.x - 4 : r.x + r.w + 4; anchor = L.shape.neg ? 'end' : 'start'; }
                else if (pos === 'inEnd') { x = L.shape.neg ? r.x + 4 : r.x + r.w - 4; anchor = L.shape.neg ? 'start' : 'end'; }
                else if (pos === 'inBase') { x = L.shape.neg ? r.x + r.w - 4 : r.x + 4; anchor = L.shape.neg ? 'end' : 'start'; }
            } else {
                if (pos === 'outEnd' || pos === 't') { y = L.shape.neg ? r.y + r.h + px * 1.0 : r.y - 5; dy = 0; }
                else if (pos === 'inEnd') { y = L.shape.neg ? r.y + r.h - 4 : r.y + px * 1.1; dy = 0; }
                else if (pos === 'inBase') { y = L.shape.neg ? r.y + px * 1.1 : r.y + r.h - 4; dy = 0; }
                else if (pos === 'b') { y = r.y + px * 1.4; dy = 0; }
            }
            if (!L.str) return;
            text(L.str, x, y, { px: px, bold: L.dt.bold, clr: L.clr, anchor: anchor, dy: dy });
        });
        return svg;
    };

    Ctx.prototype.renderChart = function (gf, gd, box, inner, fallback) {
        var self = this;
        var cn = desc(gd, 'chart')[0], rid = cn && cn.getAttributeNS(NS_R, 'id');
        var rel = rid && this.slideRels && this.slideRels[rid];
        if (!rel) { fallback(); return; }
        var holder = document.createElement('div');
        holder.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible';
        inner.appendChild(holder);
        this.pending.push(this.deck.zip.xml(rel.target).then(function (cs) {
            var svg = null;
            try { svg = cs ? self.chartSvg(cs, box.w, box.h) : null; } catch (e) { if (window.console) console.error('[pptx] chart:', e && e.message); }
            if (svg) holder.appendChild(svg); else { holder.parentNode && holder.parentNode.removeChild(holder); fallback(); }
        }).catch(function () { holder.parentNode && holder.parentNode.removeChild(holder); fallback(); }));
    };
    // ============================================================ [HẾT PHẦN BỔ SUNG BIỂU ĐỒ]

    // ============================================================ [BỔ SUNG SMARTART]
    // SmartArt lưu kèm một bản vẽ dựng sẵn do PowerPoint sinh ra: ppt/diagrams/drawingN.xml (dsp:drawing → dsp:sp, toạ độ EMU tính từ góc khung).
    // Ta KHÔNG chạy lại bố cục SmartArt (layoutN.xml) mà đọc thẳng bản vẽ đó: mỗi dsp:sp đổi thành <p:sp> thường (hình) + một <p:sp> chỉ có chữ đặt đúng
    // vùng dsp:txXfrm, rồi vẽ bằng renderShape. File không có bản vẽ dựng sẵn (do công cụ khác tạo) → vẫn hiện khung "SmartArt — chưa hỗ trợ".
    var NS_DSP = 'http://schemas.microsoft.com/office/drawing/2008/diagram';
    var NS_DGM = 'http://schemas.openxmlformats.org/drawingml/2006/diagram';
    function smartArtShapes(dsp) {
        var tree = kid(dsp, NS_DSP, 'spTree'), out = [], ser = new XMLSerializer();
        function inner(el) { var t = ''; if (el) for (var n = el.firstChild; n; n = n.nextSibling) t += ser.serializeToString(n); return t; }
        function build(xml) { return parseXml('<p:sp xmlns:p="' + NS_P + '" xmlns:a="' + NS_A + '" xmlns:r="' + NS_R + '">' + xml + '</p:sp>'); }
        function walk(parent) {
            kids(parent).forEach(function (n) {
                if (n.namespaceURI !== NS_DSP) return;
                if (n.localName === 'grpSp') { walk(n); return; }
                if (n.localName !== 'sp') return;
                var spPr = kid(n, NS_DSP, 'spPr'), style = kid(n, NS_DSP, 'style'), tb = kid(n, NS_DSP, 'txBody'), tx = kid(n, NS_DSP, 'txXfrm');
                var nv = '<p:nvSpPr><p:cNvPr id="0" name=""/><p:cNvSpPr/><p:nvPr/></p:nvSpPr>';
                if (spPr && kid(spPr, NS_A, 'xfrm')) out.push(build(nv + '<p:spPr>' + inner(spPr) + '</p:spPr>' + (style ? '<p:style>' + inner(style) + '</p:style>' : '')));
                var hasText = tb && desc(tb, 't').some(function (t) { return t.textContent.trim(); });
                if (hasText) {
                    var xf = tx || (spPr && kid(spPr, NS_A, 'xfrm'));
                    if (!xf) return;
                    var sx = spPr && kid(spPr, NS_A, 'xfrm'), netRot = ((sx ? +sx.getAttribute('rot') || 0 : 0) + (tx ? +tx.getAttribute('rot') || 0 : 0)) % 21600000;   // chữ xoay = góc hình + góc txXfrm (vd. múi xoay 90° + chữ -90° → thẳng đứng)
                    var xfXml = xf.localName === 'txXfrm' ? '<a:xfrm' + (netRot ? ' rot="' + netRot + '"' : '') + '>' + inner(xf) + '</a:xfrm>' : ser.serializeToString(xf);
                    out.push(build(nv + '<p:spPr>' + xfXml + '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom><a:noFill/><a:ln><a:noFill/></a:ln></p:spPr>' +
                        (style ? '<p:style>' + inner(style) + '</p:style>' : '') + '<p:txBody>' + inner(tb) + '</p:txBody>'));
                }
            });
        }
        walk(tree);
        return out;
    }
    Ctx.prototype.renderSmartArt = function (gd, box, inner, fallback) {
        var self = this, rels = this.slideRels || {}, ids = desc(gd, 'relIds')[0], dm = ids && rels[ids.getAttributeNS(NS_R, 'dm')];
        function drawingRel(dataRoot) {      // data.xml nói bản vẽ của nó nằm ở quan hệ nào (dsp:dataModelExt relId); không có thì lấy bản vẽ duy nhất của slide
            var ext = dataRoot && desc(dataRoot, 'dataModelExt')[0], r = ext && rels[ext.getAttribute('relId')];
            if (r && /^diagramDrawing$/.test(r.type)) return r;
            var all = Object.keys(rels).map(function (k) { return rels[k]; }).filter(function (x) { return x.type === 'diagramDrawing'; });
            return all.length === 1 ? all[0] : null;
        }
        var holder = document.createElement('div');
        holder.style.cssText = 'position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible';
        inner.appendChild(holder);
        function giveUp() { if (holder.parentNode) holder.parentNode.removeChild(holder); fallback(); }
        this.pending.push((dm ? this.deck.zip.xml(dm.target).catch(function () { return null; }) : Promise.resolve(null)).then(function (dataRoot) {
            var rel = drawingRel(dataRoot);
            if (!rel) { giveUp(); return null; }
            return self.deck.zip.xml(rel.target).then(function (dsp) {
                var shapes = dsp ? smartArtShapes(dsp) : [];
                if (!shapes.length) { giveUp(); return null; }
                var n0 = self.pending.length;
                shapes.forEach(function (sp) { try { self.renderShape(sp, holder, true); } catch (e) { if (window.console) console.warn('[pptx] SmartArt:', e && e.message); } });
                return Promise.all(self.pending.slice(n0));
            });
        }).catch(function (e) { if (window.console) console.warn('[pptx] SmartArt:', e && e.message); giveUp(); }));
    };
    // ============================================================ [HẾT PHẦN BỔ SUNG SMARTART]

    Ctx.prototype.renderFrame = function (gf, box, inner) {
        var gd = path(gf, 'a:graphic', 'a:graphicData');
        var tbl = gd && kid(gd, NS_A, 'tbl');
        if (tbl) { this.renderTable(tbl, box, inner); return; }
        // Đối tượng OLE (vd. Paint.Picture, Equation…): file lưu sẵn ảnh xem trước dạng <p:pic> trong mc:Fallback → vẽ ảnh đó
        // (trước đây hiện khung xám "Đối tượng nhúng — chưa hỗ trợ").
        var oPic = gd && desc(gd, 'pic')[0];
        if (oPic) { this.renderPicture(oPic, box, inner); return; }
        var uri = gd ? (gd.getAttribute('uri') || '') : '';
        var showBox = function () {
            var ph = document.createElement('div');
            ph.style.cssText = 'position:absolute;inset:0;border:1px dashed rgba(100,100,100,.5);background:rgba(240,240,240,.6);display:flex;align-items:center;justify-content:center;color:#6b7280;font:14px sans-serif;text-align:center;padding:8px';
            ph.textContent = /chart/.test(uri) ? '(Biểu đồ — chưa hỗ trợ hiển thị)' : /diagram/.test(uri) ? '(SmartArt — chưa hỗ trợ hiển thị)' : '(Đối tượng nhúng — chưa hỗ trợ hiển thị)';
            inner.appendChild(ph);
        };
        // [BỔ SUNG] biểu đồ → vẽ SVG; không vẽ được thì rơi về khung báo như cũ
        if (/chart/.test(uri)) { this.renderChart(gf, gd, box, inner, showBox); return; }
        // [BỔ SUNG] SmartArt → vẽ bản vẽ dựng sẵn (ppt/diagrams/drawingN.xml); không có / lỗi thì rơi về khung báo như cũ
        if (/diagram/.test(uri)) { this.renderSmartArt(gd, box, inner, showBox); return; }
        showBox();
    };

    Ctx.prototype.renderTable = function (tbl, box, inner) {
        var self = this;
        var cols = kids(kid(tbl, NS_A, 'tblGrid'), NS_A, 'gridCol').map(function (c) { return attrNum(c, 'w', 0) / EMU; });
        var pr = kid(tbl, NS_A, 'tblPr');
        var firstRow = pr && pr.getAttribute('firstRow') === '1', band = pr && pr.getAttribute('bandRow') === '1';
        var table = document.createElement('table');
        table.style.cssText = 'position:absolute;left:0;top:0;border-collapse:collapse;table-layout:fixed;width:' + cols.reduce(function (a, b) { return a + b; }, 0) + 'px';
        var cg = document.createElement('colgroup');
        cols.forEach(function (w) { var c = document.createElement('col'); c.style.width = w + 'px'; cg.appendChild(c); });
        table.appendChild(cg);
        var accent = this.T();
        var acc1 = readColor({ localName: 'schemeClr', firstElementChild: null, getAttribute: function () { return 'accent1'; }, hasAttribute: function () { return true; } }, accent);
        var fakeShape = document.createElement('div');
        kids(tbl, NS_A, 'tr').forEach(function (tr, ri) {
            var row = document.createElement('tr');
            row.style.height = (attrNum(tr, 'h', 0) / EMU) + 'px';
            kids(tr, NS_A, 'tc').forEach(function (tc) {
                if (tc.getAttribute('hMerge') === '1' || tc.getAttribute('vMerge') === '1') return;
                var td = document.createElement('td');
                if (tc.hasAttribute('gridSpan')) td.colSpan = num(tc.getAttribute('gridSpan'), 1);
                if (tc.hasAttribute('rowSpan')) td.rowSpan = num(tc.getAttribute('rowSpan'), 1);
                td.style.cssText = 'padding:3px 6px;vertical-align:top;overflow:hidden;border:1px solid rgba(255,255,255,.9);box-sizing:border-box';
                var tcPr = kid(tc, NS_A, 'tcPr');
                var sf = tcPr && kid(tcPr, NS_A, 'solidFill');
                var bg = sf ? readColor(sf, self.T()) : null;
                var isHead = firstRow && ri === 0;
                var white = false;
                if (!bg && pr && pr.getAttribute('tableStyleId') !== undefined) {
                    if (isHead) { bg = acc1; white = true; }
                    else if (band) { bg = { rgb: acc1.rgb.map(function (x) { return Math.round(x * (ri % 2 ? 0.2 : 0.4) + 255 * (ri % 2 ? 0.8 : 0.6)); }), a: 1 }; }
                    else bg = { rgb: acc1.rgb.map(function (x) { return Math.round(x * 0.2 + 204); }), a: 1 };
                }
                if (bg) td.style.background = css(bg);
                if (tcPr && tcPr.getAttribute('anchor') === 'ctr') td.style.verticalAlign = 'middle';
                // chữ trong ô: dùng renderText với shape giả
                var txb = kid(tc, NS_A, 'txBody');
                if (txb) {
                    var fake = document.createElementNS(NS_P, 'p:sp');
                    var cloned = txb.cloneNode(true);
                    fake.appendChild(document.createElementNS(NS_P, 'p:spPr'));
                    var tb2 = document.createElementNS(NS_P, 'p:txBody');
                    while (cloned.firstChild) tb2.appendChild(cloned.firstChild);
                    fake.appendChild(tb2);
                    var t = self.renderText(fake, { w: 0, h: 0 }, null);
                    if (t) {
                        t.style.cssText = 'position:static;display:block;padding:0;width:auto;height:auto';
                        if (white) t.querySelectorAll('span').forEach(function (s) { s.style.color = '#fff'; s.style.fontWeight = '700'; });
                        td.appendChild(t);
                    }
                }
                row.appendChild(td);
            });
            table.appendChild(row);
        });
        inner.appendChild(table);
    };

    // --- Nền ---
    Ctx.prototype.renderBackground = function (stageEl, W, H) {
        var self = this;
        var sources = [this.slide.root, this.layout.root, this.master.root];
        for (var i = 0; i < sources.length; i++) {
            var bg = path(sources[i], 'p:cSld', 'p:bg');
            if (!bg) continue;
            var pr = kid(bg, NS_P, 'bgPr'), ref = kid(bg, NS_P, 'bgRef');
            if (pr) {
                var sf = kid(pr, NS_A, 'solidFill'), gf = kid(pr, NS_A, 'gradFill'), bf = kid(pr, NS_A, 'blipFill');
                if (sf) { stageEl.style.background = css(readColor(sf, this.T())); return; }
                if (gf) { stageEl.style.background = this.cssGradient(gf); return; }
                if (bf) {
                    var blip = kid(bf, NS_A, 'blip'), rid = blip && blip.getAttributeNS(NS_R, 'embed');
                    var rels = sources[i] === this.slide.root ? this.slideRels : sources[i] === this.layout.root ? this.layout.rels : this.master.rels;
                    if (rels && rels[rid]) this.pending.push(this.deck.zip.blobUrl(rels[rid].target).then(function (u) { if (u) stageEl.style.background = 'url("' + u + '") 0 0/100% 100% no-repeat'; }));
                    return;
                }
            } else if (ref) {
                var idx = num(ref.getAttribute('idx'), 1001), clr = readColor(ref, this.T());
                var st = this.theme.bgFills && this.theme.bgFills[idx - 1001];
                if (st && st.localName === 'solidFill') { stageEl.style.background = css(readColor(st, this.T(clr))); return; }
                if (st && st.localName === 'gradFill') { stageEl.style.background = this.cssGradient(st, clr); return; }
                if (clr) { stageEl.style.background = css(clr); return; }
            }
        }
        stageEl.style.background = '#fff';
    };
    Ctx.prototype.cssGradient = function (gf, phClr) {
        var self = this;
        var stops = kids(kid(gf, NS_A, 'gsLst'), NS_A, 'gs').map(function (s) { return css(readColor(s, self.T(phClr))) + ' ' + (attrNum(s, 'pos', 0) / 1000) + '%'; });
        var lin = kid(gf, NS_A, 'lin'), pathN = kid(gf, NS_A, 'path');
        if (pathN) return 'radial-gradient(circle at 50% 50%, ' + stops.join(',') + ')';
        return 'linear-gradient(' + ((lin ? attrNum(lin, 'ang', 0) / 60000 : 90) + 90) + 'deg,' + stops.join(',') + ')';
    };

    /** Dựng 1 slide thành DOM (lazy, lưu cache). */
    function renderSlide(deck, slide, player) {
        if (slide.rendered) return slide.rendered;
        slide.rendered = (function () {
            var ctx = new Ctx(deck, slide, player);
            ctx.slideRels = slide.rels;
            var root = document.createElement('div');
            root.className = 'pp-slide';
            root.style.cssText = 'position:absolute;left:0;top:0;width:' + deck.width + 'px;height:' + deck.height + 'px;overflow:hidden;transform-origin:0 0';
            ctx.renderBackground(root, deck.width, deck.height);
            // master → layout → slide (bỏ placeholder của master/layout)
            function layer(shapes, rels) {
                var c = new Ctx(deck, slide, player); c.slideRels = rels;
                shapes.forEach(function (s) {
                    if (phInfo(s)) return;
                    var el = c.renderShape(s, root, { nomap: true });
                });
                ctx.pending = ctx.pending.concat(c.pending);
            }
            var showMaster = slide.layout.root.getAttribute('showMasterSp') !== '0' && slide.root.getAttribute('showMasterSp') !== '0';
            if (showMaster) layer(ctx.masterShapes, slide.master.rels);
            layer(ctx.layoutShapes, slide.layout.rels);
            kids(path(slide.root, 'p:cSld', 'p:spTree')).forEach(function (s) {
                if (s.namespaceURI === NS_P && /^(sp|pic|grpSp|graphicFrame|cxnSp)$/.test(s.localName)) ctx.renderShape(s, root);
            });
            return Promise.all(ctx.pending).then(function () { return { el: root, spMap: ctx.spMap }; });
        })();
        return slide.rendered;
    }

    // ------------------------------------------------------------
    // Chuyển cảnh (chạy)
    // ------------------------------------------------------------
    var EASE = 'cubic-bezier(.4,0,.2,1)';
    function dirVec(dir) { return { l: [-1, 0], r: [1, 0], u: [0, -1], d: [0, 1], lu: [-1, -1], ru: [1, -1], ld: [-1, 1], rd: [1, 1] }[dir] || [-1, 0]; }

    function runTransition(tr, fromEl, toEl, W, H, done) {
        var anims = [], dur = tr.dur || 750, finished = false;
        function end() { if (finished) return; finished = true; anims.forEach(function (a) { try { a.cancel(); } catch (e) { } }); done(); }
        function an(el, kf, opt) { var a = el.animate(kf, Object.assign({ duration: dur, easing: EASE, fill: 'both' }, opt || {})); anims.push(a); return a; }
        var type = tr.type, v = dirVec(tr.dir);
        if (type === 'random') type = ['fade', 'push', 'wipe', 'zoom', 'circle', 'cover'][Math.floor(Math.random() * 6)];
        var last = null;
        switch (type) {
            case 'cut': end(); return { finish: end };
            case 'push':
                // dir = hướng CHUYỂN ĐỘNG (u: đẩy lên → slide cũ đi lên, slide mới từ dưới vào)
                an(fromEl, [{ transform: 'translate(0,0)' }, { transform: 'translate(' + (v[0] * W) + 'px,' + (v[1] * H) + 'px)' }]);
                last = an(toEl, [{ transform: 'translate(' + (-v[0] * W) + 'px,' + (-v[1] * H) + 'px)' }, { transform: 'translate(0,0)' }]);
                break;
            case 'cover':
                last = an(toEl, [{ transform: 'translate(' + (-v[0] * W) + 'px,' + (-v[1] * H) + 'px)' }, { transform: 'translate(0,0)' }]);
                break;
            case 'pull':
                toEl.style.zIndex = '0'; fromEl.style.zIndex = '1';
                last = an(fromEl, [{ transform: 'translate(0,0)' }, { transform: 'translate(' + (v[0] * W) + 'px,' + (v[1] * H) + 'px)' }]);
                break;
            case 'wipe': {
                var s0 = { r: 'inset(0 100% 0 0)', l: 'inset(0 0 0 100%)', d: 'inset(0 0 100% 0)', u: 'inset(100% 0 0 0)' }[tr.dir] || 'inset(0 100% 0 0)';
                last = an(toEl, [{ clipPath: s0 }, { clipPath: 'inset(0 0 0 0)' }]);
                break;
            }
            case 'split': {
                var vert = tr.orient === 'vert', out = tr.dir !== 'in';
                var a0 = vert ? 'inset(0 50% 0 50%)' : 'inset(50% 0 50% 0)', a1 = 'inset(0 0 0 0)';
                last = an(toEl, out ? [{ clipPath: a0 }, { clipPath: a1 }] : [{ clipPath: a1 }, { clipPath: a1 }]);
                if (!out) { toEl.style.zIndex = '0'; fromEl.style.zIndex = '1'; last = an(fromEl, [{ clipPath: a1 }, { clipPath: a0 }]); }
                break;
            }
            case 'zoom':
                if (tr.dir === 'out') { toEl.style.zIndex = '0'; fromEl.style.zIndex = '1'; last = an(fromEl, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(0.1)', opacity: 0 }]); }
                else { last = an(toEl, [{ transform: 'scale(0.1)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }], { transformOrigin: '50% 50%' }); toEl.style.transformOrigin = '50% 50%'; }
                break;
            case 'circle':
                last = an(toEl, [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }]); break;
            case 'diamond':
                last = an(toEl, [{ clipPath: 'polygon(50% 50%,50% 50%,50% 50%,50% 50%)' }, { clipPath: 'polygon(50% -50%,150% 50%,50% 150%,-50% 50%)' }]); break;
            case 'plus':
                last = an(toEl, [{ clipPath: 'polygon(50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%)' },
                    { clipPath: 'polygon(33% 0,67% 0,67% 33%,100% 33%,100% 67%,67% 67%,67% 100%,33% 100%,33% 67%,0 67%,0 33%,33% 33%)' }]);
                break;
            case 'fade': default:
                if (tr.thruBlk) {
                    fromEl.parentNode.style.background = '#000';
                    an(fromEl, [{ opacity: 1 }, { opacity: 0 }], { duration: dur / 2 });
                    last = an(toEl, [{ opacity: 0 }, { opacity: 0 }, { opacity: 1 }], { offset: undefined });
                } else last = an(toEl, [{ opacity: 0 }, { opacity: 1 }]);
        }
        if (last) last.onfinish = end;
        var safety = setTimeout(end, dur + 500);
        return { finish: function () { clearTimeout(safety); end(); } };
    }

    // ------------------------------------------------------------
    // Hiệu ứng (chạy)
    // ------------------------------------------------------------
    function fmtPx(n) { return Math.round(n * 100) / 100 + 'px'; }


    // ------------------------------------------------------------
    // Hiệu ứng dạng mặt nạ: Blinds, Checkerboard, Random Bars, Strips, Wedge, Wheel.
    // Dùng thuộc tính CSS đã đăng ký (--ppP phần trăm, --ppA góc) để Web Animations nội suy được trong mask-image.
    // ------------------------------------------------------------
    var maskReady = null;
    function maskSupported() {
        if (maskReady !== null) return maskReady;
        maskReady = false;
        try {
            if (global.CSS && CSS.registerProperty && CSS.supports && (CSS.supports('mask-image', 'linear-gradient(#000,#000)') || CSS.supports('-webkit-mask-image', 'linear-gradient(#000,#000)'))) {
                [{ name: '--ppP', syntax: '<percentage>', initialValue: '0%' }, { name: '--ppA', syntax: '<angle>', initialValue: '0deg' }].forEach(function (d) {
                    try { CSS.registerProperty({ name: d.name, syntax: d.syntax, inherits: false, initialValue: d.initialValue }); } catch (e) { /* đã đăng ký rồi */ }
                });
                maskReady = true;
            }
        } catch (e) { maskReady = false; }
        return maskReady;
    }
    function maskEffect(id, st) {
        if (!maskSupported()) return null;
        var img, prop, p0, p1;
        if (id === 3 || id === 5 || id === 14) {            // blinds / checkerboard / random bars: các thanh mở dần
            var dir = (st === 10 || (id !== 3 && st === 5)) ? 'to bottom' : 'to right';
            if (id === 3 && st === 5) dir = 'to right';
            var per = id === 14 ? 6.25 : 12.5;
            img = 'repeating-linear-gradient(' + dir + ', #000 0, #000 var(--ppP), transparent var(--ppP), transparent ' + per + '%)';
            prop = '--ppP'; p0 = '0%'; p1 = per + '%';
        } else if (id === 18) {                             // strips: thanh chéo
            var ang = (st === 3 || st === 12) ? '45deg' : '135deg';
            img = 'repeating-linear-gradient(' + ang + ', #000 0, #000 var(--ppP), transparent var(--ppP), transparent 10%)';
            prop = '--ppP'; p0 = '0%'; p1 = '10%';
        } else if (id === 20) {                             // wedge: mở từ giữa-trên ra hai bên
            img = 'conic-gradient(from calc(0deg - var(--ppA)) at 50% 50%, #000 0deg, #000 calc(2 * var(--ppA)), transparent calc(2 * var(--ppA)))';
            prop = '--ppA'; p0 = '0deg'; p1 = '180deg';
        } else {                                            // wheel (21): st = số nan quạt (1,2,3,4,8)
            var n = [1, 2, 3, 4, 8].indexOf(st) >= 0 ? st : 1;
            img = 'repeating-conic-gradient(from 0deg at 50% 50%, #000 0deg, #000 var(--ppA), transparent var(--ppA), transparent ' + (360 / n) + 'deg)';
            prop = '--ppA'; p0 = '0deg'; p1 = (360 / n) + 'deg';
        }
        var k0 = { maskImage: img, webkitMaskImage: img }, k1 = { maskImage: img, webkitMaskImage: img };
        k0[prop] = p0; k1[prop] = p1;
        return { kf: [k0, k1] };
    }

    function effectKeyframes(e, el, W, H) {
        // trả về { kf: [...], opt:{...}, persist: fn|null } — kf mô tả trạng thái BẮT ĐẦU → KẾT THÚC của entr (exit sẽ đảo chiều)
        var left = el.offsetLeft, top = el.offsetTop, w = el.offsetWidth, h = el.offsetHeight;
        var id = e.preset, st = e.subtype;
        var from = function (st2) {   // 1 top, 2 right, 4 bottom, 8 left
            var dx = 0, dy = 0;
            if (st2 & 8) dx = -(left + w); if (st2 & 2) dx = W - left;
            if (st2 & 1) dy = -(top + h); if (st2 & 4) dy = H - top;
            return 'translate(' + fmtPx(dx) + ',' + fmtPx(dy) + ')';
        };
        switch (id) {
            case 1: return { kf: [{ opacity: 0 }, { opacity: 0, offset: 0.99 }, { opacity: 1 }], dur: 1, appear: true };   // ẩn tới đúng lúc bắt đầu (delay) rồi hiện hẳn
            case 2: return { kf: [{ transform: from(st || 4) }, { transform: 'translate(0,0)' }] };
            case 3: case 5: case 14: case 18: case 20: case 21: {    // blinds / checkerboard / random bars / strips / wedge / wheel → mặt nạ (mask) động; trình duyệt cũ không có → fade
                var mk = maskEffect(id, st);
                return mk || { kf: [{ opacity: 0 }, { opacity: 1 }] };
            }
            case 4: return { kf: [{ clipPath: st === 32 ? 'inset(0)' : 'inset(50%)' }, { clipPath: 'inset(0%)' }] };
            case 6: return { kf: [{ clipPath: 'circle(0% at 50% 50%)' }, { clipPath: 'circle(75% at 50% 50%)' }] };
            case 8: return { kf: [{ clipPath: 'polygon(50% 50%,50% 50%,50% 50%,50% 50%)' }, { clipPath: 'polygon(50% -50%,150% 50%,50% 150%,-50% 50%)' }] };
            case 13: return { kf: [{ clipPath: 'polygon(50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%,50% 50%)' }, { clipPath: 'polygon(33% 0,67% 0,67% 33%,100% 33%,100% 67%,67% 67%,67% 100%,33% 100%,33% 67%,0 67%,0 33%,33% 33%)' }] };
            case 22: case 12: {      // wipe / peek in
                var m = { 1: 'inset(0 0 100% 0)', 2: 'inset(0 0 0 100%)', 4: 'inset(100% 0 0 0)', 8: 'inset(0 100% 0 0)' };
                return { kf: [{ clipPath: m[st] || m[8] }, { clipPath: 'inset(0 0 0 0)' }] };
            }
            case 16: return { kf: [{ clipPath: (st & 16 || st === 26 || st === 10) ? 'inset(0 50% 0 50%)' : 'inset(50% 0 50% 0)' }, { clipPath: 'inset(0 0 0 0)' }] };
            case 17: return { kf: [{ transform: 'scale(0,1)' }, { transform: 'scale(1,1)' }] };
            case 7: return { kf: [{ transform: 'translateX(' + fmtPx(-30) + ')', opacity: 0 }, { transform: 'translateX(0)', opacity: 1 }] };
            case 10: return { kf: [{ opacity: 0 }, { opacity: 1 }] };
            case 23: case 53: return { kf: [{ transform: 'scale(0.01)', opacity: 0 }, { transform: 'scale(1)', opacity: 1 }] };
            case 26: return { kf: [{ transform: 'scale(0.3)', opacity: 0 }, { transform: 'scale(1.08)', opacity: 1, offset: 0.7 }, { transform: 'scale(1)', opacity: 1 }] };
            default: return { kf: [{ opacity: 0 }, { opacity: 1 }] };
        }
    }

    function targetEls(e, spMap) {
        var el = spMap[e.spid];
        if (!el) return [];
        if (e.para) {
            var ps = el.querySelectorAll('.pp-p'), out = [];
            for (var i = e.para[0]; i <= e.para[1]; i++) if (ps[i]) out.push(ps[i]);
            return out.length ? out : [el];
        }
        return [el];
    }

    // ------------------------------------------------------------
    // Player
    // ------------------------------------------------------------
    // ============================================================
    // [BỔ SUNG] ĐỌC LỜI GIẢNG TIẾNG VIỆT khi chạy từng hiệu ứng (Web Speech API, giọng vi-VN của trình duyệt)
    //   Lời giảng lấy từ Ghi chú slide (xem loadNarration). Chia câu để Chrome không cắt giữa chừng khi đoạn dài.
    // ============================================================
    // [BỔ SUNG] Thứ tự: (1) giọng TTS có sẵn của trình duyệt; (2) nếu thiếu giọng ngôn ngữ đó → đọc trực tiếp bằng Google Dịch (trình duyệt tự tải, không qua server).
    //   Tắt (2) bằng new Player(el, deck, { googleTts: false }) hoặc window.PPTX_GOOGLE_TTS = false.
    var Narrator = (function () {
        var synth = (typeof window !== 'undefined' && window.speechSynthesis) || null;
        var keep = [], tok = 0, warned = {}, api = null, audio = null;
        var cfg = { google: true };
        /** Thẻ <audio> KHÔNG có thuộc tính referrerPolicy → tạo nó trong iframe ẩn có <meta name="referrer" content="no-referrer"> để Google Dịch không thấy địa chỉ trang (nếu thấy, nó thường từ chối). */
        var frame = null, frameReady = null;
        function audioCtor(cb) {
            if (typeof document === 'undefined' || !document.body) return cb(Audio);
            if (!frame) {
                frame = document.createElement('iframe');
                frame.setAttribute('aria-hidden', 'true'); frame.tabIndex = -1;
                frame.style.cssText = 'position:fixed;width:0;height:0;border:0;opacity:0;pointer-events:none';
                frameReady = new Promise(function (res) {
                    frame.addEventListener('load', function () { res(true); });
                    setTimeout(function () { res(false); }, 1500);
                });
                frame.srcdoc = '<!doctype html><meta name="referrer" content="no-referrer"><title>tts</title>';
                document.body.appendChild(frame);
            }
            frameReady.then(function (ok) {
                var C = null; try { C = ok && frame.contentWindow && frame.contentWindow.Audio; } catch (e) { /* bỏ qua */ }
                cb(C || Audio);
            });
        }
        function stop() {
            tok++; keep.length = 0;
            if (audio) { try { audio.pause(); } catch (e) { /* bỏ qua */ } audio = null; }
            try { if (synth && (synth.speaking || synth.pending)) synth.cancel(); } catch (e) { /* bỏ qua */ }
        }
        /** lang: mã ngôn ngữ (vi, en, zh, ja, de, …; không ghi thì đoán theo chữ). */
        function speak(text, lang) {
            stop();
            if (!text) return false;
            var canSpeech = !!synth && typeof window.SpeechSynthesisUtterance !== 'undefined';
            var tag = Lang.norm(lang || Lang.detect(text)), my = tok;
            if (!canSpeech && typeof Audio === 'undefined') return false;

            function viaSpeech(voice) {
                if (!canSpeech || my !== tok) return;
                var parts = (String(text).match(/[^.!?:;。！？；：\n]+[.!?:;。！？；：]?/g) || [String(text)]).map(function (x) { return x.trim(); }).filter(Boolean);
                setTimeout(function () {                  // Chrome: cancel() rồi speak() ngay dễ bị nuốt → hoãn nhẹ
                    if (my !== tok) return;
                    parts.forEach(function (x) {
                        var u = new window.SpeechSynthesisUtterance(x);
                        u.lang = Lang.locale(tag);
                        if (voice) { u.voice = voice; if (voice.lang) u.lang = voice.lang; }
                        u.rate = Lang.base(tag) === 'vi' ? 0.95 : 1;
                        keep.push(u); synth.speak(u);
                    });
                }, 80);
            }
            function noVoice(vs) {
                if (warned[tag]) return;
                warned[tag] = true;
                if (global.console) console.warn('[pptxPlayer] Không có giọng ' + Lang.name(tag) + ' (' + Lang.locale(tag) + ') trong trình duyệt và không tải được từ Google Dịch. Giọng sẵn có:', (vs || []).map(function (v) { return v.name + ' [' + v.lang + ']'; }));
                if (api && api.onNoVoice) api.onNoVoice(tag);
            }
            /** Đọc TRỰC TIẾP bằng giọng Google Dịch: trình duyệt của người dùng tải thẳng từ Google (không đi qua server/VPS → không tốn băng thông). Chia đoạn ≤180 ký tự, phát nối tiếp. */
            function playGoogle(fail) {
                var tl = Lang.base(tag) === 'zh' ? (/TW|HK|Hant/i.test(tag) ? 'zh-TW' : 'zh-CN') : Lang.base(tag);
                var chunks = [], buf = '';
                (String(text).match(/[^.!?:;。！？；：\n]+[.!?:;。！？；：]?/g) || [String(text)]).forEach(function (sn) {
                    sn = sn.trim(); if (!sn) return;
                    while (sn.length > 180) {                       // câu quá dài: cắt ở dấu phẩy/khoảng trắng gần nhất
                        var cut = Math.max(sn.lastIndexOf(',', 180), sn.lastIndexOf('，', 180), sn.lastIndexOf(' ', 180));
                        if (cut < 60) cut = 180;
                        if (buf) { chunks.push(buf); buf = ''; }
                        chunks.push(sn.slice(0, cut + 1).trim()); sn = sn.slice(cut + 1).trim();
                    }
                    if (!sn) return;
                    if ((buf + ' ' + sn).length <= 180) buf = buf ? buf + ' ' + sn : sn; else { if (buf) chunks.push(buf); buf = sn; }
                });
                if (buf) chunks.push(buf);
                if (!chunks.length || typeof Audio === 'undefined') return fail();
                var failed = false, good = 0;
                var ENDPOINTS = [                                   // thử lần lượt; địa chỉ nào chạy được thì nhớ cho các khúc sau
                    function (q) { return 'https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=' + tl + '&q=' + q; },
                    function (q) { return 'https://translate.googleapis.com/translate_tts?ie=UTF-8&client=gtx&tl=' + tl + '&q=' + q; },
                    function (q) { return 'https://translate.google.com/translate_tts?ie=UTF-8&client=gtx&tl=' + tl + '&q=' + q; }
                ];
                audioCtor(function (C) { (function next(i) {
                    if (my !== tok || i >= chunks.length) return;
                    (function tryUrl(k, tried) {
                        if (my !== tok) return;
                        var a = new C(), done = false, q = encodeURIComponent(chunks[i]);
                        function step(err, why) {
                            if (done) return; done = true; if (audio === a) audio = null;
                            if (!err) { good = k; return next(i + 1); }
                            if (global.console) console.warn('[pptxPlayer] Google TTS lỗi (' + why + '): ' + ENDPOINTS[k]('…'));
                            if (why !== 'NotAllowedError' && tried + 1 < ENDPOINTS.length) return tryUrl((k + 1) % ENDPOINTS.length, tried + 1);
                            if (i === 0) { if (!failed) { failed = true; fail(); } return; }
                            next(i + 1);
                        }
                        audio = a; a.preload = 'auto';
                        a.onended = function () { step(false); };
                        a.onerror = function () { step(true, 'MediaError ' + (a.error ? a.error.code : '?')); };
                        a.src = ENDPOINTS[k](q);
                        var p = a.play();
                        if (p && p.catch) p.catch(function (e) { var n = e && e.name; if (n === 'AbortError' || n === 'NotSupportedError') return; step(true, n || 'play'); });
                    })(good, 0);
                })(0); });
            }
            function go(vs) {
                if (my !== tok) return;
                var voice = canSpeech ? Lang.pick(vs, tag) : null;
                if (voice) return viaSpeech(voice);                       // 1) giọng của trình duyệt
                if (!cfg.google) { noVoice(vs); return viaSpeech(null); }
                playGoogle(function () { noVoice(vs); viaSpeech(null); });  // 2) Google Dịch; lỗi → báo thiếu giọng
            }
            if (canSpeech) Lang.loadVoices(synth).then(go); else go([]);
            return true;
        }
        api = { speak: speak, stop: stop, supported: !!synth || typeof Audio !== 'undefined', onNoVoice: null, config: cfg };
        return api;
    })();

    function Player(container, deck, opts) {
        this.container = container; this.deck = deck; this.opts = opts || {};
        this.narration = this.opts.narration !== false;                 // [BỔ SUNG] false = tắt đọc lời giảng ngay từ đầu
        Narrator.config.google = this.opts.googleTts === false || global.PPTX_GOOGLE_TTS === false ? false : true;   // đọc trực tiếp bằng Google Dịch khi thiếu giọng
        try { if (global.localStorage && global.localStorage.getItem('pp_narration') === '0') this.narration = false; } catch (e) { /* bỏ qua */ }
        this.cur = -1; this.step = 0; this.live = []; this.busy = false; this.timers = [];
        this.autoAdvance = !!this.opts.autoAdvance;
        container.classList.add('pp-container');
        this.frame = document.createElement('div');
        this.frame.className = 'pp-frame';
        this.frame.style.cssText = 'position:relative;overflow:hidden;background:#000;margin:auto;flex:none;transform-origin:0 0';
        this.fh = deck.height; this.textScale = Number(this.opts.textScale) || 1;   // fh: chiều cao khung (cao hơn slide khi chữ phóng to quá khung)
        this.frame.style.width = deck.width + 'px'; this.frame.style.height = deck.height + 'px';
        container.appendChild(this.frame);
        this._mkNarrBtn();
        this.scale = 1; this.zoom = Math.max(0.25, Math.min(4, Number(this.opts.zoom) || 1));
        this.resize();
        var self = this;
        this._ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(function () { self.resize(); }) : null;
        if (this._ro) this._ro.observe(container);
    }

    /** [BỔ SUNG] Nút 🔊/🔇 bật–tắt đọc lời giảng (chỉ hiện khi file có lời giảng trong Ghi chú). Bấm nút không làm chuyển slide. */
    Player.prototype._mkNarrBtn = function () {
        var self = this, has = this.deck.slides.some(function (sl) { return !!sl.narr; });
        if (!has || !Narrator.supported) return;
        var b = document.createElement('div');
        b.style.cssText = 'position:absolute;right:16px;bottom:14px;width:46px;height:46px;border-radius:50%;background:rgba(27,42,71,.85);color:#fff;font:22px/46px sans-serif;text-align:center;user-select:none;box-shadow:0 2px 8px rgba(0,0,0,.35)';
        makeButton(b, 'Bật/tắt đọc lời giảng', function () { self.setNarration(!self.narration); });
        b.style.zIndex = '50';
        this._narrBtn = b; this.frame.appendChild(b); this._paintNarrBtn();
        Narrator.onNoVoice = function (lang) {
            var nm = Lang.name(lang);
            self._toast('Máy chưa có giọng ' + nm + ' và không tải được giọng đọc trực tiếp từ Google (có thể mạng chặn translate.google.com). Hãy dùng Microsoft Edge / cài thêm giọng ' + nm + ' trong Windows.');
        };
    };
    Player.prototype._toast = function (msg) {
        var t = document.createElement('div');
        t.style.cssText = 'position:absolute;left:50%;bottom:20px;transform:translateX(-50%);max-width:70%;padding:10px 16px;border-radius:10px;background:rgba(0,0,0,.85);color:#fff;font:15px/1.4 sans-serif;z-index:60;text-align:center';
        t.textContent = msg; this.frame.appendChild(t);
        setTimeout(function () { if (t.parentNode) t.parentNode.removeChild(t); }, 9000);
    };
    Player.prototype._paintNarrBtn = function () {
        if (!this._narrBtn) return;
        this._narrBtn.textContent = this.narration ? '🔊' : '🔇';
        this._narrBtn.title = this.narration ? 'Đang bật đọc lời giảng (bấm để tắt)' : 'Đang tắt đọc lời giảng (bấm để bật)';
    };
    Player.prototype.setNarration = function (on) {
        this.narration = !!on;
        try { if (global.localStorage) global.localStorage.setItem('pp_narration', on ? '1' : '0'); } catch (e) { /* bỏ qua */ }
        this._paintNarrBtn();
        if (!on) Narrator.stop(); else this._narrate(this.step);
        return this.narration;
    };
    /** Đọc lời giảng của bước `key` (0 = mở slide, N = bấm lần N) trên slide hiện tại. Không có lời → dừng tiếng cũ. */
    Player.prototype._narrate = function (key) {
        var sl = this.deck.slides[this.cur];
        if (!this.narration || !sl || !sl.narr || !sl.narr[key]) { Narrator.stop(); return; }
        Narrator.speak(sl.narr[key].t, sl.narr[key].lang);
    };

    Player.prototype.resize = function () {
        var c = this.container, W = this.deck.width, H = this.fh || this.deck.height;
        var cw = c.clientWidth, ch = c.clientHeight;
        if (!cw || !ch) return;
        var s = (H > this.deck.height ? cw / W : Math.min(cw / W, ch / H)) * (this.zoom || 1);   // slide bị kéo dài (chữ to) → vừa chiều ngang, cuộn dọc      // zoom 1 = vừa khung; > 1 = to hơn khung (khung tự cuộn)
        this.scale = s;
        this.frame.style.transform = 'scale(' + s + ')';
        this.frame.style.marginLeft = Math.max(0, (cw - W * s) / 2) + 'px';
        this.frame.style.marginTop = Math.max(0, (ch - H * s) / 2) + 'px';
        this.frame.style.marginRight = (-(W - W * s)) + 'px'; this.frame.style.marginBottom = (-(H - H * s)) + 'px';
    };

    /** Phóng to / thu nhỏ so với mức "vừa khung" (1 = 100%). Giữ nguyên tâm đang xem. */
    Player.prototype.setZoom = function (z) {
        var c = this.container;
        var fx = c.scrollWidth ? (c.scrollLeft + c.clientWidth / 2) / c.scrollWidth : 0.5;
        var fy = c.scrollHeight ? (c.scrollTop + c.clientHeight / 2) / c.scrollHeight : 0.5;
        this.zoom = Math.max(0.25, Math.min(4, z));
        this.resize();
        c.scrollLeft = fx * c.scrollWidth - c.clientWidth / 2;
        c.scrollTop = fy * c.scrollHeight - c.clientHeight / 2;
        return this.zoom;
    };

    Player.prototype._info = function () {
        var s = this.deck.slides[this.cur];
        return { index: this.cur, count: this.deck.slides.length, step: this.step, steps: s ? s.timing.steps.length : 0 };
    };
    Player.prototype._emit = function () { if (this.opts.onChange) this.opts.onChange(this._info()); };

    Player.prototype._clearTimers = function () { this.timers.forEach(clearTimeout); this.timers = []; };
    Player.prototype._cancelAnims = function () { this.live.forEach(function (a) { try { a.cancel(); } catch (e) { } }); this.live = []; };

    /** Đặt trạng thái ban đầu rồi áp kết quả cuối của `k` bước đầu (không animation). */
    Player.prototype._setState = function (rs, slide, k) {
        var spMap = rs.spMap, tm = slide.timing;
        Object.keys(spMap).forEach(function (id) { var el = spMap[id]; el.style.visibility = ''; el.style.transform = ''; el.style.opacity = ''; el.style.clipPath = ''; });
        rs.el.querySelectorAll('.pp-p').forEach(function (p) { p.style.visibility = ''; });
        Object.keys(tm.hiddenInit).forEach(function (key) {
            var h = tm.hiddenInit[key];
            targetEls({ spid: h.spid, para: h.para }, spMap).forEach(function (el) { el.style.visibility = 'hidden'; });
        });
        for (var i = 0; i < k; i++) this._applyEnd(tm.steps[i], rs, W2(this));
        this._bindTriggers(rs, tm);
        attachMedia(this.deck, slide, spMap);
    };
    Player.prototype._bindTriggers = function (rs, tm) {
        var self = this;
        Object.keys(tm.triggers || {}).forEach(function (id) {
            var el = rs.spMap[id], list = tm.triggers[id], n = 0;
            if (!el || !list.length) return;
            el.style.cursor = 'pointer'; el.style.pointerEvents = 'auto';
            el.onclick = function (ev) {
                ev.stopPropagation();
                if (self.busy && self._stepDone) self._stepDone();
                self._playStep(list[n++ % list.length], rs, function () { });
            };
        });
    };
    /** Video / âm thanh NHÚNG trong file: đặt trình phát ngay trên hình đại diện. */
    function attachMedia(deck, slide, spMap) {
        var MIME = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/quicktime', webm: 'video/webm', ogv: 'video/ogg', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav', ogg: 'audio/ogg' };
        desc(slide.root, 'pic').forEach(function (pic) {
            var f = desc(pic, 'videoFile')[0] || desc(pic, 'audioFile')[0], c = desc(pic, 'cNvPr')[0];
            if (!f || !c) return;
            var el = spMap[c.getAttribute('id')], m = desc(pic, 'media')[0];
            var rel = slide.rels[(m && m.getAttributeNS(NS_R, 'embed')) || f.getAttributeNS(NS_R, 'link')];
            var file = rel && deck.raw.file(rel.target), mime = rel && MIME[rel.target.split('.').pop().toLowerCase()];
            if (!el || !file || !mime || el.querySelector('video,audio')) return;
            var video = mime.indexOf('video') === 0, v = document.createElement(video ? 'video' : 'audio');
            v.controls = true; v.preload = 'metadata';
            v.style.cssText = 'position:absolute;left:0;bottom:0;width:100%;z-index:5;' + (video ? 'height:100%;background:#000' : 'min-width:220px');
            v.onclick = function (e) { e.stopPropagation(); };
            el.style.pointerEvents = 'auto'; el.appendChild(v);
            file.async('arraybuffer').then(function (b) { v.src = URL.createObjectURL(new Blob([b], { type: mime })); });
        });
    }
    function W2(p) { return { W: p.deck.width, H: p.deck.height }; }

    Player.prototype._applyEnd = function (step, rs, WH) {
        step.effects.forEach(function (e) {
            targetEls(e, rs.spMap).forEach(function (el) {
                if (e.cls === 'entr') el.style.visibility = 'visible';
                else if (e.cls === 'exit') el.style.visibility = 'hidden';
                else if (e.cls === 'path' && e.extra.path) {
                    var pts = parseMotionPath(e.extra.path, WH.W, WH.H);
                    if (pts.length) { var last = pts[pts.length - 1]; el.style.transform = 'translate(' + fmtPx(last[0]) + ',' + fmtPx(last[1]) + ')'; }
                }
            });
        });
    };

    Player.prototype._playStep = function (step, rs, done) {
        var self = this, W = this.deck.width, H = this.deck.height, maxEnd = 0, pending = 0, finished = false;
        function fin() { if (finished) return; finished = true; self._applyEnd(step, rs, { W: W, H: H }); self._cancelAnims(); self.busy = false; self._stepDone = null; done && done(); }
        this.busy = true; this._stepDone = fin;
        step.effects.forEach(function (e) {
            targetEls(e, rs.spMap).forEach(function (el) {
                var total = e.start + Math.max(e.dur, e.preset === 1 && e.cls === 'entr' ? 1 : 0);
                maxEnd = Math.max(maxEnd, total);
                var opts = { duration: Math.max(1, e.dur), delay: e.start, fill: 'both', easing: 'ease-in-out' };
                var a = null;
                if (e.cls === 'entr' || e.cls === 'exit') {
                    var k = effectKeyframes(e, el, W, H);
                    if (e.cls === 'entr') { el.style.visibility = 'visible'; }
                    // ⚠️ composite 'add' chỉ đúng với transform. Với opacity thì 'add' CỘNG vào giá trị gốc (1 + 0…1 → luôn bị cắt về 1)
                    //    nên Fade/Zoom… không mờ dần mà hiện ra tức thì. → tách: transform = 'add', opacity/clipPath = 'replace'.
                    var tKf = [], oKf = [], hasT = false, hasO = false;
                    k.kf.forEach(function (f) {
                        var tf = {}, of = {};
                        Object.keys(f).forEach(function (p) {
                            if (p === 'transform') { tf.transform = f[p]; hasT = true; }
                            else if (p === 'offset') { tf.offset = f[p]; of.offset = f[p]; }
                            else { of[p] = f[p]; hasO = true; }
                        });
                        tKf.push(tf); oKf.push(of);
                    });
                    var dirOpt = { direction: e.cls === 'exit' ? 'reverse' : 'normal' };
                    var animsHere = [];
                    if (hasT) animsHere.push(el.animate(tKf, Object.assign({}, opts, dirOpt, { composite: 'add' })));
                    if (hasO) animsHere.push(el.animate(oKf, Object.assign({}, opts, dirOpt, { composite: 'replace' })));
                    animsHere.forEach(function (x) { self.live.push(x); });
                    a = animsHere[animsHere.length - 1] || null;
                } else if (e.cls === 'emph') {
                    var kfs;
                    if (e.extra.rot) kfs = [{ transform: 'rotate(0deg)' }, { transform: 'rotate(' + e.extra.rot + 'deg)' }];
                    else if (e.extra.scale) kfs = [{ transform: 'scale(1,1)' }, { transform: 'scale(' + e.extra.scale[0] + ',' + e.extra.scale[1] + ')' }];
                    else kfs = [{ transform: 'scale(1)' }, { transform: 'scale(1.1)', offset: 0.5 }, { transform: 'scale(1)' }];
                    a = el.animate(kfs, Object.assign({}, opts, { composite: 'add', direction: e.extra.rot || e.extra.scale ? 'normal' : 'normal' }));
                } else if (e.cls === 'path' && e.extra.path) {
                    var pts = parseMotionPath(e.extra.path, W, H);
                    // [SỬA 2026-12-05] Đường đi (origin="layout") là toạ độ TUYỆT ĐỐI so với vị trí gốc của shape, giống _applyEnd (đặt translate(điểm cuối)).
                    //   Trước đây dùng composite 'add' → cộng chồng lên translate của lần di chuyển TRƯỚC (el.style.transform) nên shape đi 2 lần trở lên bị văng lệch giữa chừng. 'replace' = khớp trạng thái cuối.
                    if (pts.length > 1) a = el.animate(pts.map(function (p) { return { transform: 'translate(' + fmtPx(p[0]) + ',' + fmtPx(p[1]) + ')' }; }), Object.assign({}, opts, { easing: 'linear', composite: 'replace' }));
                }
                if (a) { self.live.push(a); pending++; a.onfinish = function () { pending--; }; }
            });
        });
        var t = setTimeout(fin, Math.max(maxEnd, 1) + 60);
        this.timers.push(t);
    };

    Player.prototype.show = function (index, opts) {
        if (typeof document !== 'undefined') Array.prototype.forEach.call(document.querySelectorAll('.pp-container video, .pp-container audio'), function (m) { m.pause(); });
        opts = opts || {};
        var self = this, deck = this.deck;
        index = Math.max(0, Math.min(deck.slides.length - 1, index));
        var token = this._token = (this._token || 0) + 1;
        this._finishTransition && this._finishTransition();
        this._clearTimers(); this._cancelAnims(); this.busy = false;
        Speech.stop();                                        // đổi slide → ngừng đọc/phát âm thanh đang chạy
        Narrator.stop();
        var slide = deck.slides[index];
        var fontWait = deck.fontsReady ? Promise.race([deck.fontsReady, new Promise(function (res) { setTimeout(res, EMB_FONT_TIMEOUT); })]) : Promise.resolve();   // [BỔ SUNG] chờ font nhúng
        return fontWait.then(function () { return renderSlide(deck, slide, self); }).then(function (rs) {
            if (token !== self._token) return;
            var prev = self.cur >= 0 ? deck.slides[self.cur] : null;
            var prevRs = prev && prev.rendered ? self._prevEl : null;
            var el = rs.el;
            var k = opts.stepsDone || 0;
            self._setState(rs, slide, k);
            el.style.zIndex = '2'; el.style.opacity = '';
            // gỡ slide cũ sau chuyển cảnh
            var old = self._shown;
            if (el.parentNode !== self.frame) self.frame.appendChild(el);
            self._shown = el; self.cur = index; self.step = k; self._rs = rs;
            try { self._autoFit(rs); } catch (e) { if (window.console) console.error('[pptx] autofit:', e && e.message); }
            var tr = opts.transition !== false && slide.transition && old && old !== el && opts.forward !== false ? slide.transition : null;
            function after() {
                if (old && old !== el && old.parentNode) old.parentNode.removeChild(old);
                el.style.zIndex = ''; el.style.transform = ''; el.style.clipPath = ''; el.style.opacity = '';
                self.frame.style.background = '#000';
                self._finishTransition = null;
                self._emit();
                self._afterShown(slide, rs, k);
            }
            if (old && old !== el) {
                old.style.zIndex = '1';
                if (tr && tr.type !== 'cut') {
                    var t = runTransition(tr, old, el, deck.width, deck.height, after);
                    self._finishTransition = t.finish;
                } else if (!tr && opts.forward === false) {
                    after();
                } else after();
            } else after();
        });
    };

    /** Chữ nội dung (không phải tiêu đề): co cho vừa khung (như PowerPoint) rồi nhân thêm cỡ chữ người dùng chọn (A− / A+). Tiêu đề giữ nguyên. */
    /** ★ Dàn Tab theo tab stop của đoạn (mặc định mỗi 96px = 914400 EMU như PowerPoint). Gọi khi slide đã nằm trong DOM. */
    function layoutTabs(root) {
        if (!root || !root.querySelectorAll) return;
        root.querySelectorAll('.pp-p').forEach(function (div) {
            if (!div.__hasTab) return;
            var tabs = div.querySelectorAll('.pp-tab');
            for (var i = 0; i < tabs.length; i++) tabs[i].style.width = '0';
            var stops = div.__tabStops || [], DEF = 914400 / EMU;
            for (var j = 0; j < tabs.length; j++) {
                var x = tabs[j].offsetLeft, target = 0, found = false;
                for (var q = 0; q < stops.length; q++) if (stops[q] > x + 1) { target = stops[q]; found = true; break; }
                if (!found) target = (Math.floor((x + 1) / DEF) + 1) * DEF;
                tabs[j].style.width = Math.max(0, target - x) + 'px';
            }
        });
    }

    /** ★ Hình nền có tô màu (ô chứa chữ): .pp-sh có svg với fill thật (không 'none') — bỏ qua hình xoay. */
    function shapeIsFilled(sh) {
        var inn = sh.firstElementChild;
        if (!inn || inn.className !== 'pp-in') return false;
        if (/rotate/.test(inn.style.transform || '')) return false;
        var g = inn.firstElementChild;
        if (!g || String(g.tagName).toLowerCase() !== 'svg') return false;
        var els = g.querySelectorAll('path,rect,ellipse,polygon,circle');
        for (var i = 0; i < els.length; i++) {
            if (els[i].closest && els[i].closest('defs')) continue;
            var f = els[i].getAttribute('fill');
            if (f && f !== 'none' && f !== 'transparent' && els[i].getAttribute('fill-opacity') !== '0') return true;
        }
        return false;
    }

    Player.prototype._autoFit = function (rs) {
        try { layoutTabs(rs.el); if (document.fonts && document.fonts.ready) document.fonts.ready.then(function () { try { layoutTabs(rs.el); } catch (e) { } }); } catch (e) { if (window.console) console.error('[pptx] tab:', e && e.message); }
        if (!rs.fits) {
            rs.fits = [];
            var root = rs.el, H = this.deck.height, rr = root.getBoundingClientRect();
            var sc = (root.offsetWidth && rr.width) ? rr.width / root.offsetWidth : (this.scale || 1);
            // ★ danh sách ô (hình có tô màu) trên slide, toạ độ px gốc
            var conts = [];
            root.querySelectorAll('.pp-sh').forEach(function (sh) {
                if (!shapeIsFilled(sh)) return;
                var r = sh.getBoundingClientRect();
                var c = { l: (r.left - rr.left) / sc, t: (r.top - rr.top) / sc, r: (r.right - rr.left) / sc, b: (r.bottom - rr.top) / sc, el: sh };
                c.a = (c.r - c.l) * (c.b - c.t);
                if (c.a > 100) conts.push(c);
            });
            function pickCont(l, t, w, h) {                           // ô nhỏ nhất chứa TRỌN khung chữ (khung trải qua nhiều ô thì không coi là thuộc ô nào)
                var best = null;
                conts.forEach(function (c) {
                    if (c.l <= l + 2 && c.t <= t + 2 && c.r >= l + w - 4 && c.b >= t + h - 4 && c.b - t >= 20 && (!best || c.a < best.a)) best = c;
                });
                return best;
            }
            root.querySelectorAll('.pp-text').forEach(function (wrap) {
                var ts = wrap.hasAttribute('data-ts'), autofit = wrap.hasAttribute('data-autofit');
                if (!wrap.textContent.trim() || getComputedStyle(wrap).writingMode !== 'horizontal-tb') return;
                var cs = getComputedStyle(wrap);
                var padT = parseFloat(cs.paddingTop) || 0, padB = parseFloat(cs.paddingBottom) || 0, padL = parseFloat(cs.paddingLeft) || 0, padR = parseFloat(cs.paddingRight) || 0;
                var wr = wrap.getBoundingClientRect();
                var wl = (wr.left - rr.left) / sc, top = (wr.top - rr.top) / sc;
                var availH = Math.min(wrap.clientHeight, H - top) - padT - padB;       // theo khung chữ (cách cũ)
                var availW = wrap.clientWidth - padL - padR;
                if (availH < 20 || availW < 20 || !wrap.firstChild) return;
                var cont = pickCont(wl, top, wr.width / sc, wr.height / sc);
                var limH = availH, limRw = null, allow = autofit;
                if (cont) {                                                            // ★ ô chứa: chữ không được vượt đáy / mép phải của ô
                    var availHc = cont.b - 3 - top - padT;
                    limH = autofit ? Math.min(availH, availHc) : availHc;
                    limRw = cont.r - 3 - wl - padL;
                    allow = true;
                }
                if (!allow) { if (!ts) return; }
                if (!ts) {                                                             // khung không chỉnh cỡ (tiêu đề…): chỉ xử lý khi thật sự tràn ô
                    var cb = 0, cr = 0;
                    wrap.querySelectorAll('.pp-p').forEach(function (pe) {
                        var pr = pe.getBoundingClientRect();
                        cb = Math.max(cb, (pr.bottom - rr.top) / sc);
                        cr = Math.max(cr, (pr.left - rr.left) / sc + pe.scrollWidth);
                    });
                    var overH = cb > top + padT + limH + 1, overW = limRw != null && cr > wl + padL + limRw + 1;
                    if (!overH && !overW) return;
                }
                if (limRw != null) availW = Math.max(20, Math.min(availW, limRw));
                var inner = document.createElement('div');
                inner.className = 'pp-fit';
                while (wrap.firstChild) inner.appendChild(wrap.firstChild);
                wrap.appendChild(inner);
                inner.style.cssText = 'transform-origin:0 0;flex:none;width:' + availW + 'px';
                var kmin = autofit ? 0.4 : 0.5;
                var k = 1, h = inner.offsetHeight, nw = inner.scrollWidth;
                while (allow && (h > limH + 1 || (limRw != null && nw * k > limRw + 1)) && k > kmin) {     // co dần đến khi vừa
                    k = Math.max(kmin, k - 0.025);
                    inner.style.width = (availW / k) + 'px';
                    h = inner.offsetHeight * k; nw = inner.scrollWidth;
                }
                rs.fits.push({ inner: inner, availW: availW, k0: k, ts: ts });
            });
        }
        this._applyTextScale();
    };

    Player.prototype._applyTextScale = function () {
        var rs = this._rs; if (!rs || !rs.fits) return;
        var t = this.textScale || 1, H0 = this.deck.height;
        rs.fits.forEach(function (f) {
            var k = f.k0 * (f.ts ? t : 1);
            f.inner.style.width = (f.availW / k) + 'px';
            f.inner.style.transform = k === 1 ? '' : 'scale(' + k + ')';
            f.inner.style.marginBottom = k === 1 ? '' : (-(f.inner.offsetHeight * (1 - k))) + 'px';
        });
        // chữ phóng to quá khung → kéo dài slide xuống (nền giữ nguyên), khung xem tự cuộn dọc
        var el = rs.el, H = H0;
        el.style.height = H0 + 'px';
        if (t > 1) H = Math.min(Math.max(H0, Math.ceil(el.scrollHeight) + 10), H0 * 3);
        el.style.height = H + 'px';
        this.fh = H; this.frame.style.height = H + 'px';
        this.resize();
    };

    /** Đổi cỡ chữ nội dung (1 = vừa khung, 1.2 = 120% …). */
    Player.prototype.setTextScale = function (t) {
        this.textScale = Math.max(0.5, Math.min(3, t));
        this._applyTextScale();
        this.container.scrollTop = 0;
        return this.textScale;
    };

    Player.prototype._afterShown = function (slide, rs, k) {
        var self = this;
        // hiệu ứng tự chạy khi slide bắt đầu ("After previous"/"With previous" ở bước đầu)
        if (k === 0) this._narrate(slide.timing.auto && slide.timing.steps.length ? 1 : 0);      // [BỔ SUNG] đọc lời giảng mở slide
        if (k === 0 && slide.timing.auto && slide.timing.steps.length) {
            this.step = 1; this._emit();
            this._playStep(slide.timing.steps[0], rs, function () { self._emit(); self._scheduleAuto(slide); });
        } else this._scheduleAuto(slide);
    };

    Player.prototype._scheduleAuto = function (slide) {
        var self = this;
        if (!this.autoAdvance || !slide.transition || slide.transition.advTm === null || slide.transition.advTm === undefined) return;
        if (this.step < slide.timing.steps.length) return;
        var t = setTimeout(function () { if (self.autoAdvance && self.cur < self.deck.slides.length - 1) self.next(); }, slide.transition.advTm);
        this.timers.push(t);
    };

    Player.prototype.next = function () {
        if (this._finishTransition) { this._finishTransition(); return Promise.resolve(); }
        // Click khi hiệu ứng đang chạy: hoàn tất ngay hiệu ứng đó RỒI chạy tiếp bước kế (như PowerPoint).
        // Trước đây click chỉ "chốt" hiệu ứng đang chạy và bị nuốt → phải bấm 2 lần mới sang bước sau.
        if (this.busy && this._stepDone) this._stepDone();
        var slide = this.deck.slides[this.cur];
        if (slide && this.step < slide.timing.steps.length) {
            var self = this, st = slide.timing.steps[this.step];
            this.step++; this._emit();
            this._narrate(this.step);
            this._playStep(st, this._rs, function () { self._emit(); self._scheduleAuto(slide); });
            return Promise.resolve();
        }
        if (this.cur < this.deck.slides.length - 1) return this.show(this.cur + 1, { forward: true });
        return Promise.resolve();
    };

    Player.prototype.prev = function () {
        Narrator.stop();
        if (this._finishTransition) this._finishTransition();
        if (this.busy && this._stepDone) this._stepDone();
        if (this.step > 0) { this._clearTimers(); this._cancelAnims(); this._setState(this._rs, this.deck.slides[this.cur], this.step - 1); this.step--; this._emit(); return Promise.resolve(); }
        if (this.cur > 0) {
            var p = this.deck.slides[this.cur - 1];
            return this.show(this.cur - 1, { forward: false, stepsDone: p.timing.steps.length, transition: false });
        }
        return Promise.resolve();
    };

    Player.prototype.goto = function (i) { return this.show(i, { forward: i >= this.cur, transition: false }); };
    Player.prototype.setAutoAdvance = function (v) { this.autoAdvance = !!v; this._clearTimers(); if (v && this._rs) this._scheduleAuto(this.deck.slides[this.cur]); };
    Player.prototype.destroy = function () {
        this._clearTimers(); this._cancelAnims(); Speech.stop(); Narrator.stop();
        if (this._ro) this._ro.disconnect();
        if (this.frame.parentNode) this.frame.parentNode.removeChild(this.frame);
        var z = this.deck.zip.blobs;
        Object.keys(z).forEach(function (k) { z[k].then(function (u) { if (u) URL.revokeObjectURL(u); }); });
    };

    global.PptxPlayer = { load: load, Player: Player, _parseMotionPath: parseMotionPath };
})(typeof window !== 'undefined' ? window : this);
