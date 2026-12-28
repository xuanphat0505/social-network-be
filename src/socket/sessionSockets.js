import { SOCKET_EVENTS } from "../utils/socket.js";
import { getIo } from "./ioInstance.js";

// Tên phòng socket của một phiên đăng nhập, mọi socket của phiên đó (nhiều tab) cùng vào phòng này
export const getSessionRoom = (sessionId) => `session:${sessionId}`;

// Báo cho các socket của những phiên đã bị thu hồi rồi ngắt kết nối; engine.io gửi hết dữ liệu đang chờ trước khi đóng nên sự kiện báo vẫn tới client
export const disconnectSessions = (sessionIds) => {
  const io = getIo();
  if (!io) return;
  for (const sessionId of sessionIds) {
    const room = getSessionRoom(sessionId);
    io.to(room).emit(SOCKET_EVENTS.SESSION_REVOKED);
    io.in(room).disconnectSockets(true);
  }
};
