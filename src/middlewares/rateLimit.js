import { AppError } from "../utils/AppError.js";

// Giới hạn số lần gọi trong một khoảng thời gian, mặc định đếm theo người dùng đã đăng nhập; truyền getKey để đếm theo khóa khác (IP, email) cho route chưa đăng nhập; đếm trong bộ nhớ của tiến trình
export const createRateLimiter = ({ windowMs, max, message, getKey = (req) => req.user._id }) => {
  const hits = new Map();

  // Dọn các mục đã hết hạn để Map không phình mãi
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of hits) {
      if (entry.resetAt <= now) hits.delete(key);
    }
  }, windowMs);
  timer.unref();

  return (req, res, next) => {
    const key = String(getKey(req));
    const now = Date.now();
    const entry = hits.get(key);

    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    if (entry.count >= max) {
      return next(new AppError(429, message));
    }
    entry.count += 1;
    return next();
  };
};
