// Các lựa chọn hiện diện người dùng được tự đặt
export const PRESENCE_PREFERENCES = ["available", "busy", "invisible"];

// Lựa chọn hiện diện của người dùng; tài khoản cũ chưa có trường này thì suy từ status cũ (busy, invisible giữ nguyên, còn lại là available)
export const resolvePreference = (user) =>
  user.presencePreference ?? (["busy", "invisible"].includes(user.status) ? user.status : "available");

// Trạng thái bạn bè nhìn thấy: không kết nối, đang ẩn hoặc đã tắt công khai trạng thái hoạt động thì là offline, còn lại đúng bằng lựa chọn
export const visibleStatus = (preference, isConnected, showOnlineStatus = true) =>
  !isConnected || !showOnlineStatus || preference === "invisible" ? "offline" : preference;

// Người dùng có đang ở chế độ không làm phiền (lựa chọn Bận) hay không, nhận vào bản ghi người dùng đã tải
export const isDoNotDisturb = (user) => resolvePreference(user) === "busy";
