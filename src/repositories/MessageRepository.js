import MessageModel from "../app/models/MessageModel.js";

// Điều kiện lấy tin nhắn giữa hai người theo cả hai chiều gửi
const betweenUsers = (userId, otherId) => ({
  $or: [
    { senderId: userId, receiverId: otherId },
    { senderId: otherId, receiverId: userId },
  ],
});

// Truy cập dữ liệu tin nhắn, mọi chi tiết Mongoose của collection này nằm ở đây
export const MessageRepository = {
  // Lấy các tin nhắn có tệp giữa hai người, mới nhất trước
  findFileMessagesBetween(userId, otherId) {
    return MessageModel.find({
      ...betweenUsers(userId, otherId),
      files: { $exists: true, $ne: [] },
    })
      .sort({ createdAt: -1 })
      .select("files senderId receiverId createdAt type")
      .populate("senderId", "_id username avatar")
      .populate("receiverId", "_id username avatar")
      .lean();
  },

  // Lấy các tin nhắn đã ghim giữa hai người, mới ghim trước
  findPinnedBetween(userId, otherId) {
    return MessageModel.find({ ...betweenUsers(userId, otherId), isPinned: true })
      .sort({ updatedAt: -1 })
      .select("_id content senderId receiverId createdAt updatedAt isPinned")
      .populate("senderId", "_id username avatar")
      .populate("receiverId", "_id username avatar")
      .lean();
  },
};
