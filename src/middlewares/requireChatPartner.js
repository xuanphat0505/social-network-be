import { AppError } from "../utils/AppError.js";
import { canChatWith } from "../utils/chatAccess.js";

// Chặn sớm khi người nhận không hợp lệ, không phải liên hệ hoặc có chặn nhau, trước cả bước tải tệp lên để không tốn dung lượng lưu trữ
export const requireChatPartner = async (req, res, next) => {
  try {
    const allowed = await canChatWith(String(req.user._id), req.params.receiverId);
    if (!allowed) return next(new AppError(403, "You can't send messages to this user"));
    next();
  } catch (error) {
    next(error);
  }
};
