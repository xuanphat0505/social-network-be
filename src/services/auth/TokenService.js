import jwt from "jsonwebtoken";
import { ACCESS_TOKEN_TTL, REFRESH_TOKEN_TTL } from "../../config/auth.js";

// Tạo và xác minh JWT cho access token và refresh token
export const TokenService = {
  // Tạo access token chứa id và vai trò của người dùng
  generateAccessToken(user) {
    return jwt.sign({ _id: user._id, role: user.role }, process.env.JWT_ACCESSTOKEN_KEY, {
      expiresIn: ACCESS_TOKEN_TTL,
    });
  },

  // Tạo refresh token chứa id và vai trò của người dùng
  generateRefreshToken(user) {
    return jwt.sign({ _id: user._id, role: user.role }, process.env.JWT_REFRESHTOKEN_KEY, {
      expiresIn: REFRESH_TOKEN_TTL,
    });
  },

  // Xác minh refresh token, trả về payload hoặc ném lỗi của jsonwebtoken
  verifyRefreshToken(token) {
    return jwt.verify(token, process.env.JWT_REFRESHTOKEN_KEY);
  },
};
