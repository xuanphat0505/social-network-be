// Thời hạn token và OTP, cùng tùy chọn cookie của refresh token

export const ACCESS_TOKEN_TTL = "1d";
export const REFRESH_TOKEN_TTL = "365d";

export const LOGIN_OTP_TTL_MS = 5 * 60 * 1000;
export const ENABLE_2FA_OTP_TTL_MS = 10 * 60 * 1000;
export const RESET_PASSWORD_OTP_TTL_MS = 10 * 60 * 1000;

// Số lần nhập sai OTP tối đa trước khi phải xin mã mới
export const MAX_OTP_ATTEMPTS = 5;

export const MIN_PASSWORD_LENGTH = 6;

export const REFRESH_COOKIE_NAME = "refreshToken";

const ONE_YEAR_MS = 365 * 24 * 60 * 60 * 1000;

// Cần secure và sameSite none để cookie đi được giữa các origin khác nhau
export const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  maxAge: ONE_YEAR_MS,
};

// Tùy chọn khi xóa cookie lúc đăng xuất
export const CLEAR_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  maxAge: 0,
};
