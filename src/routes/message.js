import express from 'express';

import {
  sendMessage,
  getMessage,
  recentChatList,
  reactMessage,
  unreadMessage,
  readMessage,
  revokeMessageForBoth,
  revokeMessageForSelf,
  deleteMessage,
  searchMessage,
  pinnedMessage,
  deleteAllMessage,
  // createCallMessage,
} from '../app/controllers/MessageController.js';
import { verifyToken } from '../middlewares/verify.js';
import { isObjectIdString } from '../utils/chatAccess.js';
import { createRateLimiter } from '../middlewares/rateLimit.js';
import { requireChatPartner } from '../middlewares/requireChatPartner.js';
import { uploadChatFiles } from '../middlewares/upload.js';

const router = express.Router();

// Giới hạn tần suất theo người dùng cho các route tốn tài nguyên
const sendLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 60, message: 'Too many messages, please slow down' });
const searchLimiter = createRateLimiter({ windowMs: 60 * 1000, max: 20, message: 'Too many searches, please try again later' });

// Mọi tham số id trong đường dẫn phải là ObjectId hợp lệ, id sai trả 400 thay vì lỗi 500 của Mongoose
const validateIdParam = (req, res, next, value) =>
  isObjectIdString(value)
    ? next()
    : res.status(400).json({ success: false, message: "Invalid id" });
['messageId', 'receiverId', 'senderId'].forEach((name) => router.param(name, validateIdParam));

router.get('/unread', verifyToken, unreadMessage);
router.get('/recent', verifyToken, recentChatList);
router.get('/:receiverId', verifyToken, getMessage);
// router.post('/call/:receiverId', verifyToken, createCallMessage);
router.put('/read/:senderId', verifyToken, readMessage);
router.put('/react/:messageId', verifyToken, reactMessage);
router.delete('/delete/:messageId', verifyToken, deleteMessage);
router.delete('/delete-all/:receiverId', verifyToken, deleteAllMessage);
router.post('/search/:receiverId', verifyToken, searchLimiter, searchMessage);
router.post('/pinned/:messageId', verifyToken, pinnedMessage);
router.post('/revoke/single/:messageId', verifyToken, revokeMessageForSelf);
router.post('/revoke/both/:messageId', verifyToken, revokeMessageForBoth);
router.post('/send/:receiverId', verifyToken, sendLimiter, requireChatPartner, uploadChatFiles, sendMessage);

export default router;
