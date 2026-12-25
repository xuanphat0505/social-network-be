import UserModel from "../app/models/UserModel.js";

// Kiểm tra giá trị là chuỗi ObjectId 24 ký tự hex, tránh chuỗi 12 ký tự mà mongoose.isValidObjectId vẫn chấp nhận
export const isObjectIdString = (value) =>
  typeof value === "string" && /^[0-9a-fA-F]{24}$/.test(value);

// Hai người được phép nhắn hoặc gọi nhau khi là liên hệ của nhau theo phía người gửi và không bên nào chặn bên nào; chỉ cần một truy vấn cho cả hai người
export const canChatWith = async (userId, otherId) => {
  if (!isObjectIdString(userId) || !isObjectIdString(otherId)) return false;
  if (userId === otherId) return false;

  const users = await UserModel.find({ _id: { $in: [userId, otherId] } })
    .select("_id contacts blockedUsers")
    .lean();
  const me = users.find((user) => user._id.toString() === userId);
  const other = users.find((user) => user._id.toString() === otherId);
  if (!me || !other) return false;

  const includesId = (list, id) =>
    Array.isArray(list) && list.some((item) => item.toString() === id);
  return (
    includesId(me.contacts, otherId) &&
    !includesId(me.blockedUsers, otherId) &&
    !includesId(other.blockedUsers, userId)
  );
};

// Kiểm tra hai người có chặn nhau theo bất kỳ chiều nào hay không
export const isBlockedBetween = async (userId, otherId) => {
  const users = await UserModel.find({ _id: { $in: [userId, otherId] } })
    .select("_id blockedUsers")
    .lean();
  const blocks = (owner, target) =>
    owner?.blockedUsers?.some((id) => id.toString() === target.toString()) ?? false;
  const me = users.find((user) => user._id.toString() === userId.toString());
  const other = users.find((user) => user._id.toString() === otherId.toString());
  return blocks(me, otherId) || blocks(other, userId);
};
