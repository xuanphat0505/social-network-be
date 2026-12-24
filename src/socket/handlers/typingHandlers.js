// Chuyển sự kiện đang gõ và dừng gõ tới người nhận, người gửi lấy từ token
export const registerTypingHandlers = (socket) => {
  socket.on("typing", ({ receiverId }) => {
    socket.to(receiverId.toString()).emit("typing", { senderId: socket.data.userId });
  });

  socket.on("stopTyping", ({ receiverId }) => {
    socket.to(receiverId.toString()).emit("stopTyping", { senderId: socket.data.userId });
  });
};
