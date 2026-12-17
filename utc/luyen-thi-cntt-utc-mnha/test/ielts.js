// Test dạng bài IELTS: node test/ielts.js   (không cần Mongo / GitHub / mạng)
//  1. điểm PHÂN SỐ chính xác (7/8, 6.788, 10/3 ×3 = 10)
//  2. dựng đề từ "Đề cương 1" mẫu (public/data/ielts-de-cuong-1.json): lỗi khi chưa điền đáp án nghe, đúng sau khi điền
//  3. đánh số liên tục 1–20 ở Listening / Reading, chấm tự động, chấm tay Writing/Speaking bằng phân số
//  4. bản gửi sinh viên KHÔNG lộ đáp án / giải thích / transcript
//  5. audio mã hoá: khung do TRÌNH DUYỆT (Web Crypto) tạo → máy chủ giải mã; sửa 1 bit / đảo khung → từ chối; ieltsAudio.js chạy trong vm
'use strict';
const assert = require('assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

process.env.ENCRYPTION_MASTER_KEY = crypto.randomBytes(32).toString('hex');
const F = require('../public/js/ieltsFraction');
const svc = require('../services/ieltsService');
const MAINT = svc.MAINTENANCE_SKILLS.splice(0);   // các kiểm tra cũ chạy khi KHÔNG có kỹ năng bảo trì
const ac = require('../services/quizAudioCryptoService');

let n = 0; const ok = (m) => console.log('  ✓ ' + m, ++n);
const sample = () => JSON.parse(fs.readFileSync(path.join(__dirname, '../public/data/ielts-de-cuong-1.json'), 'utf8'));

(async () => {
    // ---------- 1. phân số ----------
    const P = (s) => F.parse(s);
    assert.strictEqual(F.str(P('7/8')), '7/8'); assert.strictEqual(F.num(P('7/8')), 0.875);
    assert.strictEqual(F.str(P('6.788')), '1697/250'); assert.strictEqual(F.dec(P('6,788'), 3), '6.788');
    assert.strictEqual(F.str(P('1 1/2')), '3/2'); assert.strictEqual(F.str(P('.5')), '1/2');
    ['1/0', 'abc', '1e3', '1/2/3', '', '0.1234567891', '7/8/9', '--1'].forEach((s) => assert.strictEqual(P(s), null, s));
    ok('đọc được 7/8, 6.788, 6,788, 1 1/2, .5; từ chối 1/0, chữ, e-notation');
    const third = P('10/3');
    assert.strictEqual(F.str(F.add(F.add(third, third), third)), '10'); ok('10/3 × 3 = 10 chính xác (số thực sẽ ra 9.999…)');
    assert.strictEqual(F.str(F.add(P('0.1'), P('0.2'))), '3/10'); ok('0.1 + 0.2 = 3/10 chính xác');
    assert.strictEqual(F.show(P('5/2')), '2.5'); assert.strictEqual(F.show(P('10/3')), '3.333 (10/3)'); assert.strictEqual(F.show(P('4')), '4');
    ok('hiển thị: 2.5 · 3.333 (10/3) · 4');

    // ---------- 2. dựng đề mẫu ----------
    const raw = sample();
    let r = svc.build(raw);
    assert.ok(r.errors, 'đề mẫu chưa điền đáp án nghe phải báo lỗi');
    assert.ok(r.errors.some((e) => /chưa chọn đáp án đúng/.test(e.msg)), 'báo câu nghe chưa có đáp án');
    assert.ok(r.errors.some((e) => /chỗ trống \{\{ \}\} chưa ghi đáp án/.test(e.msg)), 'báo ô điền chưa có đáp án');
    ok('đề mẫu chưa điền đáp án Listening → báo đủ lỗi (' + r.errors.length + ' lỗi), không lưu nhầm');

    // điền đáp án nghe giả để test
    const L = raw.sections[0];
    L.parts[0].groups[0].questions.forEach((q, i) => { q.correct = [['A', 'B', 'C', 'B', 'A'][i]]; });
    L.parts[3].groups[0].questions.forEach((q, i) => { q.correct = [['A', 'B', 'C', 'C', 'B'][i]]; });
    const fill = (lines, ans) => { let k = 0; lines.forEach((l) => { l.text = l.text.replace('{{}}', () => '{{' + ans[k++] + '}}'); }); };
    fill(L.parts[1].groups[0].lines, ['Friday', '7.30', 'Brown', '07712 345678', 'nuts|no nuts']);
    fill(L.parts[2].groups[0].lines, ['spring', 'newspaper|newspapers', '15', 'robot vacuum|robot', 'half past nine|9.30']);
    raw.sections[0].parts[0].audio = { enc: true, id: '1765000000000-abc123', frames: ['https://raw.githubusercontent.com/o/r/main/cache/audio/1765000000000-abc123/000.enc', 'https://raw.githubusercontent.com/o/r/main/cache/audio/1765000000000-abc123/001.enc'], mime: 'audio/mpeg', bytes: 3000000, name: 'part1.mp3' };
    r = svc.build(raw);
    assert.ok(!r.errors, JSON.stringify(r.errors));
    const quiz = r.quiz;
    assert.strictEqual(quiz.kind, 'ielts'); assert.strictEqual(quiz.sections.length, 4);
    ok('đề mẫu (4 kỹ năng, ' + r.counts.total + ' câu) dựng thành công');
    assert.deepStrictEqual([r.counts.mcq, r.counts.tf, r.counts.fill, r.counts.manual, r.counts.total], [17, 7, 16, 9, 49]);

    // ---------- 3. đánh số + chấm ----------
    const num = svc.numbering(quiz);
    const nums = (sk) => svc.allQuestions(quiz).filter((x) => x.sec.skill === sk).map((x) => num.get(x.q.id).no);
    assert.deepStrictEqual(nums('listening'), Array.from({ length: 20 }, (_, i) => i + 1));
    assert.deepStrictEqual(nums('reading'), Array.from({ length: 20 }, (_, i) => i + 1));
    ok('Listening 1–20 và Reading 1–20 đánh số liên tục qua các Part / dạng bài');

    // bài làm đúng hoàn toàn phần tự chấm
    const key = {};
    for (const { g, q } of svc.allQuestions(quiz)) {
        if (g.type === 'mcq') key[q.id] = q.correct; else if (g.type === 'tfng' || g.type === 'matching') key[q.id] = q.correct;
        else if (g.type === 'completion' || g.type === 'short') key[q.id] = q.answers[q.answers.length - 1];
        else key[q.id] = 'My answer text';
    }
    const answers = svc.sanitizeAnswers(quiz, key);
    let res = svc.grade(quiz, answers, {});
    assert.strictEqual(res.correctCount, 40); assert.strictEqual(res.totalCount, 40);
    const secL = res.sections.find((s) => s.skill === 'listening'), secR = res.sections.find((s) => s.skill === 'reading');
    assert.strictEqual(secL.score, '10'); assert.strictEqual(secR.score, '10');
    assert.strictEqual(res.manualPending, 9); assert.ok(res.sections.find((s) => s.skill === 'writing').pending);
    // chưa chấm tay: điểm = (10 + 10 + 0 + 0) × 10 / 40 = 5
    assert.strictEqual(res.scoreFrac, '5'); assert.strictEqual(res.score, 5);
    ok('Listening + Reading đúng hết = 10/10 mỗi kỹ năng; Writing/Speaking chờ chấm → tổng tạm 5/10');

    // sai vài câu → điểm phân số chính xác: Listening 17/20 → 17/20 × 10 = 17/2
    const wrong = Object.assign({}, answers);
    const lq = svc.allQuestions(quiz).filter((x) => x.sec.skill === 'listening').slice(0, 3);
    lq.forEach((x) => { wrong[x.q.id] = x.g.type === 'mcq' ? [x.q.options.find((o) => !x.q.correct.includes(o.key)).key] : 'zzz'; });
    res = svc.grade(quiz, wrong, {});
    assert.strictEqual(res.sections.find((s) => s.skill === 'listening').score, '17/2');
    ok('Listening đúng 17/20 → 17/2 = 8.5 điểm (chính xác, không lệch số)');

    // câu điền: không phân biệt hoa/thường, dấu cách, dấu chấm cuối, ’ → '
    const q1 = svc.allQuestions(quiz).find((x) => x.g.type === 'completion' && x.sec.skill === 'reading').q;
    const t = (v) => svc.grade(quiz, { [q1.id]: v }, {}).items.find((i) => i.id === q1.id).correct;
    assert.ok(t('  Portion   SIZE. ')); assert.ok(t('portions')); assert.ok(!t('size')); assert.ok(!t(''));
    ok('so đáp án điền: bỏ hoa/thường, khoảng trắng, dấu chấm; nhiều đáp án chấp nhận');

    // chấm tay Writing/Speaking bằng phân số
    const mq = svc.allQuestions(quiz).filter((x) => x.q.manual);
    const manual = {};
    manual[mq.find((x) => x.sec.skill === 'writing').q.id] = '7/8';           // 7/8 trên 10 điểm
    mq.filter((x) => x.sec.skill === 'speaking').forEach((x, i) => { manual[x.q.id] = i === 0 ? '6.788' : '1/3'; });
    res = svc.grade(quiz, answers, manual);
    assert.strictEqual(res.manualPending, 0);
    const w = res.sections.find((s) => s.skill === 'writing');
    assert.strictEqual(w.earned, '7/8'); assert.strictEqual(w.score, '7/8');                 // 7/8 / 10 × 10
    const sp = res.sections.find((s) => s.skill === 'speaking');
    // speaking: 7 câu Part 1 (mỗi 1 điểm) + cue 5 điểm = 12 điểm; chấm 6.788 (cắt còn 1) + 1/3 × 7 = 1 + 7/3
    assert.strictEqual(sp.points, '12');
    assert.strictEqual(sp.earned, F.str(F.add(P('1'), F.mul(P('1/3'), F.fromInt(7)))));
    ok('chấm tay Writing 7/8 và Speaking 6.788 / 1/3 → cộng chính xác; điểm cắt ở mức tối đa của câu');
    const manualBad = svc.parseManual({ a: '5/0', b: 'x', c: '-1', d: '3/4' });
    assert.deepStrictEqual(manualBad, { d: '3/4' }); ok('điểm chấm tay sai (chia 0, chữ, số âm) bị bỏ');

    // multi-mcq: 2 đáp án đúng → 2 số câu, chấm từng ý
    const multi = svc.build({ maxScore: '10', sections: [{ skill: 'reading', maxScore: '10', parts: [{ title: 'P', groups: [{ type: 'mcq', ppq: '1', title: 'Choose TWO', questions: [
        { text: 'Q', options: ['a', 'b', 'c', 'd', 'e'], correct: ['A', 'C'] }, { text: 'Q2', options: ['x', 'y'], correct: ['B'] }] }] }] }] });
    assert.ok(!multi.errors); const mnum = svc.numbering(multi.quiz); const mqs = svc.allQuestions(multi.quiz);
    assert.deepStrictEqual([mnum.get(mqs[0].q.id).no, mnum.get(mqs[0].q.id).noTo, mnum.get(mqs[1].q.id).no], [1, 2, 3]);
    const g1 = svc.grade(multi.quiz, svc.sanitizeAnswers(multi.quiz, { [mqs[0].q.id]: ['A', 'B', 'C'], [mqs[1].q.id]: 'B' }), {});
    assert.strictEqual(g1.totalCount, 3);
    assert.strictEqual(g1.correctCount, 2);       // chọn thừa bị cắt còn 2 (A,B) → A đúng, B sai; câu 2 đúng
    ok('câu chọn nhiều đáp án: chiếm 2 số câu, chọn thừa bị cắt, chấm từng đáp án');

    // ---------- 4. không lộ đáp án ----------
    const view = JSON.stringify(svc.toStudentView(quiz));
    ['"correct"', '"answers"', 'explanationHtml', 'transcript', 'sampleHtml', 'Friday'].forEach((k) => assert.ok(!view.includes(k), 'lộ ' + k));
    assert.ok(view.includes('[[') && view.includes('"no":1'));
    ok('bản gửi sinh viên không có correct / answers / explanation / transcript / đáp án trong ô trống');
    const ed = svc.toEditable(quiz);
    const compl = ed.sections[0].parts[1].groups[0];
    assert.ok(compl.lines[1].text.includes('{{Friday}}') && !compl.questions); ok('đưa đề về dạng dễ sửa: [[id]] → {{đáp án}}');
    const again = svc.build(ed);
    assert.ok(!again.errors, JSON.stringify(again.errors)); assert.strictEqual(svc.grade(again.quiz, answers, {}).correctCount, 40);
    ok('sửa → lưu lại không đổi kết quả chấm');

    // ---------- 5. audio ----------
    assert.strictEqual(svc.normalizeAudio({ enc: true, id: 'bad', frames: [] }).error.length > 0, true);
    assert.ok(svc.normalizeAudio({ enc: true, id: '1765000000000-abc123', frames: ['https://evil.example/x/000.enc'] }).error); ok('manifest audio sai id / link lạ → từ chối');
    const plain = Buffer.concat([Buffer.from('ID3'), Buffer.from([4, 0, 0, 0, 0, 0, 0]), crypto.randomBytes(5000)]);
    const f0 = ac.encryptFrame(plain, 0, 3), f1 = ac.encryptFrame(crypto.randomBytes(900), 1, 3);
    assert.ok(f0.subarray(0, 4).equals(Buffer.from('QAU1')) && !f0.includes(plain.subarray(0, 16)));
    const d0 = ac.decryptFrame(f0); assert.ok(d0.plain.equals(plain) && d0.index === 0 && d0.total === 3);
    assert.strictEqual(ac.sniffAudio(d0.plain), 'audio/mpeg'); ok('khung audio: mã hoá → giải mã đúng, nhận ra mp3');
    const bad = Buffer.from(f1); bad[bad.length - 1] ^= 1;
    assert.throws(() => ac.decryptFrame(bad), /không giải mã được/);
    const swapped = Buffer.from(f1); swapped.writeUInt32BE(2, 4);                    // đổi index trong header → AAD lệch
    assert.throws(() => ac.decryptFrame(swapped), /không giải mã được/);
    assert.throws(() => ac.decryptFrame(Buffer.from('QAU1' + 'x'.repeat(100))), /index\/total|không đúng/);
    assert.throws(() => ac.deriveKey('abc'), /Salt/);
    ok('khung bị sửa 1 bit / đổi index / file lạ / salt sai → từ chối');

    // khung do TRÌNH DUYỆT (Web Crypto) tạo, đúng như public/js/ieltsAudio.js
    const subtle = crypto.webcrypto.subtle;
    const b64u = (u) => Buffer.from(u).toString('base64url');
    const salt = crypto.randomBytes(16), iv = crypto.randomBytes(12), index = 1, total = 2;
    const aad = new Uint8Array(12); aad.set([0x51, 0x41, 0x55, 0x31], 0); new DataView(aad.buffer).setUint32(4, index); new DataView(aad.buffer).setUint32(8, total);
    const k = await subtle.importKey('raw', Buffer.from(ac.deriveKey(b64u(salt)), 'base64url'), { name: 'AES-GCM' }, false, ['encrypt']);
    const body = crypto.randomBytes(777);
    const encd = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData: aad, tagLength: 128 }, k, body));
    const ctLen = encd.length - 16, frame = new Uint8Array(56 + ctLen);
    frame.set(aad, 0); frame.set(salt, 12); frame.set(iv, 28); frame.set(encd.subarray(ctLen), 40); frame.set(encd.subarray(0, ctLen), 56);
    const dd = ac.decryptFrame(Buffer.from(frame)); assert.ok(dd.plain.equals(body) && dd.index === 1);
    ok('khung do trình duyệt (Web Crypto) mã hoá → máy chủ giải mã được');

    // ieltsAudio.js (trình duyệt) giải mã & ghép đúng các khung do máy chủ / trình duyệt tạo — chạy trong vm với fetch giả
    const parts = [crypto.randomBytes(2 * 1024 * 1024 + 11), crypto.randomBytes(1234)];
    parts[0][0] = 0x49; parts[0][1] = 0x44; parts[0][2] = 0x33;
    const frames = parts.map((p, i) => ac.encryptFrame(p, i, parts.length));
    const urls = frames.map((_, i) => 'https://raw.githubusercontent.com/o/r/main/cache/audio/1765000000000-abc123/00' + i + '.enc');
    const sandbox = {
        console, TextEncoder, TextDecoder, Uint8Array, ArrayBuffer, DataView, Promise, setTimeout, clearTimeout, atob: (s) => Buffer.from(s, 'base64').toString('latin1'), btoa: (s) => Buffer.from(s, 'latin1').toString('base64'),
        crypto: crypto.webcrypto, URL: { createObjectURL: (b) => { sandbox.__blob = b; return 'blob:test'; }, revokeObjectURL() {} }, Blob,
        window: {}, document: { addEventListener() {}, createElement: () => ({ style: {} }), head: { appendChild() {} } },
        fetch: async (u, opt) => {
            if (String(u).endsWith('/keys')) {
                const salts = JSON.parse(opt.body).salts; return { ok: true, status: 200, text: async () => JSON.stringify({ success: true, keys: ac.deriveKeys(salts) }) };
            }
            const i = urls.indexOf(String(u)); assert.ok(i >= 0, 'tải đúng link khung');
            return { ok: true, status: 200, arrayBuffer: async () => frames[i].buffer.slice(frames[i].byteOffset, frames[i].byteOffset + frames[i].length) };
        },
    };
    sandbox.self = sandbox.window; sandbox.window.crypto = crypto.webcrypto;
    vm.createContext(sandbox);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '../public/js/ieltsAudio.js'), 'utf8'), sandbox);
    const A = sandbox.window.IeltsAudio; assert.ok(A, 'ieltsAudio.js nạp được');
    const blobUrl = await A.load({ enc: true, id: '1765000000000-abc123', frames: urls, mime: 'audio/mpeg', bytes: parts[0].length + parts[1].length }, { keysUrl: '/api/ielts-audio/keys' });
    assert.strictEqual(blobUrl, 'blob:test');
    const got = Buffer.from(await sandbox.__blob.arrayBuffer());
    assert.ok(got.equals(Buffer.concat(parts))); assert.strictEqual(sandbox.__blob.type, 'audio/mpeg');
    ok('ieltsAudio.js: tải 2 khung → giải mã → ghép thành Blob audio/mpeg đúng từng byte');

    // ---- Speaking đang BẢO TRÌ (mặc định) ----
    svc.MAINTENANCE_SKILLS.push(...MAINT);
    {
        const sv = svc.toStudentView(quiz);
        const sp = sv.sections.find((x) => x.skill === 'speaking');
        assert.ok(sp && sp.maintenance === true && sp.parts.length === 0, 'Speaking: chỉ còn nhãn bảo trì');
        const g = svc.grade(quiz, {}, {});
        assert.ok(!g.sections.some((x) => x.skill === 'speaking'), 'Speaking không vào điểm');
        assert.ok(!g.items.some((x) => x.type === 'speaking'), 'Speaking không có câu chấm');
        assert.ok(g.manualTotal >= 1, 'còn câu Writing chấm tay');
        ok('Speaking bảo trì: không hiện cho sinh viên, không tính điểm');
    }

    console.log('\nĐẠT ' + n + ' kiểm tra.');
})().catch((e) => { console.error('\n✗ LỖI:', e); process.exit(1); });
