// ============================================================
// services/ieltsService.js — BÀI THI KIỂU IELTS (Listening / Reading / Writing / Speaking)
// ------------------------------------------------------------
// Lưu như một bài trắc nghiệm (lesson.type = 'quiz') nhưng đề có `quiz.kind = 'ielts'` và KHÔNG có `quiz.parts`
// (mcq/tf/fill) — thay vào đó là cây:
//
//   quiz = { version: 2, kind: 'ielts', maxScore: "10",
//     sections: [ { id, skill, title, maxScore: "10",               ← kỹ năng, THEO THỨ TỰ LÀM BÀI
//         parts: [ { id, title, note, passage, image, transcript,    ← Part / Passage / Task (mỗi Part có audio riêng)
//             audio: { enc:true, id, frames:[url…], mime, bytes, name } | { url } | null,
//             groups: [ { id, type, title, … questions: [ … ] } ] } ] } ] }
//
// Dạng bài (group.type): mcq · tfng (variant tfng|ynng) · completion (layout sentences|notes|form) · short · matching · writing · speaking.
// Số section / part / dạng bài / câu KHÔNG giới hạn cứng (chỉ có trần chống lạm dụng ở LIMITS, rất rộng).
//
// ĐIỂM: toàn bộ là PHÂN SỐ chính xác (public/js/ieltsFraction.js) — nhập được 7/8, 6.788, 10, 1 1/2…; lưu dạng chuỗi "7/8".
//   điểm câu  = ppq của dạng bài (mặc định "1"); câu tự luận/nói = `points` (mặc định "10"), giáo viên chấm tay.
//   điểm kỹ năng = (điểm đạt / tổng điểm) × section.maxScore ; điểm bài = Σ điểm kỹ năng × quiz.maxScore / Σ section.maxScore.
// ============================================================
'use strict';
const crypto = require('crypto');
const F = require('../public/js/ieltsFraction');
const { sanitizeExplanationHtml, htmlToEditable } = require('./sanitizeService');
const { normalizeAudioUrl } = require('./quizAudioService');
const audioCrypto = require('./quizAudioCryptoService');

const SKILLS = ['listening', 'reading', 'writing', 'speaking'];
const SKILL_INFO = {
    listening: { label: 'Listening', partLabel: 'Part' },
    reading: { label: 'Reading', partLabel: 'Passage' },
    writing: { label: 'Writing', partLabel: 'Task' },
    speaking: { label: 'Speaking', partLabel: 'Part' },
};
const AUTO_TYPES = ['mcq', 'tfng', 'completion', 'short', 'matching'];
const TYPES_BY_SKILL = {
    listening: AUTO_TYPES, reading: AUTO_TYPES, writing: ['writing'], speaking: ['speaking'],
};
const TYPE_LABEL = {
    mcq: 'Trắc nghiệm A/B/C/D', tfng: 'True / False / Not Given (hoặc Yes / No / Not Given)',
    completion: 'Điền vào chỗ trống (form / notes / sentence)', short: 'Trả lời ngắn',
    matching: 'Nối (matching headings / information / map / diagram)', writing: 'Writing (viết)', speaking: 'Speaking (nói)',
};
const TFNG = { tfng: ['TRUE', 'FALSE', 'NOT GIVEN'], ynng: ['YES', 'NO', 'NOT GIVEN'] };
const COMPLETION_LAYOUTS = ['sentences', 'notes', 'form'];

// Trần chống lạm dụng — rất rộng, "không giới hạn" trong thực tế
const LIMITS = {
    SECTIONS: 12, PARTS: 60, GROUPS: 60, QUESTIONS: 600, OPTIONS: 26, LINES: 400, TOTAL_QUESTIONS: 4000,
    TEXT: 600, TITLE: 300, HTML: 20000, PASSAGE: 60000, ANSWER_LEN: 120, WRITING_LEN: 30000, SPEAKING_LEN: 20000, BULLETS: 12,
};
const DEFAULT_SKILL_MAX = '10';
const DEFAULT_MANUAL_POINTS = '10';
const DEFAULT_PPQ = '1';

const AUDIO_MIMES = ['audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/ogg', 'audio/mp4', 'audio/aac', 'audio/x-m4a', 'audio/flac', 'audio/webm', 'audio/opus'];
const ID_RE = /^[a-z][a-z0-9-]{1,31}$/;
const AUDIO_ID_RE = /^\d{10,14}-[a-z0-9]{6}$/;

const rid = (p) => p + '-' + crypto.randomBytes(3).toString('hex');
/** Kỹ năng đang BẢO TRÌ: không hiện câu hỏi cho sinh viên, không tính vào điểm. */
const MAINTENANCE_SKILLS = ['speaking'];

const isKind = (quiz) => !!quiz && quiz.kind === 'ielts' && Array.isArray(quiz.sections);

// ---------- làm sạch ----------
const T = (s, max) => String(s == null ? '' : s).replace(/\r/g, '').trim().slice(0, max || LIMITS.TEXT);
const T1 = (s, max) => T(s, max).replace(/\s*\n\s*/g, ' ');                   // 1 dòng
const H = (s, max) => (s ? (sanitizeExplanationHtml(String(s), { maxLength: max || LIMITS.HTML }) || '') : '');
const posInt = (v, def, min, max) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };
function fracStr(v, def) { const f = F.parse(v); return f && !F.isNeg(f) && !F.isZero(f) ? F.str(f) : def; }
function cleanId(v, used, prefix) {
    let id = typeof v === 'string' && ID_RE.test(v) ? v : rid(prefix);
    while (used.has(id)) id = rid(prefix);
    used.add(id);
    return id;
}
function cleanImage(v) {
    const s = T1(v, 500);
    if (!s) return '';
    // chỉ https (ảnh mã hoá cũng là link raw.githubusercontent.com/…/cache/image/*.enc, quizEncImage.js tự giải mã)
    return /^https:\/\/[^\s"'<>]+$/.test(s) ? s : '';
}
const letter = (i) => String.fromCharCode(65 + i);

// ---------- âm thanh ----------
const FRAME_URL_RE = /^https:\/\/raw\.githubusercontent\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/[^\s?#]+\/cache\/audio\/(\d{10,14}-[a-z0-9]{6})\/(\d{3})\.enc$/;

/** Manifest audio của 1 Part → { enc:true, id, frames, mime, bytes, name } | { url } | null  (lỗi → { error }) */
function normalizeAudio(raw) {
    if (!raw || typeof raw !== 'object') return { audio: null };
    if (raw.enc) {
        const id = String(raw.id || '');
        if (!AUDIO_ID_RE.test(id)) return { error: 'Mã audio mã hoá không hợp lệ.' };
        const frames = Array.isArray(raw.frames) ? raw.frames.map(String) : [];
        if (!frames.length || frames.length > audioCrypto.MAX_FRAMES) return { error: 'Audio mã hoá thiếu khung hoặc quá dài.' };
        for (let i = 0; i < frames.length; i++) {
            const m = FRAME_URL_RE.exec(frames[i]);
            if (!m || m[1] !== id || Number(m[2]) !== i) return { error: 'Link khung audio ' + (i + 1) + ' không hợp lệ.' };
        }
        const mime = AUDIO_MIMES.includes(String(raw.mime)) ? String(raw.mime) : 'audio/mpeg';
        return { audio: { enc: true, id, frames, mime, bytes: posInt(raw.bytes, 0, 0, audioCrypto.MAX_AUDIO_BYTES), name: T1(raw.name, 120) } };
    }
    if (raw.url) {
        const a = normalizeAudioUrl(raw.url);
        if (a.error) return { error: a.error };
        return a.url ? { audio: { url: a.url } } : { audio: null };
    }
    return { audio: null };
}

// ---------- dựng đề từ dữ liệu trình soạn ----------
const BLANK_RE = /\{\{([^{}]*)\}\}/g;

function buildMcq(g, base, err, at) {
    const questions = [];
    (Array.isArray(g.questions) ? g.questions : []).slice(0, LIMITS.QUESTIONS).forEach((q, i) => {
        const where = at + ' · câu ' + (i + 1);
        const text = T(q && q.text);
        const opts = (Array.isArray(q && q.options) ? q.options : []).slice(0, LIMITS.OPTIONS)
            .map((o) => T1(o && typeof o === 'object' ? o.text : o, LIMITS.TEXT)).filter((s) => s);
        if (!text) return err(where + ': chưa nhập nội dung câu hỏi.');
        if (opts.length < 2) return err(where + ': cần ít nhất 2 đáp án.');
        const keys = opts.map((_, k) => letter(k));
        const correct = [...new Set((Array.isArray(q.correct) ? q.correct : [q.correct]).map((x) => String(x || '').toUpperCase()))].filter((k) => keys.includes(k)).sort();
        if (!correct.length) return err(where + ': chưa chọn đáp án đúng.');
        questions.push({
            id: base + '.' + (questions.length + 1), text, image: cleanImage(q.image),
            options: opts.map((t, k) => ({ key: keys[k], text: t })), correct, multi: correct.length > 1,
            explanationHtml: H(q.explanationHtml || q.explanation, 3000),
        });
    });
    return { questions };
}

function buildTfng(g, base, err, at) {
    const variant = g.variant === 'ynng' ? 'ynng' : 'tfng';
    const allowed = TFNG[variant];
    const questions = [];
    (Array.isArray(g.questions) ? g.questions : []).slice(0, LIMITS.QUESTIONS).forEach((q, i) => {
        const where = at + ' · câu ' + (i + 1);
        const text = T(q && q.text);
        if (!text) return err(where + ': chưa nhập nội dung nhận định.');
        const c = String(q.correct || '').toUpperCase().replace(/^NG$/, 'NOT GIVEN').replace(/^T$/, variant === 'tfng' ? 'TRUE' : 'YES')
            .replace(/^F$/, variant === 'tfng' ? 'FALSE' : 'NO').replace(/^Y$/, 'YES').replace(/^N$/, 'NO').replace(/_/g, ' ');
        if (!allowed.includes(c)) return err(where + ': chưa chọn đáp án (' + allowed.join(' / ') + ').');
        questions.push({ id: base + '.' + (questions.length + 1), text, correct: c, explanationHtml: H(q.explanationHtml || q.explanation, 3000) });
    });
    return { variant, questions };
}

function buildCompletion(g, base, err, at) {
    const layout = COMPLETION_LAYOUTS.includes(g.layout) ? g.layout : 'sentences';
    const lines = [];
    const questions = [];
    (Array.isArray(g.lines) ? g.lines : []).slice(0, LIMITS.LINES).forEach((ln, i) => {
        const raw = typeof ln === 'string' ? { text: ln } : (ln || {});
        const heading = !!raw.heading;
        const label = T1(raw.label, 200);
        let text = T(raw.text, 1500).replace(/\[\[|\]\]/g, '');
        const expl = H(raw.explanationHtml || raw.explanation, 3000);
        let bad = false;
        text = text.replace(BLANK_RE, (_m, inner) => {
            const answers = inner.split('|').map((a) => T1(a, LIMITS.ANSWER_LEN)).filter(Boolean);
            if (!answers.length) { bad = true; return ''; }
            const id = base + '.' + (questions.length + 1);
            questions.push({ id, answers, explanationHtml: expl });
            return '[[' + id + ']]';
        });
        if (bad) return err(at + ' · dòng ' + (i + 1) + ': có chỗ trống {{ }} chưa ghi đáp án.');
        if (!text && !label) return;                         // bỏ dòng trống hẳn
        lines.push({ label, text, heading });
    });
    if (!questions.length) err(at + ': dạng điền chỗ trống cần ít nhất 1 chỗ trống — viết đáp án trong {{ }}, ví dụ  Day: {{Friday}}.');
    return { layout, lines, questions };
}

function buildShort(g, base, err, at) {
    const questions = [];
    (Array.isArray(g.questions) ? g.questions : []).slice(0, LIMITS.QUESTIONS).forEach((q, i) => {
        const where = at + ' · câu ' + (i + 1);
        const text = T(q && q.text);
        const answers = (Array.isArray(q && q.answers) ? q.answers : String((q && q.answers) || '').split('|')).map((a) => T1(a, LIMITS.ANSWER_LEN)).filter(Boolean);
        if (!text) return err(where + ': chưa nhập câu hỏi.');
        if (!answers.length) return err(where + ': chưa nhập đáp án (nhiều đáp án chấp nhận → ngăn cách bằng |).');
        questions.push({ id: base + '.' + (questions.length + 1), text, answers, explanationHtml: H(q.explanationHtml || q.explanation, 3000) });
    });
    return { questions };
}

function buildMatching(g, base, err, at) {
    const options = (Array.isArray(g.options) ? g.options : []).slice(0, LIMITS.OPTIONS)
        .map((o) => T1(o && typeof o === 'object' ? o.text : o, LIMITS.TEXT)).filter(Boolean);
    if (options.length < 2) err(at + ': bảng lựa chọn (A, B, C…) cần ít nhất 2 mục.');
    const keys = options.map((_, k) => letter(k));
    const questions = [];
    (Array.isArray(g.questions) ? g.questions : []).slice(0, LIMITS.QUESTIONS).forEach((q, i) => {
        const where = at + ' · câu ' + (i + 1);
        const text = T(q && q.text);
        const c = String((q && q.correct) || '').toUpperCase();
        if (!text) return err(where + ': chưa nhập nội dung.');
        if (!keys.includes(c)) return err(where + ': chưa chọn đáp án đúng trong bảng lựa chọn.');
        questions.push({ id: base + '.' + (questions.length + 1), text, correct: c, explanationHtml: H(q.explanationHtml || q.explanation, 3000) });
    });
    return { options: options.map((t, k) => ({ key: keys[k], text: t })), reuse: g.reuse !== false, questions };
}

function buildWriting(g, base, err, at) {
    const questions = [];
    (Array.isArray(g.questions) ? g.questions : []).slice(0, LIMITS.QUESTIONS).forEach((q, i) => {
        const where = at + ' · đề ' + (i + 1);
        const prompt = H(q && q.prompt, 6000);
        if (!prompt) return err(where + ': chưa nhập đề viết.');
        const minWords = posInt(q.minWords, 0, 0, 5000), maxWords = posInt(q.maxWords, 0, 0, 10000);
        questions.push({
            id: base + '.' + (questions.length + 1), manual: true, prompt, minWords, maxWords: maxWords >= minWords ? maxWords : 0,
            image: cleanImage(q.image), points: fracStr(q.points, DEFAULT_MANUAL_POINTS), sampleHtml: H(q.sampleHtml, 8000),
        });
    });
    return { questions };
}

function buildSpeaking(g, base, err, at) {
    const questions = [];
    (Array.isArray(g.questions) ? g.questions : []).slice(0, LIMITS.QUESTIONS).forEach((q, i) => {
        const where = at + ' · mục ' + (i + 1);
        const prompt = T(q && q.prompt, 1200);
        if (!prompt) return err(where + ': chưa nhập câu hỏi / chủ đề.');
        const kind = q.kind === 'cue' ? 'cue' : 'question';
        const bullets = kind === 'cue' ? (Array.isArray(q.bullets) ? q.bullets : String(q.bullets || '').split('\n')).map((b) => T1(b, 200)).filter(Boolean).slice(0, LIMITS.BULLETS) : [];
        questions.push({
            id: base + '.' + (questions.length + 1), manual: true, kind, prompt, bullets,
            prepSeconds: kind === 'cue' ? posInt(q.prepSeconds, 60, 0, 600) : 0,
            points: fracStr(q.points, DEFAULT_MANUAL_POINTS), sampleHtml: H(q.sampleHtml, 4000),
        });
    });
    return { questions };
}

const BUILDERS = { mcq: buildMcq, tfng: buildTfng, completion: buildCompletion, short: buildShort, matching: buildMatching, writing: buildWriting, speaking: buildSpeaking };

/**
 * Dựng đề chuẩn từ dữ liệu trình soạn. Trả { quiz, counts } hoặc { errors: [{ msg }] }.
 * Lỗi được gom hết (không dừng ở lỗi đầu) để admin sửa một lượt.
 */
function build(body) {
    const errors = [];
    const err = (msg) => { if (errors.length < 60) errors.push({ msg }); };
    const src = body || {};
    const secList = Array.isArray(src.sections) ? src.sections.slice(0, LIMITS.SECTIONS) : [];
    if (!secList.length) return { errors: [{ msg: 'Đề cần ít nhất 1 kỹ năng (Listening / Reading / Writing / Speaking).' }] };

    const used = new Set();
    let totalQuestions = 0;
    const sections = secList.map((s, si) => {
        const skill = SKILLS.includes(s && s.skill) ? s.skill : null;
        const secAt = 'Kỹ năng ' + (si + 1);
        if (!skill) { err(secAt + ': chưa chọn kỹ năng.'); return null; }
        const info = SKILL_INFO[skill];
        const sec = {
            id: cleanId(s.id, used, 's'), skill, title: T1(s.title, LIMITS.TITLE) || info.label,
            maxScore: fracStr(s.maxScore, DEFAULT_SKILL_MAX), instructionsHtml: H(s.instructionsHtml || s.instructions, 3000), parts: [],
        };
        const partList = Array.isArray(s.parts) ? s.parts.slice(0, LIMITS.PARTS) : [];
        if (!partList.length) err(sec.title + ': cần ít nhất 1 ' + info.partLabel + '.');
        partList.forEach((p, pi) => {
            const pAt = sec.title + ' › ' + (T1(p && p.title, 80) || info.partLabel + ' ' + (pi + 1));
            const part = {
                id: cleanId(p && p.id, used, 'p'), title: T1(p && p.title, LIMITS.TITLE) || (info.partLabel + ' ' + (pi + 1)),
                note: H(p && p.note, 3000), passageTitle: T1(p && p.passageTitle, 200), passage: H(p && p.passage, LIMITS.PASSAGE),
                image: cleanImage(p && p.image), transcript: H(p && p.transcript, LIMITS.PASSAGE), audio: null, groups: [],
            };
            if (skill === 'listening') {
                const a = normalizeAudio(p && p.audio);
                if (a.error) err(pAt + ': ' + a.error); else part.audio = a.audio;
            }
            const groupList = Array.isArray(p && p.groups) ? p.groups.slice(0, LIMITS.GROUPS) : [];
            if (!groupList.length) err(pAt + ': chưa có dạng bài nào — bấm "＋ Thêm dạng bài".');
            groupList.forEach((g, gi) => {
                const gAt = pAt + ' › dạng bài ' + (gi + 1);
                const type = g && g.type;
                if (!TYPES_BY_SKILL[skill].includes(type)) { err(gAt + ': dạng "' + type + '" không dùng được ở ' + info.label + '.'); return; }
                const gid = cleanId(g.id, used, 'g');
                const built = BUILDERS[type](g, gid, err, gAt);
                const grp = Object.assign({
                    id: gid, type, title: H(g.title, 3000), note: T1(g.note, 200), image: cleanImage(g.image),
                }, built);
                if (!AUTO_TYPES.includes(type)) { /* manual: points trong từng câu */ } else grp.ppq = fracStr(g.ppq, DEFAULT_PPQ);
                if (!built.questions.length) err(gAt + ': chưa có câu hỏi nào.');
                totalQuestions += built.questions.length;
                part.groups.push(grp);
            });
            sec.parts.push(part);
        });
        return sec;
    }).filter(Boolean);

    if (totalQuestions > LIMITS.TOTAL_QUESTIONS) err('Tổng số câu vượt ' + LIMITS.TOTAL_QUESTIONS + ' — hãy tách thành nhiều bài.');
    if (errors.length) return { errors };

    const sumMax = F.sum(sections.map((s) => F.parse(s.maxScore)));
    const wanted = F.parse(src.maxScore);
    const maxScore = wanted && !F.isNeg(wanted) && !F.isZero(wanted) ? wanted : sumMax;
    const quiz = { version: 2, kind: 'ielts', maxScore: F.str(maxScore), sections };
    return { quiz, counts: countsOf(quiz) };
}

// ---------- đếm / đánh số ----------
/** Số "đơn vị câu" (số thứ tự) mà 1 câu chiếm: mcq nhiều đáp án = số đáp án đúng; còn lại 1. */
const unitsOf = (g, q) => (g.type === 'mcq' ? Math.max(1, (q.correct || []).length) : 1);

/** Đánh số liên tục trong từng kỹ năng Listening/Reading (Writing/Speaking không đánh số). → Map qid → { no, noTo } */
function numbering(quiz) {
    const map = new Map();
    for (const sec of quiz.sections || []) {
        if (sec.skill === 'writing' || sec.skill === 'speaking') continue;
        let n = 0;
        for (const p of sec.parts) for (const g of p.groups) for (const q of g.questions) {
            const u = unitsOf(g, q);
            map.set(q.id, { no: n + 1, noTo: n + u });
            n += u;
        }
    }
    return map;
}

function countsOf(quiz) {
    const c = { mcq: 0, tf: 0, fill: 0, manual: 0, total: 0 };
    for (const sec of quiz.sections || []) for (const p of sec.parts) for (const g of p.groups) for (const q of g.questions) {
        const u = unitsOf(g, q);
        if (g.type === 'mcq' || g.type === 'matching') c.mcq += u;
        else if (g.type === 'tfng') c.tf += 1;
        else if (g.type === 'completion' || g.type === 'short') c.fill += 1;
        else c.manual += 1;
        c.total += u;
    }
    return c;
}

// ---------- đưa xuống sinh viên (ALLOWLIST: không có correct / answers / explanation / transcript) ----------
function toStudentView(quiz) {
    const num = numbering(quiz);
    const out = { kind: 'ielts', maxScore: quiz.maxScore, sections: [] };
    for (const sec of quiz.sections) {
        const s = { id: sec.id, skill: sec.skill, title: sec.title, maxScore: sec.maxScore, instructionsHtml: H(sec.instructionsHtml, 3000), parts: [] };
        if (MAINTENANCE_SKILLS.includes(sec.skill)) { s.maintenance = true; s.instructionsHtml = ''; out.sections.push(s); continue; }
        for (const p of sec.parts) {
            const part = {
                id: p.id, title: p.title, note: H(p.note, 3000), passageTitle: p.passageTitle || '', passage: H(p.passage, LIMITS.PASSAGE),
                image: p.image || '', audio: p.audio || null, groups: [],
            };
            for (const g of p.groups) {
                const grp = { id: g.id, type: g.type, title: H(g.title, 3000), note: g.note || '', image: g.image || '', questions: [] };
                if (g.ppq) grp.ppq = g.ppq;
                if (g.type === 'tfng') grp.variant = g.variant;
                if (g.type === 'matching') { grp.options = g.options.map((o) => ({ key: o.key, text: o.text })); grp.reuse = g.reuse !== false; }
                if (g.type === 'completion') { grp.layout = g.layout; grp.lines = g.lines.map((l) => ({ label: l.label, text: l.text, heading: !!l.heading })); }
                for (const q of g.questions) {
                    const n = num.get(q.id) || {};
                    const v = { id: q.id };
                    if (n.no) { v.no = n.no; v.noTo = n.noTo; }
                    if (g.type === 'mcq') { v.text = q.text; v.image = q.image || ''; v.options = q.options.map((o) => ({ key: o.key, text: o.text })); v.pick = q.correct.length; }
                    else if (g.type === 'tfng' || g.type === 'short' || g.type === 'matching') v.text = q.text;
                    else if (g.type === 'writing') { v.prompt = H(q.prompt, 6000); v.minWords = q.minWords; v.maxWords = q.maxWords; v.image = q.image || ''; v.points = q.points; }
                    else if (g.type === 'speaking') { v.kind = q.kind; v.prompt = q.prompt; v.bullets = q.bullets; v.prepSeconds = q.prepSeconds; v.points = q.points; }
                    grp.questions.push(v);
                }
                part.groups.push(grp);
            }
            s.parts.push(part);
        }
        out.sections.push(s);
    }
    return out;
}

// ---------- đáp án sinh viên ----------
function allQuestions(quiz) {
    const list = [];
    for (const sec of quiz.sections) for (const p of sec.parts) for (const g of p.groups) for (const q of g.questions) list.push({ sec, p, g, q });
    return list;
}

/** Lọc đáp án gửi lên: chỉ id có thật, đúng kiểu, cắt độ dài. */
function sanitizeAnswers(quiz, raw) {
    const src = raw && typeof raw === 'object' ? raw : {};
    const out = {};
    for (const { g, q } of allQuestions(quiz)) {
        const a = src[q.id];
        if (a === undefined || a === null) continue;
        if (g.type === 'mcq') {
            const keys = new Set(q.options.map((o) => o.key));
            const picked = [...new Set((Array.isArray(a) ? a : [a]).map(String).filter((k) => keys.has(k)))].sort().slice(0, q.correct.length);
            if (picked.length) out[q.id] = picked;
        } else if (g.type === 'tfng') {
            const v = String(a).toUpperCase();
            if (TFNG[g.variant].includes(v)) out[q.id] = v;
        } else if (g.type === 'matching') {
            const v = String(a).toUpperCase();
            if (g.options.some((o) => o.key === v)) out[q.id] = v;
        } else if (g.type === 'completion' || g.type === 'short') {
            const v = String(a).replace(/\s+/g, ' ').trim().slice(0, LIMITS.ANSWER_LEN);
            if (v) out[q.id] = v;
        } else if (g.type === 'writing' || g.type === 'speaking') {
            const v = String(a).replace(/\r/g, '').slice(0, g.type === 'writing' ? LIMITS.WRITING_LEN : LIMITS.SPEAKING_LEN);
            if (v.trim()) out[q.id] = v;
        }
    }
    return out;
}

// ---------- chấm ----------
/** Chuẩn hoá câu trả lời điền chỗ trống để so sánh: bỏ hoa/thường, khoảng trắng thừa, dấu câu ở hai đầu, ’ → ', "£ 5" → "£5". */
function normText(s) {
    return String(s == null ? '' : s).normalize('NFC').toLowerCase()
        .replace(/[‘’ʼ]/g, "'").replace(/[“”]/g, '"')
        .replace(/\s*([£$€])\s*/g, '$1').replace(/\s+/g, ' ').trim()
        .replace(/^[\s"'`.,;:!?()-]+|[\s"'`.,;:!?()-]+$/g, '');
}
const sameText = (a, b) => { const x = normText(a); return !!x && x === normText(b); };

function parseManual(raw) {
    const out = {};
    if (!raw || typeof raw !== 'object') return out;
    for (const k of Object.keys(raw)) {
        const f = F.parse(raw[k]);
        if (f && !F.isNeg(f)) out[k] = F.str(f);
    }
    return out;
}

/**
 * Chấm toàn bộ đề.
 * @param quiz    đề đầy đủ (có đáp án)
 * @param answers { [qid]: string | string[] }  (đã qua sanitizeAnswers)
 * @param manual  { [qid]: "7/8" }  điểm giáo viên chấm cho câu Writing/Speaking
 */
function grade(quiz, answers, manual, opts) {
    answers = answers || {};
    const skip = (opts && opts.skip) || MAINTENANCE_SKILLS;
    const secs = quiz.sections.filter((x) => !skip.includes(x.skill));
    manual = parseManual(manual);
    const num = numbering(quiz);
    const items = [];
    const sections = [];
    const zero = F.ZERO;
    let correctCount = 0, totalCount = 0, manualPending = 0, manualTotal = 0;
    let weighted = zero;
    const sumMax = F.sum(secs.map((s) => F.parse(s.maxScore)));
    const quizMax = F.parse(quiz.maxScore) || sumMax;

    for (const sec of secs) {
        let earned = zero, points = zero, correct = 0, total = 0, mEarned = zero, mPoints = zero, mCount = 0, mDone = 0;
        for (const p of sec.parts) for (const g of p.groups) {
            const ppq = F.parse(g.ppq) || F.ONE;
            for (const q of g.questions) {
                const n = num.get(q.id) || {};
                const stu = answers[q.id];
                const base = { id: q.id, sectionId: sec.id, partId: p.id, groupId: g.id, type: g.type, no: n.no || null, noTo: n.noTo || null };
                if (q.manual) {
                    const pts = F.parse(q.points) || F.parse(DEFAULT_MANUAL_POINTS);
                    const has = Object.prototype.hasOwnProperty.call(manual, q.id);
                    const got = has ? F.min(F.parse(manual[q.id]), pts) : zero;
                    points = F.add(points, pts); earned = F.add(earned, got);
                    mPoints = F.add(mPoints, pts); mEarned = F.add(mEarned, got); mCount += 1; manualTotal += 1;
                    if (has) mDone += 1; else manualPending += 1;
                    items.push(Object.assign(base, {
                        manual: true, graded: has, correct: null, studentAnswer: stu == null ? null : stu,
                        earned: F.str(got), points: F.str(pts), earnedNum: F.num(got), pointsNum: F.num(pts),
                        explanationHtml: q.sampleHtml || null,
                    }));
                    continue;
                }
                let units = 1, got = 0, ok = false, correctAnswer;
                if (g.type === 'mcq') {
                    units = q.correct.length;
                    const sel = Array.isArray(stu) ? stu : (stu ? [stu] : []);
                    got = sel.filter((k) => q.correct.includes(k)).length;
                    ok = got === units && sel.length === units;
                    correctAnswer = q.correct;
                } else if (g.type === 'tfng' || g.type === 'matching') {
                    ok = stu != null && String(stu) === q.correct; got = ok ? 1 : 0; correctAnswer = q.correct;
                } else {                       // completion / short
                    ok = stu != null && q.answers.some((a) => sameText(a, stu)); got = ok ? 1 : 0; correctAnswer = q.answers;
                }
                const pts = F.mul(ppq, F.fromInt(units));
                const gain = F.mul(ppq, F.fromInt(got));
                points = F.add(points, pts); earned = F.add(earned, gain);
                total += units; correct += got; totalCount += units; correctCount += got;
                items.push(Object.assign(base, {
                    correct: ok, partial: !ok && got > 0, studentAnswer: stu == null ? null : stu, correctAnswer,
                    earned: F.str(gain), points: F.str(pts), earnedNum: F.num(gain), pointsNum: F.num(pts),
                    explanationHtml: q.explanationHtml || null,
                }));
            }
        }
        const max = F.parse(sec.maxScore) || F.parse(DEFAULT_SKILL_MAX);
        const score = F.isZero(points) ? zero : F.mul(F.div(earned, points), max);
        weighted = F.add(weighted, score);
        sections.push({
            id: sec.id, skill: sec.skill, title: sec.title, correct, total,
            earned: F.str(earned), points: F.str(points), earnedNum: F.num(earned), pointsNum: F.num(points),
            score: F.str(score), scoreNum: round4(F.num(score)), max: F.str(max), maxNum: F.num(max),
            manual: mCount ? { count: mCount, graded: mDone, earned: F.str(mEarned), points: F.str(mPoints) } : null,
            pending: mCount > mDone,
        });
    }
    const overall = F.isZero(sumMax) ? zero : F.div(F.mul(weighted, quizMax), sumMax);
    const earnedAll = F.sum(sections.map((s) => F.parse(s.earned)));
    const pointsAll = F.sum(sections.map((s) => F.parse(s.points)));
    return {
        kind: 'ielts', score: round4(F.num(overall)), scoreFrac: F.str(overall),
        maxScore: F.num(quizMax), maxScoreFrac: F.str(quizMax),
        earnedPoints: round4(F.num(earnedAll)), totalPoints: round4(F.num(pointsAll)),
        correctCount, totalCount, manualPending, manualTotal, sections, items,
        parts: {},                              // giữ khoá `parts` rỗng để code cũ đọc kết quả quiz không vỡ
    };
}
const round4 = (n) => Math.round(n * 10000) / 10000;

// ---------- đưa đề về dạng DỄ SỬA cho trình soạn ----------
function toEditable(quiz) {
    const ed = JSON.parse(JSON.stringify(quiz));
    const toEdit = (h) => (h ? htmlToEditable(h) : h);
    for (const sec of ed.sections || []) {
        sec.instructionsHtml = toEdit(sec.instructionsHtml);
        for (const p of sec.parts) {
            p.note = toEdit(p.note); p.passage = toEdit(p.passage); p.transcript = toEdit(p.transcript);
            for (const g of p.groups) {
                g.title = toEdit(g.title);
                if (g.type === 'completion') {
                    const byId = new Map(g.questions.map((q) => [q.id, q]));
                    g.lines = g.lines.map((l) => {
                        let expl = '';
                        const text = l.text.replace(/\[\[([^\]]+)\]\]/g, (_m, id) => {
                            const q = byId.get(id);
                            if (!q) return '';
                            if (q.explanationHtml) expl = q.explanationHtml;
                            return '{{' + q.answers.join('|') + '}}';
                        });
                        return { label: l.label, text, heading: !!l.heading, explanation: toEdit(expl) };
                    });
                    delete g.questions;
                } else {
                    for (const q of g.questions) {
                        if (q.explanationHtml) q.explanationHtml = toEdit(q.explanationHtml);
                        if (q.prompt && g.type === 'writing') q.prompt = toEdit(q.prompt);
                        if (q.sampleHtml) q.sampleHtml = toEdit(q.sampleHtml);
                    }
                }
            }
        }
    }
    return ed;
}

module.exports = {
    MAINTENANCE_SKILLS,
    SKILLS, SKILL_INFO, AUTO_TYPES, TYPES_BY_SKILL, TYPE_LABEL, TFNG, COMPLETION_LAYOUTS, LIMITS,
    DEFAULT_SKILL_MAX, DEFAULT_MANUAL_POINTS, DEFAULT_PPQ,
    isKind, build, numbering, countsOf, toStudentView, sanitizeAnswers, grade, parseManual, toEditable, normalizeAudio, normText, sameText, allQuestions,
};
