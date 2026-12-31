import { ENABLE_2FA_OTP_TTL_MS } from "../../config/auth.js";
import { UserRepository } from "../../repositories/UserRepository.js";
import { AppError } from "../../utils/AppError.js";
import { SecurityLogService } from "../SecurityLogService.js";
import { OtpService } from "./OtpService.js";
import { assertString } from "../../utils/validators.js";
import { OTP_PURPOSES } from "./OtpService.js";
import { ReauthService } from "./ReauthService.js";

// Lấy người dùng theo id hoặc ném lỗi 404
const getUserOrFail = async (userId) => {
  const user = await UserRepository.findById(userId);
  if (!user) throw new AppError(404, "User not found");
  return user;
};

// Quản lý bật, xác nhận và tắt xác thực hai lớp
export const TwoFactorService = {
  // Gửi OTP tới email để người dùng xác nhận trước khi bật 2FA
  async enable(userId) {
    const user = await getUserOrFail(userId);
    if (user.is2FAEnabled) throw new AppError(400, "2FA is already enabled");

    const { code } = await OtpService.issue(user, ENABLE_2FA_OTP_TTL_MS, OTP_PURPOSES.enable2fa);
    await OtpService.send(user.email, "🔐 Enable 2FA - Verification Code", code);
    return { email: user.email };
  },

  // Xác nhận OTP rồi bật 2FA và ghi sự kiện bảo mật
  async verify(userId, code, meta) {
    assertString(code, "Verification code is required");
    const user = await getUserOrFail(userId);

    if (!user.tempOTP || user.otpPurpose !== OTP_PURPOSES.enable2fa || new Date() > user.otpExpiresAt) {
      throw new AppError(400, "OTP has expired. Please request a new one.");
    }
    OtpService.assertAttemptsLeft(user);
    if (!OtpService.matches(user, code)) await OtpService.failAttempt(user, 401);

    await UserRepository.enableTwoFactor(user._id);
    await SecurityLogService.record({
      eventType: "two_factor_enabled",
      userId: user._id,
      email: user.email,
      meta,
      success: true,
    });
  },

  // Tắt 2FA sau khi xác nhận lại mật khẩu, rồi ghi sự kiện bảo mật; danh sách thiết bị tin cậy bị xóa
  async disable(userId, password, meta) {
    const user = await getUserOrFail(userId);
    if (!user.is2FAEnabled) throw new AppError(400, "2FA is not enabled");
    await ReauthService.assertPassword(user, password);

    await UserRepository.disableTwoFactor(user._id);
    await SecurityLogService.record({
      eventType: "two_factor_disabled",
      userId: user._id,
      email: user.email,
      meta,
      success: true,
    });
  },
};
