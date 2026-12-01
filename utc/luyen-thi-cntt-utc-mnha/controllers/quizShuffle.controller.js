// Trang quản trị cấu hình xáo trộn câu hỏi theo môn hoặc từng bài.
'use strict';

const mongoose = require('mongoose');
const Subject = require('../models/Subject');
const Lesson = require('../models/Lesson');
const { getContentScope } = require('../services/userKeyService');
const githubSync = require('../services/githubSyncService');
const shuffleService = require('../services/quizShuffleService');

function flash(req, key) {
  try { const v = req.flash && req.flash(key); return Array.isArray(v) ? (v[0] || null) : (v || null); }
  catch (_) { return null; }
}

// Đếm số câu hỏi của một bài trắc nghiệm.
function questionCount(q) {
  const c = q.quizCounts || {};
  return (c.mcq || 0) + (c.tf || 0) + (c.fill || 0);
}

async function loadBase(req) {
  const scope = await getContentScope(req);
  await githubSync.syncKinds(['lessons']);
  const [subjects, quizzes, settings] = await Promise.all([
    Subject.find({ deletedAt: null, deletedForever: false, ...scope.filter }).sort({ name: 1 }).lean(),
    Lesson.find({ type: 'quiz', isDeleted: false, ...scope.filter }).select('_id title subjectId quizCounts').sort({ title: 1 }).lean(),
    shuffleService.getSettings(true),
  ]);
  return { scope, subjects, quizzes, settings };
}

// Trạng thái xáo trộn của MỘT môn: toàn môn / một số bài / chưa bật.
function subjectState(sid, lessonsOfSubject, settings) {
  const whole = settings.allSubjects.includes(sid);
  const own = lessonsOfSubject.filter((q) => settings.lessonIds.includes(String(q._id)));
  return {
    whole,
    own,
    status: whole ? 'all' : (own.length ? 'some' : 'none'),
    shuffledCount: whole ? lessonsOfSubject.length : own.length,
  };
}

// /admin/quiz-shuffle — danh sách môn (mỗi môn một thẻ), bấm vào để chỉnh riêng từng môn.
exports.page = async (req, res, next) => {
  try {
    // Link cũ dạng ?subject=<id> → chuyển sang trang riêng của môn.
    const legacy = String(req.query.subject || '');
    if (legacy && mongoose.Types.ObjectId.isValid(legacy)) return res.redirect(302, '/admin/quiz-shuffle/' + legacy);

    const { subjects, quizzes, settings } = await loadBase(req);
    const q = String(req.query.q || '').trim();
    const needle = q.toLowerCase();
    const lessonById = new Map(quizzes.map((x) => [String(x._id), x]));

    const cards = subjects
      .filter((s) => !needle || (String(s.name || '') + ' ' + String(s.code || '')).toLowerCase().includes(needle))
      .map((s) => {
        const sid = String(s._id);
        const lessons = quizzes.filter((x) => String(x.subjectId) === sid);
        const st = subjectState(sid, lessons, settings);
        return { _id: sid, name: s.name, code: s.code, lessonCount: lessons.length, status: st.status, shuffledCount: st.shuffledCount };
      });

    const orphanLessons = settings.lessonIds.filter((lid) => !lessonById.has(lid));
    const orphanSubjects = settings.allSubjects.filter((sid) => !subjects.some((s) => String(s._id) === sid));
    res.render('admin/quiz-shuffle', {
      title: 'Cài đặt xáo trộn',
      user: req.user,
      cards,
      totalSubjects: subjects.length,
      appliedCount: cards.filter((c) => c.status !== 'none').length,
      orphanLessons,
      orphanSubjects,
      q,
      success: flash(req, 'success'),
      error: flash(req, 'error'),
      isAdminView: true,
    });
  } catch (err) { next(err); }
};

// /admin/quiz-shuffle/:subjectId — trang riêng của một môn: bật/tắt toàn môn, chọn bài, xoá xáo trộn môn / bài.
exports.subjectPage = async (req, res, next) => {
  try {
    const subjectId = String(req.params.subjectId || '');
    if (!mongoose.Types.ObjectId.isValid(subjectId)) return res.redirect(302, '/admin/quiz-shuffle');
    const { subjects, quizzes, settings } = await loadBase(req);
    const subject = subjects.find((s) => String(s._id) === subjectId) || null;
    if (!subject) {
      if (typeof req.flash === 'function') req.flash('error', 'Không tìm thấy môn học hoặc bạn không có quyền cấu hình môn này.');
      return res.redirect(302, '/admin/quiz-shuffle');
    }
    const lessons = quizzes.filter((x) => String(x.subjectId) === subjectId);
    const st = subjectState(subjectId, lessons, settings);
    const ownIds = new Set(st.own.map((x) => String(x._id)));
    const rows = lessons.map((l) => ({
      _id: String(l._id),
      title: l.title,
      questions: questionCount(l),
      own: ownIds.has(String(l._id)),
      inherited: st.whole && !ownIds.has(String(l._id)),
    }));
    res.render('admin/quiz-shuffle-subject', {
      title: 'Xáo trộn · ' + subject.name,
      user: req.user,
      subject,
      lessons: rows,
      allEnabled: st.whole,
      status: st.status,
      shuffledCount: st.shuffledCount,
      selectedLessonIds: settings.lessonIds,
      success: flash(req, 'success'),
      error: flash(req, 'error'),
      isAdminView: true,
    });
  } catch (err) { next(err); }
};

exports.save = async (req, res, next) => {
  try {
    const scope = await getContentScope(req);
    const subjectId = String(req.body.subjectId || '');
    if (!mongoose.Types.ObjectId.isValid(subjectId)) return res.status(400).send('Môn học không hợp lệ.');
    const subject = await Subject.findOne({ _id: subjectId, deletedAt: null, deletedForever: false, ...scope.filter }).lean();
    if (!subject) return res.status(404).send('Không tìm thấy môn học hoặc bạn không có quyền cấu hình môn này.');
    const lessons = await Lesson.find({ subjectId, type: 'quiz', isDeleted: false, ...scope.filter }).select('_id').lean();
    const validIds = lessons.map((x) => String(x._id));
    const mode = req.body.mode === 'all' ? 'all' : 'selected';
    const raw = req.body.lessonIds;
    const selected = Array.isArray(raw) ? raw : (raw ? [raw] : []);
    await shuffleService.updateSubject(subjectId, mode, selected, validIds);
    if (typeof req.flash === 'function') req.flash('success', mode === 'all'
      ? `Đã bật xáo trộn cho toàn bộ ${lessons.length} bài trắc nghiệm thuộc môn "${subject.name}".`
      : `Đã lưu cấu hình xáo trộn cho ${selected.filter((id) => validIds.includes(String(id))).length} bài thuộc môn "${subject.name}".`);
    res.redirect(303, '/admin/quiz-shuffle/' + encodeURIComponent(subjectId));
  } catch (err) { next(err); }
};

// Xoá thủ công cài xáo trộn:
//  - kind=subject-all : xoá TOÀN BỘ xáo trộn của môn (cả cài theo môn lẫn cài riêng từng bài của môn đó)
//  - kind=subject     : chỉ gỡ cài "cả môn" (các bài được cài riêng vẫn giữ) — dùng cho môn đã mất
//  - kind=lesson      : xoá cài xáo trộn của MỘT bài
// body.from = 'list' → quay về danh sách môn; ngược lại quay về trang của môn (body.subject).
exports.remove = async (req, res, next) => {
  try {
    const scope = await getContentScope(req);
    const kind = ['subject', 'subject-all', 'lesson'].includes(req.body.kind) ? req.body.kind : '';
    const id = String(req.body.id || '');
    const subjectBack = String(req.body.subject || '');
    const back = (req.body.from !== 'list' && mongoose.Types.ObjectId.isValid(subjectBack))
      ? '/admin/quiz-shuffle/' + encodeURIComponent(subjectBack)
      : '/admin/quiz-shuffle';
    if (!kind || !mongoose.Types.ObjectId.isValid(id)) return res.status(400).send('Yêu cầu xoá không hợp lệ.');
    if (kind === 'subject' || kind === 'subject-all') {
      const any = await Subject.findById(id).select('_id').lean();
      if (any) {
        const mine = await Subject.findOne({ _id: id, ...scope.filter }).select('_id').lean();
        if (!mine) return res.status(403).send('Bạn không có quyền sửa cài đặt của môn này.');
      }
    } else {
      const any = await Lesson.findOne({ _id: id, isDeleted: false }).select('_id').lean();
      if (any) {
        const mine = await Lesson.findOne({ _id: id, isDeleted: false, ...scope.filter }).select('_id').lean();
        if (!mine) return res.status(403).send('Bạn không có quyền sửa cài đặt của bài này.');
      }
    }
    if (kind === 'subject-all') {
      const lessons = await Lesson.find({ subjectId: id, type: 'quiz', isDeleted: false, ...scope.filter }).select('_id').lean();
      // mode 'selected' + không chọn bài nào = gỡ cài của môn và của mọi bài thuộc môn
      await shuffleService.updateSubject(id, 'selected', [], lessons.map((x) => String(x._id)));
    } else {
      await shuffleService.removeEntry(kind, id);
    }
    if (typeof req.flash === 'function') req.flash('success', kind === 'lesson' ? 'Đã xoá xáo trộn của bài.' : (kind === 'subject-all' ? 'Đã xoá toàn bộ xáo trộn của môn.' : 'Đã xoá cài xáo trộn của môn.'));
    res.redirect(303, back);
  } catch (err) { next(err); }
};
