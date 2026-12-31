// Thời hạn token, phiên và OTP, cùng tùy chọn cookie của refresh token
export const ACCESS_TOKEN_TTL = "15m";

// Thời hạn của phiên xác minh OTP sau khi đã đúng mật khẩu, đủ cho vài lần gửi lại mã
export const OTP_CHALLENGE_TTL = "10m";

const DAY_MS = 24 * 60 * 60 * 1000;

// Phiên đăng nhập sống 30 ngày kể từ lần dùng cuối
export const SESSION_TTL_MS = 30 * DAY_MS;

// Sau khi xoay vòng, token cũ vẫn được chấp nhận trong khoảng này để hai tab refresh cùng lúc không bị đăng xuất oan
export const REFRESH_GRACE_MS = 10 * 1000;

// Hạn chót cho phép đổi refresh token JWT cũ sang phiên mới, sau mốc này token cũ bị từ chối; có thể đặt lại bằng biến môi trường LEGACY_REFRESH_UNTIL (ISO 8601)
export const LEGACY_REFRESH_UNTIL = new Date(process.env.LEGACY_REFRESH_UNTIL ?? "2027-01-27T00:00:00Z");

// Số phiên tối đa mỗi tài khoản, vượt thì phiên dùng lâu nhất bị đẩy ra
export const MAX_SESSIONS_PER_USER = 10;

export const LOGIN_OTP_TTL_MS = 5 * 60 * 1000;
export const ENABLE_2FA_OTP_TTL_MS = 10 * 60 * 1000;
export const RESET_PASSWORD_OTP_TTL_MS = 10 * 60 * 1000;

// Số lần nhập sai OTP tối đa trước khi phải xin mã mới
export const MAX_OTP_ATTEMPTS = 5;

// Khoảng thời gian tính số lần nhập sai và khóa xin hoặc nhập mã khi đã sai quá giới hạn; lần sai cuối cũ hơn mốc này thì đếm lại từ đầu
export const OTP_LOCK_WINDOW_MS = 15 * 60 * 1000;

export const MIN_PASSWORD_LENGTH = 6;

export const REFRESH_COOKIE_NAME = "refreshToken";

// Cần secure và sameSite none để cookie đi được giữa các origin khác nhau
export const REFRESH_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  maxAge: SESSION_TTL_MS,
};

// Tùy chọn khi xóa cookie lúc đăng xuất
export const CLEAR_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: "none",
  maxAge: 0,
};
