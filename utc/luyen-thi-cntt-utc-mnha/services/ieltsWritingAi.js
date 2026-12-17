/**
 * Chấm phần WRITING của bài IELTS bằng AI — DÙNG LẠI prompt chấm tự luận (resolvePrompt kind "essay":
 * prompt của bài → prompt của môn → prompt mặc định), cùng AI key / model như bài tự luận.
 * Điểm AI (thang maxScore của prompt, thường 10) được quy đổi chính xác (phân số) về điểm tối đa của câu Writing.
 */
'use strict';
const { resolvePrompt, buildPrompt } = require('./promptService');
const { wrapUserContent } = require('./sanitizeService');
const { gradeSubmission } = require('./aiService');
const ielts = require('./ieltsService');
const F = require('../public/js/ieltsFraction');

const plain = (html, max) => String(html || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li)>/gi, '\n').replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/[ \t]+/g, ' ').trim().slice(0, max || 4000);

/** Quy đổi điểm AI (aiScore trên thang aiMax) → phân số trên thang `points` của câu. null nếu điểm AI không hợp lệ. */
function scaleScore(aiScore, aiMax, points) {
    const s = F.parse(String(aiScore == null ? '' : aiScore).replace(',', '.'));
    const m = F.parse(String(aiMax || 10));
    const p = F.parse(points);
    if (!s || !m || !p || F.isNeg(s) || F.isZero(m)) return null;
    let v = F.div(F.mul(s, p), m);
    if (F.cmp(v, p) > 0) v = p;
    return v;
}

/**
 * @returns {{ manual:Object, writingAi:Object, errors:Object }}
 *   manual    { qid: "7/8" }       điểm đã chấm xong (đưa vào ielts.grade)
 *   writingAi { qid: {score,max,feedback,breakdown,model,aiLabel,promptName} }
 *   errors    { qid: "lý do" }     câu chưa chấm được → vẫn chờ giáo viên
 */
async function gradeWriting({ lesson, subject, quiz, answers, user, model, aiKeyId }) {
    const manual = {}, writingAi = {}, errors = {};
    const items = ielts.allQuestions(quiz).filter((x) => x.g.type === 'writing' && !ielts.MAINTENANCE_SKILLS.includes(x.sec.skill));
    const todo = items.filter((x) => answers[x.q.id] && String(answers[x.q.id]).trim());
    if (!todo.length) return { manual, writingAi, errors };

    let prompt;
    try {
        prompt = await resolvePrompt(lesson, subject, 'essay');
        if (prompt.hydrateFailed) throw new Error('Không tải được nội dung prompt chấm (lỗi mạng/timeout).');
    } catch (e) {
        for (const x of todo) errors[x.q.id] = e.message;
        return { manual, writingAi, errors };
    }

    for (const { q } of todo) {
        try {
            const built = buildPrompt(prompt, {
                'đề_bài': plain(q.prompt, 4000),
                'bài_làm': wrapUserContent('BÀI_LÀM', String(answers[q.id])),
                'lời_giải_mẫu': plain(q.sampleHtml, 4000),
                'hình_vẽ': '',
                student_name: (user && user.name) || '',
            });
            const r = await gradeSubmission(built.text, { model: model || null, preferredKeyId: aiKeyId || null });
            const aiMax = prompt.maxScore || 10;
            const v = scaleScore(r.score, aiMax, q.points);
            if (!v) throw new Error('AI không trả điểm hợp lệ.');
            manual[q.id] = F.str(v);
            writingAi[q.id] = {
                score: r.score, max: aiMax, feedback: String(r.feedback || '').slice(0, 8000),
                breakdown: Array.isArray(r.breakdown) ? r.breakdown.slice(0, 20) : [], grammar: r.grammar || null,
                model: r.modelUsed || null, aiLabel: r.aiLabel || null, promptName: prompt.name || null,
            };
        } catch (e) {
            errors[q.id] = String((e && e.message) || e).slice(0, 300);
        }
    }
    return { manual, writingAi, errors };
}

module.exports = { gradeWriting, scaleScore };
