import { createHash, createHmac, randomBytes } from "node:crypto";
import jwt from "jsonwebtoken";
import { ACCESS_TOKEN_TTL, OTP_CHALLENGE_TTL } from "../../config/auth.js";
import { AppError } from "../../utils/AppError.js";

const OTP_CHALLENGE_TYPE = "otp_challenge";

// Khóa riêng cho token xác minh OTP, suy ra từ khóa access token nhưng khác giá trị nên token này không bao giờ được chấp nhận như access token
const getOtpChallengeKey = () =>
  createHmac("sha256", process.env.JWT_ACCESSTOKEN_KEY).update(OTP_CHALLENGE_TYPE).digest("hex");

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

  // Tạo token ngắn hạn chứng minh người dùng đã đúng mật khẩu, bắt buộc để nhập hoặc xin lại OTP đăng nhập
  generateOtpChallenge(userId) {
    return jwt.sign({ sub: String(userId), typ: OTP_CHALLENGE_TYPE }, getOtpChallengeKey(), {
      expiresIn: OTP_CHALLENGE_TTL,
    });
  },

  // Xác minh token xác minh OTP và trả về id người dùng, sai hoặc hết hạn thì ném lỗi 401
  verifyOtpChallenge(token) {
    try {
      const payload = jwt.verify(token, getOtpChallengeKey());
      if (payload.typ !== OTP_CHALLENGE_TYPE || !payload.sub) throw new Error("wrong token type");
      return { userId: payload.sub };
    } catch {
      throw new AppError(401, "Verification session has expired, please sign in again");
    }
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
