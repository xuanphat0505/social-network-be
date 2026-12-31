import { MessageRepository } from "../repositories/MessageRepository.js";
import { NotificationRepository } from "../repositories/NotificationRepository.js";
import { UserRepository } from "../repositories/UserRepository.js";
import { getIo } from "../socket/ioInstance.js";
import { generateUniqueCode } from "../app/helpers/generateCode.js";
import { AppError } from "../utils/AppError.js";
import { PRESENCE_PREFERENCES, resolvePreference, visibleStatus } from "../utils/presence.js";
import { notifyFriendsOfStatus } from "../utils/presenceNotifier.js";
import { pickPrivacyPatch, resolvePrivacy } from "../utils/privacy.js";
import { omitPrivateFields, pickPublicProfile } from "../utils/sanitizeUser.js";
import { ReauthService } from "./auth/ReauthService.js";
import { SecurityLogService } from "./SecurityLogService.js";
import { assertBoolean } from "../utils/validators.js";
import { onlineUsers } from "../socket/onlineUsers.js";
import { emitBlockedByUser, emitUnBlockedByUser } from "../utils/socket.js";

const SEARCH_RESULT_LIMIT = 10;
const MIN_SEARCH_LENGTH = 3;

// Trả về người dùng hoặc ném lỗi với mã và thông báo cho trước khi không tìm thấy
const orFail = (user, status = 404, message = "User not found") => {
  if (!user) throw new AppError(status, message);
  return user;
};

// Nghiệp vụ hồ sơ, trạng thái, bạn bè, chặn người dùng và cài đặt bảo mật của chính người dùng
export const UserService = {
  // Lấy hồ sơ của người dùng đang đăng nhập
  async getMe(userId) {
    const me = orFail(await UserRepository.findProfileById(userId));
    return { ...me, presencePreference: resolvePreference(me) };
  },

  // Cập nhật tên, vị trí và giới thiệu
  async updateInfo(userId, data) {
    return omitPrivateFields(orFail(await UserRepository.updateProfile(userId, data), 401));
  },

  // Đổi lựa chọn hiện diện của mình; bạn bè chỉ nhận trạng thái nhìn thấy được (đang ẩn hoặc không kết nối thì là offline), không bao giờ nhận lựa chọn thô
  async changeStatus(userId, preference) {
    if (!PRESENCE_PREFERENCES.includes(preference)) throw new AppError(400, "Invalid status");
    const current = orFail(await UserRepository.findPresence(userId), 401);
    const status = visibleStatus(
      preference,
      onlineUsers.has(userId.toString()),
      resolvePrivacy(current).showOnlineStatus,
    );
    const user = omitPrivateFields(orFail(await UserRepository.updatePresence(userId, { presencePreference: preference, status }), 401));
    notifyFriendsOfStatus(getIo(), user, status);
    return user;
  },

  // Cập nhật quyền riêng tư theo từng khóa; đổi công tắc trạng thái hoạt động thì tính lại trạng thái bạn bè thấy và báo ngay nếu có thay đổi, trả về quyền riêng tư đầy đủ sau khi cập nhật
  async updatePrivacy(userId, body) {
    const patch = pickPrivacyPatch(body);
    const user = orFail(await UserRepository.updatePrivacy(userId, patch), 401);
    const privacy = resolvePrivacy(user);

    if ("showOnlineStatus" in patch) {
      const status = visibleStatus(
        resolvePreference(user),
        onlineUsers.has(userId.toString()),
        privacy.showOnlineStatus,
      );
      if (status !== user.status) {
        const updated = orFail(await UserRepository.setPresence(userId, status), 401);
        notifyFriendsOfStatus(getIo(), updated, status);
      }
    }
    return privacy;
  },

  // Đổi ảnh đại diện, trả về đường dẫn mới
  async updateAvatar(userId, avatarUrl) {
    if (!avatarUrl) {
      throw new AppError(400, "Please provide an avatar URL or upload an image");
    }
    const user = orFail(await UserRepository.updateAvatar(userId, avatarUrl));
    return { avatar: user.avatar };
  },

  // Lấy các bạn bè đang ở trạng thái available
  async getAvailableFriends(userId) {
    const user = orFail(await UserRepository.findByIdWithContacts(userId));
    return user.contacts.filter((contact) => contact.status === "available");
  },

  // Lấy thông tin người nhận kèm tệp đã gửi và tin nhắn đã ghim, chỉ cho phép với bạn bè
  async getReceiverFriend(userId, receiverId) {
    const sender = orFail(await UserRepository.findContactIds(userId));
    const isFriend = sender.contacts.some((contactId) => contactId.toString() === receiverId);
    if (!isFriend) throw new AppError(403, "Receiver is not in contacts");

    const receiver = orFail(await UserRepository.findById(receiverId), 404, "Receiver not found");
    const isBlockedByReceiver =
      Array.isArray(receiver.blockedUsers) &&
      receiver.blockedUsers.some((id) => id.toString() === userId.toString());

    const fileMessages = await MessageRepository.findFileMessagesBetween(userId, receiverId);
    const files = fileMessages.flatMap((msg) =>
      msg.files.map((file) => ({
        ...file,
        messageId: msg._id,
        sender: msg.senderId,
        createdAt: msg.createdAt,
        messageType: msg.type,
        isImage: msg.type === "image",
      })),
    );

    const pinned = await MessageRepository.findPinnedBetween(userId, receiverId);
    const pinnedMessages = pinned.map((msg) => ({
      _id: msg._id,
      content: msg.content,
      pinnedBy: msg.senderId,
      pinnedAt: msg.updatedAt,
    }));

    return { receiver: pickPublicProfile(receiver), isBlockedByReceiver, files, pinnedMessages };
  },

  // Đặt lại mã kết bạn của chính mình, mã cũ không còn dùng được
  async regenerateCode(userId) {
    const user = orFail(await UserRepository.updateCode(userId, await generateUniqueCode()), 401);
    return { code: user.code };
  },

  // Chặn hoặc bỏ chặn người dùng, báo cho người kia qua socket, trả về trạng thái chặn mới
  async toggleBlock(userId, receiverId) {
    orFail(await UserRepository.existsById(userId));
    orFail(await UserRepository.existsById(receiverId), 404, "Receiver not found");

    const io = getIo();
    if (await UserRepository.isBlocking(userId, receiverId)) {
      await UserRepository.unblockUser(userId, receiverId);
      emitUnBlockedByUser(io, receiverId.toString(), { userId });
      return { blocked: false };
    }
    await UserRepository.blockUser(userId, receiverId);
    emitBlockedByUser(io, receiverId, { userId });
    return { blocked: true };
  },

  // Bật hoặc tắt xác minh thiết bị; tắt thì phải nhập lại mật khẩu và danh sách thiết bị tin cậy bị xóa
  async setDeviceVerification(userId, { enable, password }, meta) {
    assertBoolean(enable, "enable must be a boolean");
    if (!enable) await ReauthService.assertPassword(orFail(await UserRepository.findById(userId)), password);
    const user = omitPrivateFields(orFail(await UserRepository.setDeviceVerification(userId, enable)));
    await SecurityLogService.record({
      eventType: "device_verification_changed",
      userId,
      email: user.email,
      meta,
      success: true,
      metadata: { enabled: enable },
    });
    return user;
  },

  // Bật hoặc tắt cảnh báo đăng nhập; tắt thì phải nhập lại mật khẩu
  async setLoginAlert(userId, { enable, password }, meta) {
    assertBoolean(enable, "enable must be a boolean");
    if (!enable) await ReauthService.assertPassword(orFail(await UserRepository.findById(userId)), password);
    const user = omitPrivateFields(orFail(await UserRepository.setLoginAlert(userId, enable)));
    await SecurityLogService.record({
      eventType: "login_alert_changed",
      userId,
      email: user.email,
      meta,
      success: true,
      metadata: { enabled: enable },
    });
    return user;
  },

  // Tìm người dùng khác theo tên (tối thiểu vài ký tự), không lộ email và mã, kèm trạng thái bạn bè hoặc đang chờ lời mời
  async searchUsers(userId, keyword) {
    if (typeof keyword !== "string" || keyword.trim().length < MIN_SEARCH_LENGTH) {
      throw new AppError(400, `Keyword must be at least ${MIN_SEARCH_LENGTH} characters`);
    }

    const me = await UserRepository.findContactIds(userId);
    const myFriends = me.contacts.map((id) => id.toString());
    const blockedIds = await UserRepository.findBlockedIds(userId);

    const users = await UserRepository.searchByUsername(userId, blockedIds, keyword.trim(), SEARCH_RESULT_LIMIT);
    return Promise.all(
      users.map(async (user) => {
        const isFriend = myFriends.includes(user._id.toString());
        const isPending = isFriend
          ? false
          : await NotificationRepository.existsFriendRequestBetween(userId, user._id);
        return { ...user, isFriend, isPending };
      }),
    );
  },

  // Lưu token FCM của thiết bị để gửi thông báo đẩy
  async addFcmToken(userId, fcmToken) {
    if (!fcmToken) throw new AppError(400, "FCM Token is required");
    orFail(await UserRepository.addFcmToken(userId, fcmToken));
  },
};
