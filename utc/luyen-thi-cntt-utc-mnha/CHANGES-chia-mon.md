# Ghi chú — Chia trang xáo trộn theo từng môn (luyen-thi-cntt-utc-mnha)

Trước: `/admin/quiz-shuffle` hiện hết trong một trang (ô chọn môn + danh sách đã cài + bài).
Nay chia như `/subjects`:

- `GET /admin/quiz-shuffle` — **danh sách môn dạng thẻ** (có ô tìm). Mỗi thẻ ghi trạng thái
  *Xáo trộn cả môn / Một số bài / Chưa bật* và có nút **🗑 Xoá xáo trộn môn**. Cuối trang có mục
  "Cài đặt còn sót" (môn / bài đã bị xoá nhưng cài đặt vẫn còn) cũng có nút xoá.
- `GET /admin/quiz-shuffle/:subjectId` — **trang riêng của một môn**:
  - Mục "Đang áp dụng": **🗑 Xoá xáo trộn của môn** (gỡ cả cài theo môn lẫn cài riêng từng bài) và
    **🗑 Xoá xáo trộn của bài** cho từng bài được cài riêng.
  - Form chọn phạm vi (cả môn / chỉ bài được chọn) + danh sách bài → 💾 Lưu cài đặt.
- Link cũ `/admin/quiz-shuffle?subject=<id>` tự chuyển sang trang riêng của môn.

## File đã sửa
- `controllers/quizShuffle.controller.js`: `page` (danh sách môn), `subjectPage` (mới), `save` (chuyển về trang môn),
  `remove` (thêm `kind=subject-all`, `from=list`).
- `routes/admin.js`: thêm `GET /admin/quiz-shuffle/:subjectId`.
- `views/admin/quiz-shuffle.pug` (viết lại thành danh sách môn), `views/admin/quiz-shuffle-subject.pug` (mới).

## Lưu ý
Chưa chạy thử trên máy thật (gói không kèm node_modules, không biên dịch được pug ở đây): đã kiểm tra cú pháp JS
và thụt lề pug. Hãy mở thử `/admin/quiz-shuffle` sau khi chạy.
