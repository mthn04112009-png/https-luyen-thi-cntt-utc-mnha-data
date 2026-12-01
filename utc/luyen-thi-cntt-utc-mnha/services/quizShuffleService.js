// Cấu hình xáo trộn đề trắc nghiệm — lưu trong repo GitHub chính.
'use strict';

const githubService = require('./githubService');
const PATH = 'settings/quiz-shuffle.json';
let cache = null;
let cacheAt = 0;
const CACHE_MS = 5000;

function clean(data) {
  const src = data && typeof data === 'object' ? data : {};
  return {
    version: 1,
    allSubjects: [...new Set((Array.isArray(src.allSubjects) ? src.allSubjects : []).map(String).filter(Boolean))],
    lessonIds: [...new Set((Array.isArray(src.lessonIds) ? src.lessonIds : []).map(String).filter(Boolean))],
    updatedAt: src.updatedAt || null,
  };
}

async function getSettings(force = false) {
  if (!force && cache && Date.now() - cacheAt < CACHE_MS) return clean(cache);
  const file = await githubService.readJsonFile(PATH);
  cache = clean(file);
  cacheAt = Date.now();
  return clean(cache);
}

async function updateSubject(subjectId, mode, selectedLessonIds, subjectLessonIds) {
  const sid = String(subjectId);
  const validInSubject = new Set((subjectLessonIds || []).map(String));
  const selected = [...new Set((selectedLessonIds || []).map(String))].filter((id) => validInSubject.has(id));
  for (let attempt = 0; attempt < 4; attempt++) {
    const file = await githubService.readJsonFileWithSha(PATH);
    const settings = clean(file && file.data);
    const all = new Set(settings.allSubjects);
    const lessons = new Set(settings.lessonIds);
    if (mode === 'all') {
      all.add(sid);
      for (const id of validInSubject) lessons.delete(id);
    } else {
      all.delete(sid);
      for (const id of validInSubject) lessons.delete(id);
      selected.forEach((id) => lessons.add(id));
    }
    const next = {
      version: 1,
      allSubjects: [...all],
      lessonIds: [...lessons],
      updatedAt: new Date().toISOString(),
    };
    try {
      await githubService.writeJsonFileIfSha(PATH, next, file ? file.sha : null, 'Cấu hình xáo trộn bài trắc nghiệm');
      cache = next;
      cacheAt = Date.now();
      return clean(next);
    } catch (err) {
      if (err && err.code === 'SHA_CONFLICT' && attempt < 3) continue;
      throw err;
    }
  }
  throw new Error('Không thể lưu cấu hình xáo trộn do có thay đổi đồng thời. Vui lòng thử lại.');
}

// Xoá cài xáo trộn của MỘT môn (kind='subject') hoặc MỘT bài (kind='lesson').
async function removeEntry(kind, id) {
  const target = String(id);
  for (let attempt = 0; attempt < 4; attempt++) {
    const file = await githubService.readJsonFileWithSha(PATH);
    const settings = clean(file && file.data);
    const next = {
      version: 1,
      allSubjects: kind === 'subject' ? settings.allSubjects.filter((x) => x !== target) : settings.allSubjects,
      lessonIds: kind === 'lesson' ? settings.lessonIds.filter((x) => x !== target) : settings.lessonIds,
      updatedAt: new Date().toISOString(),
    };
    try {
      await githubService.writeJsonFileIfSha(PATH, next, file ? file.sha : null, kind === 'subject' ? 'Xoá cài xáo trộn của môn' : 'Xoá cài xáo trộn của bài');
      cache = next;
      cacheAt = Date.now();
      return clean(next);
    } catch (err) {
      if (err && err.code === 'SHA_CONFLICT' && attempt < 3) continue;
      throw err;
    }
  }
  throw new Error('Không thể xoá cài đặt xáo trộn do có thay đổi đồng thời. Vui lòng thử lại.');
}

function isEnabled(settings, lesson) {
  if (!lesson) return false;
  const sid = String(lesson.subjectId || lesson.subject || '');
  const lid = String(lesson._id || lesson.id || '');
  const cfg = clean(settings);
  return cfg.allSubjects.includes(sid) || cfg.lessonIds.includes(lid);
}

function invalidate() { cache = null; cacheAt = 0; }

module.exports = { PATH, getSettings, updateSubject, removeEntry, isEnabled, invalidate };
