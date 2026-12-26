import UserModel from "../models/UserModel.js";
import { getCallOf } from "../../socket/callRegistry.js";
import { createJoinToken } from "../../services/LiveKitService.js";
import { MessageRepository } from "../../repositories/MessageRepository.js";
import { AppError } from "../../utils/AppError.js";

// Số cuộc gọi gần nhất trả về cho tab lịch sử
const CALL_HISTORY_LIMIT = 50;

// Cấp token vào phòng cho người đang thuộc một cuộc gọi: người gọi vào được ngay, người nhận chỉ vào được sau khi đã trả lời để không nghe lén khi chưa nhận máy
export const createCallToken = async (req, res) => {
  const userId = String(req.user._id);
  const { roomId } = req.body;

  const call = getCallOf(userId);
  const isRoomMatched = typeof roomId === "string" && call?.roomId === roomId;
  const isAllowed = call && (call.callerId === userId || call.answeredAt);
  if (!isRoomMatched || !isAllowed) {
    throw new AppError(403, "You are not in this call");
  }

  const user = await UserModel.findById(userId).select("username").lean();
  const { url, token } = await createJoinToken({
    userId,
    name: user?.username,
    roomId,
  });
  return res.status(200).json({ success: true, url, token, roomId });
};

// Trả lịch sử cuộc gọi gần đây của người đang đăng nhập, gồm cả cuộc gọi đã nói chuyện và cuộc gọi nhỡ
export const getCallHistory = async (req, res) => {
  const calls = await MessageRepository.findCallMessagesOf(
    req.user._id,
    CALL_HISTORY_LIMIT,
  );
  return res.status(200).json({ success: true, data: calls });
};
