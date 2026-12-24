import jwt from "jsonwebtoken";

// Chỉ cho kết nối socket có access token hợp lệ, id người dùng lấy từ token chứ không tin dữ liệu client gửi
export const socketAuth = (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (typeof token !== "string") return next(new Error("Unauthorized"));
  jwt.verify(token, process.env.JWT_ACCESSTOKEN_KEY, (err, payload) => {
    if (err) return next(new Error("Unauthorized"));
    socket.data.userId = String(payload._id);
    next();
  });
};
