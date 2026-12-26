// Tên phòng của cuộc gọi 1-1: hai id sắp xếp để cả hai chiều cho cùng một phòng, sau này gọi nhóm chỉ cần thay bằng id cuộc trò chuyện
export const buildDirectRoomId = (userIdA, userIdB) =>
  `dm_${[userIdA, userIdB].sort().join("_")}`;
