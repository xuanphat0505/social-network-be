let ioInstance = null;

// Lưu đối tượng socket.io một lần lúc khởi động để service dùng mà không cần req
export const setIo = (io) => {
  ioInstance = io;
};

// Lấy đối tượng socket.io đã lưu, null nếu chưa khởi tạo
export const getIo = () => ioInstance;
