import { createRateLimiter } from "./rateLimit.js";

const MINUTE = 60 * 1000;

// Lấy email trong thân yêu cầu dạng chữ thường để đếm theo từng email, không có thì gộp chung một khóa
const emailKey = (req) => (typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "no-email");

// Tạo bộ giới hạn theo IP cho route xác thực chưa đăng nhập
const byIp = (max, windowMinutes, message) =>
  createRateLimiter({ windowMs: windowMinutes * MINUTE, max, message, getKey: (req) => req.ip });

// Tạo bộ giới hạn theo email để chặn việc dồn dập vào một tài khoản từ nhiều IP
const byEmail = (max, windowMinutes, message) =>
  createRateLimiter({ windowMs: windowMinutes * MINUTE, max, message, getKey: emailKey });

export const loginIpLimiter = byIp(20, 15, "Too many login attempts, please try again later");
export const loginEmailLimiter = byEmail(10, 15, "Too many login attempts, please try again later");
export const refreshIpLimiter = byIp(60, 15, "Too many refresh attempts, please try again later");
export const socialLoginLimiter = byIp(20, 15, "Too many login attempts, please try again later");
export const registerLimiter = byIp(10, 60, "Too many registrations, please try again later");
// Theo người dùng trong token xác minh OTP, nên phải đặt sau requireOtpChallenge
const byChallengeUser = (max, windowMinutes, message) =>
  createRateLimiter({
    windowMs: windowMinutes * MINUTE,
    max,
    message,
    getKey: (req) => String(req.otpChallenge?.userId ?? req.ip),
  });

export const otpCheckLimiter = byChallengeUser(10, 15, "Too many verification attempts, please try again later");
export const otpResendLimiter = byChallengeUser(3, 15, "Too many code requests, please try again later");
export const otpSendLimiter = byEmail(3, 15, "Too many code requests, please try again later");
export const otpSendIpLimiter = byIp(15, 15, "Too many code requests, please try again later");
// Giới hạn theo người dùng đã đăng nhập cho các thao tác phải nhập lại mật khẩu, chống dò mật khẩu bằng một phiên bị chiếm
export const reauthLimiter = createRateLimiter({
  windowMs: 15 * MINUTE,
  max: 10,
  message: "Too many attempts, please try again later",
  getKey: (req) => String(req.user?._id ?? req.ip),
});
// Giới hạn theo người dùng đã đăng nhập cho việc xin và nhập mã bật 2FA, chống làm ngập hộp thư và ghi đè OTP đang chờ
const byUser = (max, windowMinutes, message) =>
  createRateLimiter({
    windowMs: windowMinutes * MINUTE,
    max,
    message,
    getKey: (req) => String(req.user?._id ?? req.ip),
  });
export const twoFactorSetupLimiter = byUser(3, 15, "Too many code requests, please try again later");
export const twoFactorVerifyLimiter = byUser(10, 15, "Too many verification attempts, please try again later");
export const resetPasswordLimiter = byEmail(10, 15, "Too many attempts, please try again later");
