import { AuthService } from "../../services/auth/AuthService.js";
import { SocialAuthService } from "../../services/auth/SocialAuthService.js";
import { PasswordResetService } from "../../services/auth/PasswordResetService.js";
import { TwoFactorService } from "../../services/auth/TwoFactorService.js";
import { REFRESH_COOKIE_NAME } from "../../config/auth.js";
import { clearRefreshTokenCookie, setRefreshTokenCookie } from "../../utils/refreshCookie.js";
import { getRequestMeta } from "../../utils/requestMeta.js";

// Đăng ký tài khoản
export const register = async (req, res) => {
  const { code } = await AuthService.register(req.body);
  return res.status(200).json({ success: true, message: "Register successfully", code });
};

// Trả kết quả đăng nhập: yêu cầu nhập OTP, hoặc đặt cookie refresh token rồi trả dữ liệu phiên
const respondWithLogin = (res, result) => {
  if (result.requires2FA) {
    const { message, email, expiresAt, challengeToken } = result;
    return res
      .status(200)
      .json({ success: true, message, requires2FA: true, email, expiresAt, challengeToken });
  }
  setRefreshTokenCookie(res, result.refreshToken);
  return res.status(200).json({ success: true, message: "Login successfully", data: result.data });
};

// Đăng nhập, có thể trả yêu cầu nhập OTP thay vì dữ liệu phiên
export const login = async (req, res) => {
  const result = await AuthService.login({ ...req.body, meta: getRequestMeta(req) });
  return respondWithLogin(res, result);
};

// Đăng nhập hoặc đăng ký bằng ID token của Google
export const googleLogin = async (req, res) => {
  const result = await SocialAuthService.loginWithGoogle({
    idToken: req.body?.idToken,
    deviceId: req.body?.deviceId,
    meta: getRequestMeta(req),
  });
  return respondWithLogin(res, result);
};

// Đăng xuất: thu hồi phiên và xóa cookie refresh token
export const logout = async (req, res) => {
  await AuthService.logout(req.cookies[REFRESH_COOKIE_NAME]);
  clearRefreshTokenCookie(res);
  return res.status(200).json({ success: true, message: "Logout successful" });
};

// Cấp access token mới và xoay vòng refresh token, không đặt lại cookie khi không có token mới
export const refreshToken = async (req, res) => {
  const tokens = await AuthService.refresh(req.cookies[REFRESH_COOKIE_NAME], getRequestMeta(req));
  if (tokens.refreshToken) setRefreshTokenCookie(res, tokens.refreshToken);
  return res.status(200).json({ success: true, accessToken: tokens.accessToken });
};

// Hoàn tất đăng nhập bằng mã OTP
export const checkOTP = async (req, res) => {
  const result = await AuthService.checkOtp({
    userId: req.otpChallenge.userId,
    otp: req.body.otp,
    deviceId: req.body.deviceId,
    meta: getRequestMeta(req),
  });
  setRefreshTokenCookie(res, result.refreshToken);
  return res.status(200).json({ success: true, message: "Login successfully", data: result.data });
};

// Gửi lại mã OTP
export const resendOTP = async (req, res) => {
  const { expiresAt, challengeToken } = await AuthService.resendOtp(req.otpChallenge.userId);
  return res.status(200).json({
    success: true,
    message: "New verification code sent to your email",
    expiresAt,
    challengeToken,
  });
};

// Đổi mật khẩu
export const changePassword = async (req, res) => {
  await AuthService.changePassword({
    userId: req.user._id,
    ...req.body,
    currentSessionId: req.user.sid,
    meta: getRequestMeta(req),
  });
  return res.status(200).json({ success: true, message: "Password changed successfully" });
};

// Danh sách thiết bị đang đăng nhập
export const listSessions = async (req, res) => {
  const sessions = await AuthService.listSessions(req.user._id, req.user.sid);
  return res.status(200).json({ success: true, data: sessions });
};

// Đăng xuất một thiết bị khác theo id phiên
export const revokeSession = async (req, res) => {
  await AuthService.revokeSession({
    userId: req.user._id,
    sessionId: req.params.id,
    meta: getRequestMeta(req),
  });
  return res.status(200).json({ success: true, message: "Session revoked" });
};

// Đăng xuất mọi thiết bị; keepCurrent là true thì chỉ đăng xuất các thiết bị khác và giữ cookie hiện tại
export const logoutAll = async (req, res) => {
  const keepCurrent = req.body?.keepCurrent === true;
  const count = await AuthService.logoutAll({
    userId: req.user._id,
    currentSessionId: req.user.sid,
    keepCurrent,
    meta: getRequestMeta(req),
  });
  if (!keepCurrent) clearRefreshTokenCookie(res);
  return res.status(200).json({ success: true, message: "Logged out of all devices", count });
};

// Gửi mã OTP đặt lại mật khẩu, luôn trả cùng một thông báo
export const forgotPassword = async (req, res) => {
  await PasswordResetService.requestReset(req.body.email, getRequestMeta(req));
  return res.status(200).json({
    success: true,
    message: "If an account exists for this email, a verification code has been sent.",
  });
};

// Đặt lại mật khẩu bằng mã OTP
export const resetPassword = async (req, res) => {
  await PasswordResetService.resetPassword(req.body, getRequestMeta(req));
  return res.status(200).json({ success: true, message: "Reset password successful" });
};

// Gửi OTP để bắt đầu bật 2FA
export const enable2FA = async (req, res) => {
  const { email } = await TwoFactorService.enable(req.user._id);
  return res.status(200).json({
    success: true,
    message: "OTP sent to your email. Please verify to enable 2FA.",
    otpSentTo: email,
  });
};

// Xác nhận OTP và bật 2FA
export const verify2FA = async (req, res) => {
  await TwoFactorService.verify(req.user._id, req.body.code, getRequestMeta(req));
  return res.status(200).json({ success: true, message: "2FA enabled successfully" });
};

// Tắt 2FA
export const disable2FA = async (req, res) => {
  await TwoFactorService.disable(req.user._id, req.body?.password, getRequestMeta(req));
  return res.status(200).json({ success: true, message: "2FA disabled successfully" });
};
