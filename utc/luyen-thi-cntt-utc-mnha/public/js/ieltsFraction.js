/* ============================================================
 * ieltsFraction.js — SỐ HỮU TỈ CHÍNH XÁC cho điểm IELTS (dùng được cả Node lẫn trình duyệt)
 * ------------------------------------------------------------
 * Vấn đề: 10 điểm chia 3 câu = 3.3333…; cộng lại bằng số thực dễ ra 9.999 / 10.0001.
 * Cách làm: mọi điểm là PHÂN SỐ n/d (BigInt) — cộng, nhân, chia đều chính xác; chỉ đổi ra số thập phân khi HIỂN THỊ.
 * Trong file JSON điểm luôn lưu dạng CHUỖI đã rút gọn: "7/8", "10", "-3/2" (không lưu số thực).
 *
 * Ô nhập điểm chấp nhận:  7/8 · 7 / 8 · 6.788 · 6,788 · 1 1/2 (hỗn số) · 10 · .5
 *   const F = IeltsFraction;
 *   F.parse('7/8')            → { n: 7n, d: 8n }  (null nếu không hợp lệ)
 *   F.str(F.add(a, b))        → "11/8"
 *   F.num(f)                  → 0.875
 *   F.dec(f, 3)               → "0.875"            (cắt số 0 thừa)
 *   F.show(f)                 → "0.875 (7/8)"      (có phân số khi không phải số nguyên / thập phân gọn)
 * ============================================================ */
(function (root, factory) {
    if (typeof module === 'object' && module.exports) module.exports = factory();
    else root.IeltsFraction = factory();
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var MAX_LEN = 40;                       // độ dài chuỗi nhập tối đa
    var MAX_DEN = 1000000000n;              // mẫu số tối đa (1e9) — chặn nhập kiểu 1/99999999999999
    var MAX_NUM = 1000000000000n;           // |tử số| tối đa (1e12)
    var ZERO = 0n, ONE = 1n;

    function gcd(a, b) {
        a = a < ZERO ? -a : a; b = b < ZERO ? -b : b;
        while (b) { var t = a % b; a = b; b = t; }
        return a;
    }

    /** Dựng phân số đã rút gọn; null nếu mẫu = 0 hoặc quá lớn. */
    function make(n, d) {
        n = BigInt(n); d = d === undefined ? ONE : BigInt(d);
        if (d === ZERO) return null;
        if (d < ZERO) { n = -n; d = -d; }
        var g = gcd(n, d);
        if (g > ONE) { n /= g; d /= g; }
        if (n === ZERO) d = ONE;
        return { n: n, d: d };
    }

    function inRange(f) {
        return !!f && f.d <= MAX_DEN && (f.n < ZERO ? -f.n : f.n) <= MAX_NUM;
    }

    /**
     * Đọc ô nhập → phân số | null.
     * Cho phép: số nguyên, thập phân (. hoặc ,), phân số a/b, hỗn số "1 1/2".
     * KHÔNG cho: e-notation, nhiều dấu /, chữ.
     */
    function parse(input) {
        if (input && typeof input === 'object' && typeof input.n === 'bigint' && typeof input.d === 'bigint') return input;
        if (typeof input === 'number') {
            if (!isFinite(input)) return null;
            input = numToDecimalString(input);
        }
        if (input === null || input === undefined) return null;
        var s = String(input).trim().replace(/\s+/g, ' ');
        if (!s || s.length > MAX_LEN) return null;
        s = s.replace(/[−–]/g, '-');           // − – → -
        s = s.replace(/\s*\/\s*/g, '/');                  // "7 / 8" → "7/8"
        var m;
        var f = null;
        // hỗn số: [-]a b/c
        if ((m = /^(-?)(\d+) (\d+)\/(\d+)$/.exec(s))) {
            var whole = BigInt(m[2]), num = BigInt(m[3]), den = BigInt(m[4]);
            if (den === ZERO) return null;
            f = make(whole * den + num, den);
            if (f && m[1] === '-') f = make(-f.n, f.d);
        } else if ((m = /^(-?)(\d+)\/(\d+)$/.exec(s))) {
            if (BigInt(m[3]) === ZERO) return null;
            f = make(BigInt(m[2]) * (m[1] === '-' ? -ONE : ONE), BigInt(m[3]));
        } else if ((m = /^(-?)(\d*)[.,](\d+)$/.exec(s)) || (m = /^(-?)(\d+)()$/.exec(s))) {
            var intPart = m[2] || '0', frac = m[3] || '';
            if (frac.length > 9) return null;
            var den2 = 10n ** BigInt(frac.length);
            var n2 = BigInt(intPart + frac);
            f = make(m[1] === '-' ? -n2 : n2, den2);
        } else {
            return null;
        }
        return inRange(f) ? f : null;
    }

    /** số thực → chuỗi thập phân (tránh "1e-7"). */
    function numToDecimalString(x) {
        // làm tròn 9 chữ số: 0.30000000000000004 → "0.3" (số thực chỉ đến từ code cũ; điểm mới luôn là chuỗi)
        var s = x.toFixed(9);
        return s.indexOf('.') >= 0 ? s.replace(/0+$/, '').replace(/\.$/, '') : s;
    }

    function add(a, b) { return make(a.n * b.d + b.n * a.d, a.d * b.d); }
    function sub(a, b) { return make(a.n * b.d - b.n * a.d, a.d * b.d); }
    function mul(a, b) { return make(a.n * b.n, a.d * b.d); }
    function div(a, b) { return b.n === ZERO ? null : make(a.n * b.d, a.d * b.n); }
    function cmp(a, b) { var l = a.n * b.d, r = b.n * a.d; return l < r ? -1 : l > r ? 1 : 0; }
    function isZero(a) { return a.n === ZERO; }
    function isNeg(a) { return a.n < ZERO; }
    function min(a, b) { return cmp(a, b) <= 0 ? a : b; }
    function max(a, b) { return cmp(a, b) >= 0 ? a : b; }
    function fromInt(k) { return make(BigInt(k), ONE); }

    function sum(list) {
        var t = make(ZERO, ONE);
        for (var i = 0; i < list.length; i++) t = add(t, list[i]);
        return t;
    }

    /** → số thực (chỉ để hiển thị / vẽ biểu đồ; KHÔNG dùng để cộng điểm). */
    function num(f) {
        if (!f) return 0;
        // chia BigInt đủ chính xác: nhân 1e9 trước
        var neg = f.n < ZERO, an = neg ? -f.n : f.n;
        var q = (an * 1000000000n) / f.d;
        var r = Number(q) / 1e9;
        return neg ? -r : r;
    }

    /** "7/8" | "10" — dạng lưu trong JSON. */
    function str(f) {
        if (!f) return '0';
        return f.d === ONE ? f.n.toString() : f.n.toString() + '/' + f.d.toString();
    }

    /** Thập phân làm tròn `digits` chữ số, bỏ số 0 thừa: dec(7/8,3)="0.875", dec(10/3,2)="3.33", dec(5)="5". */
    function dec(f, digits) {
        if (!f) return '0';
        digits = digits === undefined ? 3 : digits;
        var neg = f.n < ZERO, an = neg ? -f.n : f.n;
        var scale = 10n ** BigInt(digits);
        var q = (an * scale * 2n + f.d) / (f.d * 2n);   // làm tròn nửa lên
        var ip = q / scale, fp = (q % scale).toString().padStart(digits, '0');
        var out = ip.toString() + (digits ? '.' + fp : '');
        if (digits) out = out.replace(/0+$/, '').replace(/\.$/, '');
        if (neg && /[1-9]/.test(out)) out = '-' + out;
        return out;
    }

    /** Hiển thị cho người đọc: "0.875 (7/8)"; số nguyên → "10"; thập phân gọn đúng (vd 5/2 = 2.5) → "2.5". */
    function show(f, digits) {
        if (!f) return '0';
        if (f.d === ONE) return f.n.toString();
        var d = dec(f, digits === undefined ? 3 : digits);
        var back = parse(d);
        if (back && cmp(back, f) === 0) return d;        // thập phân đúng tuyệt đối
        return d + ' (' + str(f) + ')';
    }

    /** Chuỗi lưu (hoặc số) → phân số, sai → mặc định `fallback` (phân số) hoặc null. */
    function from(v, fallback) {
        var f = parse(v);
        return f || (fallback === undefined ? null : fallback);
    }

    return {
        make: make, parse: parse, from: from, fromInt: fromInt,
        add: add, sub: sub, mul: mul, div: div, cmp: cmp, isZero: isZero, isNeg: isNeg, min: min, max: max, sum: sum,
        num: num, str: str, dec: dec, show: show, gcd: gcd,
        ZERO: make(0, 1), ONE: make(1, 1)
    };
});
