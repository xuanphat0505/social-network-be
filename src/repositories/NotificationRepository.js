import NotificationModel from "../app/models/NotificationModel.js";

// Truy cập dữ liệu thông báo, mọi chi tiết Mongoose của collection này nằm ở đây
export const NotificationRepository = {
  // Kiểm tra người gửi đã có lời mời kết bạn gửi tới người nhận hay chưa
  async existsFriendRequest(senderId, receiverId) {
    const request = await NotificationModel.findOne({
      sender: senderId,
      receiver: receiverId,
      type: "friend_request",
    });
    return Boolean(request);
  },
};
