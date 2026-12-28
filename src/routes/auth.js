import express from "express";

import {
  register,
  login,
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
  otpSendIpLimiter,
  otpSendLimiter,
  refreshIpLimiter,
  registerLimiter,
  resetPasswordLimiter,
} from "../middlewares/authRateLimit.js";
import { requireTrustedOrigin } from "../middlewares/trustedOrigin.js";
import { verifyLiveToken } from "../middlewares/verify.js";

const router = express.Router();

router.post("/register", registerLimiter, register);
router.post("/login", loginIpLimiter, loginEmailLimiter, login);
router.post("/refreshToken", requireTrustedOrigin, refreshIpLimiter, refreshToken);
router.post("/logout", requireTrustedOrigin, logout);

// Quản lý thiết bị đang đăng nhập
router.get("/sessions", verifyLiveToken, listSessions);
router.delete("/sessions/:id", verifyLiveToken, revokeSession);
router.post("/logout-all", verifyLiveToken, logoutAll);
router.post("/check-otp", otpCheckLimiter, checkOTP);
router.post("/resend-otp", otpSendIpLimiter, otpSendLimiter, resendOTP);
router.post("/forgot-password", otpSendIpLimiter, otpSendLimiter, forgotPassword);
router.post("/reset-password", resetPasswordLimiter, resetPassword);

// Password & 2FA Management
router.post("/changePassword", verifyLiveToken, changePassword);
router.post("/enable2FA", verifyLiveToken, enable2FA);
router.post("/verify2FA", verifyLiveToken, verify2FA);
router.post("/disable2FA", verifyLiveToken, disable2FA);

export default router;
