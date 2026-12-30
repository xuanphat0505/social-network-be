import { UserService } from "../../services/UserService.js";
import { AppError } from "../../utils/AppError.js";

// Lấy hồ sơ của người dùng đang đăng nhập
export const getMe = async (req, res) => {
  const data = await UserService.getMe(req.user._id);
  return res.status(200).json({ success: true, data });
};

// Cập nhật tên, vị trí và giới thiệu
export const updateInfo = async (req, res) => {
  const { username, location, slogan } = req.body;
  const data = await UserService.updateInfo(req.user._id, { username, location, slogan });
  return res.status(200).json({ success: true, message: "Update info success", data });
};

// Đổi trạng thái hiện diện
export const changeStatus = async (req, res) => {
  const data = await UserService.changeStatus(req.user._id, req.query.status);
  return res.status(200).json({ success: true, data });
};

// Cập nhật quyền riêng tư của chính mình
export const updatePrivacy = async (req, res) => {
  const data = await UserService.updatePrivacy(req.user._id, req.body);
  return res.status(200).json({ success: true, message: "Privacy updated successfully", data });
};

// Đổi ảnh đại diện từ tệp tải lên hoặc đường dẫn có sẵn
export const updateAvatar = async (req, res) => {
  const avatarUrl = req.file ? req.file.path : req.body.avatar;
  const data = await UserService.updateAvatar(req.user._id, avatarUrl);
  return res.status(200).json({ success: true, message: "Avatar updated successfully", data });
};

// Lấy danh sách bạn bè đang available
export const getAvailableFriends = async (req, res) => {
  const data = await UserService.getAvailableFriends(req.user._id);
  return res.status(200).json({ success: true, message: "Get available friends success", data });
};

// Lấy thông tin người nhận kèm tệp và tin nhắn đã ghim
export const getReceiverFriend = async (req, res) => {
  const data = await UserService.getReceiverFriend(req.user._id, req.params.receiverId);
  return res.status(200).json({ success: true, message: "Get success", data });
};

// Đặt lại mã kết bạn của chính mình
export const regenerateCode = async (req, res) => {
  const data = await UserService.regenerateCode(req.user._id);
  return res.status(200).json({ success: true, message: "Code regenerated successfully", data });
};

// Chặn hoặc bỏ chặn người dùng; lỗi bất ngờ giữ nguyên dạng phản hồi riêng của endpoint này
export const blockUser = async (req, res, next) => {
  try {
    const { blocked } = await UserService.toggleBlock(req.user._id, req.params.receiverId);
    return res.status(200).json({
      success: true,
      blocked,
      message: blocked ? "User blocked successfully" : "User unblocked successfully",
    });
  } catch (error) {
    if (error instanceof AppError) return next(error);
    return res.status(500).json({ success: false, message: "Server error", error: error.message });
  }
};

// Bật hoặc tắt 2FA
export const toggle2FA = async (req, res) => {
  const { enable } = req.body;
  const data = await UserService.setTwoFactor(req.user._id, enable);
  return res.status(200).json({
    success: true,
    message: `Two-Factor Authentication ${enable ? "enabled" : "disabled"} successfully`,
    data,
  });
};

// Bật hoặc tắt xác minh thiết bị
export const toggleDeviceVerification = async (req, res) => {
  const { enable } = req.body;
  const data = await UserService.setDeviceVerification(req.user._id, enable);
  return res.status(200).json({
    success: true,
    message: `Device Verification ${enable ? "enabled" : "disabled"} successfully`,
    data,
  });
};

// Bật hoặc tắt cảnh báo đăng nhập
export const toggleLoginAlert = async (req, res) => {
  const { enable } = req.body;
  const data = await UserService.setLoginAlert(req.user._id, enable);
  return res.status(200).json({
    success: true,
    message: `Login Alerts ${enable ? "enabled" : "disabled"} successfully`,
    data,
  });
};

// Tìm người dùng khác theo từ khóa
export const searchUsers = async (req, res) => {
  const data = await UserService.searchUsers(req.user._id, req.query.keyword);
  return res.status(200).json({ success: true, data });
};

// Lưu token FCM của thiết bị
export const updateFCMToken = async (req, res) => {
  await UserService.addFcmToken(req.user._id, req.body.fcmToken);
  return res.status(200).json({ success: true, message: "FCM Token updated successfully" });
};
