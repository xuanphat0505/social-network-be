import { createHash, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { ACCESS_TOKEN_TTL } from "../../config/auth.js";

// Tạo và xác minh access token, sinh và băm refresh token của phiên đăng nhập
export const TokenService = {
  // Tạo access token ngắn hạn chứa id, vai trò và id phiên đăng nhập
  generateAccessToken(user, sessionId) {
    return jwt.sign(
      { _id: user._id, role: user.role, sid: String(sessionId) },
      process.env.JWT_ACCESSTOKEN_KEY,
      { expiresIn: ACCESS_TOKEN_TTL },
    );
  },

  // Sinh refresh token là chuỗi ngẫu nhiên, không mang thông tin gì
  generateRefreshToken() {
    return randomBytes(32).toString("base64url");
  },

  // Băm refresh token để lưu và tra cứu, DB không bao giờ giữ token gốc
  hashRefreshToken(token) {
    return createHash("sha256").update(token).digest("hex");
  },

  // Refresh token JWT cũ có ba đoạn ngăn bởi dấu chấm, token ngẫu nhiên thì không có
  isLegacyRefreshToken(token) {
    return token.split(".").length === 3;
  },

  // Xác minh refresh token JWT của hệ thống cũ, chỉ dùng để chuyển người dùng sang phiên mới
  verifyLegacyRefreshToken(token) {
    return jwt.verify(token, process.env.JWT_REFRESHTOKEN_KEY);
  },
};
