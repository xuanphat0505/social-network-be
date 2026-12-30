import { AppError } from "./AppError.js";

// Các khóa quyền riêng tư người dùng được tự đặt, mỗi khóa là một giá trị boolean
export const PRIVACY_KEYS = ["showOnlineStatus", "showLastSeen", "showReadReceipts"];

// Quyền riêng tư đầy đủ của người dùng; khóa nào chưa lưu thì mặc định bật để tài khoản cũ giữ nguyên hành vi
export const resolvePrivacy = (user) =>
  Object.fromEntries(PRIVACY_KEYS.map((key) => [key, user?.privacy?.[key] !== false]));

// Lấy phần thay đổi hợp lệ từ body: bỏ qua khóa lạ, ném lỗi khi giá trị không phải boolean hoặc không có khóa nào hợp lệ
export const pickPrivacyPatch = (body) => {
  const patch = {};
  for (const key of PRIVACY_KEYS) {
    if (body?.[key] === undefined) continue;
    if (typeof body[key] !== "boolean") throw new AppError(400, `${key} must be a boolean`);
    patch[key] = body[key];
  }
  if (Object.keys(patch).length === 0) throw new AppError(400, "No valid privacy setting provided");
  return patch;
};
