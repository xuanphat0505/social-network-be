import { AppError } from "../utils/AppError.js";

// Middleware lỗi dùng chung: AppError trả đúng mã đã ném, lỗi lạ trả 500 kèm thông báo gốc như các catch cũ
export const errorHandler = (error, req, res, next) => {
  if (res.headersSent) return next(error);

  if (error instanceof AppError) {
    return res
      .status(error.status)
      .json({ success: false, message: error.message });
  }

  console.error(error);
  return res.status(500).json({ success: false, message: error.message });
};
