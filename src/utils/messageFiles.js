// Thời lượng tối đa của một tin thoại, tính bằng giây
export const MAX_AUDIO_DURATION_SEC = 300;

// Số cột tối đa của sóng âm một tin thoại
export const MAX_WAVEFORM_POINTS = 64;

// Phân loại tệp đính kèm theo mimetype thành image, audio hoặc file
export const getFileKind = (mimetype) => {
  if (mimetype.startsWith("image/")) return "image";
  if (mimetype.startsWith("audio/")) return "audio";
  return "file";
};

// Xác định loại tin nhắn từ các tệp đã xử lý: toàn ảnh là image, toàn âm thanh là audio, còn lại là file, không có tệp là text
export const getMessageType = (files) => {
  if (files.length === 0) return "text";
  if (files.every((file) => file.type === "image")) return "image";
  if (files.every((file) => file.type === "audio")) return "audio";
  return "file";
};

// Đọc thời lượng tin thoại do client gửi: không gửi thì trả undefined, hợp lệ thì trả số giây đã làm tròn một chữ số lẻ, sai kiểu hoặc ngoài khoảng cho phép thì trả null
export const parseAudioDuration = (raw) => {
  if (raw === undefined || raw === null || raw === "") return undefined;
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0 || value > MAX_AUDIO_DURATION_SEC) return null;
  return Math.round(value * 10) / 10;
};

// Đọc sóng âm do client gửi dạng chuỗi JSON: không gửi thì trả undefined, hợp lệ thì trả mảng số nguyên 0 đến 100, sai định dạng hoặc quá dài thì trả null
export const parseWaveform = (raw) => {
  if (raw === undefined || raw === null || raw === "") return undefined;
  let value;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!Array.isArray(value) || value.length === 0 || value.length > MAX_WAVEFORM_POINTS) return null;
  if (!value.every((point) => typeof point === "number" && Number.isFinite(point) && point >= 0 && point <= 100)) return null;
  return value.map((point) => Math.round(point));
};
