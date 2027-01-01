import { randomInt } from "node:crypto";

const USERNAME_BASE_MAX_LENGTH = 16;
const FALLBACK_USERNAME_BASE = "user";

// Đổi tên hiển thị của nhà cung cấp thành phần gốc của username: bỏ dấu, chữ thường, chỉ giữ chữ và số
export const buildUsernameBase = (displayName) => {
  const normalized = String(displayName ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "")
    .slice(0, USERNAME_BASE_MAX_LENGTH);
  return normalized || FALLBACK_USERNAME_BASE;
};

// Ghép phần gốc với hậu tố số ngẫu nhiên, thử lại nhiều lần thì kéo dài hậu tố để giảm khả năng trùng
export const buildUsernameCandidate = (base, attempt) => {
  const digits = 4 + Math.floor(attempt / 3);
  const suffix = String(randomInt(10 ** digits)).padStart(digits, "0");
  return `${base}${suffix}`;
};
