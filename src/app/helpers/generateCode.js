import { randomInt } from "node:crypto";
import { UserRepository } from "../../repositories/UserRepository.js";

const CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const CODE_LENGTH = 8;

// Sinh mã kết bạn ngẫu nhiên bằng bộ sinh số an toàn và lặp lại đến khi chưa ai dùng
export const generateUniqueCode = async () => {
  let code;
  let exists = true;
  do {
    code = Array.from({ length: CODE_LENGTH }, () => CHARS.charAt(randomInt(CHARS.length))).join("");
    exists = await UserRepository.existsByCode(code);
  } while (exists);
  return code;
};
