import jwt from "jsonwebtoken";
import { SessionService } from "../services/auth/SessionService.js";

// Chỉ cho kết nối socket có access token hợp lệ và phiên đăng nhập còn tồn tại, id người dùng lấy từ token chứ không tin dữ liệu client gửi
export const socketAuth = (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (typeof token !== "string") return next(new Error("Unauthorized"));
  jwt.verify(token, process.env.JWT_ACCESSTOKEN_KEY, async (err, payload) => {
    if (err) return next(new Error("Unauthorized"));
    try {
      // Access token cấp trước khi có phiên không mang sid, chỉ sống tối đa một ngày nên tạm chấp nhận
      if (payload.sid && !(await SessionService.exists(payload.sid))) {
        return next(new Error("Unauthorized"));
      }
    } catch {
      return next(new Error("Unauthorized"));
    }
    socket.data.userId = String(payload._id);
    socket.data.sessionId = payload.sid ? String(payload.sid) : null;
    next();
  });
};
