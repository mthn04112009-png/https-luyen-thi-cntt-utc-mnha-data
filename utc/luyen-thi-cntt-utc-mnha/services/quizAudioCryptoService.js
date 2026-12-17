// ============================================================
// quizAudioCryptoService — AUDIO BÀI NGHE IELTS MÃ HOÁ (AES-256-GCM, theo từng KHUNG)
// ------------------------------------------------------------
// Giống ảnh mã hoá (quizImageCryptoService): trình duyệt của admin TỰ MÃ HOÁ rồi mới lưu lên GitHub, nên ai mở link raw
// cũng chỉ thấy dữ liệu mã hoá. Khi sinh viên làm bài, trình duyệt tải các khung, xin khoá (đã đăng nhập + được duyệt),
// giải mã bằng Web Crypto rồi ghép thành Blob để phát (public/js/ieltsAudio.js).
//
// Khác ảnh: file audio lớn (vài MB → vài chục MB) mà Vercel cắt request > 4.5MB, nên audio được CẮT THÀNH KHUNG ≤ 2MB,
// mỗi khung mã hoá độc lập, up thành 1 file riêng:  cache/audio/<id>/<000>.enc, <001>.enc …
//
// Định dạng 1 khung (nhị phân):  "QAU1"(4) | index(4,BE) | total(4,BE) | salt(16) | iv(12) | authTag(16) | ciphertext
//   AAD = "QAU1" | index | total  → đảo thứ tự / bỏ bớt / ghép khung của audio khác đều bị GCM phát hiện.
//   khoá = HKDF-SHA256(ENCRYPTION_MASTER_KEY, salt, "luyen-thi-cntt:quiz-audio:v1") — INFO riêng, khác ảnh / slide / tài liệu:
//   khoá cấp cho người nghe KHÔNG mở được ảnh hay slide. Khoá gốc không rời máy chủ.
// Khung đầu tiên (index 0) được giải mã thử khi nhận để chắc đó đúng là file audio (kiểm magic byte).
// ============================================================
'use strict';
const crypto = require('crypto');

const MAGIC = Buffer.from('QAU1', 'ascii');
const SALT_LEN = 16, IV_LEN = 12, TAG_LEN = 16;
const HEAD = MAGIC.length + 8 + SALT_LEN + IV_LEN + TAG_LEN;     // 56 byte
const INFO = 'luyen-thi-cntt:quiz-audio:v1';

const FRAME_PLAIN_BYTES = 2 * 1024 * 1024;                       // mỗi khung ≤ 2MB dữ liệu gốc
const MAX_FRAMES = 40;                                           // → audio tối đa ~80MB
const MAX_AUDIO_BYTES = FRAME_PLAIN_BYTES * MAX_FRAMES;

function masterKey() {
    const hex = process.env.ENCRYPTION_MASTER_KEY;
    if (!hex || !/^[0-9a-fA-F]{64}$/.test(hex)) return null;
    return Buffer.from(hex, 'hex');
}
const isConfigured = () => !!masterKey();

function httpError(status, message) { const e = new Error(message); e.status = status; return e; }

function needKey() {
    const k = masterKey();
    if (!k) throw httpError(503, 'Máy chủ chưa cấu hình ENCRYPTION_MASTER_KEY (64 ký tự hex) nên chưa mã hoá / giải mã được audio.');
    return k;
}

function keyFor(master, salt) {
    return Buffer.from(crypto.hkdfSync('sha256', master, salt, INFO, 32));
}

function aad(index, total) {
    const b = Buffer.alloc(MAGIC.length + 8);
    MAGIC.copy(b, 0);
    b.writeUInt32BE(index, MAGIC.length);
    b.writeUInt32BE(total, MAGIC.length + 4);
    return b;
}

/** salt (base64url, 16 byte) → khoá (base64url, 32 byte) để TRÌNH DUYỆT tự mã hoá / giải mã bằng Web Crypto. */
function deriveKey(saltB64u) {
    const master = needKey();
    const salt = Buffer.from(String(saltB64u || ''), 'base64url');
    if (salt.length !== SALT_LEN) throw httpError(400, 'Salt không hợp lệ.');
    return keyFor(master, salt).toString('base64url');
}
const deriveKeys = (salts) => salts.map(deriveKey);

/** Mã hoá 1 khung (dùng cho test / công cụ; trình duyệt tự mã hoá, không gọi hàm này). */
function encryptFrame(plain, index, total) {
    const master = needKey();
    if (!Buffer.isBuffer(plain) || !plain.length) throw httpError(400, 'Khung audio rỗng.');
    if (!Number.isInteger(index) || !Number.isInteger(total) || total < 1 || index < 0 || index >= total) throw httpError(400, 'index/total không hợp lệ.');
    const salt = crypto.randomBytes(SALT_LEN), iv = crypto.randomBytes(IV_LEN);
    const c = crypto.createCipheriv('aes-256-gcm', keyFor(master, salt), iv);
    c.setAAD(aad(index, total));
    const ct = Buffer.concat([c.update(plain), c.final()]);
    const head = Buffer.alloc(8);
    head.writeUInt32BE(index, 0); head.writeUInt32BE(total, 4);
    return Buffer.concat([MAGIC, head, salt, iv, c.getAuthTag(), ct]);
}

/** Đọc header 1 khung (không giải mã) → { index, total } hoặc ném lỗi. */
function readHeader(blob) {
    if (!Buffer.isBuffer(blob) || blob.length <= HEAD || !blob.subarray(0, MAGIC.length).equals(MAGIC)) {
        throw httpError(400, 'Khung audio mã hoá không đúng định dạng.');
    }
    const index = blob.readUInt32BE(MAGIC.length), total = blob.readUInt32BE(MAGIC.length + 4);
    if (total < 1 || total > MAX_FRAMES || index >= total) throw httpError(400, 'Khung audio có index/total không hợp lệ.');
    return { index, total };
}

/** Giải mã 1 khung → { index, total, plain }. Sai khoá / bị sửa / sai thứ tự → lỗi 400. */
function decryptFrame(blob) {
    const master = needKey();
    const { index, total } = readHeader(blob);
    let o = MAGIC.length + 8;
    const salt = blob.subarray(o, o += SALT_LEN);
    const iv = blob.subarray(o, o += IV_LEN);
    const tag = blob.subarray(o, o += TAG_LEN);
    try {
        const d = crypto.createDecipheriv('aes-256-gcm', keyFor(master, salt), iv);
        d.setAAD(aad(index, total));
        d.setAuthTag(tag);
        return { index, total, plain: Buffer.concat([d.update(blob.subarray(o)), d.final()]) };
    } catch (_) {
        throw httpError(400, 'Khung audio không giải mã được (sai khoá hoặc dữ liệu bị sửa).');
    }
}

/** Nhận dạng định dạng audio bằng magic byte → mime | null. */
function sniffAudio(b) {
    if (!Buffer.isBuffer(b) || b.length < 12) return null;
    const s4 = b.subarray(0, 4).toString('latin1');
    if (b.subarray(0, 3).toString('latin1') === 'ID3') return 'audio/mpeg';
    if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return (b[1] & 0x06) === 0 ? 'audio/aac' : 'audio/mpeg';   // MPEG frame sync (mp3 / ADTS)
    if (s4 === 'RIFF' && b.subarray(8, 12).toString('latin1') === 'WAVE') return 'audio/wav';
    if (s4 === 'OggS') return 'audio/ogg';
    if (b.subarray(4, 8).toString('latin1') === 'ftyp') return 'audio/mp4';
    if (s4 === 'fLaC') return 'audio/flac';
    return null;
}

module.exports = {
    MAGIC, HEAD, INFO, FRAME_PLAIN_BYTES, MAX_FRAMES, MAX_AUDIO_BYTES,
    isConfigured, deriveKey, deriveKeys, encryptFrame, decryptFrame, readHeader, sniffAudio,
};
