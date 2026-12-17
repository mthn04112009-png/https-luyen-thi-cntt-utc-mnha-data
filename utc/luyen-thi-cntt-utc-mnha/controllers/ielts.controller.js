// ============================================================
// controllers/ielts.controller.js — bài thi IELTS: form soạn, audio mã hoá, chấm tay Writing/Speaking
// ------------------------------------------------------------
// Tạo / sửa / nộp bài dùng LẠI quiz.controller (create · update · submit): body có kind:'ielts' thì
// quiz.controller gọi services/ieltsService để dựng / chấm. File này chỉ làm phần RIÊNG của IELTS:
//   GET  /admin/ielts/new                         form soạn đề
//   POST /admin/ielts/audio/begin                 { total, bytes, mime, name } → { id }
//   POST /admin/ielts/audio/enc-key               { salts:[…≤16] } → { keys }     (admin mã hoá)
//   POST /admin/ielts/audio/frame?id&index&total  body thô = 1 khung đã mã hoá   → { url }
//   POST /api/ielts-audio/keys                    { salts:[…≤16] } → { keys }     (người làm bài giải mã)
//   POST /admin/ielts-submissions/:id/score       { scores:{qid:"7/8"}, comment? } chấm tay Writing/Speaking
// ============================================================
'use strict';
const crypto = require('crypto');
const express = require('express');
const mongoose = require('mongoose');

const Lesson = require('../models/Lesson');
const Subject = require('../models/Subject');
const Submission = require('../models/Submission');
const AIKey = require('../models/AIKey');
const githubService = require('../services/githubService');
const audience = require('../services/audienceService');
const userKeyService = require('../services/userKeyService');
const ielts = require('../services/ieltsService');
const audioCrypto = require('../services/quizAudioCryptoService');
const notificationService = require('../services/notificationService');
const direct = require('../services/directImageService');
const ticketSeal = require('../services/imageModerationService');
const F = require('../public/js/ieltsFraction');

const AUDIO_DIR = 'cache/audio';
const ID_RE = /^\d{10,14}-[a-z0-9]{6}$/;
const AI_KEY_USABLE = { active: { $ne: false }, isActive: { $ne: false }, isRevoked: { $ne: true } };

const fail = (res, status, message, extra) => res.status(status).json(Object.assign({ success: false, message }, extra || {}));
const isDefaultAdmin = (u) => !u.userKey;
const adminCanAccess = (actor, lesson) => !actor.userKey || String(lesson.createdBy) === String(actor._id);

// ---------- giới hạn tốc độ tải audio (theo người dùng) ----------
const _hits = new Map();
const RATE_WINDOW_MS = 10 * 60 * 1000, RATE_MAX = 240;      // 240 khung / 10 phút ≈ 480MB
function rateLimited(userId) {
    const now = Date.now();
    const arr = (_hits.get(userId) || []).filter((t) => now - t < RATE_WINDOW_MS);
    if (arr.length >= RATE_MAX) { _hits.set(userId, arr); return true; }
    arr.push(now); _hits.set(userId, arr);
    return false;
}

const rawFrameBody = express.raw({ type: 'application/octet-stream', limit: '3mb' });

function rawUrl(path) {
    let r = null;
    try { r = githubService.repoForSync ? githubService.repoForSync(path) : null; } catch (_) { r = null; }
    const o = (r && r.owner) || githubService.owner, p = (r && r.repo) || githubService.repo, b = (r && r.branch) || githubService.branch;
    return `https://raw.githubusercontent.com/${o}/${p}/${b}/${path}`;
}
function jsonError(res, tag, e) {
    const status = e.status || 500;
    if (status >= 500 && !e.status) console.error(`[${tag}]`, e);
    res.set('Cache-Control', 'no-store');
    return fail(res, status, status >= 500 && !e.status ? 'Không xử lý được audio. Vui lòng thử lại.' : e.message);
}
const userIdOf = (req) => String((req.user && (req.user.id || req.user._id)) || '');

// ============================================================
// Form soạn đề
// ============================================================
async function formLists(actor) {
    const scope = await userKeyService.getContentScope({ user: actor }).then((s) => (s && s.filter) || { _id: null });
    const [subjects, aiKeys] = await Promise.all([
        Subject.find(Object.assign({ deletedAt: null, deletedForever: { $ne: true } }, scope)).sort({ name: 1 }).lean(),
        isDefaultAdmin(actor) ? AIKey.find(AI_KEY_USABLE).sort({ name: 1 }).lean() : [],
    ]);
    return { subjects, aiKeys };
}

async function renderForm(req, res, next, opts) {
    try {
        const lists = await formLists(req.user);
        const cfg = {
            mode: opts.mode, lessonId: opts.lesson ? String(opts.lesson._id) : '', sha: opts.sha || '',
            subjectId: opts.subjectId || '', skills: ielts.SKILL_INFO, typeLabel: ielts.TYPE_LABEL, limits: ielts.LIMITS,
            audioReady: audioCrypto.isConfigured(), frameBytes: audioCrypto.FRAME_PLAIN_BYTES,
            sampleUrl: '/data/ielts-de-cuong-1.json',
        };
        res.render('admin/ielts-form', Object.assign({}, lists, {
            mode: opts.mode, lesson: opts.lesson || null, subjectId: opts.subjectId || '', quiz: opts.quiz || null,
            submissionCount: opts.submissionCount || 0, cfg, audienceState: await audience.formState(req, opts.lesson || null),
        }));
    } catch (e) { next(e); }
}

exports.newForm = (req, res, next) => renderForm(req, res, next, { mode: 'create', subjectId: req.query.subjectId || '' });

/** quiz.controller.editForm gọi khi đề là IELTS. */
exports.editForm = async (req, res, next, ctx) => {
    const submissionCount = await Submission.countDocuments({ lessonId: ctx.lesson._id, type: 'quiz' });
    return renderForm(req, res, next, {
        mode: 'edit', lesson: ctx.lesson, sha: ctx.sha, subjectId: String(ctx.lesson.subjectId), quiz: ielts.toEditable(ctx.data.quiz), submissionCount,
    });
};

// ============================================================
// Audio mã hoá
// ============================================================
exports.audioBegin = (req, res) => {
    try {
        if (!githubService.isConfigured) return fail(res, 503, 'GitHub chưa cấu hình nên chưa lưu được audio.');
        if (!audioCrypto.isConfigured()) return fail(res, 503, 'Máy chủ chưa cấu hình ENCRYPTION_MASTER_KEY (64 ký tự hex) nên chưa lưu được audio mã hoá.');
        const b = req.body || {};
        const total = Number(b.total), bytes = Number(b.bytes);
        if (!Number.isInteger(total) || total < 1 || total > audioCrypto.MAX_FRAMES) return fail(res, 400, 'Audio quá dài (tối đa ' + Math.round(audioCrypto.MAX_AUDIO_BYTES / 1048576) + 'MB).');
        if (!Number.isFinite(bytes) || bytes <= 0 || bytes > audioCrypto.MAX_AUDIO_BYTES) return fail(res, 400, 'Kích thước audio không hợp lệ.');
        const id = Date.now() + '-' + crypto.randomBytes(3).toString('hex');
        res.set('Cache-Control', 'no-store');
        return res.json({ success: true, id });
    } catch (e) { return jsonError(res, 'ieltsAudio.begin', e); }
};

exports.audioEncKey = (req, res) => {
    try {
        const salts = Array.isArray((req.body || {}).salts) ? req.body.salts : [];
        if (!salts.length || salts.length > 16) return fail(res, 400, 'Danh sách salt không hợp lệ (1–16 mục).');
        res.set('Cache-Control', 'no-store');
        return res.json({ success: true, keys: audioCrypto.deriveKeys(salts.map(String)) });
    } catch (e) { return jsonError(res, 'ieltsAudio.encKey', e); }
};

exports.audioFrame = async (req, res) => {
    try {
        if (!githubService.isConfigured) return fail(res, 503, 'GitHub chưa cấu hình nên chưa lưu được audio.');
        if (!audioCrypto.isConfigured()) return fail(res, 503, 'Máy chủ chưa cấu hình ENCRYPTION_MASTER_KEY.');
        const id = String(req.query.id || ''), index = Number(req.query.index), total = Number(req.query.total);
        if (!ID_RE.test(id)) return fail(res, 400, 'Mã audio không hợp lệ.');
        if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || total > audioCrypto.MAX_FRAMES || index < 0 || index >= total) return fail(res, 400, 'index/total không hợp lệ.');
        const blob = req.body;
        if (!Buffer.isBuffer(blob) || !blob.length) return fail(res, 400, 'Không nhận được dữ liệu khung audio.');
        if (blob.length > audioCrypto.FRAME_PLAIN_BYTES + audioCrypto.HEAD + 16) return fail(res, 413, 'Khung audio quá lớn.');
        // giải mã thử: đúng GCM, đúng vị trí; khung đầu phải là file audio thật
        const d = audioCrypto.decryptFrame(blob);
        if (d.index !== index || d.total !== total) return fail(res, 400, 'Khung audio không khớp index/total.');
        if (d.plain.length > audioCrypto.FRAME_PLAIN_BYTES) return fail(res, 413, 'Khung audio quá lớn.');
        if (index === 0 && !audioCrypto.sniffAudio(d.plain)) return fail(res, 400, 'File không phải audio hợp lệ (mp3 / wav / ogg / m4a / aac / flac).');
        if (rateLimited(userIdOf(req))) return fail(res, 429, 'Bạn tải audio quá nhiều lần. Vui lòng thử lại sau ít phút.');

        const path = `${AUDIO_DIR}/${id}/${String(index).padStart(3, '0')}.enc`;
        await githubService.writeBinaryFile(path, blob, `[Quiz audio enc] ${path}`);
        res.set('Cache-Control', 'no-store');
        return res.json({ success: true, url: rawUrl(path), path });
    } catch (e) { return jsonError(res, 'ieltsAudio.frame', e); }
};

// ---------- up THẲNG: trình duyệt PUT khung đã mã hoá lên GitHub bằng token tạm (GitHub App) ----------
const framePath = (id, index) => `${AUDIO_DIR}/${id}/${String(index).padStart(3, '0')}.enc`;
const MAX_FRAME_BLOB = audioCrypto.FRAME_PLAIN_BYTES + audioCrypto.HEAD;   // HEAD đã gồm authTag

exports.audioDirectInit = async (req, res) => {
    try {
        if (!(await direct.isAvailable())) return fail(res, 503, 'Chưa bật up thẳng.', { code: 'DIRECT_OFF' });
        if (!audioCrypto.isConfigured()) return fail(res, 503, 'Máy chủ chưa cấu hình ENCRYPTION_MASTER_KEY.');
        const b = req.body || {};
        const id = String(b.id || ''), index = Number(b.index), total = Number(b.total), size = Number(b.size);
        if (!ID_RE.test(id)) return fail(res, 400, 'Mã audio không hợp lệ.');
        if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || total > audioCrypto.MAX_FRAMES || index < 0 || index >= total) return fail(res, 400, 'index/total không hợp lệ.');
        if (!Number.isInteger(size) || size <= audioCrypto.HEAD || size > MAX_FRAME_BLOB) return fail(res, 413, 'Kích thước khung audio không hợp lệ.');
        if (rateLimited(userIdOf(req))) return fail(res, 429, 'Bạn tải audio quá nhiều lần. Vui lòng thử lại sau ít phút.');
        const repo = await direct.activeRepo();
        const path = framePath(id, index);
        const tok = await require('../services/githubAppToken').mintForRepo(repo.owner, repo.repo);
        const ticket = ticketSeal.sealJson({ s: 'aud', u: userIdOf(req), id, i: index, n: total, b: size, o: repo.owner, r: repo.repo, br: repo.branch, exp: Date.now() + 30 * 60 * 1000 });
        res.set('Cache-Control', 'no-store');
        return res.json({ success: true, ticket, path, gh: { owner: repo.owner, repo: repo.repo, branch: repo.branch, token: tok.token } });
    } catch (e) { return jsonError(res, 'ieltsAudio.directInit', e); }
};

/** Đọc lại khung vừa commit, giải mã thử. Sai → xoá. */
exports.audioDirectDone = async (req, res) => {
    try {
        const t = ticketSeal.openJson((req.body || {}).ticket);
        if (!t || t.s !== 'aud' || t.u !== userIdOf(req)) return fail(res, 400, 'Phiên tải audio không hợp lệ hoặc đã hết hạn.', { code: 'BAD_TICKET' });
        const path = framePath(t.id, t.i);
        try { githubService.pool && githubService.pool.invalidateTree && githubService.pool.invalidateTree(); } catch (_) { /* không quan trọng */ }
        let buf = null;
        for (let k = 0; k < 3 && !buf; k++) {
            try { buf = await (githubService.readBinaryFileLarge || githubService.readBinaryFile)(path); } catch (_) { buf = null; }
            if (!buf) await new Promise((ok) => setTimeout(ok, 500 * (k + 1)));
        }
        if (!Buffer.isBuffer(buf) || !buf.length) return fail(res, 400, 'Không thấy khung audio trên GitHub.', { code: 'NOT_ON_GITHUB' });
        let d = null;
        try { d = audioCrypto.decryptFrame(buf); } catch (_) { d = null; }
        if (!d || buf.length !== t.b || d.index !== t.i || d.total !== t.n || (t.i === 0 && !audioCrypto.sniffAudio(d.plain))) {
            try { await githubService.deleteFile(path, '[Quiz audio enc] xoá khung không hợp lệ'); } catch (e) { console.warn('[ieltsAudio] không xoá được khung lỗi:', path, e.message || e); }
            return fail(res, 422, 'Khung audio không hợp lệ (đã xoá).', { code: 'BAD_FRAME' });
        }
        res.set('Cache-Control', 'no-store');
        return res.json({ success: true, path, url: `https://raw.githubusercontent.com/${t.o}/${t.r}/${t.br}/${path}` });
    } catch (e) { return jsonError(res, 'ieltsAudio.directDone', e); }
};

exports.audioViewerKeys = (req, res) => {
    try {
        const salts = Array.isArray((req.body || {}).salts) ? req.body.salts : [];
        if (!salts.length || salts.length > 16) return fail(res, 400, 'Danh sách salt không hợp lệ (1–16 mục).');
        res.set('Cache-Control', 'no-store');
        return res.json({ success: true, keys: audioCrypto.deriveKeys(salts.map(String)) });
    } catch (e) { return jsonError(res, 'ieltsAudio.viewerKeys', e); }
};

// ============================================================
// Chấm tay Writing / Speaking (điểm nhập dạng phân số: 7/8 · 6.788 · 3 · 1 1/2)
// ============================================================
exports.saveScores = async (req, res) => {
    try {
        if (!mongoose.Types.ObjectId.isValid(req.params.id)) return fail(res, 404, 'Không tìm thấy bài nộp.');
        const sub = await Submission.findOne({ _id: req.params.id, type: 'quiz' });
        if (!sub) return fail(res, 404, 'Không tìm thấy bài nộp.');
        const lesson = await Lesson.findById(sub.lessonId).lean();
        if (!lesson || !adminCanAccess(req.user, lesson)) return fail(res, 404, 'Không tìm thấy bài nộp.');

        const incoming = (req.body && req.body.scores) || {};
        for (let attempt = 0; attempt < 3; attempt++) {
            const file = await githubService.readJsonFileWithSha(sub.githubFile);
            if (!file) return fail(res, 404, 'Không đọc được bài nộp trên GitHub.');
            const doc = file.data;
            const quiz = doc.quizSnapshot;
            if (!ielts.isKind(quiz)) return fail(res, 400, 'Đây không phải bài IELTS.');

            // chỉ nhận id câu tự luận/nói có thật; điểm sai định dạng hoặc vượt tối đa → báo lỗi rõ ràng
            const manualQ = new Map(ielts.allQuestions(quiz).filter((x) => x.q.manual).map((x) => [x.q.id, x.q]));
            const manual = Object.assign({}, doc.manual || {});
            for (const id of Object.keys(incoming)) {
                const q = manualQ.get(id);
                if (!q) continue;
                const raw = String(incoming[id] == null ? '' : incoming[id]).trim();
                if (raw === '') { delete manual[id]; continue; }                // xoá ô = chưa chấm
                const f = F.parse(raw);
                if (!f || F.isNeg(f)) return fail(res, 400, `Điểm "${raw}" không hợp lệ — nhập số (6.788), phân số (7/8) hoặc hỗn số (1 1/2).`);
                if (F.cmp(f, F.parse(q.points)) > 0) return fail(res, 400, `Điểm "${raw}" lớn hơn điểm tối đa của câu (${q.points}).`);
                manual[id] = F.str(f);
            }
            const result = ielts.grade(quiz, doc.answers || {}, manual);
            doc.manual = manual; doc.result = result;
            doc.gradedBy = 'teacher'; doc.gradedAt = new Date().toISOString();
            doc.manualGradedBy = { id: String(req.user._id), name: req.user.name || '' };
            if (typeof req.body.comment === 'string' && req.body.comment.trim()) {
                const entry = { content: req.body.comment.trim().slice(0, 3000), commentedBy: req.user._id, commentedByName: req.user.name || 'Giảng viên', commentedAt: new Date().toISOString() };
                if (doc.teacherComment) doc.teacherCommentHistory = (doc.teacherCommentHistory || []).concat([{ content: doc.teacherComment.content, commentedBy: doc.teacherComment.commentedBy, commentedAt: doc.teacherComment.commentedAt }]);
                doc.teacherComment = entry; sub.teacherComment = entry;
            }
            try { await githubService.writeJsonFileIfSha(sub.githubFile, doc, file.sha, 'IELTS chấm tay: ' + sub.githubFile); }
            catch (e) { if (e && (e.status === 409 || e.code === 'SHA_CONFLICT') && attempt < 2) continue; throw e; }
            if (typeof githubService.invalidate === 'function') githubService.invalidate(sub.githubFile);

            sub.score = result.score; sub.maxScore = result.maxScore; sub.correctCount = result.correctCount; sub.totalCount = result.totalCount;
            sub.gradedAt = new Date();
            await sub.save();
            try {
                await notificationService.create({
                    userId: sub.userId, type: 'teacher_comment', title: 'Giảng viên đã chấm bài IELTS',
                    message: 'Điểm Writing / Speaking của bạn đã có.', link: `/quiz-submissions/${sub._id}`,
                });
            } catch (e) { console.warn('[ielts] notify:', e.message); }
            return res.json({ success: true, result });
        }
        return fail(res, 409, 'Bài nộp vừa bị đổi, hãy tải lại trang và chấm lại.');
    } catch (e) {
        console.error('[ielts.saveScores]', e);
        return fail(res, 500, 'Không lưu được điểm.');
    }
};

exports.rawFrameBody = rawFrameBody;
exports.rawBodyErrorHandler = (err, req, res, next) => {
    if (err && (err.type === 'entity.too.large' || err.status === 413)) return fail(res, 413, 'Khung audio quá lớn (tối đa ~2MB mỗi khung).');
    return next(err);
};
