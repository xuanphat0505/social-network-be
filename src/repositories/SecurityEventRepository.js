import SecurityEventModel from "../app/models/SecurityEventModel.js";

// Truy cập dữ liệu sự kiện bảo mật, mọi chi tiết Mongoose của collection này nằm ở đây
export const SecurityEventRepository = {
  // Tạo một sự kiện bảo mật mới và trả về dưới dạng object thuần
  async create(eventData) {
    const event = new SecurityEventModel(eventData);
    await event.save();
    return event.toObject();
  },
};
