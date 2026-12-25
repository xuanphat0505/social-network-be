import { canChatWith } from "../../utils/chatAccess.js";
import { safeOn } from "../safeOn.js";

// Chuyển sự kiện tới người nhận nếu hai người được phép nhắn nhau, người gửi lấy từ token
const forwardToPartner = (socket, event) => async ({ receiverId }) => {
  const senderId = socket.data.userId;
  if (!(await canChatWith(senderId, receiverId))) return;
  socket.to(receiverId).emit(event, { senderId });
};

// Chuyển sự kiện đang gõ và dừng gõ tới người nhận
export const registerTypingHandlers = (socket) => {
  safeOn(socket, "typing", forwardToPartner(socket, "typing"));
  safeOn(socket, "stopTyping", forwardToPartner(socket, "stopTyping"));
};
