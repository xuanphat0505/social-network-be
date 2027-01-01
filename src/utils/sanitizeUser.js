// Các trường không bao giờ được trả cho client hoặc gửi qua socket
const PRIVATE_FIELDS = new Set([
  "password",
  "authProviders",
  "tempOTP",
  "otpExpiresAt",
  "otpAttempts",
  "otpLastFailAt",
  "otpPurpose",
  "resetPasswordOtpHash",
  "resetPasswordOtpExpiresAt",
  "resetPasswordOtpAttempts",
  "trustedDevices",
  "fcmTokens",
]);

// Các trường hồ sơ được phép cho người khác trong danh bạ xem
const PUBLIC_PROFILE_FIELDS = ["_id", "username", "email", "avatar", "location", "slogan", "status"];

// Chỉ giữ các trường công khai của một người dùng, dùng khi trả hồ sơ cho người khác để không lộ danh bạ, danh sách chặn hay cờ bảo mật
export const pickPublicProfile = (user) =>
  Object.fromEntries(PUBLIC_PROFILE_FIELDS.filter((key) => key in user).map((key) => [key, user[key]]));

// Trả về bản sao của người dùng đã bỏ các trường bí mật
export const omitPrivateFields = (user) =>
  Object.fromEntries(Object.entries(user).filter(([key]) => !PRIVATE_FIELDS.has(key)));
