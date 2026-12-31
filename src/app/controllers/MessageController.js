import MessageModel from "../models/MessageModel.js";
import UserModel from "../models/UserModel.js";
import crypto from "crypto";
import { isBlockedBetween } from "../../utils/chatAccess.js";
import { isDoNotDisturb } from "../../utils/presence.js";
import { canShowReadReceipts, toViewerMessage } from "../../utils/messageReceipts.js";
import { MAX_AUDIO_DURATION_SEC, MAX_WAVEFORM_POINTS, getFileKind, getMessageType, parseAudioDuration, parseWaveform } from "../../utils/messageFiles.js";
import { sendPushNotification } from "../helpers/fcmHelper.js";

import {
  emitSendedMessage,
  emitReactedMessage,
  emitStopTypingMessage,
  emitGetUnreadMessages,
  emitUpdateChatList,
  emitRevokeMessage,
  emitPinnedMessage,
  emitReadMessages,
  emitDeleteMessage,
} from "../../utils/socket.js";

// Điều kiện loại bỏ các tin mà người xem đã ẩn hoặc đã xóa cho riêng mình
const hiddenFromUserFilter = (userId) => ({
  deletedBy: { $ne: userId },
  deletedPermanentlyBy: { $ne: userId },
});

const algorithm = "aes-256-cbc";
const secretKey = Buffer.from(process.env.MESSAGE_ENCRYPTION_KEY, "hex"); // parse hex -> 32 bytes

// Encrypt
const encryptMessage = (text) => {
  if (!text) return text;
  const iv = crypto.randomBytes(16); // Tạo IV mới cho mỗi message
  const cipher = crypto.createCipheriv(algorithm, secretKey, iv);
  let encrypted = cipher.update(text, "utf8", "hex");
  encrypted += cipher.final("hex");
  // Lưu cả IV cùng với message để giải mã
  return iv.toString("hex") + ":" + encrypted;
};

// Decrypt
const decryptMessage = (encryptedText) => {
  if (!encryptedText) return encryptedText;

  // Kiểm tra nếu là tin nhắn cũ (chưa mã hóa) - không có format IV:encrypted
  if (!encryptedText.includes(":")) {
    // Tin nhắn cũ chưa mã hóa, trả về nguyên bản
    return encryptedText;
  }

  try {
    const parts = encryptedText.split(":");
    if (parts.length < 2) {
      // Format không đúng, trả về nguyên bản
      return encryptedText;
    }

    const ivHex = parts.shift();
    const encrypted = parts.join(":");

    // Validate IV length (should be 32 hex chars = 16 bytes)
    if (ivHex.length !== 32) {
      // IV không đúng độ dài, có thể là tin nhắn cũ
      return encryptedText;
    }

    const iv = Buffer.from(ivHex, "hex");
    const decipher = crypto.createDecipheriv(algorithm, secretKey, iv);
    let decrypted = decipher.update(encrypted, "hex", "utf8");
    decrypted += decipher.final("utf8");
    return decrypted;
  } catch (error) {
    // Nếu giải mã thất bại, có thể là tin nhắn cũ chưa mã hóa
    console.log(
      "Decryption failed, returning original text (likely old unencrypted message)",
    );
    return encryptedText;
  }
};

// Người dùng có đang bật xác nhận đã đọc hay không, dùng khi cần che isRead của tin họ gửi
const loadShowsReceipts = async (userId) =>
  canShowReadReceipts(await UserModel.findById(userId).select("privacy").lean());

// Giới hạn độ dài tin nhắn, số tin mỗi trang lịch sử và độ dài từ khóa tìm kiếm và cảm xúc
const MAX_MESSAGE_LENGTH = 4000;
const MAX_PAGE_SIZE = 100;
const MAX_KEYWORD_LENGTH = 100;
const MAX_REACTION_LENGTH = 20;

// Đổi giá trị query sang số nguyên trong khoảng cho phép, giá trị sai dùng mặc định
const toBoundedInt = (value, { min, max, fallback }) => {
  const number = Number.parseInt(value, 10);
  return Number.isNaN(number) ? fallback : Math.min(Math.max(number, min), max);
};

export const sendMessage = async (req, res) => {
  const userId = req.user._id;
  const { receiverId } = req.params;
  const { content } = req.body;
  const io = req.app.get("io");

  try {
    // 1. Kiểm tra sender & receiver tồn tại song song
    const [sender, receiver] = await Promise.all([
      UserModel.findById(userId).lean(),
      UserModel.findById(receiverId).lean(),
    ]);

    if (!sender) {
      return res
        .status(404)
        .json({ success: false, message: "Sender not found" });
    }

    if (!receiver) {
      return res
        .status(404)
        .json({ success: false, message: "Receiver not found" });
    }

    // 2. Kiểm tra bạn bè
    const isFriend =
      Array.isArray(sender.contacts) &&
      sender.contacts.some((id) => id.toString() === receiverId.toString());
    if (!isFriend) {
      return res.status(403).json({
        success: false,
        message: "Receiver is not in your contacts",
      });
    }

    // 3. Kiểm tra block (cả 2 chiều)
    const senderBlocked =
      Array.isArray(sender.blockedUsers) &&
      sender.blockedUsers.some((id) => id.toString() === receiverId.toString());
    const receiverBlocked =
      Array.isArray(receiver.blockedUsers) &&
      receiver.blockedUsers.some((id) => id.toString() === userId.toString());

    if (senderBlocked || receiverBlocked) {
      return res.status(403).json({
        success: false,
        message: "You can't reply to this conversation.",
      });
    }

    // Nội dung phải là chuỗi và không quá dài
    if (content !== undefined && content !== null) {
      if (typeof content !== "string" || content.length > MAX_MESSAGE_LENGTH) {
        return res.status(400).json({
          success: false,
          message: `Content must be a string up to ${MAX_MESSAGE_LENGTH} characters`,
        });
      }
    }

    // 4. Xử lý file upload (nếu có)
    let filesData = [];
    if (req.files && req.files.length > 0) {
      const durationSec = parseAudioDuration(req.body.durationSec);
      if (durationSec === null) {
        return res.status(400).json({
          success: false,
          message: `durationSec must be a number between 0 and ${MAX_AUDIO_DURATION_SEC}`,
        });
      }
      const waveform = parseWaveform(req.body.waveform);
      if (waveform === null) {
        return res.status(400).json({
          success: false,
          message: `waveform must be a JSON array of 1 to ${MAX_WAVEFORM_POINTS} numbers between 0 and 100`,
        });
      }
      filesData = req.files.map((file) => {
        const sizeMB = (file.size / (1024 * 1024)).toFixed(2);
        const type = getFileKind(file.mimetype);
        return {
          originalName: file.originalname,
          fileUrl: file.path,
          type,
          sizeMB: Number(sizeMB),
          // Thời lượng chỉ gắn cho tin thoại gồm đúng một tệp âm thanh
          ...(type === "audio" && req.files.length === 1 && durationSec !== undefined ? { durationSec } : {}),
          ...(type === "audio" && req.files.length === 1 && waveform !== undefined ? { waveform } : {}),
        };
      });
    }

    // 5. Kiểm tra nội dung tin nhắn
    if (!filesData.length && (!content || content.trim() === "")) {
      return res.status(400).json({
        success: false,
        message: "Message content is required",
      });
    }

    // 6. Xác định type của message từ tệp đính kèm, không nhận type do client gửi để không giả tin cuộc gọi
    const messageType = getMessageType(filesData);

    // 7. Thực hiện các truy vấn phụ trợ song song: 
    // Lấy tin nhắn cuối để check showAvatar và đếm unreadCount
    const [lastMessage, unreadCount] = await Promise.all([
      MessageModel.findOne({
        $or: [
          { senderId: userId, receiverId },
          { senderId: receiverId, receiverId: userId },
        ],
      })
        .sort({ createdAt: -1 })
        .select("senderId")
        .lean(),
      MessageModel.countDocuments({
        senderId: userId,
        receiverId: receiverId,
        isRead: false,
      }),
    ]);

    const showAvatar =
      !lastMessage || lastMessage.senderId.toString() !== userId.toString();

    // 8. Tạo và lưu message
    const message = new MessageModel({
      senderId: userId,
      receiverId,
      content: content ? encryptMessage(content) : null,
      files: filesData,
      type: messageType,
      isRead: false,
    });

    await message.save();

    // 9. Prepare payload (dùng thông tin đã có từ sender/receiver để tránh populate thêm)
    const payload = {
      _id: message._id,
      senderId: {
        _id: sender._id,
        username: sender.username,
        avatar: sender.avatar,
        status: sender.status,
      },
      receiverId: {
        _id: receiver._id,
        username: receiver.username,
        avatar: receiver.avatar,
        status: receiver.status,
      },
      content: content, // Content gốc chưa mã hóa để gửi socket cho nhanh
      type: message.type,
      files: message.files,
      createdAt: message.createdAt,
      showAvatar,
    };

    // 10. Emit socket realtime
    // Emit to receiver
    emitSendedMessage(io, receiverId.toString(), payload);
    emitStopTypingMessage(io, receiverId.toString(), userId);
    emitGetUnreadMessages(io, receiverId.toString(), message);
    emitUpdateChatList(io, receiverId.toString(), {
      partnerId: payload.senderId._id,
      lastMessage: payload,
      unreadCount: unreadCount + 1, // +1 vì tin nhắn này vừa mới lưu
    });

    // 11. Gửi Push Notification qua FCM, bỏ qua khi người nhận đang không làm phiền
    if (!isDoNotDisturb(receiver)) {
      sendPushNotification(receiverId, {
        title: sender.username,
        body: content || (messageType === "audio" ? "Tin nhắn thoại" : filesData.length > 0 ? "Đã gửi tệp đính kèm" : "Tin nhắn mới"),
        data: {
          type: "new_message",
          senderId: userId.toString(),
          senderName: sender.username,
        },
      });
    }

    return res.status(201).json({
      success: true,
      message: "Message sent successfully",
      data: payload,
    });

  } catch (error) {
    console.error("❌ sendMessage error:", error);
    return res.status(500).json({ success: false, message: error.message });
  }
};


export const getMessage = async (req, res) => {
  const userId = req.user._id;
  const { receiverId } = req.params;
  const { page = 1, limit = 30 } = req.query;

  try {
    // Kiểm tra người gửi
    const sender = await UserModel.findById(userId).select("_id privacy");
    if (!sender) {
      return res
        .status(404)
        .json({ success: false, message: "Sender not found" });
    }
    const showsReceipts = canShowReadReceipts(sender);

    // Kiểm tra người nhận
    const receiver = await UserModel.findById(receiverId).select("_id");
    if (!receiver) {
      return res
        .status(404)
        .json({ success: false, message: "Receiver not found" });
    }

    const pageNum = toBoundedInt(page, { min: 1, max: 100000, fallback: 1 });
    const limitNum = toBoundedInt(limit, { min: 1, max: MAX_PAGE_SIZE, fallback: 30 });
    const skip = (pageNum - 1) * limitNum;

    // Lấy tin nhắn với pagination (mới nhất trước)
    const messages = await MessageModel.find({
      $or: [
        { senderId: userId, receiverId },
        { senderId: receiverId, receiverId: userId },
      ],
      ...hiddenFromUserFilter(userId),
    })
      .populate([
        { path: "senderId", select: "_id username avatar" },
        { path: "emoji.userId", select: "_id username avatar" },
      ])
      .sort({ createdAt: -1 }) // mới nhất trước
      .skip(skip)
      .limit(limitNum)
      .lean();

    // Đếm tổng số tin nhắn để xác định có còn tin nhắn cũ hơn không
    const totalMessages = await MessageModel.countDocuments({
      $or: [
        { senderId: userId, receiverId },
        { senderId: receiverId, receiverId: userId },
      ],
      ...hiddenFromUserFilter(userId),
    });

    // Đảo lại để client hiển thị từ cũ → mới
    const reversed = messages.reverse();

    const data = reversed.map((m, idx) => {
      const next = idx < reversed.length - 1 ? reversed[idx + 1] : null;
      const showAvatar =
        !next || next.senderId._id.toString() !== m.senderId._id.toString();
      return {
        ...toViewerMessage(m, userId, showsReceipts),
        showAvatar,
        content: m.content ? decryptMessage(m.content) : null,
      };
    });

    const hasMore = skip + limitNum < totalMessages;

    return res.status(200).json({
      success: true,
      message: "Get messages success",
      data,
      pagination: {
        page: pageNum,
        limit: limitNum,
        total: totalMessages,
        hasMore,
      },
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error?.message });
  }
};

export const recentChatList = async (req, res) => {
  const userId = req.user._id;

  try {
    const user = await UserModel.findById(userId);
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    // Lấy tất cả tin nhắn liên quan đến user
    const messages = await MessageModel.find({
      $or: [{ senderId: userId }, { receiverId: userId }],
      ...hiddenFromUserFilter(userId),
    })
      .sort({ createdAt: -1 }) // tin mới nhất trước
      .populate("senderId", "_id username avatar status")
      .populate("receiverId", "_id username avatar status")
      .lean();

    // Gom theo partner
    const chatMap = new Map();

    messages.forEach((msg) => {
      const partner =
        msg.senderId._id.toString() === userId.toString()
          ? msg.receiverId
          : msg.senderId;

      const partnerId = partner._id.toString();

      // Chỉ lấy tin nhắn mới nhất của mỗi partner
      if (!chatMap.has(partnerId)) {
        chatMap.set(partnerId, msg); // Lưu trực tiếp tin nhắn
      }
    });

    const recentChats = Array.from(chatMap.values()).map((chat) => {
      const partnerId =
        chat.senderId._id.toString() === userId.toString()
          ? chat.receiverId._id.toString()
          : chat.senderId._id.toString();

      // Đếm số tin chưa đọc từ partner đó gửi cho user hiện tại
      const unreadCount = messages.filter(
        (m) =>
          m.senderId._id.toString() === partnerId &&
          m.receiverId._id.toString() === userId.toString() &&
          !m.isRead,
      ).length;

      return {
        ...toViewerMessage(chat, userId, canShowReadReceipts(user)),
        content: chat.content ? decryptMessage(chat.content) : null, // Giải mã content cho chat list
        unreadCount, // thêm số tin chưa đọc
      };
    });

    // Sắp xếp lại theo thời gian
    recentChats.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

    return res.status(200).json({
      success: true,
      message: "Recent chat list fetched successfully",
      data: recentChats,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const reactMessage = async (req, res) => {
  const userId = req.user._id;
  const { messageId } = req.params;
  const { icon } = req.body;

  // Cảm xúc phải là chuỗi ngắn, rỗng nghĩa là gỡ cảm xúc
  if (icon && (typeof icon !== "string" || icon.length > MAX_REACTION_LENGTH)) {
    return res.status(400).json({ success: false, message: "Invalid reaction" });
  }

  try {
    const user = await UserModel.findById(userId).select("_id username avatar privacy");
    if (!user)
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    const showsReceipts = canShowReadReceipts(user);

    const message = await MessageModel.findById(messageId);
    if (!message)
      return res
        .status(404)
        .json({ success: false, message: "Message not found" });

    const isParticipant =
      message.senderId.toString() === userId.toString() ||
      message.receiverId?.toString() === userId.toString();
    if (!isParticipant) {
      return res
        .status(403)
        .json({ success: false, message: "Not allowed to react this message" });
    }

    const peerId =
      message.senderId.toString() === userId.toString()
        ? message.receiverId
        : message.senderId;
    if (await isBlockedBetween(userId, peerId)) {
      return res
        .status(403)
        .json({ success: false, message: "You can't react in this conversation" });
    }

    const io = req.app.get("io");
    const targetUserId =
      message.senderId.toString() === userId.toString()
        ? message.receiverId
        : message.senderId;

    // Nếu không có icon => xóa reaction của user
    if (!icon) {
      await MessageModel.updateOne(
        { _id: messageId },
        { $pull: { emoji: { userId } } },
      );

      const updated = await MessageModel.findById(messageId).populate(
        "emoji.userId",
        "_id username avatar",
      );

      emitReactedMessage(io, targetUserId, {
        messageId,
        emoji: updated.emoji, // luôn gửi full array emoji
      });

      return res.status(200).json({
        success: true,
        message: "Reaction removed",
        data: toViewerMessage(updated, userId, showsReceipts),
      });
    }

    // Kiểm tra user đã react chưa
    const existing = message.emoji.find(
      (e) => e.userId.toString() === userId.toString(),
    );

    if (existing) {
      // Cập nhật icon
      await MessageModel.updateOne(
        { _id: messageId, "emoji.userId": userId },
        { $set: { "emoji.$.icon": icon } },
      );
    } else {
      // Thêm mới reaction
      await MessageModel.updateOne(
        { _id: messageId },
        { $push: { emoji: { userId, icon } } },
      );
    }

    const updated = await MessageModel.findById(messageId).populate(
      "emoji.userId",
      "_id username avatar",
    );

    emitReactedMessage(io, targetUserId, {
      messageId,
      emoji: updated.emoji, // Luôn là mảng
    });

    return res.status(200).json({
      success: true,
      message: "Reaction added successfully",
      data: toViewerMessage(updated, userId, showsReceipts),
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message || "Internal server error",
    });
  }
};

export const unreadMessage = async (req, res) => {
  const userId = req.user._id;
  try {
    // 1. Kiểm tra user tồn tại
    const user = await UserModel.findById(userId);
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    // 2. Lấy toàn bộ tin nhắn chưa đọc gửi cho user này
    const unreadMessages = await MessageModel.find({
      receiverId: userId,
      isRead: false,
    })
      .populate("senderId", "_id username avatar") // lấy info người gửi
      .populate("receiverId", "_id username avatar") // lấy info người nhận
      .sort({ createdAt: -1 }); // sắp xếp mới nhất lên đầu

    // 3. Trả về dữ liệu
    return res.status(200).json({
      success: true,
      message: "Get unread messages success",
      data: unreadMessages,
      total: unreadMessages.length,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const readMessage = async (req, res) => {
  const userId = req.user._id;
  const senderId = req.params.senderId;

  try {
    // Kiểm tra user và sender tồn tại
    const user = await UserModel.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    const sender = await UserModel.findById(senderId);
    if (!sender) {
      return res.status(404).json({
        success: false,
        message: "Sender not found",
      });
    }

    // 📌 Cập nhật tất cả tin nhắn chưa đọc từ sender → đã đọc; luôn đặt isRead để đếm tin chưa đọc đúng, còn receiptHidden ghi nhớ người đọc đã tắt xác nhận để che với người gửi
    const readerShowsReceipts = canShowReadReceipts(user);
    const readResult = await MessageModel.updateMany(
      {
        senderId: senderId,
        receiverId: userId,
        isRead: false,
      },
      { $set: { isRead: true, receiptHidden: !readerShowsReceipts } },
    );

    // Báo cho người gửi biết tin của họ đã được đọc, chỉ khi có tin đổi trạng thái và cả hai bên đều bật xác nhận đã đọc
    if (
      readResult.modifiedCount > 0 &&
      readerShowsReceipts &&
      canShowReadReceipts(sender)
    ) {
      emitReadMessages(req.app.get("io"), senderId, {
        readerId: userId.toString(),
        readAt: new Date().toISOString(),
      });
    }

    // 📌 Lấy lại tất cả tin nhắn chưa đọc còn lại (từ người khác)
    const remainingUnreadMessages = await MessageModel.find({
      receiverId: userId,
      isRead: false,
    })
      .populate("senderId", "_id username avatar")
      .populate("receiverId", "_id username avatar")
      .sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      message: "Marked messages as read",
      data: remainingUnreadMessages,
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Ẩn tin nhắn cho riêng mình
export const revokeMessageForSelf = async (req, res) => {
  try {
    const userId = req.user._id;
    const { messageId } = req.params;

    const message = await MessageModel.findById(messageId);
    if (!message) {
      return res
        .status(404)
        .json({ success: false, message: "Message not found" });
    }

    // Check quyền: chỉ cho phép sender hoặc receiver ẩn
    if (
      message.senderId.toString() !== userId.toString() &&
      message.receiverId.toString() !== userId.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to hide this message",
      });
    }

    // Nếu chưa có thì thêm user vào deletedBy
    const deletedByStr = (message.deletedBy || []).map((id) => id.toString());
    if (!deletedByStr.includes(userId.toString())) {
      message.deletedBy.push(userId);
      await message.save();
    }

    // populate thêm nếu cần (senderId, receiverId) để client dùng được luôn
    const updatedMessage = await MessageModel.findById(messageId)
      .populate("senderId", "_id username avatar")
      .populate("receiverId", "_id username avatar");

    return res.status(200).json({
      success: true,
      message: "Message hidden for you",
      data: toViewerMessage(updatedMessage, userId, await loadShowsReceipts(userId)),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Thu hồi tin nhắn cho cả hai
export const revokeMessageForBoth = async (req, res) => {
  try {
    const userId = req.user._id;
    const { messageId } = req.params;

    const message = await MessageModel.findById(messageId);
    if (!message) {
      return res
        .status(404)
        .json({ success: false, message: "Message not found" });
    }

    // Chỉ cho phép người gửi thu hồi
    if (message.senderId.toString() !== userId.toString()) {
      return res
        .status(403)
        .json({ success: false, message: "You can't revoke this message" });
    }

    if (message.isRevoked) {
      return res
        .status(400)
        .json({ success: false, message: "Message already revoked" });
    }

    // 🔹 Cập nhật trạng thái và nội dung (mã hóa nội dung thu hồi)
    message.isRevoked = true;
    message.content = encryptMessage("Tin nhắn đã được thu hồi");
    message.files = []; // nếu muốn xoá file đính kèm khi thu hồi
    await message.save();

    await message.populate("senderId", "_id username avatar status");
    await message.populate("receiverId", "_id username avatar status");

    const io = req.app.get("io");

    // Emit cho cả 2 bên để cập nhật UI tin nhắn (với content đã giải mã)
    emitRevokeMessage(io, message.receiverId._id.toString(), {
      messageId,
      isRevoked: true,
      content: decryptMessage(message.content),
    });

    emitRevokeMessage(io, userId.toString(), {
      messageId,
      isRevoked: true,
      content: decryptMessage(message.content),
    });

    // 🔹 Cập nhật chatList cho cả 2 bên (với content đã giải mã)
    const chatListPayload = {
      _id: message._id,
      senderId: message.senderId,
      receiverId: message.receiverId,
      content: decryptMessage(message.content),
      type: "text",
      files: [],
      createdAt: message.createdAt,
      showAvatar: true,
      isRevoked: true,
    };

    // Người nhận
    emitUpdateChatList(io, message.receiverId._id.toString(), {
      partnerId: message.senderId._id.toString(),
      lastMessage: chatListPayload,
      unreadCount: 0,
    });

    // Người gửi
    emitUpdateChatList(io, userId.toString(), {
      partnerId: message.receiverId._id.toString(),
      lastMessage: chatListPayload,
      unreadCount: 0,
    });

    return res.status(200).json({
      success: true,
      message: "Message revoked for both",
      data: toViewerMessage(message, userId, await loadShowsReceipts(userId)),
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteMessage = async (req, res) => {
  const userId = req.user._id;
  const { messageId } = req.params;

  try {
    const message = await MessageModel.findById(messageId);
    if (!message) {
      return res
        .status(404)
        .json({ success: false, message: "Message not found" });
    }

    // Chỉ người trong cuộc trò chuyện mới được xóa
    if (
      message.senderId.toString() !== userId.toString() &&
      message.receiverId?.toString() !== userId.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: "You are not allowed to delete this message",
      });
    }

    // Chỉ cho phép nếu tin đã bị thu hồi hoặc người này đã ẩn nó trước đó
    const hiddenByUser = (message.deletedBy || []).some(
      (id) => id.toString() === userId.toString(),
    );
    if (!message.isRevoked && !hiddenByUser) {
      return res.status(400).json({
        success: false,
        message: "Message must be revoked before it can be deleted permanently",
      });
    }

    // Đảm bảo field tồn tại
    if (!message.deletedPermanentlyBy) {
      message.deletedPermanentlyBy = [];
    }

    // Thêm userId nếu chưa có
    const arr = message.deletedPermanentlyBy.map((id) => id.toString());
    if (!arr.includes(userId.toString())) {
      message.deletedPermanentlyBy.push(userId);
      await message.save();
    }

    // Báo cho các tab khác của người xóa để ẩn tin ngay
    const io = req.app.get("io");
    emitDeleteMessage(io, userId.toString(), { messageId });

    // Nếu cả sender và receiver đều đã xóa => xóa hẳn khỏi DB
    if (
      message.deletedPermanentlyBy.includes(message.senderId.toString()) &&
      message.deletedPermanentlyBy.includes(message.receiverId.toString())
    ) {
      await MessageModel.findByIdAndDelete(messageId);
      return res.status(200).json({
        success: true,
        message: "Message permanently deleted from DB",
      });
    }

    return res.status(200).json({
      success: true,
      message: "Message deleted for you",
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

export const deleteAllMessage = async (req, res) => {
  const userId = req.user._id;
  const { receiverId } = req.params;

  try {
    // kiểm tra user tồn tại
    const user = await UserModel.findById(userId);
    if (!user) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    // xóa tất cả tin nhắn giữa userId và receiverId (2 chiều)
    await MessageModel.deleteMany({
      $or: [
        { senderId: userId, receiverId },
        { senderId: receiverId, receiverId: userId },
      ],
    });

    return res.status(200).json({
      success: true,
      message: "All messages have been deleted successfully",
    });
  } catch (error) {
    console.error("❌ deleteAllMessage error:", error);
    return res.status(500).json({
      success: false,
      message: error.message,
    });
  }
};

// Số kết quả tối đa mỗi lần tìm kiếm
const MAX_SEARCH_RESULTS = 50;

// Tìm tin có chữ (kể cả chú thích của ảnh, tệp) trong hội thoại với một người; nội dung mã hóa nên phải giải mã rồi so khớp chuỗi con, không dùng regex để tránh khóa tìm kiếm bị hiểu là biểu thức
export const searchMessage = async (req, res) => {
  const userId = req.user._id;
  const { receiverId } = req.params;
  const keyword = typeof req.body.keyword === "string" ? req.body.keyword.trim() : "";

  try {
    if (!keyword || keyword.length > MAX_KEYWORD_LENGTH) {
      return res.status(400).json({
        success: false,
        message: `Keyword is required and must be up to ${MAX_KEYWORD_LENGTH} characters`,
      });
    }

    // Duyệt tin từ mới đến cũ bằng cursor và dừng ngay khi đủ kết quả, không nạp cả hội thoại vào bộ nhớ
    const cursor = MessageModel.find({
      $or: [
        { senderId: userId, receiverId },
        { senderId: receiverId, receiverId: userId },
      ],
      isRevoked: { $ne: true },
      content: { $nin: [null, ""] },
      ...hiddenFromUserFilter(userId),
    })
      .sort({ createdAt: -1 })
      .select("_id senderId receiverId content createdAt")
      .lean()
      .cursor();

    const lowerKeyword = keyword.toLowerCase();
    const matchedMessages = [];
    for await (const msg of cursor) {
      const content = decryptMessage(msg.content);
      if (!content.toLowerCase().includes(lowerKeyword)) continue;
      matchedMessages.push({ ...msg, content });
      if (matchedMessages.length >= MAX_SEARCH_RESULTS) break;
    }

    return res.status(200).json({
      success: true,
      count: matchedMessages.length,
      messages: matchedMessages,
    });
  } catch (error) {
    console.error("❌ searchMessage error:", error);
    return res.status(500).json({ success: false, message: "Server error" });
  }
};

export const pinnedMessage = async (req, res) => {
  const userId = req.user._id;
  const { messageId } = req.params;

  try {
    // 1. Tìm user
    const sender = await UserModel.findById(userId);
    if (!sender) {
      return res
        .status(404)
        .json({ success: false, message: "User not found" });
    }

    // 2. Tìm message
    const message = await MessageModel.findById(messageId);
    if (!message) {
      return res
        .status(404)
        .json({ success: false, message: "Message not found" });
    }

    // 3. Kiểm tra user có quyền pin (phải là sender hoặc receiver)
    if (
      message.senderId.toString() !== userId.toString() &&
      message.receiverId.toString() !== userId.toString()
    ) {
      return res.status(403).json({
        success: false,
        message: "Not authorized to pin this message",
      });
    }

    const pinPeerId =
      message.senderId.toString() === userId.toString()
        ? message.receiverId
        : message.senderId;
    if (await isBlockedBetween(userId, pinPeerId)) {
      return res.status(403).json({
        success: false,
        message: "You can't pin in this conversation",
      });
    }

    // 4. Toggle pin/unpin
    message.isPinned = !message.isPinned;
    await message.save();

    const payload = {
      _id: messageId,
      receiverId: message.receiverId,
      senderId: message.senderId,
      isPinned: message.isPinned,
    };
    // gửi realtime cho cả sender và receiver
    const io = req.app.get("io");
    emitPinnedMessage(io, message.receiverId.toString(), payload);
    emitPinnedMessage(io, message.senderId.toString(), payload);

    return res.status(200).json({
      success: true,
      data: toViewerMessage(message, userId, canShowReadReceipts(sender)),
      message: message.isPinned
        ? "Message pinned successfully"
        : "Message unpinned successfully",
    });
  } catch (error) {
    return res.status(500).json({
      success: false,
      message: "Server error",
      error: error.message,
    });
  }
};
