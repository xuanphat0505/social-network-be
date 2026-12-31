import { MIN_PASSWORD_LENGTH } from "../config/auth.js";
import { AppError } from "./AppError.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Kiểm tra giá trị là chuỗi có nội dung, chặn cả object như { $ne: null } dùng để tấn công truy vấn
export const isNonEmptyString = (value) => typeof value === "string" && value.trim().length > 0;

// Bắt buộc là chuỗi có nội dung, ngược lại ném lỗi 400 với thông báo cho trước
export const assertString = (value, message) => {
  if (!isNonEmptyString(value)) throw new AppError(400, message);
};

// Bắt buộc là email hợp lệ
export const assertEmail = (value) => {
  if (!isNonEmptyString(value) || !EMAIL_PATTERN.test(value)) {
    throw new AppError(400, "Email is invalid");
  }
};

// Bắt buộc là mật khẩu đủ độ dài tối thiểu
export const assertPassword = (value, label = "Password") => {
  if (typeof value !== "string" || value.length < MIN_PASSWORD_LENGTH) {
    throw new AppError(400, `${label} must be at least ${MIN_PASSWORD_LENGTH} characters`);
  }
};

// Bắt buộc là boolean thật, chặn chuỗi hoặc số bị coi là truthy
export const assertBoolean = (value, message) => {
  if (typeof value !== "boolean") throw new AppError(400, message);
};

const OBJECT_ID_PATTERN = /^[a-f\d]{24}$/i;

// Bắt buộc là chuỗi id Mongo hợp lệ, chặn id sai định dạng và object dùng để tấn công truy vấn
export const assertObjectId = (value, message) => {
  if (typeof value !== "string" || !OBJECT_ID_PATTERN.test(value)) {
    throw new AppError(400, message);
  }
};
