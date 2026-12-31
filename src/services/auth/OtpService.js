import crypto from "crypto";
import { MAX_OTP_ATTEMPTS, OTP_LOCK_WINDOW_MS } from "../../config/auth.js";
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

// Mục đích của OTP, mỗi mã chỉ dùng được cho đúng mục đích đã được phát ra
export const OTP_PURPOSES = { login: "login", enable2fa: "enable2fa" };

// Lần nhập sai gần nhất còn nằm trong cửa sổ tính lỗi hay không
const isFailureRecent = (user) =>
  Boolean(user.otpLastFailAt) && Date.now() - new Date(user.otpLastFailAt).getTime() < OTP_LOCK_WINDOW_MS;

// Tạo, lưu, gửi và kiểm tra mã OTP
export const OtpService = {
  // Tạo mã OTP gồm 6 chữ số bằng bộ sinh số ngẫu nhiên an toàn
  generate() {
    return crypto.randomInt(100000, 1000000).toString();
  },

  // Băm mã OTP để DB không giữ mã gốc
  hash(code) {
    return crypto.createHash("sha256").update(String(code)).digest("hex");
  },

  // Mã người dùng nhập có khớp với mã đã lưu (dạng băm) hay không
  matches(user, otp) {
    return safeEqual(user.tempOTP, this.hash(otp));
  },

  // Tạo OTP mới cho một mục đích, lưu bản băm vào người dùng và trả về mã gốc để gửi email cùng thời điểm hết hạn; đang bị khóa vì nhập sai nhiều lần thì không phát mã mới, để xin mã không đặt lại được số lần đoán
  async issue(user, ttlMs, purpose) {
    this.assertAttemptsLeft(user);
    const code = this.generate();
    const expiresAt = new Date(Date.now() + ttlMs);
    await UserRepository.saveOtp(user._id, { code: this.hash(code), expiresAt, purpose });
    return { code, expiresAt };
  },

  // Gửi mã OTP qua email, isResend chọn mẫu thư gửi lại
  send(to, subject, code, isResend = false) {
    const html = isResend ? getOTPTemplate(code, true) : getOTPTemplate(code);
    return sendMail(to, subject, html);
  },

  // Chặn khi đã nhập sai quá số lần cho phép trong cửa sổ thời gian; số lần sai cộng dồn qua các lần xin mã mới, chỉ hết khi đăng nhập thành công hoặc sau khi cửa sổ trôi qua
  assertAttemptsLeft(user) {
    if (user.otpAttempts >= MAX_OTP_ATTEMPTS && isFailureRecent(user)) {
      throw new AppError(429, "Too many incorrect attempts. Please try again later.");
    }
  },

  // Ghi nhận một lần nhập sai và báo mã không hợp lệ
  async failAttempt(user, status = 400) {
    await UserRepository.recordOtpFailure(user._id, { restart: !isFailureRecent(user) });
    throw new AppError(status, "Invalid verification code");
  },

  // Kiểm tra OTP đăng nhập: có mã được phát cho đăng nhập, chưa hết hạn, còn lượt thử và khớp, sai thì ném lỗi
  async assertLoginOtp(user, otp) {
    if (!user.tempOTP || !user.otpExpiresAt || user.otpPurpose !== OTP_PURPOSES.login) {
      throw new AppError(400, "No verification code found. Please request a new one.");
    }
    if (new Date() > user.otpExpiresAt) {
      throw new AppError(400, "Verification code has expired. Please request a new one.");
    }
    this.assertAttemptsLeft(user);
    if (!this.matches(user, otp)) await this.failAttempt(user);
  },
};
