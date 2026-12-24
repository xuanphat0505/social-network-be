import NotificationModel from "../app/models/NotificationModel.js";

// Truy cập dữ liệu thông báo, mọi chi tiết Mongoose của collection này nằm ở đây
export const NotificationRepository = {
  // Kiểm tra giữa hai người đã có lời mời kết bạn đang chờ ở bất kỳ chiều nào hay chưa
  async existsFriendRequestBetween(userId, otherId) {
    const request = await NotificationModel.findOne({
      type: "friend_request",
      $or: [
        { sender: userId, receiver: otherId },
        { sender: otherId, receiver: userId },
      ],
    });
    return Boolean(request);
  },
};
