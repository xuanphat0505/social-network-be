import {
  CLEAR_COOKIE_OPTIONS,
  REFRESH_COOKIE_NAME,
  REFRESH_COOKIE_OPTIONS,
} from "../config/auth.js";

// Ghi refresh token vào cookie httpOnly của response
export const setRefreshTokenCookie = (res, token) => {
  res.cookie(REFRESH_COOKIE_NAME, token, REFRESH_COOKIE_OPTIONS);
};

// Xóa cookie refresh token khỏi trình duyệt
export const clearRefreshTokenCookie = (res) => {
  res.clearCookie(REFRESH_COOKIE_NAME, CLEAR_COOKIE_OPTIONS);
};
