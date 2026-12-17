# Ghi chú: up thẳng audio IELTS và cách thêm loại file mới

Máy chủ (Vercel) giới hạn payload khoảng 4,5MB, nên file lớn nên đi thẳng từ trình duyệt lên GitHub.
Ảnh: `services/directImageService.js`. Audio: làm theo cùng cơ chế token tạm.

## Audio
1. `POST /admin/ielts/audio/begin` → mã audio; `enc-key` → khoá theo salt (khoá gốc không rời máy chủ).
2. Trình duyệt cắt khung 2MB và mã hoá.
3. `direct-init` `{ id, index, total, size }` → token tạm (1 giờ, 1 repo) và đường dẫn.
4. `PUT` lên api.github.com.
5. `direct-done` `{ ticket }`: máy chủ đọc lại, giải mã thử, sai thì xoá.

Không dùng được thì tự quay về `POST /admin/ielts/audio/frame` (qua máy chủ).

## Cần cấu hình
- `ENCRYPTION_MASTER_KEY` (64 ký tự hex).
- GitHub App (ở `/connect` hoặc `GITHUB_APP_ID` / `GITHUB_APP_PRIVATE_KEY`). Thiếu thì audio đi qua máy chủ.
- `IMAGE_DIRECT=off` (hoặc `GH_DIRECT=off`) cũng tắt luôn up thẳng audio.

## Thêm loại file mới
1. Controller: cặp `direct-init` (kiểm kích thước, tự đặt đường dẫn, cấp token, ký phiếu)
   và `direct-done` (đọc lại, kiểm tra, sai thì xoá). Mẫu: `controllers/ielts.controller.js`.
2. Route trong `routes/`, giữ đúng quyền như đường up qua máy chủ.
3. Client: mã hoá → PUT → `direct-done`, có đường dự phòng. Mẫu: `public/js/ieltsAudio.js` (`putDirect`).
