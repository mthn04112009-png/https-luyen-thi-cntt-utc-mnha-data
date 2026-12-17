/* ieltsPrompts.js — PROMPT CHUYỂN ĐỔI ĐỀ IELTS BẰNG AI → "lệnh dán" thẳng vào trình soạn đề.
 *   IeltsPrompts.get('listening'|'reading'|'writing') → chuỗi prompt (dán vào ChatGPT / Gemini kèm nội dung đề)
 *   IeltsPrompts.parse(text) → { sections:[…], warnings:[…] }  (đọc kết quả AI trả về: chịu được ```json, văn bản thừa, dấu ngoặc cong)
 * Dùng chung cho cả web chính và web Tự luyện thi. Speaking đang bảo trì nên chưa có prompt. */
(function (root) {
    'use strict';
    var COMMON = [
        'QUY TẮC CHUNG:',
        '- Chỉ trả về MỘT khối JSON hợp lệ, không giải thích, không thêm chữ nào ngoài JSON (có thể bọc trong ```json).',
        '- Giữ NGUYÊN văn bản đề gốc (tiếng Anh), không viết lại, không dịch, không bỏ câu. Số câu không giới hạn.',
        '- KHÔNG đánh số câu trong JSON (web tự đánh số liên tục). Nếu đề có nhiều dạng bài thì mỗi dạng là một "group".',
        '- Đáp án: chỉ điền khi đề gốc CÓ đáp án hoặc bạn chắc chắn từ nội dung. Không có đáp án thì để rỗng ([] hoặc "" hoặc {{}}) — TUYỆT ĐỐI không đoán bừa.',
        '- "ppq" = điểm mỗi câu của nhóm (chuỗi, mặc định "1"; cho phép phân số "1/2" hoặc thập phân "0.5").',
        '- Văn bản HTML ngắn chỉ dùng thẻ: <b> <i> <u> <br> <p> <ul> <ol> <li> <table> <tr> <td>. Tuyệt đối không dùng <script>, <style>, onclick…',
        '- Dùng dấu nháy kép thẳng " trong JSON; xuống dòng trong chuỗi viết là \\n hoặc <br>.'
    ].join('\n');

    var GROUPS = [
        'CÁC DẠNG BÀI ("type") VÀ CẤU TRÚC:',
        '1) Trắc nghiệm: {"type":"mcq","title":"Choose the correct answer, A, B, or C.","ppq":"1","questions":[{"text":"câu hỏi","options":["đáp án A","đáp án B","đáp án C"],"correct":["B"],"explanationHtml":""}]}',
        '   - Chọn nhiều đáp án: "correct":["A","C"] (số đáp án đúng = số phải chọn). KHÔNG ghi "A." vào đầu từng option.',
        '2) True/False/Not Given: {"type":"tfng","variant":"tfng","title":"…","ppq":"1","questions":[{"text":"statement","correct":"TRUE"}]}  — correct ∈ "TRUE" | "FALSE" | "NOT GIVEN". Dạng Yes/No/Not Given: "variant":"ynng", correct ∈ "YES" | "NO" | "NOT GIVEN".',
        '3) Điền chỗ trống: {"type":"completion","layout":"sentences"|"notes"|"form","title":"Complete the … Write NO MORE THAN TWO WORDS","note":"tiêu đề bảng/ghi chú (tuỳ chọn)","ppq":"1","lines":[{"label":"(chỉ layout form: nhãn cột trái)","text":"Câu có chỗ trống {{đáp án}}","heading":false}]}',
        '   - MỖI chỗ trống viết {{đáp án}}; nhiều đáp án chấp nhận được thì {{portion size|portions}} (ngăn bằng |). Chưa biết đáp án: {{}}. Một dòng có thể có nhiều chỗ trống.',
        '   - layout "form" = bảng 2 cột (label | text); "notes" = ghi chú gạch đầu dòng (dòng tiêu đề nhóm: "heading":true); "sentences" = các câu rời.',
        '4) Trả lời ngắn: {"type":"short","title":"Answer the questions. Write NO MORE THAN THREE WORDS","ppq":"1","questions":[{"text":"câu hỏi","answers":"đáp án 1|đáp án 2"}]}',
        '5) Nối (matching headings / map / people…): {"type":"matching","title":"…","ppq":"1","reuse":true,"options":["nội dung lựa chọn 1","lựa chọn 2"],"questions":[{"text":"mục cần nối","correct":"B"}]}',
        '   - Các options tự mang chữ A, B, C… theo thứ tự (KHÔNG ghi chữ cái trong text). correct = chữ cái của option đúng. "reuse":false nếu mỗi lựa chọn chỉ dùng một lần.'
    ].join('\n');

    var P = {};
    P.listening = [
        'Bạn là trợ lý chuyển đề IELTS LISTENING thành JSON để dán thẳng vào web luyện thi. Mình sẽ gửi nội dung đề (text hoặc ảnh chụp) ở cuối tin nhắn.',
        '',
        'ĐẦU RA — một object kỹ năng:',
        '{"skill":"listening","title":"A. LISTENING","maxScore":"10","instructionsHtml":"hướng dẫn chung (nếu có)","parts":[',
        '  {"title":"Part 1","note":"mô tả ngắn / ngữ cảnh (nếu có)","groups":[ …các dạng bài của Part 1… ]},',
        '  {"title":"Part 2","groups":[ … ]}',
        ']}',
        '- Mỗi Part (Section) của đề nghe = một phần tử trong "parts", theo đúng thứ tự trong đề. Mỗi Part có audio riêng (admin tải lên sau trên web) nên KHÔNG ghi link audio, KHÔNG chép lời thoại (transcript) vào đề trừ khi mình yêu cầu.',
        '- Trong 1 Part có nhiều dạng bài → nhiều "groups", theo đúng thứ tự câu hỏi.',
        '- Đề nghe thường KHÔNG kèm đáp án: nếu không có đáp án thì để rỗng như quy tắc chung, mình sẽ tự điền trên web.',
        '- "maxScore" = điểm tối đa của kỹ năng (chuỗi; "10" nếu mình không nói khác).',
        '',
        GROUPS, '', COMMON
    ].join('\n');

    P.reading = [
        'Bạn là trợ lý chuyển đề IELTS READING thành JSON để dán thẳng vào web luyện thi. Mình sẽ gửi nội dung đề (text hoặc ảnh chụp) ở cuối tin nhắn.',
        '',
        'ĐẦU RA — một object kỹ năng:',
        '{"skill":"reading","title":"B. READING","maxScore":"10","instructionsHtml":"","parts":[',
        '  {"title":"Passage 1","passageTitle":"tiêu đề bài đọc","passage":"<p>đoạn 1…</p><p>đoạn 2…</p>","groups":[ …các dạng bài của Passage 1… ]}',
        ']}',
        '- Mỗi bài đọc (Passage) = một phần tử trong "parts". "passage" là TOÀN BỘ bài đọc dạng HTML, mỗi đoạn một <p>…</p>; nếu đề đánh nhãn đoạn (A, B, C…) thì giữ nhãn đó ở đầu đoạn, ví dụ <p><b>A</b> …</p>. Giữ nguyên từng chữ, không tóm tắt.',
        '- Bảng / danh sách trong bài đọc dùng <table> / <ul>. Biểu đồ, hình ảnh không chuyển được: ghi chú "[Hình: …]" trong passage (admin tải ảnh lên sau).',
        '- Dạng "Matching headings": đặt danh sách tiêu đề vào "options" và mỗi đoạn cần nối là một câu trong "questions".',
        '- Nếu đề có đáp án thì điền vào "correct" / "answers" / {{…}}.',
        '',
        GROUPS, '', COMMON
    ].join('\n');

    P.writing = [
        'Bạn là trợ lý chuyển đề IELTS WRITING thành JSON để dán thẳng vào web luyện thi. Bài Writing sẽ được AI chấm tự động theo prompt chấm bài tự luận của web. Mình sẽ gửi nội dung đề ở cuối tin nhắn.',
        '',
        'ĐẦU RA — một object kỹ năng:',
        '{"skill":"writing","title":"C. WRITING","maxScore":"10","instructionsHtml":"","parts":[',
        '  {"title":"Task 1","groups":[{"type":"writing","questions":[',
        '    {"prompt":"<b>Topic: …</b><br>đề bài đầy đủ (HTML)","minWords":150,"maxWords":0,"points":"10","sampleHtml":"bài mẫu / gợi ý đáp án để AI đối chiếu (tuỳ chọn)"}',
        '  ]}]},',
        '  {"title":"Task 2","groups":[{"type":"writing","questions":[ {…} ]}]}',
        ']}',
        '- Mỗi Task = một phần tử trong "parts", trong đó 1 group {"type":"writing"} chứa 1 câu.',
        '- "prompt": giữ nguyên đề bài + các gạch đầu dòng yêu cầu (dùng <ul><li>). Nếu đề có biểu đồ / bảng số liệu: chép số liệu vào <table>, hoặc ghi "[Hình: …]" (admin tải ảnh sau).',
        '- "minWords": số từ tối thiểu theo đề (Task 1 thường 150, Task 2 thường 250; đề không nói thì 120). "maxWords": 0 = không giới hạn.',
        '- "points": điểm tối đa của task (chuỗi, mặc định "10"; có thể "7/8" hoặc "6.5"). AI chấm trên thang 10 rồi tự quy đổi sang số điểm này bằng phân số chính xác.',
        '- "sampleHtml": nếu đề có bài mẫu / barem thì dán vào, không có thì "". KHÔNG tự viết bài mẫu trừ khi mình yêu cầu.',
        '- Không dùng "ppq", "options", "correct" cho Writing.',
        '', COMMON
    ].join('\n');

    var SKILLS = { listening: 1, reading: 1, writing: 1, speaking: 1 };
    var TYPES = { mcq: 1, tfng: 1, completion: 1, short: 1, matching: 1, writing: 1, speaking: 1 };

    function extract(text) {
        var s = String(text == null ? '' : text).replace(/^\uFEFF/, '').trim();
        var fence = s.match(/```(?:json|JSON)?\s*([\s\S]*?)```/);
        if (fence) s = fence[1].trim();
        var a = s.search(/[\[{]/); if (a < 0) throw new Error('Không thấy JSON trong nội dung đã dán.');
        var open = s[a], close = open === '{' ? '}' : ']', depth = 0, inStr = false, esc = false;
        for (var i = a; i < s.length; i++) {
            var c = s[i];
            if (inStr) { if (esc) esc = false; else if (c === '\\') esc = true; else if (c === '"') inStr = false; continue; }
            if (c === '"') inStr = true; else if (c === open) depth++; else if (c === close && --depth === 0) return s.slice(a, i + 1);
        }
        throw new Error('JSON bị cắt dở (thiếu dấu đóng ' + close + '). Hãy bảo AI "tiếp tục" rồi dán đủ.');
    }
    function parse(text) {
        var raw = extract(text), data;
        try { data = JSON.parse(raw); } catch (e1) {
            // chat app đôi khi đổi " thành “ ” → thử lại sau khi đổi ngược (chỉ khi lần đầu hỏng)
            try { data = JSON.parse(extract(String(text).replace(/[\u201C\u201D]/g, '"'))); } catch (e2) { throw new Error('JSON không hợp lệ: ' + e1.message); }
        }
        var list = Array.isArray(data) ? data : (data && Array.isArray(data.sections) ? data.sections : [data]);
        var warnings = [];
        var secs = list.filter(function (s) { return s && typeof s === 'object'; }).map(function (s, si) {
            if (!SKILLS[s.skill]) throw new Error('Kỹ năng thứ ' + (si + 1) + ': "skill" phải là listening / reading / writing / speaking.');
            if (!Array.isArray(s.parts) || !s.parts.length) throw new Error('Kỹ năng "' + s.skill + '" chưa có "parts".');
            s.parts.forEach(function (p, pi) {
                if (!Array.isArray(p.groups)) p.groups = [];
                p.groups.forEach(function (g, gi) {
                    if (!TYPES[g.type]) throw new Error(s.skill + ' › Part ' + (pi + 1) + ' › dạng bài ' + (gi + 1) + ': "type" không hợp lệ (' + g.type + ').');
                    if (g.type === 'completion') {
                        if (!Array.isArray(g.lines)) throw new Error(s.skill + ' › Part ' + (pi + 1) + ': dạng điền chỗ trống thiếu "lines".');
                        if (!/\{\{/.test(JSON.stringify(g.lines))) warnings.push(s.skill + ' › Part ' + (pi + 1) + ': dạng điền chỗ trống chưa có chỗ trống {{…}} nào.');
                    } else if (!Array.isArray(g.questions) || !g.questions.length) warnings.push(s.skill + ' › Part ' + (pi + 1) + ': một nhóm câu chưa có câu hỏi.');
                    if (g.type === 'mcq') (g.questions || []).forEach(function (q) { if (typeof q.correct === 'string') q.correct = q.correct.toUpperCase().replace(/[^A-Z]/g, '').split(''); if (!Array.isArray(q.correct)) q.correct = []; });
                });
            });
            return s;
        });
        if (!secs.length) throw new Error('Không có kỹ năng nào trong JSON.');
        return { sections: secs, warnings: warnings };
    }
    var api = { get: function (skill) { return P[skill] || ''; }, parse: parse, skills: ['listening', 'reading', 'writing'] };
    if (typeof module === 'object' && module.exports) module.exports = api; else root.IeltsPrompts = api;
})(typeof window !== 'undefined' ? window : this);
