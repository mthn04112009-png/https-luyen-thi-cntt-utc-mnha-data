# Bài thi IELTS (luyen-thi)

Tạo bài: **Quản lý bài học → "Tạo bài IELTS"** (`/admin/ielts/new`). Bài lưu như bài trắc nghiệm (`type:"quiz"`, `quiz.kind:"ielts"`) nên danh sách, lịch sử, thông báo, phân quyền xem… dùng lại nguyên.

## Soạn đề
- Thêm **lần lượt** các kỹ năng (Listening → Reading → Writing → Speaking), mỗi kỹ năng có nhiều Part / Passage / Task.
- Trong mỗi Part thêm từng **dạng bài**: trắc nghiệm A/B/C/D (chọn nhiều đáp án được), True/False/Not Given (hoặc Yes/No/NG), điền chỗ trống (form / notes / sentences — viết `{{đáp án|đáp án khác}}`), trả lời ngắn, nối (headings / map / diagram), Writing, Speaking.
- **Số câu không giới hạn** (có nút dán hàng loạt: `1. câu hỏi / A. … / Đáp án: B`).
- Nút **"📄 Nạp đề mẫu: Đề cương 1"** nạp đề trong `PRE_IE_Đề_cương_1.docx`. File docx KHÔNG có đáp án Listening → phải tự điền trước khi lưu (đáp án Reading đã được suy ra từ bài đọc, nên kiểm tra lại).
- **Điểm nhập dạng phân số / thập phân**: `10`, `6.788`, `7/8`, `1 1/2`. Mọi phép tính dùng phân số chính xác (BigInt, `public/js/ieltsFraction.js`) → không lệch số; chỉ khi hiển thị mới đổi sang thập phân (vd `0.875 (7/8)`).
  - Điểm thô mỗi câu = "Điểm thô / câu" của dạng bài; điểm kỹ năng = điểm thô đạt / tổng điểm thô × "điểm tối đa kỹ năng"; điểm bài = Σ điểm kỹ năng quy về "thang cả bài".
  - Form hiển thị trực tiếp "1 câu đúng = … điểm".

## Audio (mã hoá, riêng từng Part Listening)
- Mỗi Part có nút **"🔒 Tải audio lên (mã hoá)"** (hoặc dán link ngoài).
- Mã hoá **AES-256-GCM theo khung ≤ 2MB** (khớp giới hạn 4.5MB của Vercel), khoá HKDF từ `ENCRYPTION_MASTER_KEY` (bắt buộc, 64 ký tự hex — cùng khoá với ảnh mã hoá). Lưu `cache/audio/<id>/<NNN>.enc` trên GitHub (repo phải public để tải được bản mã).
- Sinh viên: trình duyệt xin khoá (`POST /api/ielts-audio/keys`, cần đăng nhập + đã duyệt) → giải mã → ghép Blob → phát; **không tua**. Tối đa 40 khung (~80MB / Part).
- File: `services/quizAudioCryptoService.js`, `public/js/ieltsAudio.js`, `controllers/ielts.controller.js`.

## Làm bài & chấm
- Giao diện dùng CSS bài tự luận (`/css/essay-lesson.css`) + logo IELTS; `views/student/ielts-lesson.pug`, `public/js/ieltsTake.js`.
- **Listening / Reading**: chấm tự động.
- **Writing (phần C)**: AI chấm bằng đúng prompt của bài tự luận (`resolvePrompt(...,'essay')` → prompt của bài / môn / mặc định), điểm AI quy đổi bằng phân số về điểm tối đa của đề viết (`services/ieltsWritingAi.js`). Sinh viên chọn AI Key như bài tự luận. AI lỗi → câu đó chờ giảng viên. Giảng viên có thể sửa điểm tại trang chấm (`/admin/quiz-submissions/:id/review`, nhập `7/8` hay `6.788`).
- **Đồng hồ**: khi đang ở tab Writing mà chưa kết nối được AI thì **tạm dừng**; kết nối được AI (nút "Kiểm tra AI", tự kiểm tra khi vào Writing) hoặc chuyển sang Nghe / Đọc thì chạy tiếp.
- **Speaking (phần D)**: tạm thời **BẢO TRÌ** — sinh viên chỉ thấy thông báo, không tính điểm. Bật lại: sửa `MAINTENANCE_SKILLS` trong `services/ieltsService.js` thành `[]`.
- Không có "phân tích AI" cho bài IELTS (API trả 400).

## Kiểm thử
`NODE_PATH=<node_modules có sanitize-html, pug> node test/ielts.js` → 22 kiểm tra (phân số, dựng đề mẫu, chấm, mã hoá audio, giải mã bằng Web Crypto…).

## Prompt chuyển đề bằng AI → dán thẳng vào web
`public/js/ieltsPrompts.js`: `IeltsPrompts.get('listening'|'reading'|'writing')` trả prompt; `IeltsPrompts.parse(text)` đọc JSON AI trả về (chịu ```json, chữ thừa, dấu “ ”). Trình soạn có thẻ "Dán lệnh từ AI": chọn kỹ năng → sao chép prompt → dán kết quả → "Thêm vào đề" (hoặc "Thay kỹ năng cùng loại"). AI không có đáp án thì để rỗng (không đoán), người soạn tự điền. Speaking bảo trì nên chưa có prompt. Sửa định dạng đề thì sửa prompt cho khớp (và bản sao ở `tu-luyen/frontend/legacy/ieltsPrompts.js`).
