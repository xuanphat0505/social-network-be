import { ALLOWED_ORIGINS } from "../config/cors.js";
import { AppError } from "../utils/AppError.js";

// Origin hợp lệ khi nằm trong danh sách cho phép hoặc cùng host với API (giao diện gọi qua proxy cùng nguồn)
const isTrustedOrigin = (origin, host) => {
  if (ALLOWED_ORIGINS.includes(origin)) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
};

// Chặn yêu cầu chéo trang tới các endpoint xác thực bằng cookie: trình duyệt luôn gửi Origin cho POST chéo trang, nên Origin lạ bị từ chối; không có Origin (công cụ, cùng nguồn) thì cho qua
export const requireTrustedOrigin = (req, res, next) => {
  const origin = req.headers.origin;
  if (!origin || isTrustedOrigin(origin, req.get("host"))) return next();
  return next(new AppError(403, "Origin not allowed"));
};
