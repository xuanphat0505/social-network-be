import { TokenService } from "../services/auth/TokenService.js";
import { AppError } from "../utils/AppError.js";

// Bắt buộc yêu cầu mang challengeToken do bước đăng nhập đúng mật khẩu cấp, gắn id người dùng vào req.otpChallenge để các bước sau dùng
export const requireOtpChallenge = (req, res, next) => {
  const token = req.body?.challengeToken;
  if (typeof token !== "string" || token.length === 0) {
    throw new AppError(401, "Verification session is missing, please sign in again");
  }
  req.otpChallenge = TokenService.verifyOtpChallenge(token);
  next();
};
