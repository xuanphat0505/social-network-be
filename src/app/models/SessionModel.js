import mongoose from "mongoose";

// Một phiên đăng nhập trên một thiết bị: chỉ lưu hash của refresh token, không lưu token gốc
const SessionSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: "users", required: true, index: true },
    refreshTokenHash: { type: String, required: true, unique: true },
    // Hash của token ngay trước lần xoay vòng gần nhất, dùng để nhận ra token cũ bị dùng lại
    previousTokenHash: { type: String, default: null, index: true },
    rotatedAt: { type: Date, default: null },
    // Hash của refresh token JWT cũ đã được đổi sang phiên này, mỗi token cũ chỉ đổi được một lần
    legacyTokenHash: { type: String, unique: true, sparse: true },
    deviceId: { type: String, default: "" },
    userAgent: { type: String, default: "" },
    ipAddress: { type: String, default: "" },
    // Vị trí gần đúng tra từ IP lúc đăng nhập, rỗng khi không tra được
    city: { type: String, default: "" },
    countryCode: { type: String, default: "" },
    lastUsedAt: { type: Date, required: true },
    expiresAt: { type: Date, required: true },
  },
  { timestamps: true },
);

// Mongo tự xóa phiên khi đến expiresAt
SessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

const SessionModel = mongoose.model("sessions", SessionSchema);

export default SessionModel;
