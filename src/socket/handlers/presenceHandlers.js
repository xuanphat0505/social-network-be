import { UserRepository } from "../../repositories/UserRepository.js";
import { resolvePreference, visibleStatus } from "../../utils/presence.js";
import { emitChangedStatus, emitFriendOnline } from "../../utils/socket.js";
import { onlineUsers } from "../onlineUsers.js";

// Báo cho toàn bộ bạn bè biết trạng thái mới của người dùng, chỉ gửi các trường công khai
const notifyFriends = (io, user, userId, status) => {
  if (!Array.isArray(user.contacts) || user.contacts.length === 0) return;
  const publicInfo = { _id: user._id, username: user.username, avatar: user.avatar, status };
  user.contacts.forEach((contactId) => {
    emitFriendOnline(io, contactId.toString(), publicInfo);
    emitChangedStatus(io, contactId.toString(), { userId, status });
  });
};

// Đăng ký vào phòng riêng và đặt trạng thái theo lựa chọn đã lưu khi kết nối, đặt offline khi ngắt kết nối mà không đổi lựa chọn, cả hai đều báo cho bạn bè; join trả lại trạng thái cho chính người gọi để giao diện của họ khớp với những gì bạn bè thấy
export const registerPresenceHandlers = (io, socket) => {
  // Vào phòng riêng của chính mình, tham số client gửi lên bị bỏ qua
  socket.on("join", async (ack) => {
    const userId = socket.data.userId;
    console.log("User join room:", userId);

    socket.join(userId.toString());
    onlineUsers.set(userId.toString(), socket.id);

    // Lựa chọn của người dùng quyết định bạn bè thấy gì: ẩn thì vẫn là offline
    const current = await UserRepository.findPresence(userId);
    if (!current) return;
    const preference = resolvePreference(current);
    const status = visibleStatus(preference, true);
    const me = await UserRepository.setPresence(userId, status, preference);
    if (!me) return;
    if (typeof ack === "function") ack({ status, preference });

    // Gửi thông tin của mình cho toàn bộ bạn bè
    notifyFriends(io, me, userId, status);

    console.log("🟢 Online users:", Array.from(onlineUsers.entries()));
  });

  // khi user disconnect
  socket.on("disconnect", async () => {
    for (const [userId, socketId] of onlineUsers.entries()) {
      if (socketId !== socket.id) continue;
      onlineUsers.delete(userId);

      // Cập nhật DB thành offline (giữ nguyên lựa chọn hiện diện) rồi báo cho tất cả bạn bè
      const me = await UserRepository.setPresence(userId, "offline");
      if (me) notifyFriends(io, me, userId, "offline");

      console.log("🔴 User disconnected:", userId);
      break;
    }
  });
};
