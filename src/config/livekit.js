import { AppError } from "../utils/AppError.js";

// Thời hạn token vào phòng, chỉ cần còn hiệu lực lúc kết nối
export const LIVEKIT_TOKEN_TTL = "10m";

// Số cuộc xin token tối đa mỗi phút cho mỗi người dùng
export const CALL_TOKEN_LIMIT_PER_MINUTE = 30;

// Đọc cấu hình LiveKit từ biến môi trường tại thời điểm dùng, thiếu thì báo dịch vụ gọi chưa sẵn sàng thay vì làm sập server lúc khởi động
export const getLiveKitConfig = () => {
  const { LIVEKIT_URL, LIVEKIT_API_KEY, LIVEKIT_API_SECRET } = process.env;
  if (!LIVEKIT_URL || !LIVEKIT_API_KEY || !LIVEKIT_API_SECRET) {
    throw new AppError(503, "Call service is not configured");
  }
  return { url: LIVEKIT_URL, apiKey: LIVEKIT_API_KEY, apiSecret: LIVEKIT_API_SECRET };
};
