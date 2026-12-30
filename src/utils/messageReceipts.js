// Lấy id dạng chuỗi từ ObjectId hoặc từ document đã populate
const idOf = (value) => String(value?._id ?? value);

// Người dùng có bật xác nhận đã đọc hay không; chưa lưu thì mặc định bật
export const canShowReadReceipts = (user) => user?.privacy?.showReadReceipts !== false;

// Chuẩn bị tin nhắn để trả cho một người xem: bỏ cờ nội bộ receiptHidden, và với tin do chính người xem gửi thì che isRead khi người đọc đã tắt xác nhận hoặc chính người xem cũng tắt; tin người xem nhận giữ nguyên vì isRead khi đó là trạng thái của riêng họ
export const toViewerMessage = (message, viewerId, viewerShowsReceipts) => {
  const plain = typeof message.toObject === "function" ? message.toObject() : message;
  const { receiptHidden, ...rest } = plain;
  if (idOf(rest.senderId) !== String(viewerId)) return rest;
  return { ...rest, isRead: Boolean(rest.isRead) && !receiptHidden && viewerShowsReceipts };
};
