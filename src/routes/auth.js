import express from "express";

import {
  register,
  login,
  googleLogin,
  refreshToken,
  logout,
  checkOTP,
  resendOTP,
  forgotPassword,
  resetPassword,
  changePassword,
  listSessions,
  logoutAll,
  revokeSession,
  enable2FA,
  verify2FA,
  disable2FA,
} from "../app/controllers/AuthController.js";
import {
  loginEmailLimiter,
  loginIpLimiter,
  otpCheckLimiter,
  otpResendLimiter,
  otpSendIpLimiter,
  otpSendLimiter,
  reauthLimiter,
  refreshIpLimiter,
  registerLimiter,
  socialLoginLimiter,
  resetPasswordLimiter,
  twoFactorSetupLimiter,
  twoFactorVerifyLimiter,
} from "../middlewares/authRateLimit.js";
import { requireOtpChallenge } from "../middlewares/otpChallenge.js";
import { requireTrustedOrigin } from "../middlewares/trustedOrigin.js";
import { verifyLiveToken } from "../middlewares/verify.js";

const router = express.Router();

router.post("/register", registerLimiter, register);
router.post("/login", loginIpLimiter, loginEmailLimiter, login);
router.post("/social/google", socialLoginLimiter, googleLogin);
router.post("/refreshToken", requireTrustedOrigin, refreshIpLimiter, refreshToken);
router.post("/logout", requireTrustedOrigin, logout);

// Quản lý thiết bị đang đăng nhập
router.get("/sessions", verifyLiveToken, listSessions);
router.delete("/sessions/:id", verifyLiveToken, revokeSession);
router.post("/logout-all", verifyLiveToken, logoutAll);
router.post("/check-otp", requireOtpChallenge, otpCheckLimiter, checkOTP);
router.post("/resend-otp", otpSendIpLimiter, requireOtpChallenge, otpResendLimiter, resendOTP);
router.post("/forgot-password", otpSendIpLimiter, otpSendLimiter, forgotPassword);
router.post("/reset-password", resetPasswordLimiter, resetPassword);

// Password & 2FA Management
router.post("/changePassword", verifyLiveToken, reauthLimiter, changePassword);
router.post("/enable2FA", verifyLiveToken, twoFactorSetupLimiter, enable2FA);
router.post("/verify2FA", verifyLiveToken, twoFactorVerifyLimiter, verify2FA);
router.post("/disable2FA", verifyLiveToken, reauthLimiter, disable2FA);

export default router;
