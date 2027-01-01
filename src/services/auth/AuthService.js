import bcrypt from "bcryptjs";
import { LOGIN_OTP_TTL_MS } from "../../config/auth.js";
import { generateUniqueCode } from "../../app/helpers/generateCode.js";
import { UserRepository } from "../../repositories/UserRepository.js";
import { AppError } from "../../utils/AppError.js";
import { DuplicateKeyError } from "../../utils/DuplicateKeyError.js";
import { resolvePreference } from "../../utils/presence.js";
import { omitPrivateFields } from "../../utils/sanitizeUser.js";
import { assertEmail, assertPassword, assertString } from "../../utils/validators.js";
import { sendMail } from "../MailService.js";
import { SecurityLogService } from "../SecurityLogService.js";
import { getLoginAlertTemplate } from "../TemplateEmail.js";
import { OTP_PURPOSES, OtpService } from "./OtpService.js";
import { SessionService } from "./SessionService.js";
import { TokenService } from "./TokenService.js";

const ALERT_USER_AGENT_MAX_LENGTH = 200;

// Một thông báo chung cho sai email và sai mật khẩu, không cho dò email nào đã có tài khoản
const INVALID_CREDENTIALS_MESSAGE = "Email or password is incorrect";

const hasText = (value) => typeof value === "string" && value.trim().length > 0;

// Lấy người dùng theo id hoặc ném lỗi 404
const getUserOrFail = async (userId) => {
  const user = await UserRepository.findById(userId);
  if (!user) throw new AppError(404, "User not found");
  return user;
};

// Gửi email cảnh báo đăng nhập, không chờ kết quả và bỏ qua lỗi gửi
const sendLoginAlertEmail = (meta, toEmail) => {
  const userAgent = (meta.userAgent || "Unknown device").slice(0, ALERT_USER_AGENT_MAX_LENGTH);
  const loginTime = new Date().toLocaleString();
  const html = getLoginAlertTemplate(loginTime, meta.ipAddress, userAgent);
  sendMail(toEmail, "🔐 Login Alert - Your account was accessed", html).catch(() => {});
};

// Ghi sự kiện đăng nhập thất bại, user rỗng khi email không tồn tại
const logFailedLogin = (email, user, meta, reason) =>
  SecurityLogService.record({
    eventType: "login_failed",
    userId: user ? user._id : null,
    email: user ? user.email : email,
    meta,
    severity: "warning",
    success: false,
    metadata: { reason },
  });

// Đăng nhập cần OTP khi bật 2FA, hoặc bật xác minh thiết bị mà thiết bị chưa được tin cậy
const needsOtp = (user, deviceId) => {
  const isTrusted =
    hasText(deviceId) && Array.isArray(user.trustedDevices) && user.trustedDevices.includes(deviceId);
  return Boolean(user.is2FAEnabled) || (Boolean(user.isDeviceVerificationEnabled) && !isTrusted);
};

// Chỉ ghi nhớ thiết bị khi bật xác minh thiết bị và client gửi deviceId
const getTrustedDeviceId = (user, deviceId) =>
  user.isDeviceVerificationEnabled && hasText(deviceId) ? deviceId : null;

// Hoàn tất đăng nhập: cập nhật người dùng, tạo phiên và token rồi dựng dữ liệu trả về cho client
const completeLogin = async (user, { deviceId, clearOtp, notifications, meta }) => {
  const isFirstLogin = user.isFirstLogin;
  const updated = await UserRepository.applyLoginSuccess(
    user._id,
    {
      clearOtp,
      trustDeviceId: clearOtp ? getTrustedDeviceId(user, deviceId) : null,
      markFirstLoginDone: isFirstLogin,
    },
    { notifications },
  );

  const { session, refreshToken } = await SessionService.start(updated, { deviceId, meta });
  return {
    updated,
    isFirstLogin,
    refreshToken,
    data: {
      ...omitPrivateFields(updated),
      presencePreference: resolvePreference(updated),
      accessToken: TokenService.generateAccessToken(updated, session._id),
      isFirstLogin,
    },
  };
};

// Tạo OTP đăng nhập, gửi email (không chờ) và trả thông tin để client hiện bước nhập mã
const startOtpChallenge = async (user) => {
  const { code, expiresAt } = await OtpService.issue(user, LOGIN_OTP_TTL_MS, OTP_PURPOSES.login);
  OtpService.send(user.email, "Your Login Verification Code", code).catch((error) => {
    console.error("Failed to send OTP email:", error);
  });
  return {
    requires2FA: true,
    message: "Verification code sent to your email",
    email: user.email,
    expiresAt,
    challengeToken: TokenService.generateOtpChallenge(user._id),
  };
};

// Nghiệp vụ xác thực: đăng ký, đăng nhập, OTP, làm mới token, đổi mật khẩu
export const AuthService = {
  // Đăng ký tài khoản mới, trả về mã người dùng
  async register({ email, password, username }) {
    assertEmail(email);
    assertString(username, "Username is required");
    assertPassword(password);

    if (await UserRepository.existsByEmail(email)) {
      throw new AppError(400, "Email has been used");
    }
    const hash = await bcrypt.hash(password, await bcrypt.genSalt(10));
    const code = await generateUniqueCode();
    try {
      const user = await UserRepository.create({ email, username, password: hash, code });
      return { code: user.code };
    } catch (error) {
      if (error instanceof DuplicateKeyError && error.field === "email") {
        throw new AppError(400, "Email has been used");
      }
      if (error instanceof DuplicateKeyError && error.field === "username") {
        throw new AppError(400, "Username has been used");
      }
      throw error;
    }
  },

  // Đăng nhập: kiểm tra mật khẩu, yêu cầu hoặc kiểm tra OTP nếu cần, rồi tạo phiên
  async login({ email, password, otp, deviceId, meta }) {
    assertString(email, "Email and password are required");
    assertString(password, "Email and password are required");

    const user = await UserRepository.findByEmail(email, { notifications: true });
    if (!user) {
      await logFailedLogin(email, null, meta, "User not found");
      throw new AppError(400, INVALID_CREDENTIALS_MESSAGE);
    }
    // Tài khoản chỉ có mạng xã hội chưa có mật khẩu, trả cùng lỗi chung để không lộ loại tài khoản
    if (!user.password || !(await bcrypt.compare(password, user.password))) {
      await logFailedLogin(email, user, meta, user.password ? "Invalid password" : "Account has no password");
      throw new AppError(400, INVALID_CREDENTIALS_MESSAGE);
    }

    const requiresOtp = needsOtp(user, deviceId);
    if (requiresOtp) {
      if (!otp) return startOtpChallenge(user);
      await OtpService.assertLoginOtp(user, otp);
    }

    const session = await completeLogin(user, { deviceId, clearOtp: requiresOtp, notifications: true, meta });
    if (session.updated.isLoginAlertEnabled) sendLoginAlertEmail(meta, session.updated.email);
    await SecurityLogService.record({
      eventType: "login_success",
      userId: user._id,
      email: user.email,
      meta,
      severity: "info",
      success: true,
      metadata: { firstLogin: session.isFirstLogin },
    });
    return { requires2FA: false, refreshToken: session.refreshToken, data: session.data };
  },

  // Đăng nhập cho người dùng mà nhà cung cấp bên ngoài đã xác thực danh tính: vẫn yêu cầu OTP khi bật 2FA hoặc xác minh thiết bị, còn lại tạo phiên ngay
  async loginVerifiedUser({ user, deviceId, meta, provider }) {
    if (needsOtp(user, deviceId)) return startOtpChallenge(user);

    const session = await completeLogin(user, { deviceId, clearOtp: false, notifications: true, meta });
    if (session.updated.isLoginAlertEnabled) sendLoginAlertEmail(meta, session.updated.email);
    await SecurityLogService.record({
      eventType: "login_success",
      userId: user._id,
      email: user.email,
      meta,
      severity: "info",
      success: true,
      metadata: { firstLogin: session.isFirstLogin, provider },
    });
    return { requires2FA: false, refreshToken: session.refreshToken, data: session.data };
  },

  // Hoàn tất đăng nhập bằng mã OTP đã nhận qua email; userId lấy từ token xác minh OTP đã qua bước mật khẩu
  async checkOtp({ userId, otp, deviceId, meta }) {
    assertString(otp, "Verification code is required");

    const user = await UserRepository.findById(userId);
    if (!user) throw new AppError(404, "User not found");
    if (!needsOtp(user, deviceId)) throw new AppError(400, "Verification code is not required for this account");
    await OtpService.assertLoginOtp(user, otp);

    const session = await completeLogin(user, { deviceId, clearOtp: true, notifications: false, meta });
    if (session.updated.isLoginAlertEnabled) sendLoginAlertEmail(meta, session.updated.email);
    return { refreshToken: session.refreshToken, data: session.data };
  },

  // Gửi lại OTP đăng nhập, chỉ dùng được khi tài khoản bật 2FA hoặc xác minh thiết bị; trả thêm token xác minh mới để làm mới thời hạn
  async resendOtp(userId) {
    const user = await UserRepository.findById(userId);
    if (!user) throw new AppError(404, "User not found");
    if (!user.is2FAEnabled && !user.isDeviceVerificationEnabled) {
      throw new AppError(400, "Two-Factor Authentication is not enabled for this account");
    }

    const { code, expiresAt } = await OtpService.issue(user, LOGIN_OTP_TTL_MS, OTP_PURPOSES.login);
    await OtpService.send(user.email, "Your New Login Verification Code", code, true);
    return { expiresAt, challengeToken: TokenService.generateOtpChallenge(user._id) };
  },

  // Cấp access token mới từ refresh token trong cookie, refreshToken trả về là null khi cookie hiện tại vẫn dùng tiếp được
  async refresh(refreshToken, meta) {
    const result = await SessionService.refresh(refreshToken, meta);
    return {
      accessToken: TokenService.generateAccessToken(result.user, result.sessionId),
      refreshToken: result.refreshToken,
    };
  },

  // Đăng xuất: thu hồi phiên ứng với refresh token trong cookie, không cần access token còn hạn
  async logout(refreshToken) {
    await SessionService.revoke(refreshToken);
  },

  // Danh sách thiết bị đang đăng nhập của người dùng
  listSessions(userId, currentSessionId) {
    return SessionService.list(userId, currentSessionId);
  },

  // Đăng xuất một thiết bị và ghi sự kiện bảo mật
  async revokeSession({ userId, sessionId, meta }) {
    await SessionService.revokeOne(userId, sessionId);
    await SecurityLogService.record({
      eventType: "session_revoked",
      userId,
      meta,
      success: true,
      metadata: { sessionId },
    });
  },

  // Đăng xuất mọi thiết bị, giữ lại phiên hiện tại khi keepCurrent; trả về số phiên đã thu hồi
  async logoutAll({ userId, currentSessionId, keepCurrent, meta }) {
    const count = await SessionService.revokeAllOf(userId, {
      exceptSessionId: keepCurrent ? currentSessionId : undefined,
    });
    await SecurityLogService.record({
      eventType: "session_revoked",
      userId,
      meta,
      success: true,
      metadata: { count, keepCurrent },
    });
    return count;
  },

  // Đổi mật khẩu sau khi kiểm tra mật khẩu cũ và ghi sự kiện bảo mật
  async changePassword({ userId, oldPassword, newPassword, currentSessionId, meta }) {
    assertString(oldPassword, "Old password and new password are required");
    assertString(newPassword, "Old password and new password are required");
    assertPassword(newPassword, "New password");
    const user = await getUserOrFail(userId);
    // Tài khoản mạng xã hội chưa có mật khẩu phải đặt lần đầu bằng quên mật khẩu để có bằng chứng quyền sở hữu email
    if (!user.password) {
      throw new AppError(400, "This account has no password. Use Forgot password to set one");
    }
    if (!(await bcrypt.compare(oldPassword, user.password))) {
      throw new AppError(401, "Current password is incorrect");
    }

    const hashed = await bcrypt.hash(newPassword, await bcrypt.genSalt(10));
    await UserRepository.updatePassword(user._id, hashed);
    await SessionService.revokeAllOf(user._id, { exceptSessionId: currentSessionId });
    await SecurityLogService.record({
      eventType: "password_changed",
      userId: user._id,
      email: user.email,
      meta,
      success: true,
    });
  },
};
