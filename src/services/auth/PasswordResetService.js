import bcrypt from "bcryptjs";
import crypto from "crypto";
import { MAX_OTP_ATTEMPTS, RESET_PASSWORD_OTP_TTL_MS } from "../../config/auth.js";
import { UserRepository } from "../../repositories/UserRepository.js";
import { AppError } from "../../utils/AppError.js";
import { assertEmail, assertPassword, assertString } from "../../utils/validators.js";
import { sendMail } from "../MailService.js";
import { SecurityLogService } from "../SecurityLogService.js";
import { getOTPTemplate } from "../TemplateEmail.js";
import { OtpService, safeEqual } from "./OtpService.js";
import { SessionService } from "./SessionService.js";

const PASSWORD_SALT_ROUNDS = 10;
const INVALID_CODE_MESSAGE = "Invalid or expired verification code";

// Băm OTP gắn với id người dùng để không lưu mã thật trong DB
const hashResetOtp = (userId, code) =>
  crypto.createHash("sha256").update(`${userId}:${code}`).digest("hex");

// Quên mật khẩu và đặt lại mật khẩu bằng mã OTP gửi qua email
export const PasswordResetService = {
  // Gửi OTP tới email nếu tài khoản tồn tại; kết quả giống nhau dù có tài khoản hay không để không lộ email nào đã đăng ký
  async requestReset(email, meta) {
    assertEmail(email);
    const user = await UserRepository.findByEmail(email);
    if (!user) return;

    const code = OtpService.generate();
    const expiresAt = new Date(Date.now() + RESET_PASSWORD_OTP_TTL_MS);
    await UserRepository.saveResetOtp(user._id, { hash: hashResetOtp(user._id, code), expiresAt });

    try {
      await sendMail(user.email, "🔑 Password Reset - Verification Code", getOTPTemplate(code));
    } catch (error) {
      console.error("Failed to send password reset email:", error);
    }
    await SecurityLogService.record({
      eventType: "password_reset_requested",
      userId: user._id,
      email: user.email,
      meta,
      success: true,
    });
  },

  // Đặt mật khẩu mới khi OTP đúng, còn hạn và chưa vượt số lần thử
  async resetPassword({ email, otp, newPassword, confirmPassword }, meta) {
    assertEmail(email);
    assertString(otp, "Verification code is required");
    assertPassword(newPassword, "New password");
    if (newPassword !== confirmPassword) {
      throw new AppError(400, "The password doesn't match. Please re-enter password");
    }

    const user = await UserRepository.findByEmail(email);
    const hasValidOtp =
      user && user.resetPasswordOtpHash && user.resetPasswordOtpExpiresAt > new Date();
    if (!hasValidOtp) throw new AppError(400, INVALID_CODE_MESSAGE);
    if (user.resetPasswordOtpAttempts >= MAX_OTP_ATTEMPTS) {
      throw new AppError(429, "Too many incorrect attempts. Please request a new code.");
    }
    if (!safeEqual(user.resetPasswordOtpHash, hashResetOtp(user._id, otp))) {
      await UserRepository.incrementResetOtpAttempts(user._id);
      throw new AppError(400, INVALID_CODE_MESSAGE);
    }

    const hashedPassword = await bcrypt.hash(newPassword, PASSWORD_SALT_ROUNDS);
    await UserRepository.completePasswordReset(user._id, hashedPassword);
    await SessionService.revokeAllOf(user._id);
    await SecurityLogService.record({
      eventType: "password_reset_completed",
      userId: user._id,
      email: user.email,
      meta,
      success: true,
    });
  },
};
