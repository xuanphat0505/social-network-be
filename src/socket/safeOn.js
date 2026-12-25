// Đăng ký handler socket an toàn: payload không phải object được thay bằng object rỗng và mọi lỗi được ghi log, tránh một gói tin xấu làm sập tiến trình
export const safeOn = (socket, event, handler) => {
  socket.on(event, async (payload) => {
    try {
      await handler(payload && typeof payload === "object" ? payload : {});
    } catch (error) {
      console.error(`❌ Lỗi xử lý sự kiện ${event}:`, error);
    }
  });
};
