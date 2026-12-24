// Thoát các ký tự đặc biệt của regex để từ khóa của người dùng chỉ được hiểu là chữ thường
export const escapeRegex = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
