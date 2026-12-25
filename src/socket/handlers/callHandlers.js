import { sendPushNotification } from "../../app/helpers/fcmHelper.js";
import { MessageRepository } from "../../repositories/MessageRepository.js";
import { NotificationRepository } from "../../repositories/NotificationRepository.js";
import UserModel from "../../app/models/UserModel.js";
import { canChatWith, isObjectIdString } from "../../utils/chatAccess.js";
import { onlineUsers } from "../onlineUsers.js";
import { safeOn } from "../safeOn.js";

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

// Thời lượng cuộc gọi tối đa được ghi nhận (giây), chặn giá trị phi lý do client gửi
const MAX_CALL_DURATION_SEC = 24 * 60 * 60;

// Lấy hồ sơ người gọi từ DB theo id trong token, không tin thông tin from do client gửi
const loadCaller = (socket) =>
  UserModel.findById(socket.data.userId).select("_id username avatar").lean();

// Đăng ký các sự kiện gọi thoại và video: đổ chuông, trả lời, ICE, kết thúc và cuộc gọi nhỡ; người gọi luôn là chủ socket và người nghe phải là liên hệ không bị chặn
export const registerCallHandlers = (io, socket) => {
  // khi user gọi điện
  safeOn(socket, "callUser", async ({ to, signalData, type, isVideo }) => {
    if (!(await canChatWith(socket.data.userId, to))) return;
    const from = await loadCaller(socket);
    if (!from) return;
    const video = Boolean(isVideo);

    emitToUser(io, to, "callUser", { from, signalData, type, isVideo: video });

    // Gửi thông báo Push Notification qua FCM
    sendPushNotification(to, {
      title: "Cuộc gọi đến 📞",
      body: `Bạn có cuộc gọi ${video ? "video" : "audio"} từ ${from.username}`,
      data: {
        type: "incoming_call",
        callerId: from._id.toString(),
        callerName: from.username,
        callerAvatar: from.avatar || "",
        isVideo: video.toString(),
      },
    });
  });

  // khi user trả lời
  safeOn(socket, "answerCall", ({ to, signalData, type }) => {
    if (!isObjectIdString(to) || !onlineUsers.get(to)) return;
    emitToUser(io, to, "answerCall", { signalData, type });
  });

  // khi gửi ICE candidate
  safeOn(socket, "iceCandidate", ({ to, candidate }) => {
    if (!isObjectIdString(to) || !onlineUsers.get(to)) return;
    emitToUser(io, to, "iceCandidate", { candidate });
  });

  // khi cuộc gọi kết thúc: báo người kia, lưu tin nhắn cuộc gọi và gửi lệnh hủy qua FCM
  safeOn(socket, "endCall", async ({ to, duration, isVideo }) => {
    if (!(await canChatWith(socket.data.userId, to))) return;
    emitToUser(io, to, "callEnded");

    const seconds = Number(duration);
    if (!Number.isFinite(seconds) || seconds < 0) return;
    const from = await loadCaller(socket);
    if (!from) return;

    const message = await MessageRepository.createCallMessage({
      senderId: from._id,
      receiverId: to,
      isVideo: Boolean(isVideo),
      status: "ended",
      duration: Math.min(seconds, MAX_CALL_DURATION_SEC),
    });

    emitCallMessage(io, message, to, from._id.toString(), { isCallEndMessage: true });

    // Gửi thông báo hủy FCM (để đóng popup ở bên nhận nếu họ đang ở background)
    sendPushNotification(to, {
      title: "Cuộc gọi đã kết thúc",
      body: `Cuộc gọi từ ${from.username} đã kết thúc`,
      data: { type: "cancel_call", callerId: from._id.toString() },
    });
  });

  // khi cuộc gọi nhỡ: lưu tin nhắn và thông báo, báo cho cả hai phía và đóng popup bên nhận
  safeOn(socket, "missedCall", async ({ to, isVideo }) => {
    if (!(await canChatWith(socket.data.userId, to))) return;
    const from = await loadCaller(socket);
    if (!from) return;
    const video = Boolean(isVideo);

    const message = await MessageRepository.createCallMessage({
      senderId: from._id,
      receiverId: to,
      isVideo: video,
      status: "missed",
      duration: 0,
    });
    const notification = await NotificationRepository.createMissedCall({
      senderId: from._id,
      receiverId: to,
      isVideo: video,
    });

    // Gửi thông báo hủy FCM
    sendPushNotification(to, {
      title: "Cuộc gọi nhỡ",
      body: `Bạn có cuộc gọi nhỡ từ ${from.username}`,
      data: { type: "cancel_call", callerId: from._id.toString() },
    });

    emitCallMessage(io, message, to, from._id.toString());
    emitToUser(io, to, "missedCall"); // Dập Modal phía người nhận
    emitToUser(io, to, "missedCallNotification", {
      _id: notification._id,
      sender: from,
      type: "missed_call",
      createdAt: notification.createdAt,
      isVideo: video,
    });
  });
};
