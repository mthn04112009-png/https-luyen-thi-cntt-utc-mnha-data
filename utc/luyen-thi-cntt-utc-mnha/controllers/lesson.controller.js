// controllers/lesson.controller.js
const mongoose = require("mongoose");
const path = require("path");
const fs = require("fs");

const Subject = require("../models/Subject");
const Lesson = require("../models/Lesson");
const Submission = require("../models/Submission");
const User = require("../models/User");
const GradingPrompt = require("../models/GradingPrompt");
const githubService = require("../services/githubService");
const lessonContentService = require("../services/lessonContentService");
const githubSync = require("../services/githubSyncService");
const { resolvePrompt, findUnknownPlaceholders } = require("../services/promptService");
const { sanitizeExplanationHtml } = require("../services/sanitizeService");
const { getContentScope } = require("../services/userKeyService");
const audience = require("../services/audienceService");   // ★ "Chỉ hiển thị với" (public | private | users)
const { formatAiLabel } = require("../utils/aiLabel");
const { paginate, paginateArray } = require("./pagination.controller");
const { sortNewestFirst } = require("../utils/lessonOrder");
const lessonDuration = require("../utils/lessonDuration");
const quizShuffleService = require("../services/quizShuffleService");
const ieltsSvc = require("../services/ieltsService");

/* ============================================================
 * HELPERS
 * ============================================================ */

function slugify(str = "") {
    return String(str)
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/đ/g, "d")
        .replace(/[^a-z0-9\s-]/g, "")
        .trim()
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-");
}

function isObjectId(str) {
    return mongoose.Types.ObjectId.isValid(str) && String(str).length === 24;
}

// ★ Gắn nhãn "{nhà cung cấp}: {tên}" cho từng key (key cũ thiếu provider = gemini)
function withAiLabels(aiKeys) {
    return (aiKeys || []).map((k) => ({
        ...k,
        provider: k.provider || "gemini",
        aiLabel: formatAiLabel(k.provider || "gemini", k.name),
    }));
}

// ★ vilao.ai: nhãn AI hiện ở trang làm bài.
//   - Bài gán đích danh 1 key  -> nhãn của key đó
//   - Bài dùng xoay key        -> "Gemini" (mặc định, chưa biết key nào sẽ chấm)
async function getLessonAiLabel(lesson) {
    try {
        if (lesson && lesson.aiKeyId) {
            const AIKey = require("../models/AIKey");
            const key = await AIKey.findById(lesson.aiKeyId).select("name provider").lean();
            if (key) return formatAiLabel(key.provider || "gemini", key.name);
        }
    } catch (err) {
        console.warn("[lesson] Không lấy được nhãn AI key:", err.message);
    }
    return formatAiLabel("gemini");
}

// ★ Lấy provider THẬT của từng AI key từ MongoDB -> { "<keyId>": "vilao" | "gemini" }
//   View dùng map này để gắn nhãn đúng (không phụ thuộc /api/ai/keys có trả provider hay không).
//   Chỉ trả id + provider (không trả tên/khoá).
async function getAiKeyProviderMap() {
    try {
        const AIKey = require("../models/AIKey");
        const rows = await AIKey.find({ isRevoked: { $ne: true } })
            .select("_id provider")
            .lean();
        const map = {};
        rows.forEach((r) => {
            map[String(r._id)] = require("../config/aiModels").normalizeProvider(r.provider);   // id nhà cung cấp đã chuẩn hoá ("google" → "gemini")
        });
        return map;
    } catch (err) {
        console.warn("[lesson] Không lấy được provider của AI key:", err.message);
        return {};
    }
}

// ★ FIX: đổi model sang 1 field `isDeleted` (boolean) = XOÁ MỀM (vào thùng rác).
//   XOÁ CỨNG (hardDeleteLesson) giờ xoá thật khỏi database — không còn field
//   "deletedForever" nữa, vì bài đã bị xoá cứng thì document không còn tồn tại,
//   tự nhiên không match bất kỳ query nào.
// - findLessonByParam: CHỈ lấy bài đang hoạt động (isDeleted: false) — dùng cho
//   luồng học/nộp bài bình thường.
// - findLessonByParamAny: lấy cả bài đang ở thùng rác (isDeleted: true) để còn
//   hiển thị trang "Bài học đã bị xoá" thay vì quăng lỗi 404 chung chung.
//   Bài đã bị xoá CỨNG thì document không còn trong DB → tự động trả về null
//   → rơi vào nhánh 404 (đúng bản chất: nó không còn tồn tại).
async function findLessonByParam(param) {
    const baseFilter = isObjectId(param) ? { _id: param } : { slug: param };
    return Lesson.findOne({
        ...baseFilter,
        isDeleted: false,
    }).lean();
}

async function findLessonByParamAny(param) {
    const baseFilter = isObjectId(param) ? { _id: param } : { slug: param };
    return Lesson.findOne(baseFilter).lean();
}

async function readLessonFromGithub(filePath) {
    const fn =
        (typeof githubService.readJsonFile === "function" && githubService.readJsonFile) ||
        (typeof githubService.getJSON === "function" && githubService.getJSON) ||
        null;

    if (!fn) throw new Error("githubService không có method readJsonFile/getJSON");
    return fn(filePath);
}

async function attachSubjects(lessons) {
    const subjectIds = [
        ...new Set(
            lessons
                .map((l) => l.subjectId || l.subject)
                .filter(Boolean)
                .map(String)
        ),
    ];

    const subjects = subjectIds.length
        ? await Subject.find({ _id: { $in: subjectIds } }).lean()
        : [];

    const subjectMap = Object.fromEntries(subjects.map((s) => [String(s._id), s]));

    return lessons.map((l) => {
        const sid = String(l.subjectId || l.subject || "");
        return {
            ...l,
            subjectId: l.subjectId || l.subject || null,
            subject: subjectMap[sid] || null,
        };
    });
}

// ★ GitHub là nguồn sự thật: thông tin người thao tác ghi vào JSON bài học
//   để dựng lại được MongoDB chỉ từ GitHub.
function actorMeta(req) {
    const u = req.user || req.session?.user || {};
    return { id: String(u._id || u.id || ""), name: u.name || "", email: u.email || "" };
}

async function userMeta(userId) {
    if (!userId) return null;
    try {
        const User = require("../models/User");
        const u = await User.findById(userId).select("name email").lean();
        return u ? { id: String(u._id), name: u.name || "", email: u.email || "" } : { id: String(userId), name: "", email: "" };
    } catch (_) {
        return { id: String(userId), name: "", email: "" };
    }
}

// Chỉ thao tác (chuyển/xoá) file nằm đúng quy ước subjects/{môn}/lessons/{file}.json
const STD_LESSON_RE = /^subjects\/[^/]+\/lessons\/[^/]+\.json$/;

// ★ FIX: helper đọc flash message an toàn (connect-flash trả về mảng)
function readFlash(req, key) {
    if (typeof req.flash !== "function") return null;
    const arr = req.flash(key);
    return Array.isArray(arr) && arr.length ? arr[0] : null;
}

// ★ FIX: lấy userId an toàn — ưu tiên req.user (nếu middleware đã gán),
//   fallback về req.session.user. Nhờ vậy controller không phụ thuộc vào
//   việc middleware có gán req.user hay không → createdBy/updatedBy luôn
//   ghi được ObjectId thay vì null.
function currentUserId(req) {
    return req.user?._id || req.session?.user?._id || null;
}

// ★ USER KEY: mọi truy cập vượt phạm vi tổ chức đều trả 404 (giống "không tồn
//   tại") thay vì 403, để không lộ việc bài/môn đó có thật ở tổ chức khác.
//   Phạm vi được tính bởi getContentScope() trong services/userKeyService.js:
//     - scope.filter    : spread vào Subject.find / Lesson.find
//     - scope.canAccess : kiểm tra 1 document đã load
function renderNotFound(req, res, message) {
    return res.status(404).render("error", {
        title: "Không tìm thấy",
        message,
        user: req.user,
        statusCode: 404,
        stack: null,
    });
}

/* ============================================================
 * 1. LIST SUBJECTS
 * ============================================================ */
exports.listSubjects = async (req, res, next) => {
    try {
        const isAdmin = req.user?.role === "admin";
        const scope = await getContentScope(req); // ★ USER KEY
        await githubSync.syncKinds(["lessons"]);   // ★ số bài học lấy từ GitHub

        const { items: subjects, pagination } = await paginate(
            Subject,
            {
                deletedAt: null,
                deletedForever: false,
                ...scope.filter,
            },
            req,
            { limit: 9, sort: { createdAt: -1 } }
        );

        const subjectIds = subjects.map((s) => s._id);

        const lessonCounts = await Lesson.aggregate([
            { $match: audience.withAudience({ subjectId: { $in: subjectIds }, isDeleted: false }, req.user) },
            { $group: { _id: "$subjectId", count: { $sum: 1 } } },
        ]);

        const countMap = Object.fromEntries(lessonCounts.map((l) => [String(l._id), l.count]));

        const data = subjects.map((s) => ({
            ...s,
            lessonCount: countMap[String(s._id)] || 0,
        }));

        res.render("student/subjects", {
            title: "Môn học",
            user: req.user,
            subjects: data,
            isAdminView: isAdmin,
            ...pagination,
        });
    } catch (err) {
        next(err);
    }
};

/* ============================================================
 * 2. LIST LESSONS (theo subject)
 * ============================================================ */
exports.listLessons = async (req, res, next) => {
    try {
        const { slug } = req.params;
        const scope = await getContentScope(req); // ★ USER KEY

        const subject = await Subject.findOne({
            slug,
            deletedAt: null,
            deletedForever: false,
            ...scope.filter,
        }).lean();

        if (!subject) {
            return res.status(404).render("error", {
                title: "Không tìm thấy",
                message: "Môn học không tồn tại",
                user: req.user,
                statusCode: 404,
                stack: null,
            });
        }

        await githubSync.syncKinds(["lessons"]);

        // ★ Đề mới nhất lên đầu (mới → cũ)
        const lessons = sortNewestFirst(await Lesson.find(audience.withAudience({
            subjectId: subject._id,
            isDeleted: false,
        }, req.user)).populate("createdBy", "name").lean());

        const submittedMap = {};
        if (req.user) {
            const subs = await Submission.find({
                userId: req.user._id,
                lessonId: { $in: lessons.map((l) => l._id) },
            }).sort({ submittedAt: -1 }).lean();

            subs.forEach((s) => {
                const key = String(s.lessonId);
                if (!submittedMap[key]) {
                    submittedMap[key] = {
                        score: s.score,
                        maxScore: s.maxScore || 10,
                        submittedAt: s.submittedAt,
                        submissionId: s._id,
                    };
                }
            });
        }

        res.render("student/lessons", {
            title: subject.name,
            user: req.user,
            subject,
            lessons,
            submittedMap,
            isAdminView: req.user?.role === "admin",
        });
    } catch (err) {
        next(err);
    }
};

/* ============================================================
 * 2b. LIST ALL LESSONS — admin + student
 * ============================================================ */
exports.listAllLessons = async (req, res, next) => {
    try {
        const user = req.user;
        const isAdmin = user?.role === "admin";

        const scope = await getContentScope(req); // ★ USER KEY
        await githubSync.syncKinds(["lessons"]);

        const subjectQuery = req.query.subject || req.query.subjectId || null;
        const filter = { isDeleted: false, ...scope.filter };

        let currentSubject = null;
        if (subjectQuery) {
            // ★ USER KEY: môn ngoài phạm vi = coi như không tìm thấy
            currentSubject = isObjectId(subjectQuery)
                ? await Subject.findOne({ _id: subjectQuery, ...scope.filter }).lean()
                : await Subject.findOne({ slug: subjectQuery, ...scope.filter }).lean();

            if (currentSubject) filter.subjectId = currentSubject._id;
        }

        const lessons = sortNewestFirst(await Lesson.find(audience.withAudience(filter, user))
            .populate("createdBy", "name email")
            .populate("updatedBy", "name email")
            .lean());
        const lessonsWithSubject = await attachSubjects(lessons);

        const submittedMap = {};
        if (!isAdmin && user) {
            const subs = await Submission.find({
                userId: user._id,
                lessonId: { $in: lessons.map((l) => l._id) },
            }).sort({ submittedAt: -1 }).lean();

            subs.forEach((s) => {
                const key = String(s.lessonId);
                if (!submittedMap[key]) {
                    submittedMap[key] = {
                        score: s.score,
                        maxScore: s.maxScore || 10,
                        submittedAt: s.submittedAt,
                        submissionId: s._id,
                    };
                }
            });
        }

        const preferredView = isAdmin ? "admin/lessons" : "student/lessons";
        const viewFile = path.join(__dirname, "..", "views", preferredView + ".pug");
        const finalView = fs.existsSync(viewFile) ? preferredView : "student/lessons";

        res.render(finalView, {
            title: currentSubject ? currentSubject.name : "Tất cả bài học",
            user,
            subject: currentSubject,
            lessons: lessonsWithSubject,
            submittedMap,
            // ★ FIX: trang này chỉ liệt kê bài đang hoạt động, không phải trang thùng rác
            showDeleted: false,
            filters: { subject: subjectQuery || "", search: "" },
            isAdminView: isAdmin,
        });
    } catch (err) {
        console.error("❌ listAllLessons:", err);
        next(err);
    }
};

/* ============================================================
 * 3. SHOW LESSON
 * ★ FIX: trước đây bài đã xoá mềm bị lọc mất ở findLessonByParam nên
 *        luôn rơi vào nhánh 404 "Bài học không tồn tại" — gây hiểu lầm
 *        là bài chưa từng có, dù thật ra nó đang nằm trong thùng rác.
 *        Giờ tách riêng: không tìm thấy thật sự → 404; tìm thấy nhưng
 *        đã bị xoá mềm → render trang "lesson-deleted".
 * ============================================================ */
exports.showLesson = async (req, res, next) => {
    try {
        const key = req.params.id || req.params.slug;
        const lesson = await findLessonByParamAny(key);

        if (!lesson) {
            return res.status(404).render("error", {
                title: "Không tìm thấy",
                message: "Bài học không tồn tại",
                user: req.user,
                statusCode: 404,
                stack: null,
            });
        }

        // ★ USER KEY: chặn cả trang bài học lẫn trang "đã bị xoá" nếu ngoài phạm vi
        const scope = await getContentScope(req);
        if (!scope.canAccess(lesson)) {
            return renderNotFound(req, res, "Bài học không tồn tại");
        }

        // ★ "Chỉ hiển thị với": đề ẩn / chỉ dành cho người khác → như không tồn tại (admin luôn xem được)
        if (!audience.canSee(req.user, lesson)) {
            return renderNotFound(req, res, "Bài học không tồn tại");
        }

        if (lesson.isDeleted) {
            return renderDeletedLessonPage(req, res, lesson);
        }

        await renderLessonPage(req, res, lesson);
    } catch (err) {
        next(err);
    }
};

exports.getStudentLesson = exports.showLesson;

/* ============================================================
 * ★ LỊCH SỬ LÀM BÀI CỦA 1 BÀI HỌC — GET /lessons/:id/history
 * ------------------------------------------------------------
 *   - admin  : xem bài nộp của TẤT CẢ sinh viên vào bài học này
 *              (admin user_key vẫn bị giới hạn bởi scope.canAccess(lesson),
 *               giống trang bài học: ngoài tổ chức → 404)
 *   - student: CHỈ xem bài nộp của chính mình (ép userId = user._id ở server,
 *              KHÔNG đọc userId từ query nên không thể xem chéo)
 *   Dùng chung cho cả bài tự luận lẫn trắc nghiệm.
 * ============================================================ */
const HISTORY_PAGE_SIZE = 15;

function escapeRegex(str = "") {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

exports.showLessonHistory = async (req, res, next) => {
    try {
        const user = req.user;
        if (!user) return res.redirect("/auth/login");

        const isAdmin = user.role === "admin";
        if (!isAdmin && user.role !== "student") {
            return res.status(403).render("error", {
                title: "Không có quyền",
                message: "Bạn không có quyền xem lịch sử làm bài.",
                user,
                statusCode: 403,
                stack: null,
            });
        }

        const key = req.params.id || req.params.slug;
        const lesson = await findLessonByParamAny(key);
        if (!lesson) return renderNotFound(req, res, "Bài học không tồn tại");

        // ★ USER KEY: ngoài phạm vi → 404 (không lộ việc bài học có thật)
        const scope = await getContentScope(req);
        if (!scope.canAccess(lesson)) {
            return renderNotFound(req, res, "Bài học không tồn tại");
        }

        if (!audience.canSee(user, lesson)) return renderNotFound(req, res, "Bài học không tồn tại");   // ★ "Chỉ hiển thị với"

        // Bài đã vào thùng rác → về trang bài học (đang hiển thị trang "đã bị xoá")
        if (lesson.isDeleted) return res.redirect(`/lessons/${lesson._id}`);

        // Đảm bảo danh sách bài nộp (GitHub → RAM) đang mới
        await githubSync.syncKinds(["submissions"]);

        // ---- Bộ lọc: student luôn bị ép về chính mình ----
        const filter = { lessonId: lesson._id };
        if (!isAdmin) filter.userId = user._id;

        // Admin: tìm theo tên / email sinh viên
        const q = isAdmin ? String(req.query.q || "").trim().slice(0, 100) : "";
        if (isAdmin && q) {
            const safe = escapeRegex(q);
            const userIds = await User.find({
                $or: [
                    { name: { $regex: safe, $options: "i" } },
                    { email: { $regex: safe, $options: "i" } },
                ],
            }).distinct("_id");
            filter.userId = { $in: userIds };
        }

        // ---- Thống kê (trên toàn bộ kết quả lọc, không phụ thuộc trang) ----
        let allRowsQuery = Submission.find(filter)
            .select("userId score maxScore type model submittedAt createdAt");
        // Admin: lấy thêm tên sinh viên để hiện trong tooltip biểu đồ
        if (isAdmin) allRowsQuery = allRowsQuery.populate([{ path: "userId", select: "name" }]);
        const allRows = await allRowsQuery.lean();
        const isQuizLesson = (lesson.type || "essay") === "quiz";
        let bestScore = null;
        let bestMax = null;
        const studentIds = new Set();
        allRows.forEach((r) => {
            if (r.userId) studentIds.add(String(r.userId._id || r.userId));
            if (r.score !== null && r.score !== undefined && !Number.isNaN(Number(r.score))) {
                if (bestScore === null || Number(r.score) > bestScore) {
                    bestScore = Number(r.score);
                    bestMax = isQuizLesson ? (Number(r.maxScore) || 10) : 10;
                }
            }
        });
        const stats = {
            total: allRows.length,
            students: studentIds.size,
            bestScore,
            bestMax,
        };

        // ---- Dữ liệu biểu đồ (điểm theo thời gian) ----
        // s = điểm quy về thang 10 (trắc nghiệm: score / maxScore * 10) để chia
        // khoảng [0,1] … [9,10] thống nhất; raw/max giữ điểm gốc cho tooltip.
        //   admin  : tất cả sinh viên (theo bộ lọc tìm kiếm), kèm tên + id bài nộp
        //   student: BIỂU ĐỒ hiện điểm của CẢ LỚP (bảng bên dưới vẫn chỉ của mình).
        //            Bài của người khác chỉ gửi điểm + thời gian, ẨN DANH:
        //            KHÔNG gửi tên, email, id bài nộp (nên không mở được bài của họ).
        const CHART_MAX_POINTS = 5000;
        let chartRows = allRows;
        if (!isAdmin) {
            chartRows = await Submission.find({ lessonId: lesson._id })
                .select("userId score maxScore type model submittedAt createdAt")
                .lean();
        }
        const myId = String(user._id);
        const chartPoints = [];
        chartRows.forEach((r) => {
            if (r.score === null || r.score === undefined) return;
            const raw = Number(r.score);
            if (Number.isNaN(raw)) return;
            const t = new Date(r.submittedAt || r.createdAt).getTime();
            if (Number.isNaN(t)) return;
            const rowQuiz = (r.type || "essay") === "quiz";
            const max = rowQuiz ? (Number(r.maxScore) || 10) : 10;
            const s10 = Math.max(0, Math.min(10, (raw / max) * 10));
            const mine = !!r.userId && String(r.userId._id || r.userId) === myId;
            const point = {
                t,
                s: Math.round(s10 * 100) / 100,
                raw,
                max,
                q: rowQuiz ? 1 : 0,
                m: mine ? 1 : 0, // 1 = bài của chính người đang xem
            };
            // ★ Model AI đã chấm bài tự luận — HIỆN CÔNG KHAI cho mọi tài khoản (chỉ tên model; KHÔNG gửi key/nhà cung cấp/tên key)
            if (!rowQuiz && r.model) point.md = String(r.model).slice(0, 80);
            if (isAdmin || mine) {
                point.id = String(r._id);
                point.n = isAdmin ? ((r.userId && r.userId.name) || "") : "";
            }
            chartPoints.push(point);
        });
        chartPoints.sort((a, b) => b.t - a.t);
        const chartJson = JSON.stringify({
            isAdmin,
            points: chartPoints.slice(0, CHART_MAX_POINTS).reverse(),
        }).replace(/</g, "\\u003c");

        // ---- Danh sách phân trang (mới nộp lên đầu) ----
        const { items: submissions, pagination } = await paginate(Submission, filter, req, {
            limit: HISTORY_PAGE_SIZE,
            sort: { submittedAt: -1, createdAt: -1 },
            select: "-teacherCommentHistory",
            populate: [{ path: "userId", select: "name email" }],
        });

        const subject = lesson.subjectId
            ? await Subject.findById(lesson.subjectId).select("name code slug").lean()
            : null;

        res.render("student/lesson-history", {
            title: `Lịch sử làm bài — ${lesson.title}`,
            user,
            isAdmin,
            lesson: {
                _id: lesson._id,
                title: lesson.title,
                type: lesson.type || "essay",
            },
            subject,
            submissions,
            stats,
            chartJson,
            q,
            ...pagination,
        });
    } catch (err) {
        next(err);
    }
};

// ============================================================
// ★ TRẮC NGHIỆM — chuyển đề sang dạng AN TOÀN gửi xuống trình duyệt
// ------------------------------------------------------------
// COPY theo ALLOWLIST: chỉ các field cần để hiển thị. KHÔNG bao giờ gồm
// correct / answers / explanationHtml (đáp án + giải thích chỉ trả sau khi nộp).
// Dùng allowlist (không dùng "xoá field nhạy cảm") để field mới thêm vào đề
// sau này không vô tình bị lộ.
// ============================================================
function toStudentView(quiz) {
    // Dùng CHUNG bản của quiz.controller (đã có audioUrl, pointsPerQuestion,
    // statements + scoring của phần Đúng/Sai). Require lười để tránh vòng lặp require.
    const view = require("./quiz.controller").toStudentView(quiz || {});

    // ★ CÂU HỎI CHÙM (phần mcq / fill): thêm vào bản gửi cho sinh viên, theo allowlist
    //   (id, text, image, questionIds). Nội dung chùm là HTML ngắn → sanitize lại lần nữa
    //   (đã sanitize khi lưu đề). Không chứa đáp án nên an toàn gửi trước khi nộp.
    try {
        ["mcq", "fill"].forEach((k) => {
            const src = quiz && quiz.parts && quiz.parts[k];
            const dst = view && view.parts && view.parts[k];
            if (!src || !dst || !Array.isArray(src.clusters) || !src.clusters.length) return;

            const clusterOf = {};
            dst.clusters = src.clusters.map((c) => {
                const ids = Array.isArray(c.questionIds) ? c.questionIds.map(String) : [];
                ids.forEach((id) => { clusterOf[id] = String(c.id); });
                return {
                    id: String(c.id),
                    text: sanitizeExplanationHtml(c.text || ""),
                    image: c.image || null,
                    questionIds: ids,
                };
            });
            (dst.questions || []).forEach((q) => { q.clusterId = clusterOf[q.id] || null; });
        });
    } catch (err) {
        console.warn("[lesson] Không gắn được câu hỏi chùm:", err.message);
    }
    return view;
}

async function renderQuizLessonPage(req, res, lesson, subject) {
    const user = req.user;

    const subjectSlug = subject?.slug || `subject-${lesson.subjectId}`;
    const lessonSlug = lesson.slug || `lesson-${lesson._id}`;
    const filePath = lesson.githubFile || `subjects/${subjectSlug}/lessons/${lessonSlug}.json`;

    let json = null;
    try {
        json = await readLessonFromGithub(filePath);
    } catch (err) {
        console.warn("[lesson] Không đọc được đề trắc nghiệm từ GitHub:", err.message);
    }

    if (!json || json.type !== "quiz" || !json.quiz) {
        return res.status(503).render("error", {
            title: "Chưa mở được bài",
            message: "Không đọc được đề trắc nghiệm. Vui lòng thử lại sau.",
            user,
            statusCode: 503,
            stack: null,
        });
    }

    if (ieltsSvc.isKind(json.quiz)) {
        const lastIelts = await Submission.findOne({
            userId: user._id, lessonId: lesson._id, type: "quiz",
        }).sort({ submittedAt: -1 }).select("_id score maxScore correctCount totalCount submittedAt syncStatus").lean();
        return res.render("student/ielts-lesson", {
            title: json.title || lesson.title,
            user,
            subject,
            lesson: {
                _id: lesson._id,
                title: json.title || lesson.title,
                contentHtml: sanitizeExplanationHtml(json.contentHtml || ""),
                duration: lessonDuration.fromStored(lesson.duration),
                type: "quiz",
            },
            quiz: ieltsSvc.toStudentView(json.quiz),
            lastSubmission: lastIelts,
            isAdminView: user.role === "admin",
        });
    }

    const quizView = toStudentView(json.quiz);
    // Cấu hình do admin chọn ở /admin/quiz-shuffle; chỉ xáo dữ liệu gửi xuống,
    // không sửa file đề gốc nên chấm điểm và lịch sử vẫn dùng ID/đáp án chuẩn.
    try {
        const shuffleSettings = await quizShuffleService.getSettings();
        quizView.shuffle = quizShuffleService.isEnabled(shuffleSettings, lesson);
    } catch (err) {
        console.warn("[lesson] Không đọc được cấu hình xáo trộn:", err.message);
        quizView.shuffle = false;
    }
    if (!Object.keys(quizView.parts).length) {
        return res.status(503).render("error", {
            title: "Chưa mở được bài",
            message: "Đề trắc nghiệm chưa có câu hỏi nào.",
            user,
            statusCode: 503,
            stack: null,
        });
    }

    const lastSubmission = await Submission.findOne({
        userId: user._id,
        lessonId: lesson._id,
        type: "quiz",
    }).sort({ submittedAt: -1 }).select("_id score maxScore correctCount totalCount submittedAt syncStatus").lean();

    res.render("student/quiz-lesson", {
        title: json.title || lesson.title,
        user,
        subject,
        lesson: {
            _id: lesson._id,
            title: json.title || lesson.title,
            contentHtml: sanitizeExplanationHtml(json.contentHtml || ""),
            duration: lessonDuration.fromStored(lesson.duration),   // null = không đếm giờ
            type: "quiz",
        },
        quiz: quizView,
        lastSubmission,
        isAdminView: user.role === "admin",
    });
}

async function renderLessonPage(req, res, lesson) {
    const user = req.user;
    if (!user) return res.redirect("/auth/login");

    const subject = lesson.subjectId
        ? await Subject.findById(lesson.subjectId).lean()
        : null;

    // ★ TRẮC NGHIỆM: view/luồng riêng. Bài cũ không có `type` → essay (giữ nguyên bên dưới).
    if ((lesson.type || "essay") === "quiz") {
        return renderQuizLessonPage(req, res, lesson, subject);
    }

    // ★ NEW: biết chính xác lesson này đang dùng prompt nào (và tại sao)
    const resolvedPrompt = await resolvePrompt(lesson, subject, "essay");
    const promptUnknownPlaceholders = findUnknownPlaceholders(resolvedPrompt?.content);

    const subjectSlug = subject?.slug || `subject-${lesson.subjectId}`;
    const lessonSlug = lesson.slug || `lesson-${lesson._id}`;
    const filePath = lesson.githubFile || `subjects/${subjectSlug}/lessons/${lessonSlug}.json`;

    let lessonContent = {
        title: lesson.title,
        contentHtml: "",
        attachments: [],
        sampleSolution: "",
    };

    // ★ contentHtml CHỈ đọc từ GitHub. Không đọc được → báo lỗi, KHÔNG cho làm bài với đề rỗng
    try {
        const json = await lessonContentService.getLessonContent(lesson, subject?.slug);
        lessonContent = { ...lessonContent, ...json };
    } catch (err) {
        console.warn("[lesson] Không đọc được file GitHub:", err.message);
        return res.status(503).render("error", {
            title: "Chưa mở được bài",
            message: "Không tải được đề bài. Vui lòng thử lại sau ít phút.",
            user,
            statusCode: 503,
            stack: null,
        });
    }

    const finalContentHtml = lessonContent.contentHtml || "";
    const finalSampleSolution = lessonContent.sampleSolution || lesson.sampleSolution || "";

    const lastSubmission = await Submission.findOne({
        userId: user._id,
        lessonId: lesson._id,
    }).sort({ submittedAt: -1 }).lean();

    // ★ vilao.ai: nhãn của key thực tế đã chấm (snapshot lúc chấm; bài cũ = Gemini)
    if (lastSubmission) {
        lastSubmission.aiLabel = formatAiLabel(lastSubmission.aiProvider || "gemini", lastSubmission.aiKeyName);
    }

    const canSeeSample = !!lastSubmission;
    const sampleSolution = canSeeSample ? finalSampleSolution : "";

    // ★ duration từ DB — số phút (đếm giờ) hoặc null (không đếm giờ); thiếu field → 20 phút
    const duration = lessonDuration.fromStored(lesson.duration);

    // ★ vilao.ai: nhãn AI chấm bài
    const aiLabel = await getLessonAiLabel(lesson);
    const aiKeyProviders = await getAiKeyProviderMap();

    res.render("student/lesson", {
        title: lessonContent.title || lesson.title,
        user,
        subject,
        lesson: {
            ...lesson,
            contentHtml: finalContentHtml,
            attachments: lessonContent.attachments || [],
            duration,
        },
        sampleSolution,
        lastSubmission,
        isAdminView: user.role === "admin",
        resolvedPrompt,             // ★ NEW
        promptUnknownPlaceholders,  // ★ NEW
        aiLabel,                    // ★ vilao.ai
        aiKeyProviders,             // ★ provider thật từ MongoDB cho từng key
    });
}

// ★ NEW: trang hiển thị khi bài học đang ở trạng thái xoá mềm (thùng rác).
// - Admin: thấy nút Khôi phục + Xoá vĩnh viễn ngay trên trang.
// - Student: chỉ thấy thông báo lịch sự, không có action.
async function renderDeletedLessonPage(req, res, lesson) {
    const user = req.user;
    const isAdmin = user?.role === "admin";

    const subject = lesson.subjectId
        ? await Subject.findById(lesson.subjectId).lean()
        : null;

    res.status(410).render("lesson-deleted", {
        title: "Bài học đã bị xoá",
        user,
        lesson,
        subject,
        isAdminView: isAdmin,
    });
}

/* ============================================================
 * 5. GET ADMIN LESSONS
 * ★ FIX: hàm này trước đây `Lesson.find()` KHÔNG có điều kiện lọc nào —
 *        luôn trả về TẤT CẢ bài học (kể cả đã xoá mềm) trộn chung một
 *        danh sách, và không hề đọc `req.query.deleted`, `subject`,
 *        `search` dù view `admin/lessons.pug` đã có sẵn UI cho các
 *        filter này (nút "Thùng rác", filter theo môn, ô tìm kiếm).
 *        Ngoài ra `success`/`error` flash cũng chưa được truyền vào view
 *        nên thông báo sau khi xoá/khôi phục không bao giờ hiện ra.
 * ============================================================ */
exports.getAdminLessons = async (req, res, next) => {
    try {
        const showDeleted = req.query.deleted === "1";
        const subjectQuery = req.query.subject || "";
        const search = (req.query.search || "").trim();

        const scope = await getContentScope(req); // ★ USER KEY
        await githubSync.syncKinds(["lessons"]);  // ★ danh sách lấy từ GitHub
        const filter = { isDeleted: showDeleted, ...scope.filter };

        if (subjectQuery && isObjectId(subjectQuery)) {
            filter.subjectId = subjectQuery;
        }

        if (search) {
            filter.title = { $regex: search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
        }

        // ★ Mới nhất → cũ nhất, KHÔNG phân biệt trắc nghiệm / tự luận.
        //   Mốc "tạo" = thời gian nhúng trong ObjectId của bài (không đổi khi đồng bộ GitHub).
        //   Bài cũ có _id suy từ đường dẫn file (không phải ObjectId thời gian thật) → dùng createdAt.
        //   populate để view hiện tên/email người tạo - người sửa (xem lessons.pug)
        const all = await Lesson.find(filter)
            .populate([
                { path: "createdBy", select: "name email" },
                { path: "updatedBy", select: "name email" },
            ])
            .lean();
        const { items: lessons, pagination } = paginateArray(sortNewestFirst(all), req, { limit: 10 });
        const lessonsWithSubject = await attachSubjects(lessons);

        const allSubjects = await Subject.find({
            deletedAt: null,
            deletedForever: false,
            ...scope.filter, // ★ USER KEY
        }).sort({ name: 1 }).lean();

        res.render("admin/lessons", {
            title: "Quản lý Bài học",
            user: req.user,
            lessons: lessonsWithSubject,
            subjects: allSubjects,
            showDeleted,
            ...pagination,
            filters: { subject: subjectQuery, search },
            success: readFlash(req, "success"),
            error: readFlash(req, "error"),
            isAdminView: true,
        });
    } catch (err) {
        console.error("❌ getAdminLessons:", err);
        next(err);
    }
};

/* ============================================================
 * ★ PROMPT CHUYỂN ĐỔI ĐỀ (guide/prompt/*.txt) — hiện trong form bài học
 *   để admin copy dán cho AI chuyển ảnh đề tự luận → HTML.
 *   Đọc file mỗi lần render (sửa .txt là có hiệu lực ngay).
 *   Thiếu file (vd. chưa được bundle lên Vercel) → dùng bản dự phòng.
 * ============================================================ */
const CONVERT_PROMPT_FILES = [
    {
        id: "de",
        file: "de.txt",
        label: "Chỉ đề bài",
        hint: "Dùng khi chỉ có ảnh đề → AI trả 1 đoạn HTML dán vào ô \"Nội dung đề bài\".",
        fallback: "dựa vào các ảnh stt theo tên hãy làm ra phần html nội dung đề bài (không cần đầy đủ html vì tôi sẽ nhúng html) nhưng mà phải đúng nội dung trong ảnh không được thêm lung tung",
    },
    {
        id: "de-va-loi-giai",
        file: "de-va-loi-giai.txt",
        label: "Đề + lời giải",
        hint: "Dùng khi ảnh có cả đề và chữa bài → AI trả 2 HTML: dán vào \"Nội dung đề bài\" và \"Lời giải mẫu\".",
        fallback: "dựa vào các ảnh stt theo tên hãy chia ra phần html nội dung đề bài với html nội dung chữa bài ra 2 html khác nhau (không cần đầy đủ html vì tôi sẽ nhúng html) nhưng mà phải đúng nội dung trong ảnh không được thêm lung tung và nhận xét ở lời giải đề không nhận xét vào đề",
    },
];

function loadConvertPrompts() {
    return CONVERT_PROMPT_FILES.map((d) => {
        let text = "";
        try {
            text = fs.readFileSync(path.join(__dirname, "..", "guide", "prompt", d.file), "utf8").trim();
        } catch (e) { /* dùng fallback */ }
        return { id: d.id, label: d.label, hint: d.hint, text: text || d.fallback };
    });
}

/* ============================================================
 * 6. SHOW CREATE FORM
 * ============================================================ */
exports.showCreateLesson = async (req, res, next) => {
    try {
        const AIKey = require("../models/AIKey");
        const { SUPPORTED_MODELS, getDefaultGeminiModel, VILAO_MODELS, VILAO_DEFAULT_MODEL, getProvidersForClient } = require("../config/aiModels");

        // ★ USER KEY: admin user_key KHÔNG được thấy/chọn AI key (README: menu API Key
        //   ẩn hoàn toàn) → không query AIKey, trả mảng rỗng + cờ để view ẩn dropdown.
        const scope = await getContentScope(req);
        const canPickAIKey = scope.isDefaultAdmin;

        const [subjects, prompts, aiKeys] = await Promise.all([
            Subject.find({ deletedAt: null, deletedForever: false, ...scope.filter }).sort({ name: 1 }).lean(),
            GradingPrompt.find({ active: { $ne: false } }).lean(), // ★ FIX: khớp điều kiện với resolvePrompt(), tránh prompt bị "ẩn" khỏi dropdown
            canPickAIKey
                ? AIKey.find({ isActive: true, isRevoked: { $ne: true } }).sort({ createdAt: -1 }).lean()
                : Promise.resolve([]),
        ]);

        res.render("admin/lesson-form", {
            title: "Thêm Bài học",
            user: req.user,
            audienceState: await audience.formState(req, null),
            lesson: null,
            content: null,
            subjects,
            prompts,
            aiKeys: withAiLabels(aiKeys),
            canPickAIKey,
            supportedModels: SUPPORTED_MODELS,
            defaultModel: getDefaultGeminiModel(),
            providers: getProvidersForClient(),          // ★ mọi nhà cung cấp (AI-database/index.json)
            vilaoModels: VILAO_MODELS || [],            // ★ vilao.ai
            vilaoDefaultModel: VILAO_DEFAULT_MODEL || "", // ★ vilao.ai
            convertPrompts: loadConvertPrompts(),       // ★ prompt chuyển đề (guide/prompt)
            isAdminView: true,
        });
    } catch (err) {
        next(err);
    }
};

/* ============================================================
 * 7. CREATE LESSON  ✅ contentHtml: ghi GitHub trước, Mongo sau
 * ============================================================ */
exports.createLesson = async (req, res, next) => {
    try {
        const {
            subjectId, title, description,
            contentHtml, sampleSolution, promptId, githubFile,
            duration, timerMode, aiKeyId, model,
        } = req.body;

        if (!subjectId || !title || !title.trim()) {
            return res.status(400).json({ error: "Thiếu subjectId hoặc title" });
        }

        // ★ Thời gian: số phút (đếm giờ) hoặc null (không đếm giờ); không gửi gì → 20 phút
        const newDuration = lessonDuration.fromBody({ duration, timerMode }, lessonDuration.DURATION_DEFAULT);
        const durationValue = newDuration === undefined ? lessonDuration.DURATION_DEFAULT : newDuration;

        // ★ USER KEY: chỉ được tạo bài trong môn thuộc phạm vi của mình
        const scope = await getContentScope(req);
        const subject = await Subject.findById(subjectId).lean();
        if (!subject || !scope.canAccess(subject)) {
            return res.status(404).json({ error: "Môn học không tồn tại" });
        }

        // ★ "Ai được xem": công khai (mặc định) / không công khai / chỉ một số người
        const aud = audience.readAudience(req.body);
        if (aud.error) return res.status(400).json({ error: aud.error });
        const audUsers = await audience.resolveAudienceTargets(req, aud);
        if (audUsers.error) return res.status(400).json({ error: audUsers.error });

        let slug = slugify(title);

        // ★ FIX: trước đây so trùng bằng `Lesson.findOne({ subjectId, slug })` không
        //   lọc isDeleted, nên một bài ĐÃ XOÁ MỀM (đang trong thùng rác) vẫn khiến
        //   API báo 409 "đã tồn tại" dù danh sách active không còn nó.
        //   → chỉ chặn tạo mới khi có bài ĐANG HOẠT ĐỘNG trùng slug trong cùng môn.
        //   (Bài đã bị XOÁ CỨNG thì document không còn trong DB nên không thể va chạm.)
        const existedActive = await Lesson.findOne({
            subjectId,
            slug,
            isDeleted: false,
        });
        if (existedActive) {
            return res.status(409).json({ error: `Bài "${title}" đã tồn tại trong môn này` });
        }

        // Nếu slug đang bị giữ bởi một bài trong thùng rác (isDeleted: true),
        // không tái sử dụng slug đó để tránh 2 document cùng slug gây tra cứu mập mờ
        // (findLessonByParamAny tìm theo slug, không lọc isDeleted).
        const slugHeldByTrashed = await Lesson.findOne({ subjectId, slug });
        if (slugHeldByTrashed) {
            slug = `${slug}-${Date.now().toString(36)}`;
        }

        // ★ contentHtml CHỈ lưu ở GitHub → ghi GitHub TRƯỚC, thành công mới ghi MongoDB.
        //   GitHub lỗi → KHÔNG tạo bài (không có bản nháp contentHtml trong Mongo).
        const lessonId = new mongoose.Types.ObjectId();
        const trimmedTitle = title.trim();
        const resolvedGithubFile =
            (scope.isDefaultAdmin && githubFile) ||
            // ★ Thêm timestamp (giây unix) ở đuôi để giảm tỉ lệ trùng tên file: <slug>_<unix>.json
            `subjects/${subject.slug}/lessons/${slug}_${Math.floor(Date.now() / 1000)}.json`;
        const now = new Date();

        const safePromptId = promptId && mongoose.Types.ObjectId.isValid(promptId) ? promptId : null;
        // ★ USER KEY: chỉ admin default được gán AI key cho bài
        const safeAiKeyId = scope.isDefaultAdmin && aiKeyId && mongoose.Types.ObjectId.isValid(aiKeyId) ? aiKeyId : null;

        let saved = null;
        try {
            // ★ File JSON chứa ĐỦ thông tin để dựng lại bài học chỉ từ GitHub
            saved = await lessonContentService.saveLessonContent(
                resolvedGithubFile,
                {
                    lessonId: String(lessonId),
                    type: "essay",
                    title: trimmedTitle,
                    slug,
                    subjectSlug: subject.slug,
                    description: description || "",
                    contentHtml: contentHtml || "",
                    sampleSolution: sampleSolution || "",
                    duration: durationValue,
                    model: model ? String(model).trim() : null,
                    promptId: safePromptId ? String(safePromptId) : null,
                    aiKeyId: safeAiKeyId ? String(safeAiKeyId) : null,
                    isPublished: aud.isPublished,
                    visibility: aud.visibility,
                    allowedUserIds: audUsers.ids,
                    allowedGroupIds: audUsers.groupIds,
                    isDeleted: false,
                    createdBy: actorMeta(req),
                    createdAt: now,
                    updatedAt: now,
                },
                `[Lesson] Create: ${trimmedTitle}`
            );
        } catch (e) {
            console.error("[lesson] Ghi GitHub lỗi, KHÔNG tạo bài:", e.message);
            return res.status(502).json({
                error: `Không lưu được đề bài lên GitHub nên bài chưa được tạo. Vui lòng thử lại. (${e.message})`,
            });
        }

        const lesson = await Lesson.create({
            _id: lessonId,
            subjectId,
            title: trimmedTitle,
            slug,
            description: description || "",
            // ⛔ KHÔNG lưu contentHtml vào MongoDB
            sampleSolution: sampleSolution || "",
            promptId: safePromptId,
            // ★ USER KEY: userKey kế thừa từ MÔN, không nhận từ body
            userKey: subject.userKey || null,
            githubFile: resolvedGithubFile,
            githubSha: (saved && saved.sha) || null,
            duration: durationValue,
            aiKeyId: safeAiKeyId,
            model: model ? String(model).trim() : null,
            isPublished: aud.isPublished,
            visibility: aud.visibility,
            allowedUserIds: audUsers.ids,
            allowedGroupIds: audUsers.groupIds,
            createdBy: currentUserId(req),
            updatedBy: currentUserId(req),
            isDeleted: false,
            deletedAt: null,
        });

        if (req.accepts("html") && !req.xhr) {
            req.flash?.("success", `Đã tạo bài "${lesson.title}"`);
            return res.redirect("/admin/lessons");
        }
        return res.status(201).json({ ok: true, lesson });
    } catch (err) {
        next(err);
    }
};

/* ============================================================
 * 8. SHOW EDIT FORM
 * ============================================================ */
exports.showEditLesson = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).render("error", {
                title: "Lỗi", message: "ID không hợp lệ", user: req.user,
                statusCode: 400, stack: null,
            });
        }

        const AIKey = require("../models/AIKey");
        const { SUPPORTED_MODELS, getDefaultGeminiModel, VILAO_MODELS, VILAO_DEFAULT_MODEL, getProvidersForClient } = require("../config/aiModels");

        // ★ USER KEY (xem showCreateLesson)
        const scope = await getContentScope(req);
        const canPickAIKey = scope.isDefaultAdmin;

        const [lesson, subjects, prompts, aiKeys] = await Promise.all([
            Lesson.findById(id).lean(),
            Subject.find({ deletedAt: null, deletedForever: false, ...scope.filter }).sort({ name: 1 }).lean(),
            GradingPrompt.find({ active: { $ne: false } }).lean(), // ★ FIX: khớp điều kiện với resolvePrompt(), tránh prompt bị "ẩn" khỏi dropdown
            canPickAIKey
                ? AIKey.find({ isActive: true, isRevoked: { $ne: true } }).sort({ createdAt: -1 }).lean()
                : Promise.resolve([]),
        ]);

        if (!lesson || !scope.canAccess(lesson)) { // ★ USER KEY
            return res.status(404).render("error", {
                title: "Không tìm thấy", message: "Bài học không tồn tại",
                user: req.user, statusCode: 404, stack: null,
            });
        }

        // ★ TRẮC NGHIỆM: form sửa tự luận KHÔNG hiểu JSON đề quiz → chuyển sang form riêng
        if ((lesson.type || "essay") === "quiz") {
            return res.redirect(`/admin/quiz/${lesson._id}/edit`);
        }

        // ★ contentHtml CHỈ đọc từ GitHub. Không đọc được → KHÔNG mở form
        //   (nếu mở với ô trống rồi lưu sẽ ghi đè mất đề bài trên GitHub)
        let content = null;
        try {
            const subjectDoc = await Subject.findById(lesson.subjectId).select("slug").lean();
            // ★ FIX Vercel: form sửa LUÔN đọc tươi từ GitHub (bỏ qua cache RAM theo instance)
            content = await lessonContentService.getLessonContent(lesson, subjectDoc?.slug, { fresh: true });
        } catch (err) {
            console.warn("[lesson] Không đọc được đề bài từ GitHub để sửa:", err.message);
            return res.status(503).render("error", {
                title: "Chưa mở được form sửa",
                message: "Không tải được đề bài từ GitHub. Vui lòng thử lại sau.",
                user: req.user, statusCode: 503, stack: null,
            });
        }

        res.render("admin/lesson-form", {
            title: "Sửa Bài học",
            user: req.user,
            audienceState: await audience.formState(req, lesson),
            lesson,
            content,
            subjects,
            prompts,
            aiKeys: withAiLabels(aiKeys),
            canPickAIKey,
            supportedModels: SUPPORTED_MODELS,
            defaultModel: getDefaultGeminiModel(),
            providers: getProvidersForClient(),          // ★ mọi nhà cung cấp (AI-database/index.json)
            vilaoModels: VILAO_MODELS || [],            // ★ vilao.ai
            vilaoDefaultModel: VILAO_DEFAULT_MODEL || "", // ★ vilao.ai
            convertPrompts: loadConvertPrompts(),       // ★ prompt chuyển đề (guide/prompt)
            isAdminView: true,
        });
    } catch (err) {
        next(err);
    }
};

/* ============================================================
 * 9. UPDATE LESSON  ✅ contentHtml: ghi GitHub trước, Mongo sau
 * ============================================================ */
exports.updateLesson = async (req, res, next) => {
    try {
        const { id } = req.params;
        const {
            subjectId, title, description,
            contentHtml, sampleSolution, promptId, githubFile,
            duration, timerMode, aiKeyId, model,
        } = req.body;

        if (!mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ error: "ID không hợp lệ" });
        }

        const lesson = await Lesson.findById(id);
        const scope = await getContentScope(req); // ★ USER KEY
        if (!lesson || !scope.canAccess(lesson)) {
            return res.status(404).json({ error: "Bài học không tồn tại" });
        }

        // ★ TRẮC NGHIỆM: không cho cập nhật bằng API tự luận (sẽ ghi đè/hỏng JSON đề quiz trên GitHub)
        if ((lesson.type || "essay") === "quiz") {
            return res.status(400).json({ error: "Bài trắc nghiệm được sửa ở trang riêng: /admin/quiz/" + lesson._id + "/edit" });
        }

        let movedToSubject = null;
        if (title && title.trim() && title.trim() !== lesson.title) {
            lesson.title = title.trim();
            lesson.slug = slugify(title.trim());
        }
        // ★ USER KEY: đổi môn → môn mới cũng phải trong phạm vi, và bài đổi
        //   userKey theo môn mới (không cho chuyển bài sang tổ chức khác lén lút)
        if (
            subjectId &&
            mongoose.Types.ObjectId.isValid(subjectId) &&
            String(subjectId) !== String(lesson.subjectId)
        ) {
            const newSubject = await Subject.findById(subjectId).lean();
            if (!newSubject || !scope.canAccess(newSubject)) {
                return res.status(404).json({ error: "Môn học không tồn tại" });
            }
            lesson.subjectId = subjectId;
            lesson.userKey = newSubject.userKey || null;
            movedToSubject = newSubject;
        }
        if (typeof description === "string") lesson.description = description;
        if (typeof sampleSolution === "string") lesson.sampleSolution = sampleSolution;
        // ★ "Ai được xem": form không gửi gì → giữ nguyên chế độ hiện tại
        {
            const aud = audience.readAudience(req.body);
            if (aud.error) return res.status(400).json({ error: aud.error });
            if (aud.provided) {
                const audUsers = await audience.resolveAudienceTargets(req, aud);
                if (audUsers.error) return res.status(400).json({ error: audUsers.error });
                lesson.visibility = aud.visibility;
                lesson.allowedUserIds = audUsers.ids;
                lesson.allowedGroupIds = audUsers.groupIds;
                lesson.isPublished = aud.isPublished;
            }
        }
        // ★ USER KEY: chỉ admin default được đổi đường dẫn GitHub
        if (scope.isDefaultAdmin && typeof githubFile === "string" && githubFile) lesson.githubFile = githubFile;
        if (promptId !== undefined) {
            lesson.promptId = promptId && mongoose.Types.ObjectId.isValid(promptId) ? promptId : null;
        }
        // ★ đếm giờ (số phút) / không đếm giờ (null)
        {
            const d = lessonDuration.fromBody({ duration, timerMode }, lessonDuration.DURATION_DEFAULT);
            if (d !== undefined) lesson.duration = d;
        }

        // ★ AI KEY + MODEL
        if (aiKeyId !== undefined && scope.isDefaultAdmin) { // ★ USER KEY
            lesson.aiKeyId = aiKeyId && mongoose.Types.ObjectId.isValid(aiKeyId) ? aiKeyId : null;
        }
        if (model !== undefined) {
            lesson.model = model ? String(model).trim() : null;
        }

        // ★ FALLBACK: nếu bài cũ không có githubFile → tự tạo từ subject.slug + lesson.slug
        if (!lesson.githubFile) {
            const subjectDoc = await Subject.findById(lesson.subjectId).lean();
            if (subjectDoc && subjectDoc.slug) {
                const subjectSlug = subjectDoc.slug;
                const lessonSlug = lesson.slug || String(lesson._id);
                lesson.githubFile = `subjects/${subjectSlug}/lessons/${lessonSlug}.json`;
                console.log(`📁 [lesson] Fallback githubFile: ${lesson.githubFile}`);
            }
        }

        lesson.updatedBy = currentUserId(req);  // ★ FIX: lấy từ session an toàn

        // ★ contentHtml CHỈ lưu ở GitHub → ghi GitHub TRƯỚC, thành công mới lưu MongoDB.
        //   GitHub lỗi → KHÔNG lưu gì (lesson chưa .save()).
        if (lesson.githubFile) {
            const subjectForFile = movedToSubject
                || await Subject.findById(lesson.subjectId).select("slug").lean();

            // ★ Đổi môn → file phải nằm trong thư mục của môn mới, nếu không lần đồng bộ
            //   kế tiếp sẽ suy ra môn từ đường dẫn và trả bài về môn cũ.
            const oldFile = lesson.githubFile;
            let newFile = oldFile;
            if (movedToSubject && movedToSubject.slug && STD_LESSON_RE.test(oldFile)) {
                newFile = `subjects/${movedToSubject.slug}/lessons/${oldFile.split("/").pop()}`;
            }

            const patch = {
                lessonId: String(lesson._id),
                type: "essay",
                title: lesson.title,
                slug: lesson.slug,
                subjectSlug: subjectForFile?.slug || null,
                description: lesson.description || "",
                sampleSolution: lesson.sampleSolution || "",
                duration: lessonDuration.fromStored(lesson.duration),   // null = không đếm giờ
                model: lesson.model || null,
                promptId: lesson.promptId ? String(lesson.promptId) : null,
                aiKeyId: lesson.aiKeyId ? String(lesson.aiKeyId) : null,
                isPublished: lesson.isPublished !== false,
                visibility: audience.visibilityOf(lesson),
                allowedUserIds: (lesson.allowedUserIds || []).map(String),
                allowedGroupIds: (lesson.allowedGroupIds || []).map(String),
                isDeleted: lesson.isDeleted === true,
                updatedAt: new Date(),
            };
            const creator = await userMeta(lesson.createdBy);
            if (creator) patch.createdBy = creator;
            if (typeof contentHtml === "string") patch.contentHtml = contentHtml;

            try {
                const saved = newFile !== oldFile
                    ? await lessonContentService.moveLessonFile(oldFile, newFile, patch, `[Lesson] Update: ${lesson.title}`)
                    : await lessonContentService.saveLessonContent(oldFile, patch, `[Lesson] Update: ${lesson.title}`);
                lesson.githubFile = newFile;
                lesson.githubSha = (saved && saved.sha) || lesson.githubSha || null;
            } catch (e) {
                console.error("[lesson] Ghi GitHub lỗi, KHÔNG lưu cập nhật:", e.message);
                return res.status(502).json({
                    error: `Không lưu được đề bài lên GitHub nên chưa cập nhật. Vui lòng thử lại. (${e.message})`,
                });
            }
        } else if (typeof contentHtml === "string" && contentHtml.trim()) {
            return res.status(400).json({ error: "Bài học chưa có githubFile nên không lưu được nội dung đề bài." });
        }

        await lesson.save();

        if (req.accepts("html") && !req.xhr) {
            req.flash?.("success", "Đã cập nhật bài học");
            return res.redirect("/admin/lessons");
        }
        return res.json({ ok: true, lesson });
    } catch (err) {
        next(err);
    }
};

/* ============================================================
 * 10-12. DELETE (mềm) / RESTORE / HARD DELETE (vĩnh viễn)
 * ★ THEO YÊU CẦU: `isDeleted` = xoá mềm (vào thùng rác, khôi phục được).
 *   Xoá vĩnh viễn = xoá thật document khỏi MongoDB (`Lesson.deleteOne`),
 *   không giữ lại gì cả.
 *
 *   ⚠️ Lưu ý đánh đổi: Submission.lessonId, GradingPrompt.lessonId,
 *   Submission.promptSnapshot... có thể đang tham chiếu tới lesson này.
 *   Sau khi xoá cứng, các bản ghi đó sẽ trỏ tới một _id không còn tồn
 *   tại (populate ra null) — lịch sử điểm/bài nộp cũ sẽ mất tên bài học
 *   gốc. Đây là lựa chọn có chủ đích theo yêu cầu, không phải bug.
 * ============================================================ */
exports.deleteLesson = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: "ID không hợp lệ" });

        const lesson = await Lesson.findById(id);
        const scope = await getContentScope(req); // ★ USER KEY
        if (!lesson || !scope.canAccess(lesson)) return res.status(404).json({ error: "Không tìm thấy" });

        // ★ GitHub là nguồn sự thật: đánh dấu xoá mềm ngay trong file JSON TRƯỚC,
        //   rồi mới ghi MongoDB (nếu không, lần đồng bộ sau sẽ khôi phục lại bài).
        const deletedAt = new Date();
        if (lesson.githubFile) {
            try {
                const saved = await lessonContentService.patchLessonFile(
                    lesson.githubFile,
                    { isDeleted: true, deletedAt, updatedAt: deletedAt },
                    `[Lesson] Trash: ${lesson.title}`
                );
                lesson.githubSha = (saved && saved.sha) || lesson.githubSha;
            } catch (e) {
                console.error("[lesson] Ghi GitHub lỗi khi xoá mềm:", e.message);
                return res.status(502).json({ error: `Không cập nhật được GitHub nên chưa xoá. (${e.message})` });
            }
        }

        lesson.isDeleted = true;
        lesson.deletedAt = deletedAt;
        lesson.updatedBy = currentUserId(req);   // ★ FIX
        lesson.deletedBy = currentUserId(req);   // ★ THÊM: ghi ai đã xoá (schema đã có field)
        await lesson.save();

        if (req.accepts("html") && !req.xhr) {
            req.flash?.("success", "Đã chuyển bài vào thùng rác");
            return res.redirect("/admin/lessons");
        }
        return res.json({ ok: true });
    } catch (err) { next(err); }
};

exports.restoreLesson = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: "ID không hợp lệ" });

        const lesson = await Lesson.findById(id);
        const scope = await getContentScope(req); // ★ USER KEY
        if (!lesson || !scope.canAccess(lesson)) return res.status(404).json({ error: "Không tìm thấy" });

        if (lesson.githubFile) {
            try {
                const saved = await lessonContentService.patchLessonFile(
                    lesson.githubFile,
                    { isDeleted: false, deletedAt: null, updatedAt: new Date() },
                    `[Lesson] Restore: ${lesson.title}`
                );
                lesson.githubSha = (saved && saved.sha) || lesson.githubSha;
            } catch (e) {
                console.error("[lesson] Ghi GitHub lỗi khi khôi phục:", e.message);
                return res.status(502).json({ error: `Không cập nhật được GitHub nên chưa khôi phục. (${e.message})` });
            }
        }

        lesson.isDeleted = false;
        lesson.deletedAt = null;
        lesson.deletedBy = null;                 // ★ THÊM: clear ai đã xoá (schema đã có field)
        lesson.updatedBy = currentUserId(req);   // ★ FIX
        await lesson.save();

        if (req.accepts("html") && !req.xhr) {
            req.flash?.("success", "Đã khôi phục bài học");
            return res.redirect("/admin/lessons");
        }
        return res.json({ ok: true });
    } catch (err) { next(err); }
};

exports.hardDeleteLesson = async (req, res, next) => {
    try {
        const { id } = req.params;
        if (!mongoose.Types.ObjectId.isValid(id)) return res.status(400).json({ error: "ID không hợp lệ" });

        const lesson = await Lesson.findById(id);
        const scope = await getContentScope(req); // ★ USER KEY
        if (!lesson || !scope.canAccess(lesson)) return res.status(404).json({ error: "Không tìm thấy" });

        // Chỉ cho xoá vĩnh viễn bài ĐANG ở thùng rác (đã xoá mềm trước) —
        // buộc đi qua bước xác nhận "vào thùng rác" trước khi xoá thật.
        if (!lesson.isDeleted) {
            const msg = "Chỉ có thể xoá vĩnh viễn bài học đang ở trong thùng rác";
            if (req.accepts("html") && !req.xhr) {
                req.flash?.("error", msg);
                return res.redirect("/admin/lessons");
            }
            return res.status(400).json({ error: msg });
        }

        // ★ Xoá file JSON trên GitHub TRƯỚC (nguồn sự thật), rồi mới xoá khỏi MongoDB.
        //   Chỉ xoá file đúng quy ước subjects/{môn}/lessons/{file}.json.
        if (lesson.githubFile && STD_LESSON_RE.test(lesson.githubFile) && githubService.isConfigured) {
            try {
                await githubService.deleteFile(lesson.githubFile, `[Lesson] Hard delete: ${lesson.title}`);
                lessonContentService.clearCache(lesson.githubFile);
            } catch (e) {
                console.error("[lesson] Xoá file GitHub lỗi:", e.message);
                const msg = `Không xoá được file trên GitHub nên chưa xoá bài. (${e.message})`;
                if (req.accepts("html") && !req.xhr) {
                    req.flash?.("error", msg);
                    return res.redirect("/admin/lessons?deleted=1");
                }
                return res.status(502).json({ error: msg });
            }
        }

        // ★ Xoá thật khỏi database
        await Lesson.deleteOne({ _id: lesson._id });

        if (req.accepts("html") && !req.xhr) {
            req.flash?.("success", "Đã xoá vĩnh viễn bài học");
            return res.redirect("/admin/lessons?deleted=1");
        }
        return res.json({ ok: true });
    } catch (err) { next(err); }
};exports._toStudentView = toStudentView;
