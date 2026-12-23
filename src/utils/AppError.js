// Lỗi nghiệp vụ kèm mã trạng thái HTTP, được ném từ service và middleware lỗi sẽ biến thành response
export class AppError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "AppError";
    this.status = status;
  }
}
