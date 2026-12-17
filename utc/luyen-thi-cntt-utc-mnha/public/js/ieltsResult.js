/* ieltsResult.js — vẽ KẾT QUẢ bài IELTS (dùng cho trang làm bài và trang xem bài đã nộp).
 *   IeltsResult.render(container, { result, writingAi, writingAiErrors, quiz? })
 * Điểm hiển thị: thập phân gọn + phân số chính xác khi không tròn, vd "0.875 (7/8)". */
(function () {
    'use strict';
    var F = window.IeltsFraction;
    function h(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
    function show(s) { var f = F && F.parse(String(s)); return f ? F.show(f) : String(s); }
    var SK = { listening: 'Listening', reading: 'Reading', writing: 'Writing', speaking: 'Speaking' };
    function ans(v) { if (v == null || v === '') return '—'; return Array.isArray(v) ? v.join(', ') : String(v); }

    function render(box, d) {
        var r = d.result || {}, ai = d.writingAi || {}, aiErr = d.writingAiErrors || {};
        box.textContent = '';
        var top = h('div', 'overall');
        top.appendChild(h('div', 'score-circle', String(r.score == null ? 0 : (r.scoreFrac ? show(r.scoreFrac) : r.score)).split(' ')[0]));
        var meta = h('div', 'score-meta');
        meta.appendChild(h('span', '', 'Điểm tổng (thang ' + show(r.maxScoreFrac || r.maxScore || 10) + ')'));
        var st = h('strong', '', r.scoreFrac ? show(r.scoreFrac) : String(r.score));
        meta.appendChild(st);
        meta.appendChild(h('span', '', 'Đúng ' + (r.correctCount || 0) + '/' + (r.totalCount || 0) + ' câu chấm tự động'));
        if (r.manualPending) { var p = h('span', 'ie-pend', '⏳ ' + r.manualPending + ' câu Writing chờ giảng viên chấm (hiện tính 0 điểm)'); p.style.display = 'block'; meta.appendChild(p); }
        top.appendChild(meta); box.appendChild(top);

        var grid = h('div', 'ie-sec-score');
        (r.sections || []).forEach(function (s) {
            var c = h('div'); c.appendChild(h('b', '', s.title || SK[s.skill] || s.skill));
            c.appendChild(h('div', 'v', show(s.score) + ' / ' + show(s.max)));
            c.appendChild(h('small', '', 'Được ' + show(s.earned) + '/' + show(s.points) + ' điểm' + (s.total ? ' • ' + s.correct + '/' + s.total + ' câu' : '') + (s.pending ? ' • chờ chấm' : '')));
            grid.appendChild(c);
        });
        box.appendChild(grid);

        (r.sections || []).forEach(function (s) {
            var rows = (r.items || []).filter(function (it) { return it.sectionId === s.id; });
            if (!rows.length) return;
            box.appendChild(h('h4', '', s.title || SK[s.skill]));
            var t = h('table', 'ie-res-table'), thead = h('tr');
            ['Câu', 'Bạn trả lời', 'Đáp án', 'Điểm'].forEach(function (x) { thead.appendChild(h('th', '', x)); });
            t.appendChild(thead);
            rows.forEach(function (it) {
                var tr = h('tr');
                var no = it.no ? (it.noTo && it.noTo !== it.no ? it.no + '–' + it.noTo : String(it.no)) : it.id;
                tr.appendChild(h('td', '', no));
                if (it.manual) {
                    var td = h('td'); td.colSpan = 2;
                    var txt = h('div', '', ans(it.studentAnswer)); txt.style.whiteSpace = 'pre-wrap'; txt.style.maxHeight = '180px'; txt.style.overflow = 'auto';
                    td.appendChild(txt);
                    var a = ai[it.id];
                    if (a) {
                        var bx = h('div', 'ie-ai-box'); bx.textContent = '🤖 AI chấm ' + a.score + '/' + a.max + (a.aiLabel ? ' • ' + a.aiLabel : '') + '\n' + (a.feedback || '');
                        td.appendChild(bx);
                    } else if (aiErr[it.id]) td.appendChild(h('div', 'ie-pend', '⚠️ AI chưa chấm được: ' + aiErr[it.id] + ' — chờ giảng viên.'));
                    tr.appendChild(td);
                    tr.appendChild(h('td', it.graded ? '' : 'ie-pend', it.graded ? show(it.earned) + ' / ' + show(it.points) : 'Chờ chấm (tối đa ' + show(it.points) + ')'));
                } else {
                    tr.appendChild(h('td', it.correct ? 'ie-ok' : (it.partial ? 'ie-half' : 'ie-bad'), ans(it.studentAnswer)));
                    var c2 = h('td'); c2.textContent = ans(it.correctAnswer);
                    if (it.explanationHtml) { var ex = h('div'); ex.style.cssText = 'font-size:12.5px;color:#475569;margin-top:4px'; ex.innerHTML = it.explanationHtml; c2.appendChild(ex); }
                    tr.appendChild(c2);
                    tr.appendChild(h('td', '', show(it.earned) + ' / ' + show(it.points)));
                }
                t.appendChild(tr);
            });
            box.appendChild(t);
        });
    }
    window.IeltsResult = { render: render, show: show };
})();
