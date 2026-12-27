import { sendPushNotification } from "../../app/helpers/fcmHelper.js";
import { MessageRepository } from "../../repositories/MessageRepository.js";
import { NotificationRepository } from "../../repositories/NotificationRepository.js";
import UserModel from "../../app/models/UserModel.js";
import { RING_TIMEOUT_MS } from "../../config/call.js";
import { buildDirectRoomId } from "../../utils/callRoom.js";
import { canChatWith } from "../../utils/chatAccess.js";
import { isDoNotDisturb } from "../../utils/presence.js";
import {
  createCall,
  getCallOf,
  getOtherParty,
  isCallActive,
  removeCall,
} from "../callRegistry.js";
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

// Thời lượng cuộc gọi tối đa được ghi nhận (giây)
const MAX_CALL_DURATION_SEC = 24 * 60 * 60;

// Lấy hồ sơ người dùng từ DB theo id, không tin thông tin do client gửi
const loadUser = (userId) =>
  UserModel.findById(userId).select("_id username avatar").lean();

// Người nhận có đang ở chế độ không làm phiền không, đọc từ DB trước khi tạo cuộc gọi
const loadIsDoNotDisturb = async (userId) => {
  const user = await UserModel.findById(userId).select("status presencePreference").lean();
  return Boolean(user) && isDoNotDisturb(user);
};

// Số giây đã nói chuyện tính từ lúc nhận máy đến giờ, do server tự đo chứ không tin client
const getTalkSeconds = (call) => {
  if (!call.answeredAt) return 0;
  const seconds = Math.round((Date.now() - call.answeredAt) / 1000);
  return Math.min(seconds, MAX_CALL_DURATION_SEC);
};

// Báo cho người gọi biết cuộc gọi không thực hiện được và lý do
const emitCallFailed = (io, userId, reason) =>
  emitToUser(io, userId, "callFailed", { reason });

// Lưu tin nhắn cuộc gọi và gửi cho hai bên, cuộc gọi chưa được nhận máy thì ghi là nhỡ
const saveCallMessage = async (io, call, wasAnswered, duration) => {
  const message = await MessageRepository.createCallMessage({
    senderId: call.callerId,
    receiverId: call.calleeId,
    isVideo: call.isVideo,
    status: wasAnswered ? "ended" : "missed",
    duration,
  });
  const extra = wasAnswered ? { isCallEndMessage: true } : {};
  emitCallMessage(io, message, call.calleeId, call.callerId, extra);
};

// Lưu thông báo nhỡ cho người nhận và đẩy lệnh đóng popup cuộc gọi ở thiết bị nền
const notifyMissedCall = async (io, call) => {
  const caller = await loadUser(call.callerId);
  if (!caller) return;

  const notification = await NotificationRepository.createMissedCall({
    senderId: caller._id,
    receiverId: call.calleeId,
    isVideo: call.isVideo,
  });
  emitToUser(io, call.calleeId, "missedCallNotification", {
    _id: notification._id,
    sender: caller,
    type: "missed_call",
    createdAt: notification.createdAt,
    isVideo: call.isVideo,
  });
  // Người nhận đang không làm phiền thì chỉ lưu lại, không đẩy thông báo ra thiết bị
  if (call.isDoNotDisturb) return;
  sendPushNotification(call.calleeId, {
    title: "Cuộc gọi nhỡ",
    body: `Bạn có cuộc gọi nhỡ từ ${caller.username}`,
    data: { type: "cancel_call", callerId: call.callerId },
  });
};

// Kết thúc cuộc gọi đúng một lần với lý do ended, missed, cancelled hoặc rejected: báo cả hai bên, lưu tin nhắn và gửi thông báo nhỡ khi người nhận chưa kịp nghe máy
const finishCall = async (io, call, outcome) => {
  if (!isCallActive(call)) return;
  const wasAnswered = Boolean(call.answeredAt);
  const duration = getTalkSeconds(call);
  removeCall(call);

  const payload = { roomId: call.roomId, reason: outcome };
  emitToUser(io, call.callerId, "callEnded", payload);
  emitToUser(io, call.calleeId, "callEnded", payload);

  await saveCallMessage(io, call, wasAnswered, duration);
  if (outcome === "missed" || outcome === "cancelled") {
    await notifyMissedCall(io, call);
  }
};

// Chạy kết thúc cuộc gọi ở nơi không có safeOn bao quanh, lỗi chỉ được ghi log
const finishCallSafely = (io, call, outcome) =>
  finishCall(io, call, outcome).catch((error) =>
    console.error("❌ Lỗi kết thúc cuộc gọi:", error),
  );

// Đăng ký các sự kiện gọi: bắt đầu, nhận, từ chối và kết thúc; media đi qua LiveKit nên server chỉ báo hiệu, quản lý trạng thái cuộc gọi và lưu lịch sử
export const registerCallHandlers = (io, socket) => {
  const userId = socket.data.userId;

  // Người gọi bắt đầu cuộc gọi: kiểm tra quyền và trạng thái bận, tạo phòng, đổ chuông bên nhận và hẹn giờ nhỡ
  safeOn(socket, "callUser", async ({ to, isVideo }) => {
    if (!(await canChatWith(userId, to))) {
      return emitCallFailed(io, userId, "unavailable");
    }
    const caller = await loadUser(userId);
    if (!caller) return;

    // Người nhận đang không làm phiền thì cuộc gọi vẫn hiện bình thường nhưng không đẩy thông báo ra thiết bị; tra DB trước các kiểm tra bên dưới để không có await xen giữa chúng và việc tạo cuộc gọi
    const isDoNotDisturb = await loadIsDoNotDisturb(to);

    // Hai kiểm tra bận và tạo cuộc gọi nằm liền nhau, không có await xen giữa
    if (getCallOf(userId)) return emitCallFailed(io, userId, "in_call");
    if (getCallOf(to)) return emitCallFailed(io, userId, "busy");

    const video = Boolean(isVideo);
    const call = createCall({
      roomId: buildDirectRoomId(userId, to),
      callerId: userId,
      calleeId: to,
      isVideo: video,
      isDoNotDisturb,
    });
    call.timer = setTimeout(
      () => finishCallSafely(io, call, "missed"),
      RING_TIMEOUT_MS,
    );

    emitToUser(io, userId, "callStarted", { roomId: call.roomId, to, isVideo: video });
    emitToUser(io, to, "callUser", { from: caller, roomId: call.roomId, isVideo: video });
    if (isDoNotDisturb) return;
    sendPushNotification(to, {
      title: "Cuộc gọi đến 📞",
      body: `Bạn có cuộc gọi ${video ? "video" : "audio"} từ ${caller.username}`,
      data: {
        type: "incoming_call",
        callerId: caller._id.toString(),
        callerName: caller.username,
        callerAvatar: caller.avatar || "",
        isVideo: video.toString(),
      },
    });
  });

  // Người nhận trả lời: dừng hẹn giờ, ghi mốc bắt đầu nói chuyện và báo cả hai bên vào phòng
  safeOn(socket, "answerCall", ({ to }) => {
    const call = getCallOf(userId);
    if (!call || call.calleeId !== userId || call.callerId !== to) return;
    if (call.answeredAt) return;

    clearTimeout(call.timer);
    call.answeredAt = Date.now();
    emitToUser(io, call.callerId, "answerCall", { roomId: call.roomId });
    emitToUser(io, call.calleeId, "answerCall", { roomId: call.roomId });
  });

  // Người nhận từ chối khi chưa nhận máy
  safeOn(socket, "rejectCall", async ({ to }) => {
    const call = getCallOf(userId);
    if (!call || call.calleeId !== userId || call.callerId !== to) return;
    if (call.answeredAt) return;
    await finishCall(io, call, "rejected");
  });

  // Một bên kết thúc: đang nói thì là kết thúc bình thường, người gọi dập khi chưa ai nghe là hủy, người nhận dập khi chưa nhận máy là từ chối
  safeOn(socket, "endCall", async ({ to }) => {
    const call = getCallOf(userId);
    if (!call || getOtherParty(call, userId) !== to) return;

    if (call.answeredAt) return finishCall(io, call, "ended");
    const outcome = call.callerId === userId ? "cancelled" : "rejected";
    await finishCall(io, call, outcome);
  });

  // Mất kết nối hẳn: cuộc gọi đang nói thì kết thúc, người gọi chưa ai nghe thì hủy; người nhận chưa nghe để hẹn giờ nhỡ xử lý
  socket.on("disconnect", () => {
    if (onlineUsers.has(userId)) return;
    const call = getCallOf(userId);
    if (!call) return;

    if (call.answeredAt) return finishCallSafely(io, call, "ended");
    if (call.callerId === userId) finishCallSafely(io, call, "cancelled");
  });
};
