import UserModel from "../app/models/UserModel.js";
import { DuplicateKeyError } from "../utils/DuplicateKeyError.js";
import { escapeRegex } from "../utils/escapeRegex.js";

// Cấu hình populate thông báo kèm người gửi, dùng khi đăng nhập
const NOTIFICATIONS_POPULATE = {
  path: "notifications",
  populate: [{ path: "sender", select: "_id username avatar" }],
};

// Đổi document Mongoose thành object thuần, giữ nguyên giá trị mặc định của schema
const toPlain = (doc) => (doc ? doc.toObject() : null);

// Gắn populate thông báo vào query khi được yêu cầu
const withNotifications = (query, enabled) =>
  enabled ? query.populate(NOTIFICATIONS_POPULATE) : query;

// Dịch các thay đổi theo ý nghĩa nghiệp vụ sang câu lệnh cập nhật của Mongo
const buildLoginUpdate = ({ clearOtp, trustDeviceId, markFirstLoginDone }) => {
  const update = {};
  if (clearOtp) update.$unset = { tempOTP: "", otpExpiresAt: "", otpPurpose: "", otpLastFailAt: "" };
  if (trustDeviceId) update.$addToSet = { trustedDevices: trustDeviceId };
  if (markFirstLoginDone || clearOtp) {
    update.$set = {
      ...(markFirstLoginDone && { isFirstLogin: false }),
      ...(clearOtp && { otpAttempts: 0 }),
    };
  }
  return update;
};

// Tạo điều kiện tìm kiếm theo từ khóa trong tên hoặc email, không phân biệt hoa thường
const keywordFilter = (keyword) => ({
  $or: [
    { username: { $regex: escapeRegex(keyword), $options: "i" } },
    { email: { $regex: escapeRegex(keyword), $options: "i" } },
  ],
});

// Dựng điều kiện lọc cho danh sách người dùng của admin
const buildAdminQuery = ({ search, status, role }) => {
  const query = {};
  if (search) Object.assign(query, keywordFilter(search));
  if (status) query.status = status;
  if (role) query.role = role;
  return query;
};

// Các trường hồ sơ trả về cho chính người dùng, không có thông tin nhạy cảm
const PROFILE_FIELDS =
  "_id email username code avatar location slogan status role is2FAEnabled isDeviceVerificationEnabled isLoginAlertEnabled preferences privacy presencePreference lastSeenAt blockedUsers createdAt updatedAt";
const PROFILE_KEYS = PROFILE_FIELDS.split(" ");

// Giữ lại đúng các khóa cho phép, phòng khi giá trị mặc định của schema thêm trường khác vào
const pickKeys = (object, keys) =>
  Object.fromEntries(keys.filter((key) => key in object).map((key) => [key, object[key]]));

// Cập nhật theo id và trả về bản mới, null nếu không có người dùng
const updateAndReturn = async (id, update, options = {}) =>
  toPlain(await UserModel.findByIdAndUpdate(id, update, { new: true, ...options }));

// Truy cập dữ liệu người dùng, mọi chi tiết Mongoose của collection này nằm ở đây
export const UserRepository = {
  // Tìm người dùng theo email, có thể kèm danh sách thông báo đã populate
  async findByEmail(email, { notifications = false } = {}) {
    return toPlain(await withNotifications(UserModel.findOne({ email }), notifications));
  },

  // Chuyển quyền sở hữu tài khoản chưa xác minh email cho người đã chứng minh sở hữu email bằng nhà cung cấp: xóa mật khẩu, mã OTP, thiết bị tin cậy và các bảo mật cũ, gắn nhà cung cấp; trả về true nếu có thay đổi, admin và tài khoản đã xác minh không bao giờ bị chiếm
  async claimUnverifiedAccount(id, provider, providerId) {
    const result = await UserModel.updateOne(
      { _id: id, emailVerified: { $ne: true }, role: { $ne: "admin" } },
      {
        $set: {
          password: null,
          emailVerified: true,
          is2FAEnabled: false,
          isDeviceVerificationEnabled: false,
          isLoginAlertEnabled: false,
          trustedDevices: [],
          resetPasswordOtpAttempts: 0,
        },
        $unset: { tempOTP: "", otpExpiresAt: "", otpPurpose: "", otpLastFailAt: "", resetPasswordOtpHash: "", resetPasswordOtpExpiresAt: "" },
        $push: { authProviders: { provider, providerId } },
      },
    );
    return result.modifiedCount === 1;
  },

  // Tìm người dùng theo email không phân biệt hoa thường, vì email cũ có thể được lưu đúng như người dùng đã gõ
  async findByEmailInsensitive(email) {
    return toPlain(await UserModel.findOne({ email }).collation({ locale: "en", strength: 2 }));
  },

  // Tìm người dùng đã liên kết với một tài khoản mạng xã hội, có thể kèm danh sách thông báo đã populate
  async findByProvider(provider, providerId, { notifications = false } = {}) {
    const query = UserModel.findOne({ authProviders: { $elemMatch: { provider, providerId } } });
    return toPlain(await withNotifications(query, notifications));
  },

  // Kiểm tra username đã có người dùng hay chưa
  async existsByUsername(username) {
    return Boolean(await UserModel.findOne({ username }).select("_id").lean());
  },

  // Tìm người dùng theo id
  async findById(id) {
    return toPlain(await UserModel.findById(id));
  },

  // Vô hiệu hóa mọi refresh token JWT cũ đã cấp cho người dùng tính đến lúc này
  async invalidateLegacyTokens(id) {
    await UserModel.updateOne({ _id: id }, { tokensValidAfter: new Date() });
  },

  // Kiểm tra email đã có người dùng hay chưa
  async existsByEmail(email) {
    return Boolean(await UserModel.findOne({ email }).select("_id").lean());
  },

  // Kiểm tra mã người dùng đã tồn tại hay chưa
  async existsByCode(code) {
    return Boolean(await UserModel.findOne({ code }).select("_id").lean());
  },

  // Tạo người dùng mới từ dữ liệu đã chuẩn bị
  async create(data) {
    const user = new UserModel(data);
    try {
      await user.save();
    } catch (error) {
      if (error.code === 11000) throw new DuplicateKeyError(Object.keys(error.keyPattern ?? {})[0]);
      throw error;
    }
    return toPlain(user);
  },

  // Lưu mã OTP tạm cùng thời điểm hết hạn và mục đích sử dụng
  async saveOtp(id, { code, expiresAt, purpose }) {
    await UserModel.updateOne(
      { _id: id },
      { tempOTP: code, otpExpiresAt: expiresAt, otpPurpose: purpose },
    );
  },

  // Ghi một lần nhập sai OTP và thời điểm sai; restart là true khi lần sai trước đã ngoài cửa sổ nên bắt đầu đếm lại từ một
  async recordOtpFailure(id, { restart }) {
    const update = restart
      ? { $set: { otpAttempts: 1, otpLastFailAt: new Date() } }
      : { $inc: { otpAttempts: 1 }, $set: { otpLastFailAt: new Date() } };
    await UserModel.updateOne({ _id: id }, update);
  },

  // Lưu mã băm của OTP đặt lại mật khẩu cùng hạn dùng và đặt lại số lần thử
  async saveResetOtp(id, { hash, expiresAt }) {
    await UserModel.updateOne(
      { _id: id },
      {
        resetPasswordOtpHash: hash,
        resetPasswordOtpExpiresAt: expiresAt,
        resetPasswordOtpAttempts: 0,
      },
    );
  },

  // Tăng số lần nhập sai OTP đặt lại mật khẩu
  async incrementResetOtpAttempts(id) {
    await UserModel.updateOne({ _id: id }, { $inc: { resetPasswordOtpAttempts: 1 } });
  },

  // Đặt mật khẩu mới và xóa toàn bộ dữ liệu OTP đặt lại mật khẩu
  async completePasswordReset(id, hashedPassword) {
    await UserModel.updateOne(
      { _id: id },
      {
        password: hashedPassword,
        resetPasswordOtpHash: null,
        resetPasswordOtpExpiresAt: null,
        resetPasswordOtpAttempts: 0,
      },
    );
  },

  // Áp dụng thay đổi sau khi đăng nhập thành công rồi trả về người dùng mới nhất
  async applyLoginSuccess(id, patch, { notifications = false } = {}) {
    const update = buildLoginUpdate(patch);
    const query = Object.keys(update).length
      ? UserModel.findByIdAndUpdate(id, update, { new: true })
      : UserModel.findById(id);
    return toPlain(await withNotifications(query, notifications));
  },

  // Đặt mật khẩu mới (đã băm)
  async updatePassword(id, hashedPassword) {
    await UserModel.updateOne({ _id: id }, { password: hashedPassword });
  },

  // Bật 2FA và xóa OTP tạm
  async enableTwoFactor(id) {
    await UserModel.updateOne(
      { _id: id },
      {
        is2FAEnabled: true,
        tempOTP: null,
        otpExpiresAt: null,
        otpPurpose: null,
        otpAttempts: 0,
        otpLastFailAt: null,
      },
    );
  },

  // Tắt 2FA, xóa OTP tạm và danh sách thiết bị tin cậy
  async disableTwoFactor(id) {
    await UserModel.updateOne(
      { _id: id },
      {
        is2FAEnabled: false,
        tempOTP: null,
        otpExpiresAt: null,
        otpPurpose: null,
        otpAttempts: 0,
        otpLastFailAt: null,
        trustedDevices: [],
      },
    );
  },

  // Kiểm tra người dùng có tồn tại theo id
  async existsById(id) {
    return Boolean(await UserModel.exists({ _id: id }));
  },

  // Lấy hồ sơ của chính người dùng, chỉ gồm các trường an toàn
  async findProfileById(id) {
    const user = toPlain(await UserModel.findById(id).select(PROFILE_FIELDS));
    return user && pickKeys(user, PROFILE_KEYS);
  },

  // Lấy người dùng cùng danh sách bạn bè đã populate vài trường cơ bản
  async findByIdWithContacts(id) {
    return toPlain(
      await UserModel.findById(id).populate({
        path: "contacts",
        select: "_id status username avatar",
      }),
    );
  },

  // Lấy id và danh sách id bạn bè
  async findContactIds(id) {
    return toPlain(await UserModel.findById(id).select("_id contacts"));
  },

  // Lấy thông tin hiện diện hiện tại của người dùng cùng danh sách bạn bè để báo trạng thái
  async findPresence(id) {
    return toPlain(await UserModel.findById(id).select("_id username avatar status presencePreference privacy contacts"));
  },

  // Đặt trạng thái bạn bè nhìn thấy khi kết nối hoặc ngắt kết nối socket; có truyền lựa chọn thì lưu luôn, chỉ trả các trường cần phát cho bạn bè
  setPresence(id, status, presencePreference) {
    const update = presencePreference ? { status, presencePreference } : { status };
    return UserModel.findByIdAndUpdate(id, update, { new: true })
      .select("_id username avatar status presencePreference contacts")
      .lean();
  },

  // Lấy danh sách id người dùng đang chặn
  async findBlockedIds(id) {
    const user = toPlain(await UserModel.findById(id).select("_id blockedUsers"));
    return user?.blockedUsers ?? [];
  },

  // Đặt mã kết bạn mới, trả về người dùng sau khi cập nhật
  updateCode(id, code) {
    return updateAndReturn(id, { code });
  },

  // Cập nhật tên, vị trí, giới thiệu và kiểm tra dữ liệu theo schema
  updateProfile(id, { username, location, slogan }) {
    return updateAndReturn(id, { username, location, slogan }, { runValidators: true });
  },

  // Đổi lựa chọn hiện diện cùng trạng thái bạn bè nhìn thấy và kiểm tra giá trị theo schema
  updatePresence(id, { presencePreference, status }) {
    return updateAndReturn(id, { presencePreference, status }, { runValidators: true });
  },

  // Cập nhật từng khóa quyền riêng tư được gửi lên, các khóa khác giữ nguyên, trả về người dùng sau khi cập nhật
  updatePrivacy(id, patch) {
    const set = Object.fromEntries(Object.entries(patch).map(([key, value]) => [`privacy.${key}`, value]));
    return updateAndReturn(id, { $set: set }, { runValidators: true });
  },

  // Đổi ảnh đại diện
  updateAvatar(id, avatar) {
    return updateAndReturn(id, { avatar }, { runValidators: true });
  },

  // Kiểm tra người dùng có đang chặn người kia hay không
  async isBlocking(id, targetId) {
    return Boolean(await UserModel.exists({ _id: id, blockedUsers: targetId }));
  },

  // Thêm người vào danh sách chặn
  async blockUser(id, targetId) {
    await UserModel.updateOne({ _id: id }, { $addToSet: { blockedUsers: targetId } });
  },

  // Gỡ người khỏi danh sách chặn
  async unblockUser(id, targetId) {
    await UserModel.updateOne({ _id: id }, { $pull: { blockedUsers: targetId } });
  },

  // Bật hoặc tắt xác minh thiết bị, khi tắt thì xóa luôn danh sách thiết bị tin cậy
  setDeviceVerification(id, enabled) {
    const set = { isDeviceVerificationEnabled: enabled, ...(!enabled && { trustedDevices: [] }) };
    return updateAndReturn(id, { $set: set });
  },

  // Bật hoặc tắt cảnh báo đăng nhập
  setLoginAlert(id, enabled) {
    return updateAndReturn(id, { $set: { isLoginAlertEnabled: enabled } });
  },

  // Tìm người dùng khác theo tên, bỏ qua người đã chặn mình hoặc bị mình chặn, chỉ trả vài trường công khai
  searchByUsername(excludeId, blockedIds, keyword, limit) {
    return UserModel.find({
      _id: { $nin: [excludeId, ...blockedIds] },
      blockedUsers: { $ne: excludeId },
      username: { $regex: escapeRegex(keyword), $options: "i" },
    })
      .select("_id username avatar")
      .limit(limit)
      .lean();
  },

  // Thêm token FCM nếu chưa có, trả về false khi không có người dùng
  async addFcmToken(id, token) {
    const result = await UserModel.updateOne({ _id: id }, { $addToSet: { fcmTokens: token } });
    return result.matchedCount > 0;
  },

  // Lấy toàn bộ người dùng, mới tạo trước, dùng để xuất file
  async findAllNewestFirst() {
    const users = await UserModel.find({}).sort({ createdAt: -1 });
    return users.map((user) => user.toObject());
  },

  // Tìm kiếm cho admin theo từ khóa, bỏ mật khẩu
  async searchForAdmin(keyword, limit) {
    const query = keyword ? keywordFilter(keyword) : {};
    const users = await UserModel.find(query).select("-password").limit(limit);
    return users.map((user) => user.toObject());
  },

  // Lấy chi tiết người dùng cho admin, bỏ mật khẩu, không áp giá trị mặc định
  findDetailsById(id) {
    return UserModel.findById(id).select("-password").lean();
  },

  // Lấy một trang người dùng cho admin theo bộ lọc, mới tạo trước
  async listForAdmin(filters, { skip, limit }) {
    const users = await UserModel.find(buildAdminQuery(filters))
      .select("-password")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);
    return users.map((user) => user.toObject());
  },

  // Đếm số người dùng khớp bộ lọc của admin
  countForAdmin(filters) {
    return UserModel.countDocuments(buildAdminQuery(filters));
  },

  // Cập nhật người dùng theo id cho admin, trả về bản mới không có mật khẩu
  async updateByAdmin(id, data) {
    const user = await UserModel.findByIdAndUpdate(id, data, {
      new: true,
      runValidators: true,
    }).select("-password");
    return toPlain(user);
  },

  // Xóa người dùng theo id, trả về true nếu có xóa
  async deleteById(id) {
    return Boolean(await UserModel.findByIdAndDelete(id));
  },
};
