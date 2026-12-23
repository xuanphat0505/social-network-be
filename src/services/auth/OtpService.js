import crypto from "crypto";
import { MAX_OTP_ATTEMPTS } from "../../config/auth.js";
import { UserRepository } from "../../repositories/UserRepository.js";
import { AppError } from "../../utils/AppError.js";
import { sendMail } from "../MailService.js";
import { getOTPTemplate } from "../TemplateEmail.js";

// So sánh hai chuỗi với thời gian không phụ thuộc vị trí khác biệt để tránh lộ thông tin qua độ trễ
export const safeEqual = (a, b) => {
  const bufferA = Buffer.from(String(a));
  const bufferB = Buffer.from(String(b));
  return bufferA.length === bufferB.length && crypto.timingSafeEqual(bufferA, bufferB);
};

// Tạo, lưu, gửi và kiểm tra mã OTP
export const OtpService = {
  // Tạo mã OTP gồm 6 chữ số bằng bộ sinh số ngẫu nhiên an toàn
  generate() {
    return crypto.randomInt(100000, 1000000).toString();
  },

  // Tạo OTP mới, lưu vào người dùng và trả về mã cùng thời điểm hết hạn
  async issue(userId, ttlMs) {
    const code = this.generate();
    const expiresAt = new Date(Date.now() + ttlMs);
    await UserRepository.saveOtp(userId, { code, expiresAt });
    return { code, expiresAt };
  },

  // Gửi mã OTP qua email, isResend chọn mẫu thư gửi lại
  send(to, subject, code, isResend = false) {
    const html = isResend ? getOTPTemplate(code, true) : getOTPTemplate(code);
    return sendMail(to, subject, html);
  },

  // Chặn khi đã nhập sai quá số lần cho phép, người dùng phải xin mã mới
  assertAttemptsLeft(user) {
    if (user.otpAttempts >= MAX_OTP_ATTEMPTS) {
      throw new AppError(429, "Too many incorrect attempts. Please request a new code.");
    }
  },

  // Ghi nhận một lần nhập sai và báo mã không hợp lệ
  async failAttempt(user, status = 400) {
    await UserRepository.incrementOtpAttempts(user._id);
    throw new AppError(status, "Invalid verification code");
  },

  // Kiểm tra OTP đăng nhập: có mã, chưa hết hạn, còn lượt thử và khớp, sai thì ném lỗi
  async assertLoginOtp(user, otp) {
    if (!user.tempOTP || !user.otpExpiresAt) {
      throw new AppError(400, "No verification code found. Please request a new one.");
    }
    if (new Date() > user.otpExpiresAt) {
      throw new AppError(400, "Verification code has expired. Please request a new one.");
    }
    this.assertAttemptsLeft(user);
    if (!safeEqual(user.tempOTP, otp)) await this.failAttempt(user);
  },
};
