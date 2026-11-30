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

exports.page = async (req, res, next) => {
  try {
    const scope = await getContentScope(req);
    await githubSync.syncKinds(['lessons']);
    const [subjects, quizzes, settings] = await Promise.all([
      Subject.find({ deletedAt: null, deletedForever: false, ...scope.filter }).sort({ name: 1 }).lean(),
      Lesson.find({ type: 'quiz', isDeleted: false, ...scope.filter }).select('_id title subjectId quizCounts').sort({ title: 1 }).lean(),
      shuffleService.getSettings(true),
    ]);
    const subjectId = String(req.query.subject || (subjects[0] && subjects[0]._id) || '');
    const subject = subjects.find((s) => String(s._id) === subjectId) || null;
    const lessons = subject ? quizzes.filter((q) => String(q.subjectId) === subjectId) : [];
    res.render('admin/quiz-shuffle', {
      title: 'Cài đặt xáo trộn',
      user: req.user,
      subjects,
      subject,
      lessons,
      settings,
      allEnabled: !!(subject && settings.allSubjects.includes(subjectId)),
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
    res.redirect(303, '/admin/quiz-shuffle?subject=' + encodeURIComponent(subjectId));
  } catch (err) { next(err); }
};
