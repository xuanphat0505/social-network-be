import { emitChangedStatus, emitFriendOnline } from "./socket.js";

// Báo cho toàn bộ bạn bè biết trạng thái mà họ nhìn thấy của người dùng, chỉ gửi các trường công khai
export const notifyFriendsOfStatus = (io, user, status) => {
  if (!Array.isArray(user.contacts) || user.contacts.length === 0) return;
  const userId = user._id.toString();
  const publicInfo = { _id: user._id, username: user.username, avatar: user.avatar, status };
  user.contacts.forEach((contactId) => {
    emitFriendOnline(io, contactId.toString(), publicInfo);
    emitChangedStatus(io, contactId.toString(), { userId, status });
  });
};
