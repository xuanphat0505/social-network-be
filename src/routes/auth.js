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
  registerLimiter,
  resetPasswordLimiter,
} from "../middlewares/authRateLimit.js";
import { verifyToken } from "../middlewares/verify.js";

const router = express.Router();

router.post("/register", registerLimiter, register);
router.post("/login", loginIpLimiter, loginEmailLimiter, login);
router.post("/refreshToken", refreshToken);
router.post("/logout", verifyToken, logout);
router.post("/check-otp", otpCheckLimiter, checkOTP);
router.post("/resend-otp", otpSendIpLimiter, otpSendLimiter, resendOTP);
router.post("/forgot-password", otpSendIpLimiter, otpSendLimiter, forgotPassword);
router.post("/reset-password", resetPasswordLimiter, resetPassword);

// Password & 2FA Management
router.post("/changePassword", verifyToken, changePassword);
router.post("/enable2FA", verifyToken, enable2FA);
router.post("/verify2FA", verifyToken, verify2FA);
router.post("/disable2FA", verifyToken, disable2FA);

export default router;
