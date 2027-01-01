// Client ID của ứng dụng trên Google Cloud, đọc khi cần để đổi biến môi trường thì không phải sửa code; chưa cấu hình thì tính năng bị tắt
export const getGoogleClientId = () => process.env.GOOGLE_CLIENT_ID || null;

// Các nhà cung cấp đăng nhập mạng xã hội đang được hỗ trợ
export const SOCIAL_PROVIDERS = ["google"];
