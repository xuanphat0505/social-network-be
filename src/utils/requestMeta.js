import { getClientIP } from "../app/helpers/securityEventLogger.js";

// Gom thông tin cần ghi log và gửi mail cảnh báo từ request để service không phải đụng tới req
export const getRequestMeta = (req) => ({
  ipAddress: getClientIP(req),
  userAgent: req.headers["user-agent"],
  forwardedIp: (req.headers["x-forwarded-for"] || req.ip || "").toString(),
});
