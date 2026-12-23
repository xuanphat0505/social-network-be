// Các trường không bao giờ được trả cho client hoặc gửi qua socket
const PRIVATE_FIELDS = new Set([
  "password",
  "tempOTP",
  "otpExpiresAt",
  "otpAttempts",
  "resetPasswordOtpHash",
  "resetPasswordOtpExpiresAt",
  "resetPasswordOtpAttempts",
  "trustedDevices",
  "fcmTokens",
]);

// Trả về bản sao của người dùng đã bỏ các trường bí mật
export const omitPrivateFields = (user) =>
  Object.fromEntries(Object.entries(user).filter(([key]) => !PRIVATE_FIELDS.has(key)));
