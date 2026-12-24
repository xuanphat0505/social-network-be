import { UserRepository } from "../../repositories/UserRepository.js";
import { emitChangedStatus, emitFriendOnline } from "../../utils/socket.js";
import { onlineUsers } from "../onlineUsers.js";

// Báo cho toàn bộ bạn bè biết trạng thái mới của người dùng
const notifyFriends = (io, user, userId, status) => {
  if (!Array.isArray(user.contacts) || user.contacts.length === 0) return;
  user.contacts.forEach((contactId) => {
    emitFriendOnline(io, contactId.toString(), user);
    emitChangedStatus(io, contactId.toString(), { userId, status });
  });
};

// Đăng ký vào phòng riêng và đặt available khi kết nối, đặt offline khi ngắt kết nối, cả hai đều báo cho bạn bè
export const registerPresenceHandlers = (io, socket) => {
  // Vào phòng riêng của chính mình, tham số client gửi lên bị bỏ qua
  socket.on("join", async () => {
    const userId = socket.data.userId;
    console.log("User join room:", userId);

    socket.join(userId.toString());
    onlineUsers.set(userId.toString(), socket.id);

    // Cập nhật status = available mỗi lần user join
    const me = await UserRepository.setPresence(userId, "available");
    if (!me) return;

    // Gửi thông tin của mình cho toàn bộ bạn bè
    notifyFriends(io, me, userId, me.status);

    console.log("🟢 Online users:", Array.from(onlineUsers.entries()));
  });

  // khi user disconnect
  socket.on("disconnect", async () => {
    for (const [userId, socketId] of onlineUsers.entries()) {
      if (socketId !== socket.id) continue;
      onlineUsers.delete(userId);

      // Cập nhật DB thành offline rồi báo cho tất cả bạn bè
      const me = await UserRepository.setPresence(userId, "offline");
      if (me) notifyFriends(io, me, userId, "offline");

      console.log("🔴 User disconnected:", userId);
      break;
    }
  });
};
