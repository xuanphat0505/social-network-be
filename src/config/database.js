import mongoose from "mongoose";

mongoose.set("strictQuery", false);

// Kết nối MongoDB, lỗi chỉ ghi log để máy chủ vẫn chạy như trước
export const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGO_CONNECTION);
    console.log("connect database successful");
  } catch (error) {
    console.log("connect database failed:", error.message);
  }
};
