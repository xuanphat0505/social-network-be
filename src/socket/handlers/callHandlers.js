import { sendPushNotification } from "../../app/helpers/fcmHelper.js";
import { MessageRepository } from "../../repositories/MessageRepository.js";
import { NotificationRepository } from "../../repositories/NotificationRepository.js";
import { onlineUsers } from "../onlineUsers.js";

// Gửi một sự kiện tới socket hiện tại của người dùng nếu họ đang trực tuyến
const emitToUser = (io, userId, event, ...args) => {
  const targetSocket = onlineUsers.get(userId);
  if (targetSocket) io.to(targetSocket).emit(event, ...args);
};

// Gửi tin nhắn cuộc gọi cho cả người gọi và người nghe
const emitCallMessage = (io, message, receiverId, senderId, extra = {}) => {
  const data = { ...message, showAvatar: true, ...extra };
  emitToUser(io, senderId, "sendMessage", data);
  emitToUser(io, receiverId, "sendMessage", data);
};

// Đăng ký các sự kiện gọi thoại và video: đổ chuông, trả lời, ICE, kết thúc và cuộc gọi nhỡ
export const registerCallHandlers = (io, socket) => {
  // khi user gọi điện
  socket.on("callUser", async ({ to, from, signalData, type, isVideo }) => {
    if (onlineUsers.get(to)) {
      emitToUser(io, to, "callUser", { from, signalData, type, isVideo });
      console.log(`📞 ${from._id} gọi ${to} (video=${isVideo})`);
    }

    // Gửi thông báo Push Notification qua FCM
    sendPushNotification(to, {
      title: "Cuộc gọi đến 📞",
      body: `Bạn có cuộc gọi ${isVideo ? "video" : "audio"} từ ${from.username}`,
      data: {
        type: "incoming_call",
        callerId: from._id.toString(),
        callerName: from.username,
        callerAvatar: from.avatar || "",
        isVideo: isVideo.toString(),
      },
    });
  });

  // khi user trả lời
  socket.on("answerCall", ({ to, signalData, type }) => {
    if (!onlineUsers.get(to)) return;
    emitToUser(io, to, "answerCall", { signalData, type });
    console.log(`📡 answerCall gửi từ ${socket.id} tới ${to}`);
  });

  // khi gửi ICE candidate
  socket.on("iceCandidate", ({ to, candidate }) => {
    if (!onlineUsers.get(to)) return;
    emitToUser(io, to, "iceCandidate", { candidate });
    console.log("❄️ ICE gửi tới", to, candidate);
  });

  // khi cuộc gọi kết thúc: báo người kia, lưu tin nhắn cuộc gọi và gửi lệnh hủy qua FCM
  socket.on("endCall", async ({ to, from, duration, isVideo }) => {
    emitToUser(io, to, "callEnded");

    if (!(from && to && duration !== undefined)) return;
    try {
      const message = await MessageRepository.createCallMessage({
        senderId: from._id,
        receiverId: to,
        isVideo,
        status: "ended",
        duration,
      });

      emitCallMessage(io, message, to, from._id, { isCallEndMessage: true });
      console.log("📞 Đã lưu tin nhắn cuộc gọi:", message._id);

      // Gửi thông báo hủy FCM (để đóng popup ở bên nhận nếu họ đang ở background)
      sendPushNotification(to, {
        title: "Cuộc gọi đã kết thúc",
        body: `Cuộc gọi từ ${from.username} đã kết thúc`,
        data: { type: "cancel_call", callerId: from._id.toString() },
      });
    } catch (error) {
      console.error("❌ Lỗi lưu tin nhắn cuộc gọi:", error);
    }
  });

  // khi cuộc gọi nhỡ: lưu tin nhắn và thông báo, báo cho cả hai phía và đóng popup bên nhận
  socket.on("missedCall", async ({ to, from, isVideo }) => {
    try {
      const message = await MessageRepository.createCallMessage({
        senderId: from._id,
        receiverId: to,
        isVideo,
        status: "missed",
        duration: 0,
      });
      const notification = await NotificationRepository.createMissedCall({ senderId: from._id, receiverId: to, isVideo });

      console.log(`⏰ Cuộc gọi nhỡ từ ${from.username} tới userId=${to}`);

      // Gửi thông báo hủy FCM
      sendPushNotification(to, {
        title: "Cuộc gọi nhỡ",
        body: `Bạn có cuộc gọi nhỡ từ ${from.username}`,
        data: { type: "cancel_call", callerId: from._id.toString() },
      });

      emitCallMessage(io, message, to, from._id);
      emitToUser(io, to, "missedCall"); // Dập Modal phía người nhận
      emitToUser(io, to, "missedCallNotification", {
        _id: notification._id,
        sender: from,
        type: "missed_call",
        createdAt: notification.createdAt,
        isVideo,
      });
    } catch (error) {
      console.error("❌ Lỗi tạo notification missed_call:", error);
    }
  });
};
