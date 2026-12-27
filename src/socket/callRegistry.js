// Cuộc gọi đang diễn ra trong bộ nhớ: id người dùng -> cuộc gọi, cả người gọi và người nhận cùng trỏ tới một đối tượng
const calls = new Map();

// Lấy cuộc gọi đang đổ chuông hoặc đang nói của một người, undefined nếu họ rảnh
export const getCallOf = (userId) => calls.get(userId);

// Tạo cuộc gọi mới ở trạng thái đổ chuông, isDoNotDisturb ghi nhận người nhận đang không làm phiền để bỏ qua thông báo đẩy
export const createCall = ({ roomId, callerId, calleeId, isVideo, isDoNotDisturb = false }) => {
  const call = { roomId, callerId, calleeId, isVideo, isDoNotDisturb, answeredAt: null, timer: null };
  calls.set(callerId, call);
  calls.set(calleeId, call);
  return call;
};

// Cuộc gọi còn nằm trong sổ hay không, dùng để mỗi cuộc gọi chỉ được kết thúc đúng một lần
export const isCallActive = (call) => calls.get(call.callerId) === call;

// Gỡ cuộc gọi khỏi sổ và hủy hẹn giờ đổ chuông
export const removeCall = (call) => {
  clearTimeout(call.timer);
  // Chỉ gỡ khi mục đó còn trỏ tới đúng cuộc gọi này, tránh xóa nhầm cuộc gọi khác của người nhận
  for (const userId of [call.callerId, call.calleeId]) {
    if (calls.get(userId) === call) calls.delete(userId);
  }
};

// Id của người còn lại trong cuộc gọi
export const getOtherParty = (call, userId) =>
  call.callerId === userId ? call.calleeId : call.callerId;
