// Các origin của giao diện được phép gọi API, mặc định là các cổng chạy cục bộ; khi triển khai khai báo CLIENT_ORIGINS, cách nhau bằng dấu phẩy
const DEV_ORIGINS = ["http://localhost:5173", "http://localhost:5174", "http://127.0.0.1:5173", "http://127.0.0.1:5174"];

const configured = (process.env.CLIENT_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const ALLOWED_ORIGINS = configured.length > 0 ? configured : DEV_ORIGINS;

// Kiểm tra origin của yêu cầu: không có origin (công cụ, cùng nguồn) thì cho qua, ngược lại phải nằm trong danh sách cho phép
export const corsOrigin = (origin, callback) => {
  callback(null, !origin || ALLOWED_ORIGINS.includes(origin));
};
