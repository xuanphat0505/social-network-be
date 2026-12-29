import mongoose from "mongoose";
import SessionModel from "../app/models/SessionModel.js";

// Truy cập dữ liệu phiên đăng nhập, mọi chi tiết Mongoose của collection này nằm ở đây
export const SessionRepository = {
  // Tạo phiên mới
  async create(data) {
    const session = await SessionModel.create(data);
    return session.toObject();
  },

  // Tìm phiên theo hash của refresh token, khớp với token hiện tại hoặc token ngay trước đó
  findByTokenHash(hash) {
    return SessionModel.findOne({
      $or: [{ refreshTokenHash: hash }, { previousTokenHash: hash }],
    }).lean();
  },

  // Xoay vòng token một cách nguyên tử: chỉ thành công khi phiên còn giữ đúng token cũ, trả null nếu đã có yêu cầu khác xoay trước
  rotate(id, { currentHash, nextHash, now, expiresAt }) {
    return SessionModel.findOneAndUpdate(
      { _id: id, refreshTokenHash: currentHash },
      {
        $set: {
          refreshTokenHash: nextHash,
          previousTokenHash: currentHash,
          rotatedAt: now,
          lastUsedAt: now,
          expiresAt,
        },
      },
      { new: true },
    ).lean();
  },

  // Danh sách phiên của người dùng, dùng gần nhất trước, chỉ lấy trường cần hiển thị
  findByUser(userId) {
    return SessionModel.find({ userId })
      .sort({ lastUsedAt: -1 })
      .select("_id userAgent ipAddress city countryCode createdAt lastUsedAt")
      .lean();
  },

  // Phiên còn tồn tại hay không
  async existsById(id) {
    return Boolean(await SessionModel.exists({ _id: id }));
  },

  // Xóa một phiên của đúng người dùng đó, trả về phiên đã xóa hoặc null nếu không có hay id không hợp lệ
  async deleteOwned(userId, id) {
    if (!mongoose.isValidObjectId(id)) return null;
    return SessionModel.findOneAndDelete({ _id: id, userId }).select("_id").lean();
  },

  // Xóa mọi phiên của người dùng, có thể giữ lại một phiên; trả về danh sách id đã xóa
  async deleteByUser(userId, exceptId) {
    const filter = exceptId ? { userId, _id: { $ne: exceptId } } : { userId };
    const sessions = await SessionModel.find(filter).select("_id").lean();
    if (sessions.length === 0) return [];
    const ids = sessions.map((session) => session._id);
    await SessionModel.deleteMany({ _id: { $in: ids } });
    return ids;
  },

  // Xóa một phiên theo id
  async deleteById(id) {
    await SessionModel.deleteOne({ _id: id });
  },

  // Xóa phiên theo hash của refresh token, khớp token hiện tại hoặc token trước đó
  async deleteByTokenHash(hash) {
    await SessionModel.deleteOne({
      $or: [{ refreshTokenHash: hash }, { previousTokenHash: hash }],
    });
  },

  // Chỉ giữ lại các phiên dùng gần nhất của người dùng, xóa phần vượt giới hạn
  async pruneOldest(userId, keep) {
    const stale = await SessionModel.find({ userId })
      .sort({ lastUsedAt: -1 })
      .skip(keep)
      .select("_id")
      .lean();
    if (stale.length === 0) return;
    await SessionModel.deleteMany({ _id: { $in: stale.map((session) => session._id) } });
  },
};
