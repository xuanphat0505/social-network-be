import mongoose from "mongoose";

const UserSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      unique: true,
    },
    username: {
      type: String,
      required: true,
      unique: true,
    },
    // Tài khoản chỉ đăng nhập bằng mạng xã hội thì chưa có mật khẩu
    password: {
      type: String,
    },
    // Các tài khoản mạng xã hội đã liên kết, providerId là id người dùng do nhà cung cấp cấp
    authProviders: {
      type: [
        new mongoose.Schema(
          {
            provider: { type: String, enum: ["google"], required: true },
            providerId: { type: String, required: true },
          },
          { _id: false },
        ),
      ],
      default: [],
    },
    // Email đã được nhà cung cấp xác minh, đăng ký bằng mật khẩu thì không có xác minh nên giữ false
    emailVerified: {
      type: Boolean,
      default: false,
    },
    code: {
      type: String,
      required: true,
      unique: true,
      index: true, // tạo index để tìm nhanh bằng code
    },
    location: {
      type: String,
      default: "-",
    },
    slogan: {
      type: String,
      default: "Say something about yourself 👋",
    },
    avatar: {
      type: String,
      default:
        "https://res.cloudinary.com/drngsxvb3/image/upload/q_auto/f_auto/v1776490861/user_rnttki.png",
    },
    contacts: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "users",
      },
    ],

    blockedUsers: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "users",
      },
    ],
    notifications: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "notifications",
      },
    ],
    status: {
      type: String,
      enum: ["available", "busy", "invisible", "offline"],
      default: "available",
    },
    // Lựa chọn hiện diện của chính người dùng, giữ nguyên qua các lần kết nối; status ở trên là điều bạn bè nhìn thấy
    presencePreference: {
      type: String,
      enum: ["available", "busy", "invisible"],
      default: "available",
    },
    // Refresh token JWT cũ cấp trước mốc này không còn dùng được, đặt khi đăng xuất hoặc đổi mật khẩu
    tokensValidAfter: {
      type: Date,
      default: null,
    },
    lastSeenAt: {
      type: Date,
    },
    isFirstLogin: {
      type: Boolean,
      default: true,
    },
    is2FAEnabled: {
      type: Boolean,
      default: false,
    },
    tempOTP: {
      type: String,
      default: null,
    },
    otpExpiresAt: {
      type: Date,
      default: null,
    },
    // Mục đích của OTP đang lưu, để mã bật 2FA không dùng được cho đăng nhập và ngược lại
    otpPurpose: {
      type: String,
      enum: ["login", "enable2fa"],
      default: null,
    },
    otpAttempts: {
      type: Number,
      default: 0,
    },
    // Thời điểm nhập sai OTP gần nhất, dùng để đếm lần sai theo cửa sổ thời gian chứ không đặt lại mỗi lần xin mã mới
    otpLastFailAt: {
      type: Date,
      default: null,
    },
    resetPasswordOtpHash: {
      type: String,
      default: null,
    },
    resetPasswordOtpExpiresAt: {
      type: Date,
      default: null,
    },
    resetPasswordOtpAttempts: {
      type: Number,
      default: 0,
    },
    isDeviceVerificationEnabled: {
      type: Boolean,
      default: false,
    },
    isLoginAlertEnabled: {
      type: Boolean,
      default: false,
    },
    trustedDevices: [
      {
        type: String,
      },
    ],
    preferences: {
      emailNotifications: { type: Boolean, default: true },
      pushNotifications: { type: Boolean, default: true },
    },
    // Quyền riêng tư với người khác, tách khỏi preferences (thông báo); mặc định bật để tài khoản cũ giữ nguyên hành vi
    privacy: {
      showOnlineStatus: { type: Boolean, default: true },
      showLastSeen: { type: Boolean, default: true },
      showReadReceipts: { type: Boolean, default: true },
    },
    role: {
      type: String,
      enum: ["user", "admin"],
      default: "user",
    },
    fcmTokens: [
      {
        type: String,
      },
    ],
  },

  { timestamps: true },
);

UserSchema.index({ status: 1 });
// Mỗi tài khoản mạng xã hội chỉ gắn với một người dùng; điều kiện partial để người chưa liên kết không bị tính trùng
UserSchema.index(
  { "authProviders.provider": 1, "authProviders.providerId": 1 },
  { unique: true, partialFilterExpression: { "authProviders.providerId": { $exists: true } } },
);
UserSchema.index({ lastSeenAt: -1 });

const UserModel = mongoose.model("users", UserSchema);

export default UserModel;
