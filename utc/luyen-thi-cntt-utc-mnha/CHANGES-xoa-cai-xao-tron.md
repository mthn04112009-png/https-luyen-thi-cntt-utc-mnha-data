# Ghi chú — Mục "Môn / bài đã cài xáo trộn" (luyen-thi-cntt-utc-mnha)

Trang `/admin/quiz-shuffle` có thêm mục đầu trang **"✓ Môn / bài đã cài xáo trộn"** để xoá thủ công khi không muốn xáo trộn nữa.

- **Môn là mục cha, bài là mục con.**
  - Cài xáo trộn theo **môn** → hiện hàng môn có nút **🗑 Xoá cài của môn**; các bài bên dưới ghi "xáo trộn theo cài đặt của môn" (không có nút riêng).
  - Cài theo **từng bài** → môn chỉ là nhóm (không có nút), mỗi bài có nút **🗑 Xoá cài của bài**.
  - Bài đã bị xoá nhưng cài đặt còn sót → nhóm "❓ Bài không còn tồn tại" có nút xoá.
- Xoá chỉ gỡ cài xáo trộn, **không xoá môn hay bài**. Có hộp xác nhận.

## File đã sửa
- `services/quizShuffleService.js`: thêm `removeEntry(kind, id)` (kind = `subject` | `lesson`), ghi lại `settings/quiz-shuffle.json` có thử lại khi xung đột SHA.
- `controllers/quizShuffle.controller.js`: `page` dựng cây `applied` + `orphanLessons`; thêm `remove` (kiểm tra quyền theo phạm vi nội dung).
- `routes/admin.js`: `POST /admin/quiz-shuffle/remove`.
- `views/admin/quiz-shuffle.pug`: mục hiển thị + nút xoá.

## Lưu ý
Chưa chạy thử trên máy thật (gói không kèm node_modules): đã kiểm tra cú pháp JS; template pug chưa biên dịch được ở đây, nên hãy mở thử `/admin/quiz-shuffle` sau khi chạy.
