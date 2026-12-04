# CHANGES — pptxPlayer phát mp3 nhúng (2026-12-04)
- `public/js/pptxPlayer.js`: `tts:{"t":"…","mp3":"audio/x.mp3"}` → phát tệp mp3 nhúng trong .pptx (`Zip.audioUrl`); thiếu/lỗi → đọc `t` bằng giọng trình duyệt. Bản y hệt ở repository-mnha.
- `views/studyfiles/form.pug`: thêm dòng hướng dẫn `mp3`.
