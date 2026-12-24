import UserModel from '../models/UserModel.js';
import NotificationModel from '../models/NotificationModel.js';
import MessageModel from '../models/MessageModel.js';

import { emitAddedContact } from '../../utils/socket.js';
import { AppError } from '../../utils/AppError.js';
import { escapeRegex } from '../../utils/escapeRegex.js';
import { assertObjectId, isNonEmptyString } from '../../utils/validators.js';

// Kiểm tra hai người có chặn nhau theo bất kỳ chiều nào không
const isBlockedEitherWay = (userA, userB) => {
  const hasBlocked = (owner, target) => (owner.blockedUsers ?? []).some((id) => id.toString() === target._id.toString());
  return hasBlocked(userA, userB) || hasBlocked(userB, userA);
};

// Tìm người nhận theo id (chọn từ kết quả tìm kiếm), theo mã hoặc theo email kèm username, chỉ nhận chuỗi để chặn object dùng tấn công truy vấn
const findReceiver = async ({ email, username, code, receiverId }) => {
  if (receiverId !== undefined) {
    assertObjectId(receiverId, 'Invalid receiver id');
    return UserModel.findById(receiverId);
  }
  if (isNonEmptyString(code)) return UserModel.findOne({ code: code.trim() });
  if (isNonEmptyString(email) && isNonEmptyString(username)) {
    return UserModel.findOne({ email: email.trim(), username: username.trim() });
  }
  throw new AppError(400, 'Please provide a receiver id, a code, or both email and username');
};

export const groupedContacts = (user) => {
  const groupedContacts = {};
  user.contacts.forEach((contact) => {
    const letter = contact.username.charAt(0).toUpperCase();
    if (!groupedContacts[letter]) {
      groupedContacts[letter] = [];
    }
    groupedContacts[letter].push({
      _id: contact._id,
      username: contact.username,
      avatar: contact.avatar,
    });
  });

  const result = Object.keys(groupedContacts)
    .sort()
    .map((letter) => ({
      contactLetter: letter,
      contactList: groupedContacts[letter],
    }));
  return result;
};

export const getContacts = async (req, res) => {
  const userId = req.user._id;
  try {
    const user = await UserModel.findById(userId).populate('contacts', '_id username avatar');
    if (!user) {
      return res.status(400).json({ success: false, message: 'User not found' });
    }

    const result = groupedContacts(user);

    return res.status(200).json({
      success: true,
      message: 'Get contacts successful',
      data: result,
    });
  } catch (error) {
    return res.status(500).json({ success: false, message: error.message });
  }
};

// Gửi lời mời kết bạn; chặn tự thêm mình, đã là bạn, bị chặn hai chiều, gửi trùng và gửi ngược chiều
export const addContact = async (req, res, next) => {
  try {
    const sender = await UserModel.findById(req.user._id);
    if (!sender) throw new AppError(401, "You're not authenticated");

    const receiver = await findReceiver(req.body);
    // Bị chặn hai chiều trả về y như không tìm thấy để không lộ việc chặn
    if (!receiver || isBlockedEitherWay(sender, receiver)) {
      throw new AppError(404, 'Invalid email/username or code');
    }
    if (receiver._id.toString() === sender._id.toString()) {
      throw new AppError(400, 'You cannot add yourself as a contact');
    }
    if (sender.contacts.some((id) => id.toString() === receiver._id.toString())) {
      throw new AppError(400, 'This user is already in your contacts.');
    }

    // Lời mời còn chờ ở bất kỳ chiều nào đều chặn gửi mới, dù người nhận đã xem hay chưa
    const pendingRequest = await NotificationModel.findOne({
      type: 'friend_request',
      $or: [
        { sender: sender._id, receiver: receiver._id },
        { sender: receiver._id, receiver: sender._id },
      ],
    });
    if (pendingRequest) {
      const sentByMe = pendingRequest.sender.toString() === sender._id.toString();
      throw new AppError(400, sentByMe ? 'Friend request already sent.' : 'This user has already sent you a friend request.');
    }

    const notification = new NotificationModel({ sender: sender._id, receiver: receiver._id, type: 'friend_request' });
    try {
      await notification.save();
    } catch (error) {
      // Hai yêu cầu gửi đồng thời, yêu cầu sau vi phạm chỉ mục duy nhất
      if (error.code === 11000) throw new AppError(400, 'Friend request already sent.');
      throw error;
    }

    await UserModel.findByIdAndUpdate(receiver._id, { $push: { notifications: notification._id } });

    const io = req.app.get('io');
    emitAddedContact(io, receiver._id, {
      _id: notification._id,
      type: notification.type,
      isRead: notification.isRead,
      createdAt: notification.createdAt,
      sender: { _id: sender._id, username: sender.username, avatar: sender.avatar },
    });

    return res.status(200).json({ success: true, message: 'Friend request sent successfully' });
  } catch (error) {
    return next(error);
  }
};

// Chấp nhận hoặc từ chối lời mời; người gửi lấy từ chính thông báo và thông báo phải gửi đến người đang đăng nhập
export const responseContact = async (req, res, next) => {
  const userId = req.user._id;
  const { status, notificationId } = req.body;

  try {
    assertObjectId(notificationId, 'Invalid notification id');

    const receiver = await UserModel.findById(userId);
    if (!receiver) throw new AppError(401, "You're not authenticated");

    const notification = await NotificationModel.findById(notificationId);
    const isMyFriendRequest =
      notification && notification.type === 'friend_request' && notification.receiver.toString() === userId.toString();
    if (!isMyFriendRequest) throw new AppError(404, 'Friend request notification not found');

    const senderId = notification.sender;
    const sender = await UserModel.findById(senderId);
    if (!sender) throw new AppError(404, 'Sender not found');

    if (status === 'success') {
      if (isBlockedEitherWay(receiver, sender)) throw new AppError(403, 'You cannot accept this request');

      await UserModel.findByIdAndUpdate(senderId, { $addToSet: { contacts: userId } });
      await UserModel.findByIdAndUpdate(userId, { $addToSet: { contacts: senderId } });

      const io = req.app.get('io');
      io.to(senderId.toString()).emit('contactAccepted');
    }

    await NotificationModel.findByIdAndDelete(notificationId);
    await UserModel.findByIdAndUpdate(userId, { $pull: { notifications: notification._id } });

    return res.status(200).json({
      success: true,
      message: `Contact request has been ${status === 'success' ? 'accepted' : 'denied'}`,
    });
  } catch (error) {
    return next(error);
  }
};

// Tìm trong danh bạ theo từ khóa, từ khóa được thoát ký tự đặc biệt trước khi đưa vào truy vấn
export const searchContacts = async (req, res, next) => {
  const { keyword } = req.query; // FE gửi ?keyword=abc
  try {
    if (!isNonEmptyString(keyword)) throw new AppError(400, 'Keyword is required');

    const user = await UserModel.findById(req.user._id).populate({
      path: 'contacts',
      match: { username: { $regex: escapeRegex(keyword.trim()), $options: 'i' } },
      select: '_id username avatar',
    });
    if (!user) throw new AppError(400, 'User not found');

    return res.status(200).json({ success: true, data: groupedContacts(user) });
  } catch (error) {
    return next(error);
  }
};

// DELETE /contacts/delete/:contactId, chỉ xóa được người đang có trong danh bạ của mình
export const deleteContact = async (req, res, next) => {
  const userId = req.user._id;
  const { contactId } = req.params;

  try {
    assertObjectId(contactId, 'Invalid contact id');

    const user = await UserModel.findById(userId);
    if (!user) throw new AppError(404, 'User not found');
    if (!user.contacts.some((id) => id.toString() === contactId)) {
      throw new AppError(404, 'Contact not found');
    }

    // Xóa contact ở cả hai phía
    await UserModel.findByIdAndUpdate(userId, { $pull: { contacts: contactId } });
    await UserModel.findByIdAndUpdate(contactId, { $pull: { contacts: userId } });

    // Xóa tất cả tin nhắn giữa hai user (2 chiều)
    await MessageModel.deleteMany({
      $or: [
        { senderId: userId, receiverId: contactId },
        { senderId: contactId, receiverId: userId },
      ],
    });

    const io = req.app.get('io');
    io.to(contactId.toString()).emit('contactDeleted');

    const updatedUser = await UserModel.findById(userId).populate('contacts', '_id username avatar');

    return res.status(200).json({
      success: true,
      message: 'Contact deleted successfully',
      data: groupedContacts(updatedUser),
    });
  } catch (error) {
    return next(error);
  }
};
