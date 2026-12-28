import { Server } from "socket.io";
import { corsOrigin } from "../config/cors.js";
import { registerCallHandlers } from "./handlers/callHandlers.js";
import { registerPresenceHandlers } from "./handlers/presenceHandlers.js";
import { registerTypingHandlers } from "./handlers/typingHandlers.js";
import { setIo } from "./ioInstance.js";
import { getSessionRoom } from "./sessionSockets.js";
import { socketAuth } from "./socketAuth.js";

// Tạo máy chủ socket gắn vào HTTP server, chia sẻ cho route và service, rồi cho mỗi kết nối vào phòng của phiên và đăng ký các nhóm sự kiện
export const createSocketServer = (httpServer, app) => {
  const io = new Server(httpServer, {
    cors: {
      origin: corsOrigin,
      methods: ["GET", "POST", "PUT", "DELETE"],
      credentials: true,
    },
  });

  // Make io available to our routes
  app.set("io", io);
  setIo(io);

  io.use(socketAuth);
  io.on("connection", (socket) => {
    if (socket.data.sessionId) socket.join(getSessionRoom(socket.data.sessionId));
    registerPresenceHandlers(io, socket);
    registerTypingHandlers(socket);
    registerCallHandlers(io, socket);
  });

  return io;
};
