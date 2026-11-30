# Ghi chú sửa lỗi — Cài đặt xáo trộn (luyen-thi-cntt-utc-mnha)

## Lỗi đã sửa
- `views/student/quiz-lesson.pug`: object `payload` gửi xuống trình duyệt **thiếu cờ `shuffle`**
  (server có tính `quizView.shuffle` nhưng không được đưa vào `<script id="quizData">`),
  nên `CFG.shuffle` luôn `undefined` và bài trắc nghiệm **không bao giờ xáo trộn** dù đã bật ở `/admin/quiz-shuffle`.
  Đã thêm `shuffle: qz.shuffle === true`.

## Đã kiểm tra, không có lỗi
- `/admin/quiz-shuffle` (chọn môn → bật cả môn hoặc chọn từng bài), lưu `settings/quiz-shuffle.json` bằng khoá SHA, nút "Cài xáo trộn" ở `/admin/lessons`.
- `public/js/quizTake.js`: xáo câu theo từng phần, đảo đáp án A,B,C,D (phần 1) và các ý a,b,c,d (phần 2); câu chùm giữ liền khối;
  ID gốc giữ nguyên nên chấm điểm đúng; thứ tự lưu trong nháp (tải lại không đổi); "Làm lại" xáo mới.
