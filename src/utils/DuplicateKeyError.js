// Lỗi trùng khóa duy nhất do DB báo, repository dịch từ lỗi riêng của Mongo để service không phải biết mã lỗi đó
export class DuplicateKeyError extends Error {
  constructor(field) {
    super(`Duplicate value for ${field}`);
    this.name = "DuplicateKeyError";
    this.field = field;
  }
}
