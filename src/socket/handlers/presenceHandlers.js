import { UserRepository } from "../../repositories/UserRepository.js";
import { resolvePreference, visibleStatus } from "../../utils/presence.js";
import { resolvePrivacy } from "../../utils/privacy.js";
import { notifyFriendsOfStatus } from "../../utils/presenceNotifier.js";
import { onlineUsers } from "../onlineUsers.js";

// Đăng ký vào phòng riêng và đặt trạng thái theo lựa chọn đã lưu khi kết nối, đặt offline khi ngắt kết nối mà không đổi lựa chọn, cả hai đều báo cho bạn bè; join trả lại trạng thái cho chính người gọi để giao diện của họ khớp với những gì bạn bè thấy
export const registerPresenceHandlers = (io, socket) => {
  // Vào phòng riêng của chính mình, tham số client gửi lên bị bỏ qua
  socket.on("join", async (ack) => {
    const userId = socket.data.userId;
    console.log("User join room:", userId);

    socket.join(userId.toString());
    onlineUsers.set(userId.toString(), socket.id);

    // Lựa chọn và công tắc trạng thái hoạt động quyết định bạn bè thấy gì: ẩn hoặc tắt công khai thì vẫn là offline
    const current = await UserRepository.findPresence(userId);
    if (!current) return;
    const preference = resolvePreference(current);
    const status = visibleStatus(preference, true, resolvePrivacy(current).showOnlineStatus);
    const me = await UserRepository.setPresence(userId, status, preference);
    if (!me) return;
    if (typeof ack === "function") ack({ status, preference });

    // Gửi thông tin của mình cho toàn bộ bạn bè
    notifyFriendsOfStatus(io, me, status);

    console.log("🟢 Online users:", Array.from(onlineUsers.entries()));
  });

  // khi user disconnect
  socket.on("disconnect", async () => {
    for (const [userId, socketId] of onlineUsers.entries()) {
      if (socketId !== socket.id) continue;
      onlineUsers.delete(userId);

      // Cập nhật DB thành offline (giữ nguyên lựa chọn hiện diện) rồi báo cho tất cả bạn bè
      const me = await UserRepository.setPresence(userId, "offline");
      if (me) notifyFriendsOfStatus(io, me, "offline");

      console.log("🔴 User disconnected:", userId);
      break;
    }
  });
};
