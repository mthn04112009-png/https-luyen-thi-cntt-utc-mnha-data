// pptReader.js — đổi .ppt/.pps/.pot (PowerPoint 97–2003) thành .pptx NGAY TRONG TRÌNH DUYỆT để pptxPlayer.js dựng slide.
// Đọc được: chữ (cỡ, màu, đậm/nghiêng, căn lề, bullet), hình cơ bản, ảnh PNG/JPG/EMF/WMF, nền, nhóm, hình của master, ghi chú.
// Có thêm: style chữ của slide master, font, hình tự vẽ, chuyển cảnh, hiệu ứng xuất hiện/thoát/nhấn mạnh/đường đi.
// Chưa đọc: video (file .ppt chỉ liên kết ra ngoài), âm thanh liên kết ngoài; biểu đồ chỉ hiện ảnh xem trước nếu file có.   API: PptReader.toPptx(ArrayBuffer, JSZip) → Promise<ArrayBuffer>
(function (root) {
  'use strict';
  function view(u) { return new DataView(u.buffer, u.byteOffset, u.byteLength); }
  function utf16(u) { var s = '', d = view(u), i; for (i = 0; i + 1 < u.length; i += 2) s += String.fromCharCode(d.getUint16(i, true)); return s; }
  function latin(u) { var s = '', i; for (i = 0; i < u.length; i++) s += String.fromCharCode(u[i]); return s; }

  function cfb(u) {   // file OLE2: trả về hàm lấy stream theo tên
    var d = view(u), ss = 1 << d.getUint16(30, true), at = function (n) { return (n + 1) * ss; }, i, j;
    var difat = [], next = d.getUint32(68, true);
    for (i = 0; i < 109; i++) difat.push(d.getUint32(76 + i * 4, true));
    for (j = 0; next < 0xfffffffa && j < 10000; j++) { for (i = 0; i < ss / 4 - 1; i++) difat.push(d.getUint32(at(next) + i * 4, true)); next = d.getUint32(at(next) + ss - 4, true); }
    var fat = [];
    difat.forEach(function (s) { if (s < 0xfffffffa) for (var k = 0; k < ss / 4; k++) fat.push(d.getUint32(at(s) + k * 4, true)); });
    function chain(src, start, table, size, offset) {
      var parts = [], n = start, c = 0;
      while (n < 0xfffffffa && c++ <= table.length) { parts.push(src.subarray(offset(n), offset(n) + size)); n = table[n]; }
      var out = new Uint8Array(parts.reduce(function (a, p) { return a + p.length; }, 0)), o = 0;
      parts.forEach(function (p) { out.set(p, o); o += p.length; });
      return out;
    }
    var dir = chain(u, d.getUint32(48, true), fat, ss, at), dd = view(dir), entries = {}, rootE;
    for (i = 0; i + 128 <= dir.length; i += 128) {
      var e = { name: utf16(dir.subarray(i, i + Math.max(0, dd.getUint16(i + 64, true) - 2))), start: dd.getUint32(i + 116, true), size: dd.getUint32(i + 120, true) };
      if (!i) rootE = e; else entries[e.name] = e;
    }
    return function (name) {
      var e = entries[name]; if (!e) return null;
      if (e.size >= 4096) return chain(u, e.start, fat, ss, at).subarray(0, e.size);
      var mf = chain(u, d.getUint32(60, true), fat, ss, at), md = view(mf), mini = [], k;
      for (k = 0; k + 4 <= mf.length; k += 4) mini.push(md.getUint32(k, true));
      return chain(chain(u, rootE.start, fat, ss, at), e.start, mini, 64, function (n) { return n * 64; }).subarray(0, e.size);
    };
  }

  // ---- record của [MS-PPT] / [MS-ODRAW]
  function rec(u, o) {
    var d = view(u), v = d.getUint16(o, true), len = d.getUint32(o + 4, true);
    return { ver: v & 15, inst: v >> 4, type: d.getUint16(o + 2, true), body: u.subarray(o + 8, o + 8 + len), end: o + 8 + len };
  }
  function kids(r) { var out = [], o = 0; if (r) while (o + 8 <= r.body.length) { var c = rec(r.body, o); out.push(c); o = c.end; } return out; }
  function kid(r, t) { return kids(r).filter(function (c) { return c.type === t; })[0]; }
  function u32(r, o) { return view(r.body).getUint32(o, true); }

  // ---- chữ
  function textBlocks(list) {   // gom TextHeader + TextChars/TextBytes + StyleTextProp
    var out = [], cur;
    list.forEach(function (r) {
      if (r.type === 3999) out.push(cur = { kind: u32(r, 0), text: '' });
      else if (cur && r.type === 4000) cur.text = utf16(r.body);
      else if (cur && r.type === 4008) cur.text = latin(r.body);
      else if (cur && r.type === 4001) cur.style = r.body;
    });
    return out;
  }
  function reader(u) {
    var d = view(u), o = 0;
    function g16() { var v = d.getUint16(o, true); o += 2; return v; }
    function g32() { var v = d.getUint32(o, true); o += 4; return v; }
    function para(x) {
      var m = g32();
      if (m & 0xf) { var f = g16(); if (m & 1) x.bullet = !!(f & 1); }
      if (m & 0x80) x.ch = String.fromCharCode(g16());
      if (m & 0x10) g16(); if (m & 0x40) g16(); if (m & 0x20) g32();
      if (m & 0x800) x.align = g16();
      [0x1000, 0x2000, 0x4000, 0x100, 0x400, 0x8000].forEach(function (k) { if (m & k) g16(); });
      if (m & 0x100000) { var n = g16(); o += 4 * n; }
      if (m & 0x10000) g16(); if (m & 0xe0000) g16(); if (m & 0x200000) g16();
      return x;
    }
    function chr(x) {
      var m = g32();
      if (m & 0xffff) { var f = g16(); if (m & 1) x.b = !!(f & 1); if (m & 2) x.i = !!(f & 2); if (m & 4) x.u = !!(f & 4); }
      if (m & 0x10000) x.font = g16();
      [0x200000, 0x400000, 0x800000].forEach(function (k) { if (m & k) g16(); });
      if (m & 0x20000) x.sz = g16();
      if (m & 0x40000) x.color = g32();
      if (m & 0x80000) g16();
      return x;
    }
    return { g16: g16, g32: g32, para: para, chr: chr };
  }
  function styles(b) {
    var P = [], C = [], total = b.text.length + 1, n, x, r;
    if (!b.style) return { P: P, C: C };
    try {
      r = reader(b.style);
      for (n = 0; n < total; n += x.len) { x = { len: r.g32(), level: r.g16() }; P.push(r.para(x)); }
      for (n = 0; n < total; n += x.len) { x = { len: r.g32() }; C.push(r.chr(x)); }
    } catch (e) { /* bản ghi lạ: giữ phần đã đọc được */ }
    return { P: P, C: C };
  }
  function masterStyles(list) {   // TxMasterStyleAtom: kiểu chữ theo loại khung và cấp thụt lề
    var out = {};
    list.filter(function (a) { return a.type === 4003; }).forEach(function (a) {
      var lv = out[a.inst] = [], p = {}, c = {};
      try {
        var r = reader(a.body), n = r.g16(), i;
        for (i = 0; i < n; i++) {
          var l = a.inst >= 5 ? r.g16() : i;
          p = r.para(Object.assign({}, p)); c = r.chr(Object.assign({}, c)); lv[l] = { p: p, c: c };
        }
      } catch (e) { /* giữ phần đã đọc được */ }
    });
    return out;
  }
  function esc(s) { return s.replace(/[\u0000-\u0008\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function hex(c) { return [c & 255, c >> 8 & 255, c >> 16 & 255].map(function (v) { return (v + 256).toString(16).slice(1); }).join(''); }
  function color(c, scheme) { return (c >>> 24) & 8 ? scheme[c & 7] : hex(c); }   // màu OfficeArt
  function solid(h) { return '<a:solidFill><a:srgbClr val="' + (h || '000000') + '"/></a:solidFill>'; }
  function txBody(b, ctx, anchor) {
    var scheme = ctx.scheme, base = { 5: 1, 6: 0, 7: 1, 8: 1 }[b.kind];
    var st = styles(b), pos = 0, k = b.kind;
    var size = k === 0 || k === 6 ? 44 : k === 5 ? 32 : k === 1 || k === 7 || k === 8 ? 28 : 18;
    function find(a, i) { var s = 0, j; for (j = 0; j < a.length; j++) { s += a[j].len; if (i < s) return a[j]; } return {}; }
    var ps = b.text.split('\r').map(function (line) {
      var own = find(st.P, pos), lv = own.level || 0, ml = Object.assign({ p: {}, c: {} }, (ctx.styles[base] || [])[lv], (ctx.styles[b.kind] || [])[lv]), p = Object.assign({}, ml.p, own), bullet = p.bullet !== undefined ? p.bullet : (k === 1 || k === 7 || k === 8);
      var algn = p.align !== undefined ? ['l', 'ctr', 'r', 'just'][p.align] : (k === 0 || k === 6 || k === 5 ? 'ctr' : 'l');
      var x = '<a:p><a:pPr lvl="' + lv + '" algn="' + (algn || 'l') + '"' + (bullet ? ' marL="' + (342900 + lv * 457200) + '" indent="-342900"><a:buChar char="' + esc(p.ch || '•') + '"/></a:pPr>' : '><a:buNone/></a:pPr>');
      var i = 0;
      while (i < line.length) {
        var run = find(st.C, pos + i), c = Object.assign({}, ml.c, run), j = i + 1;
        while (j < line.length && find(st.C, pos + j) === run) j++;
        var col = c.color === undefined ? scheme[k === 0 || k === 6 ? 3 : 1] : (c.color >>> 24) === 0xfe ? hex(c.color) : scheme[(c.color >>> 24) & 7];
        var rpr = '<a:rPr sz="' + (c.sz || size) * 100 + '" b="' + (c.b ? 1 : 0) + '" i="' + (c.i ? 1 : 0) + '"' + (c.u ? ' u="sng"' : '') + '>' + solid(col) + (ctx.fonts[c.font] ? '<a:latin typeface="' + esc(ctx.fonts[c.font]) + '"/>' : '') + '</a:rPr>';
        x += line.slice(i, j).split('\u000b').map(function (t) { return t ? '<a:r>' + rpr + '<a:t>' + esc(t) + '</a:t></a:r>' : ''; }).join('<a:br/>');
        i = j;
      }
      pos += line.length + 1;
      return x + '<a:endParaRPr sz="' + size * 100 + '"/></a:p>';
    });
    return '<p:txBody><a:bodyPr wrap="square" anchor="' + (anchor !== undefined ? ['t', 'ctr', 'b'][anchor % 3] : k === 0 || k === 6 ? 'ctr' : 't') + '"><a:normAutofit/></a:bodyPr>' + ps.join('') + '</p:txBody>';
  }

  // ---- hình
  var GEOM = { 1: 'rect', 2: 'roundRect', 3: 'ellipse', 4: 'diamond', 5: 'triangle', 6: 'rtTriangle', 7: 'parallelogram', 8: 'trapezoid', 9: 'hexagon', 10: 'octagon', 11: 'plus', 12: 'star5', 13: 'rightArrow', 20: 'line', 32: 'line', 56: 'pentagon', 61: 'wedgeRectCallout', 62: 'wedgeRoundRectCallout', 63: 'wedgeEllipseCallout', 66: 'leftArrow', 67: 'downArrow', 68: 'upArrow', 109: 'flowChartProcess', 110: 'flowChartDecision', 116: 'flowChartTerminator',
    14: 'homePlate', 15: 'chevron', 16: 'cube', 19: 'arc', 21: 'plaque', 22: 'can', 23: 'donut', 47: 'borderCallout1', 55: 'chevron', 57: 'noSmoking', 65: 'foldedCorner', 69: 'leftRightArrow', 70: 'upDownArrow', 73: 'lightningBolt', 74: 'heart', 76: 'quadArrow', 84: 'bevel', 85: 'leftBracket', 86: 'rightBracket', 87: 'leftBrace', 88: 'rightBrace', 92: 'star24', 96: 'smileyFace', 106: 'cloudCallout', 111: 'flowChartInputOutput', 112: 'flowChartPredefinedProcess', 114: 'flowChartDocument', 117: 'flowChartPreparation', 120: 'flowChartConnector', 183: 'sun', 184: 'moon', 187: 'star4', 188: 'star32' };
  function complex(sp, id) {   // dữ liệu mảng đi kèm FOPT (đỉnh, đoạn của hình tự vẽ)
    var r = kid(sp, 0xf00b), o, i; if (!r) return null;
    for (i = 0, o = r.inst * 6; i < r.inst; i++) {
      var key = view(r.body).getUint16(i * 6, true), len = u32(r, i * 6 + 2);
      if (!(key & 0x8000)) continue;
      if ([325, 326, 337, 338, 341, 342, 343, 383, 407, 463, 899].indexOf(key & 0x3fff) >= 0 && len >= 6 && o + 6 <= r.body.length) {   // mảng: có file ghi độ dài thiếu 6 byte đầu
        var h = view(r.body), cb = h.getUint16(o + 4, true); if (cb === 0xfff0) cb = 4;
        if (len === h.getUint16(o, true) * cb) len += 6;
      }
      if ((key & 0x3fff) === id) return r.body.subarray(o, o + len);
      o += len;
    }
    return null;
  }
  function custom(sp, p) {
    var v = complex(sp, 325), g = complex(sp, 326); if (!v || v.length < 6) return '';
    var d = view(v), size = d.getUint16(4, true) === 0xfff0 ? 4 : d.getUint16(4, true), pts = [], i, k;
    var x0 = p[320] | 0, y0 = p[321] | 0, w = ((p[322] === undefined ? 21600 : p[322] | 0) - x0) || 1, h = ((p[323] === undefined ? 21600 : p[323] | 0) - y0) || 1;
    for (i = 6; i + size <= v.length; i += size) pts.push('<a:pt x="' + ((size === 8 ? d.getInt32(i, true) : d.getInt16(i, true)) - x0) + '" y="' + ((size === 8 ? d.getInt32(i + 4, true) : d.getInt16(i + 2, true)) - y0) + '"/>');
    if (pts.some(function (q) { return q.indexOf('"-21474') >= 0; })) return '';   // đỉnh tính bằng công thức → dùng hình chuẩn
    var xy = pts.map(function (q) { return q.match(/-?\d+/g); });   // khung khai báo nhỏ hơn đỉnh → lấy theo đỉnh
    w = Math.max.apply(null, [w].concat(xy.map(function (q) { return +q[0]; }))); h = Math.max.apply(null, [h].concat(xy.map(function (q) { return +q[1]; })));
    var n = 0, out = '';
    function take(c) { return pts.slice(n, n += c).join(''); }
    if (g) for (i = 6, d = view(g); i + 2 <= g.length; i += 2) {
      var s = d.getUint16(i, true), t = s >> 13, c = s & 0x1fff;
      if (t === 2) out += '<a:moveTo>' + take(1) + '</a:moveTo>';
      else if (t === 0) for (k = 0; k < (c || 1); k++) out += '<a:lnTo>' + take(1) + '</a:lnTo>';
      else if (t === 1) for (k = 0; k < (c || 1); k++) out += '<a:cubicBezTo>' + take(3) + '</a:cubicBezTo>';
      else if (t === 3) out += '<a:close/>';
    } else out = '<a:moveTo>' + take(1) + '</a:moveTo>' + pts.slice(1).map(function (q) { return '<a:lnTo>' + q + '</a:lnTo>'; }).join('');
    return '<a:custGeom><a:pathLst><a:path w="' + w + '" h="' + h + '">' + out + '</a:path></a:pathLst></a:custGeom>';
  }
  function props(sp) {
    var r = kid(sp, 0xf00b), out = {}, i; if (!r) return out;
    for (i = 0; i < r.inst; i++) out[view(r.body).getUint16(i * 6, true) & 0x3fff] = u32(r, i * 6 + 2);
    return out;
  }
  function flag(v, bit, dflt) { return v !== undefined && (v & (bit << 16)) ? !!(v & bit) : dflt; }
  function xfrm(tag, a, rot, f) {
    var e = function (v) { return Math.round(v * 1587.5); };
    return '<' + tag + (rot ? ' rot="' + Math.round(rot / 65536 * 60000) + '"' : '') + (f & 0x40 ? ' flipH="1"' : '') + (f & 0x80 ? ' flipV="1"' : '') + '><a:off x="' + e(a[0]) + '" y="' + e(a[1]) + '"/><a:ext cx="' + e(Math.max(0, a[2] - a[0])) + '" cy="' + e(Math.max(0, a[3] - a[1])) + '"/></' + tag + '>';
  }
  function anchorOf(sp) {   // [trái, trên, phải, dưới]
    var a = kid(sp, 0xf00f), d;
    if (a) { d = view(a.body); return [0, 4, 8, 12].map(function (o) { return d.getInt32(o, true); }); }
    a = kid(sp, 0xf010); if (!a) return null;
    d = view(a.body);
    var v = a.body.length >= 16 ? [0, 4, 8, 12].map(function (o) { return d.getInt32(o, true); }) : [0, 2, 4, 6].map(function (o) { return d.getInt16(o, true); });
    return [v[1], v[0], v[2], v[3]];
  }
  function shape(sp, map, ctx, isMaster) {
    var fsp = kid(sp, 0xf00a); if (!fsp) return '';
    var f = u32(fsp, 4), type = fsp.inst, p = props(sp), a = anchorOf(sp);
    if ((f & (8 | 1 | 4 | 0x400)) || !a) return '';
    if (isMaster && kid(kid(sp, 0xf011), 3011)) return '';   // placeholder của master chỉ là khung mẫu
    a = map(a);
    var id = ++ctx.id, nv = '<p:cNvPr id="' + id + '" name="s' + id + '"/>', rot = (p[4] || 0) | 0;
    var ang = (((rot / 65536) % 360) + 360) % 360;
    if ((ang >= 45 && ang < 135) || (ang >= 225 && ang < 315)) {   // file cũ lưu khung đã xoay 90°
      var cx = (a[0] + a[2]) / 2, cy = (a[1] + a[3]) / 2, w = a[2] - a[0], h = a[3] - a[1];
      a = [cx - h / 2, cy - w / 2, cx + h / 2, cy + w / 2];
    }
    ctx.shapes[u32(fsp, 0)] = { id: id, text: '' };
    if (snd) {
      return '<p:pic><p:nvPicPr>' + nv + '<p:cNvPicPr/><p:nvPr><a:audioFile r:link="' + ctx.audio(snd) + '"/></p:nvPr></p:nvPicPr><p:blipFill>' + (ctx.blips[p[260] - 1] ? '<a:blip r:embed="' + ctx.image(p[260] - 1) + '"/>' : '') + '<a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>' + xfrm('a:xfrm', a, rot, f) + '<a:prstGeom prst="rect"/></p:spPr></p:pic>';
    }
    if (p[260] && ctx.blips[p[260] - 1]) {
      return '<p:pic><p:nvPicPr>' + nv + '<p:cNvPicPr/><p:nvPr/></p:nvPicPr><p:blipFill><a:blip r:embed="' + ctx.image(p[260] - 1) + '"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>' + xfrm('a:xfrm', a, rot, f) + '<a:prstGeom prst="rect"/></p:spPr></p:pic>';
    }
    var ref3009 = kid(kid(sp, 0xf011), 3009), snd = ref3009 && ctx.sounds[u32(ref3009, 0)];
    var ai = kid(kid(kid(sp, 0xf011), 4116), 4081);
    var tb = kid(sp, 0xf00d), block = null;
    if (tb) {
      var ref = kid(tb, 3998);
      block = ref ? ctx.outline[u32(ref, 0)] : textBlocks(kids(tb))[0];
    }
    if (ai && !isMaster && ai.body[20]) {
      var av = view(ai.body);
      ctx.anims.push({ id: id, order: av.getInt16(16, true), auto: !!(u32(ai, 4) & 4), delay: u32(ai, 12), fx: ai.body[21], dir: ai.body[22], paras: ai.body[20] > 1 && block ? block.text.split('\r').length : 0 });
    }
    if (block) ctx.shapes[u32(fsp, 0)].text = block.text;
    var line = type === 20 || (type >= 32 && type <= 40), plain = type === 202 || type === 75 || !!kid(kid(sp, 0xf011), 3011);
    var fill = !line && flag(p[447], 0x10, !plain) ? solid(p[385] === undefined ? ctx.scheme[4] : color(p[385], ctx.scheme)) : '<a:noFill/>';
    var ln = flag(p[511], 8, !plain) ? '<a:ln w="' + (p[459] || 9525) + '">' + solid(p[448] === undefined ? ctx.scheme[1] : color(p[448], ctx.scheme)) + '</a:ln>' : '<a:ln><a:noFill/></a:ln>';
    return '<p:sp><p:nvSpPr>' + nv + '<p:cNvSpPr/><p:nvPr/></p:nvSpPr><p:spPr>' + xfrm('a:xfrm', a, rot, f) + (custom(sp, p) || '<a:prstGeom prst="' + (GEOM[type] || 'rect') + '"><a:avLst/></a:prstGeom>') + fill + ln + '</p:spPr>' +
      (block && block.text ? txBody(block, ctx, p[135]) : '') + '</p:sp>';
  }
  function group(g, map, ctx, isMaster) {   // SpgrContainer: phần tử đầu mô tả nhóm; toạ độ con được quy về toạ độ slide
    var list = kids(g), head = list[0], out = '', inner = map;
    var cs = head && kid(head, 0xf009), a = head && anchorOf(head);
    if (cs && a) {
      var d = view(cs.body), c = [0, 4, 8, 12].map(function (o) { return d.getInt32(o, true); }), t = map(a);
      var sx = (t[2] - t[0]) / ((c[2] - c[0]) || 1), sy = (t[3] - t[1]) / ((c[3] - c[1]) || 1);
      inner = function (r) { return [t[0] + (r[0] - c[0]) * sx, t[1] + (r[1] - c[1]) * sy, t[0] + (r[2] - c[0]) * sx, t[1] + (r[3] - c[1]) * sy]; };
    }
    list.slice(1).forEach(function (r) { out += r.type === 0xf003 ? group(r, inner, ctx, isMaster) : shape(r, inner, ctx, isMaster); });
    return out;
  }

  function timing(anims) {
    var steps = [], n = 100;
    anims.sort(function (a, b) { return a.order - b.order; }).forEach(function (a) {
      var fx = a.fx, side = [8, 1, 2, 4, 9, 3, 12, 6][a.dir] || 8;
      var m = fx === 12 ? [2, side] : fx === 10 ? [22, [2, 4, 8, 1][a.dir] || 8, 'wipe(' + (['right', 'down', 'left', 'up'][a.dir] || 'left') + ')'] : fx === 11 ? [23, 16] : fx === 13 ? [16, 21, 'barn(inVertical)'] : fx === 0 ? [1, 0] : [10, 0, 'fade'];
      for (var i = 0; i < (a.paras || 1); i++) {
        var tgt = '<p:tgtEl><p:spTgt spid="' + a.id + '">' + (a.paras ? '<p:txEl><p:pRg st="' + i + '" end="' + i + '"/></p:txEl>' : '') + '</p:spTgt></p:tgtEl>';
        var fxXml = '<p:set><p:cBhvr><p:cTn id="' + n++ + '" dur="1"/>' + tgt + '</p:cBhvr></p:set>' + (m[0] === 1 ? '' : '<p:animEffect' + (m[2] ? ' filter="' + m[2] + '"' : '') + '><p:cBhvr><p:cTn id="' + n++ + '" dur="500"/>' + tgt + '</p:cBhvr></p:animEffect>');
        var e = '<p:par><p:cTn id="' + n++ + '" presetClass="entr" presetID="' + m[0] + '" presetSubtype="' + m[1] + '" nodeType="' + (a.auto ? 'afterEffect' : 'clickEffect') + '"><p:stCondLst><p:cond delay="' + (a.auto ? a.delay : 0) + '"/></p:stCondLst><p:childTnLst>' + fxXml + '</p:childTnLst></p:cTn></p:par>';
        if (a.auto && steps.length) steps[steps.length - 1].items.push(e); else steps.push({ auto: a.auto, items: [e] });
      }
    });
    if (!steps.length) return '';
    function par(delay, body) { return '<p:par><p:cTn id="' + n++ + '"><p:stCondLst><p:cond delay="' + delay + '"/></p:stCondLst><p:childTnLst>' + body + '</p:childTnLst></p:cTn></p:par>'; }
    var at = function (s) { var t = 0; return s.items.map(function (e) { var x = par(t, e); t += 500; return x; }).join(''); };
    return '<p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>' +
      steps.map(function (s) { return par(s.auto ? '0' : 'indefinite', at(s)); }).join('') + '</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>';
  }
  function transition(info) {
    if (!info) return '';
    var d = view(info.body), dir = info.body[8], t = info.body[9], f = d.getUint16(10, true);
    var names = { 0: 'cut', 1: 'random', 4: 'cover', 6: 'fade', 7: 'pull', 10: 'wipe', 11: 'zoom', 13: 'split', 17: 'diamond', 18: 'plus', 20: 'push', 23: 'fade', 27: 'circle' };
    var name = names[t] || 'fade', side = /^(cover|pull|wipe|push)$/.test(name) ? ['l', 'u', 'r', 'd', 'lu', 'ru', 'ld', 'rd'][dir] : '';
    if (t === 0 && !(f & 0x400) && !dir) return '';
    return '<p:transition spd="' + (['slow', 'med', 'fast'][info.body[12]] || 'fast') + '"' + (f & 0x400 ? ' advTm="' + d.getInt32(0, true) + '"' : '') + '><p:' + name + (side ? ' dir="' + side + '"' : '') + '/></p:transition>';
  }

  // ---- cây hiệu ứng PowerPoint 2002+ (ExtTimeNodeContainer): xuất hiện, thoát, nhấn mạnh, đường chuyển động
  function findTree(list) {
    for (var i = 0; i < list.length; i++) {
      var r = list[i]; if (r.type === 0xf144) return r;
      if (r.type === 5000 || r.type === 5002 || r.type === 5003) { var x = findTree(kids(r)); if (x) return x; }
    }
    return null;
  }
  function tprop(node, id) {   // thuộc tính số trong TimePropertyList
    var v = kids(kid(node, 0xf13d)).filter(function (x) { return x.type === 0xf142 && x.inst === id && x.body[0] === 1; })[0];
    return v ? view(v.body).getInt32(1, true) : 0;
  }
  function subNodes(n) { return kids(n).filter(function (x) { return x.type === 0xf144; }); }
  function delayOf(n) {
    var c = kids(n).filter(function (x) { return x.type === 0xf125 && x.inst === 1; })[0], a = kid(c, 0xf128);
    return a ? view(a.body).getInt32(12, true) : 0;
  }
  function behavior(node, ctx, ids) {
    var TAGS = { 0xf12b: 'anim', 0xf12d: 'animEffect', 0xf12e: 'animMotion', 0xf12f: 'animRot', 0xf130: 'animScale', 0xf131: 'set' };
    var c = kids(node).filter(function (x) { return TAGS[x.type]; })[0]; if (!c) return '';
    var target = kid(kid(kid(c, 0xf12a), 0xf13c), 0x2afb); if (!target || target.body.length < 20) return '';
    var sh = ctx.shapes[u32(target, 8)]; if (!sh) return '';
    var range = '', from = view(target.body).getInt32(12, true);
    if (u32(target, 0) === 2 && from >= 0) { var p = sh.text.slice(0, from).split('\r').length - 1; range = '<p:txEl><p:pRg st="' + p + '" end="' + p + '"/></p:txEl>'; }
    var tag = TAGS[c.type], at = '', extra = '', str = kids(c).filter(function (x) { return x.type === 0xf142 && x.body[0] === 3; })[0];
    str = str ? utf16(str.body.subarray(1)).split('\0')[0] : '';
    if (tag === 'animEffect' && str) at = ' filter="' + esc(str) + '"';
    if (tag === 'animMotion') at = ' path="' + esc(str) + '"';
    var atom = kid(c, tag === 'animRot' ? 0xf138 : 0xf139);
    if (tag === 'animRot' && atom) at = ' by="' + Math.round(view(atom.body).getFloat32(4, true) * 60000) + '"';
    var at4 = atom && !(u32(atom, 0) & 1) && (u32(atom, 0) & 4) ? 20 : 4;   // chỉ có "to" thì lấy "to"
    if (tag === 'animScale' && atom) extra = '<p:by x="' + Math.round(view(atom.body).getFloat32(at4, true) * 1000) + '" y="' + Math.round(view(atom.body).getFloat32(at4 + 4, true) * 1000) + '"/>';
    var dur = view(kid(node, 0xf127).body).getInt32(24, true);
    ids.sp = sh.id;
    return '<p:' + tag + at + '><p:cBhvr><p:cTn id="' + ctx.tid++ + '" dur="' + Math.max(1, dur) + '"/><p:tgtEl><p:spTgt spid="' + sh.id + '">' + range + '</p:spTgt></p:tgtEl></p:cBhvr>' + extra + '</p:' + tag + '>';
  }
  function modernTiming(tree, ctx) {
    var main = null;
    var inter = [];
    (function find(n) { var t = tprop(n, 20); if (t === 4) main = main || n; else if (t === 5) inter.push(n); else subNodes(n).forEach(find); })(tree);
    if (!main && !inter.length) return '';
    ctx.tid = 3;
    function par(attrs, delay, body) { return '<p:par><p:cTn id="' + ctx.tid++ + '"' + attrs + '><p:stCondLst><p:cond delay="' + (delay < 0 ? 'indefinite' : delay) + '"/></p:stCondLst><p:childTnLst>' + body + '</p:childTnLst></p:cTn></p:par>'; }
    function stepsOf(seq) { return subNodes(seq).map(function (step) {
      var groups = subNodes(step).map(function (g) {
        var fx = subNodes(g).map(function (e) {
          var cls = ['', 'entr', 'exit', 'emph', 'path'][tprop(e, 11)], ids = {};
          if (!cls) return '';
          var body = subNodes(e).map(function (b) { return behavior(b, ctx, ids); }).join('');
          var node = { 2: 'withEffect', 3: 'afterEffect' }[tprop(e, 20)] || 'clickEffect';
          return body && par(' presetClass="' + cls + '" presetID="' + tprop(e, 9) + '" presetSubtype="' + tprop(e, 10) + '" nodeType="' + node + '"', delayOf(e), body);
        }).join('');
        return fx && par('', delayOf(g), fx);
      }).join('');
      return groups && par('', delayOf(step), groups);
    }).join(''); }
    var steps = main ? stepsOf(main) : '';
    var clicks = inter.map(function (seq) {   // trigger: điều kiện của chuỗi trỏ tới hình được bấm
      var found = null;
      (function look(n) { kids(n).forEach(function (c) { if (c.type === 0x2afb && c.body.length >= 12) found = found || ctx.shapes[u32(c, 8)]; else if (c.type === 0xf125 || c.type === 0xf13c) look(c); }); })(seq);
      if (!found) subNodes(seq).forEach(function (st) { kids(st).filter(function (c) { return c.type === 0xf125; }).forEach(function (c) { var v = kid(kid(c, 0xf13c), 0x2afb); if (v) found = found || ctx.shapes[u32(v, 8)]; }); });
      var body = found && stepsOf(seq);
      return body ? '<p:seq><p:cTn id="' + ctx.tid++ + '" nodeType="interactiveSeq"><p:stCondLst><p:cond evt="onClick" delay="0"><p:tgtEl><p:spTgt spid="' + found.id + '"/></p:tgtEl></p:cond></p:stCondLst><p:childTnLst>' + body + '</p:childTnLst></p:cTn></p:seq>' : '';
    }).join('');
    return (steps || clicks) && '<p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>' + steps + '</p:childTnLst></p:cTn></p:seq>' + clicks + '</p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>';
  }

  function inflate(u) {
    return new Response(new Blob([u]).stream().pipeThrough(new DecompressionStream('deflate'))).arrayBuffer().then(function (b) { return new Uint8Array(b); });
  }
  function readBlips(doc, pics) {
    var store = kid(kid(kid(doc, 1035), 0xf000), 0xf001);
    return Promise.all(kids(store).map(function (bse) {
      if (!pics || bse.body.length < 36 || u32(bse, 28) + 8 > pics.length) return null;
      var r = rec(pics, u32(bse, 28)), two = r.inst & 1 ? 16 : 0;
      if (r.type === 0xf01d || r.type === 0xf02a) return { ext: 'jpg', data: r.body.subarray(17 + two) };
      if (r.type === 0xf01e) return { ext: 'png', data: r.body.subarray(17 + two) };
      if (r.type === 0xf01a || r.type === 0xf01b) {
        var o = 16 + two, data = r.body.subarray(o + 34), ext = r.type === 0xf01a ? 'emf' : 'wmf';
        if (r.body[o + 32] !== 0) return { ext: ext, data: data };
        return inflate(data).then(function (x) { return { ext: ext, data: x }; }, function () { return null; });
      }
      return null;
    }));
  }

  var NS = ' xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:p="http://schemas.openxmlformats.org/presentationml/2006/main"';
  var REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships/';
  function rels(list) { return '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + list.map(function (r) { return '<Relationship Id="' + r[0] + '" Type="' + REL + r[1] + '" Target="' + r[2] + '"/>'; }).join('') + '</Relationships>'; }
  function tree(body) { return '<p:cSld>' + body[0] + '<p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr><p:grpSpPr/>' + body[1] + '</p:spTree></p:cSld>'; }

  function toPptx(ab, JSZip) {
    return Promise.resolve().then(function () {
      var get = cfb(new Uint8Array(ab)), main = get('PowerPoint Document');
      if (!main) throw new Error('Không phải file PowerPoint 97–2003 hợp lệ.');
      if (get('EncryptedSummary')) throw new Error('File .ppt có đặt mật khẩu, không xem được.');
      var persist = {}, docRef = 0, o = 0, r, i, j;
      while (o + 8 <= main.length) {
        r = rec(main, o); o = r.end;
        if (r.type === 6002) for (i = 0; i < r.body.length;) {
          var h = u32(r, i); i += 4;
          for (j = 0; j < h >>> 20; j++, i += 4) persist[(h & 0xfffff) + j] = u32(r, i);
        }
        if (r.type === 4085) docRef = u32(r, 16);
      }
      function obj(ref) { return persist[ref] === undefined ? null : rec(main, persist[ref]); }
      var doc = obj(docRef); if (!doc) throw new Error('File .ppt hỏng hoặc không đọc được.');
      function listOf(inst) {
        var out = [], cur;
        kids(kids(doc).filter(function (c) { return c.type === 4080 && c.inst === inst; })[0]).forEach(function (c) {
          if (c.type === 1011) out.push(cur = { ref: u32(c, 0), id: u32(c, 12), recs: [] });
          else if (cur) cur.recs.push(c);
        });
        return out;
      }
      var byId = {}; listOf(1).concat(listOf(0)).forEach(function (s) { byId[s.id] = s; });
      var notes = {}; listOf(2).forEach(function (s) { notes[s.id] = s.ref; });
      var fonts = kids(kid(kid(doc, 1010), 2005)).filter(function (x) { return x.type === 4023; }).map(function (x) { return utf16(x.body.subarray(0, 64)).split('\0')[0]; });
      var size = kid(doc, 1001), W = u32(size, 0), H = u32(size, 4);

      var waves = {}, sounds = {};
      kids(kid(doc, 2020)).forEach(function (x) {
        if (x.type !== 2022) return;
        var id = kids(x).filter(function (y) { return y.type === 4026 && y.inst === 2; })[0], data = kid(x, 2023);
        if (id && data) waves[parseInt(utf16(id.body), 10)] = data.body;
      });
      kids(kid(doc, 1033)).forEach(function (x) {
        var m = kid(x, 4100), w = kid(x, 4115);
        if (x.type === 0x100f && m && w && waves[u32(w, 0)]) sounds[u32(m, 0)] = { n: u32(w, 0), data: waves[u32(w, 0)] };
      });
      return readBlips(doc, get('Pictures')).then(function (blips) {
        var zip = new JSZip(), ids = '', prels = [];
        function scheme(c) {
          var a = kids(c).filter(function (x) { return x.type === 2032; }).pop();
          return a ? [0, 1, 2, 3, 4, 5, 6, 7].map(function (k) { return hex(u32(a, k * 4)); }) : ['ffffff', '000000', '808080', '000000', 'bbe0e3', '333399', '009999', '99cc00'];
        }
        listOf(0).forEach(function (s, n) {
          var c = obj(s.ref); if (!c) return;
          var atom = kid(c, 1007), flags = view(atom.body).getUint16(20, true), m = byId[u32(atom, 12)], mc = m && obj(m.ref);
          var links = [['rL', 'slideLayout', '../slideLayouts/slideLayout1.xml']], seen = {};
          var main0 = mc, ma = mc && mc.type === 1006 && byId[u32(kid(mc, 1007), 12)];
          if (ma) main0 = obj(ma.ref);
          var ctx = {
            anims: [], shapes: {}, fonts: fonts, styles: masterStyles(kids(kid(doc, 1010)).concat(kids(main0))),
            id: 1, blips: blips, outline: textBlocks(s.recs), scheme: scheme((flags & 2) && mc ? mc : c),
            sounds: sounds,
            audio: function (w) { var rid = 'rA' + w.n; if (!seen[rid]) { seen[rid] = 1; zip.file('ppt/media/sound' + w.n + '.wav', w.data); links.push([rid, 'audio', '../media/sound' + w.n + '.wav']); } return rid; },
            image: function (k) {
              if (!seen[k]) { seen[k] = 'rI' + k; var file = 'image' + k + '.' + blips[k].ext; zip.file('ppt/media/' + file, blips[k].data); links.push([seen[k], 'image', '../media/' + file]); }
              return seen[k];
            }
          };
          function dg(x) { return kid(kid(x, 1036), 0xf002); }
          function shapes(x, isMaster) { var g = kid(dg(x), 0xf003); return g ? group(g, function (a) { return a; }, ctx, isMaster) : ''; }
          var bgSp = kid(dg((flags & 4) && mc ? mc : c), 0xf004), bp = bgSp ? props(bgSp) : {}, bg = solid(bp[385] === undefined ? ctx.scheme[0] : color(bp[385], ctx.scheme));
          var pib = bp[390] - 1;
          if ((bp[384] === 2 || bp[384] === 3) && blips[pib]) bg = '<a:blipFill><a:blip r:embed="' + ctx.image(pib) + '"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>';
          var body = ((flags & 1) && mc ? shapes(mc, true) : '') + shapes(c, false);

          var nc = obj(notes[u32(atom, 16)]);
          if (nc) {
            var text = [];
            (function walk(x) { kids(x).forEach(function (y) { if (y.ver === 15) walk(y); else if (y.type === 4000) text.push(utf16(y.body)); else if (y.type === 4008) text.push(latin(y.body)); }); })(dg(nc));
            zip.file('ppt/notesSlides/notesSlide' + (n + 1) + '.xml', '<p:notes' + NS + '>' + tree(['', '<p:sp><p:nvSpPr><p:cNvPr id="2" name="n"/><p:cNvSpPr/><p:nvPr><p:ph type="body"/></p:nvPr></p:nvSpPr><p:spPr/><p:txBody><a:bodyPr/>' +
              text.join('\r').split('\r').map(function (t) { return '<a:p><a:r><a:t>' + esc(t) + '</a:t></a:r></a:p>'; }).join('') + '</p:txBody></p:sp>']) + '</p:notes>');
            links.push(['rN', 'notesSlide', '../notesSlides/notesSlide' + (n + 1) + '.xml']);
          }
          var path = 'slides/slide' + (n + 1) + '.xml';
          zip.file('ppt/' + path, '<p:sld' + NS + '>' + tree(['<p:bg><p:bgPr>' + bg + '</p:bgPr></p:bg>', body]) + transition(kid(c, 1017)) + (function (t) { return (t && modernTiming(t, ctx)) || timing(ctx.anims); })(findTree(kids(c))) + '</p:sld>');
          zip.file('ppt/slides/_rels/slide' + (n + 1) + '.xml.rels', rels(links));
          ids += '<p:sldId id="' + (256 + n) + '" r:id="r' + n + '"/>';
          prels.push(['r' + n, 'slide', path]);
        });
        zip.file('ppt/presentation.xml', '<p:presentation' + NS + '><p:sldIdLst>' + ids + '</p:sldIdLst><p:sldSz cx="' + Math.round(W * 1587.5) + '" cy="' + Math.round(H * 1587.5) + '"/></p:presentation>');
        zip.file('ppt/_rels/presentation.xml.rels', rels(prels));
        zip.file('ppt/slideLayouts/slideLayout1.xml', '<p:sldLayout' + NS + '>' + tree(['', '']) + '</p:sldLayout>');
        zip.file('ppt/slideLayouts/_rels/slideLayout1.xml.rels', rels([['r1', 'slideMaster', '../slideMasters/slideMaster1.xml']]));
        zip.file('ppt/slideMasters/slideMaster1.xml', '<p:sldMaster' + NS + '>' + tree(['', '']) + '</p:sldMaster>');
        return zip.generateAsync({ type: 'arraybuffer' });
      });
    });
  }
  function isPpt(ab) { var u = new Uint8Array(ab, 0, Math.min(4, ab.byteLength)); return u[0] === 0xd0 && u[1] === 0xcf && u[2] === 0x11 && u[3] === 0xe0; }
  root.PptReader = { toPptx: toPptx, isPpt: isPpt };
})(typeof window !== 'undefined' ? window : this);
