import bcrypt from "bcryptjs";
import { generateUniqueCode } from "../app/helpers/generateCode.js";
import { UserRepository } from "../repositories/UserRepository.js";
import { getIo } from "../socket/ioInstance.js";
import { AppError } from "../utils/AppError.js";
import { DuplicateKeyError } from "../utils/DuplicateKeyError.js";
import { omitPrivateFields } from "../utils/sanitizeUser.js";

const PASSWORD_SALT_ROUNDS = 10;
const ADMIN_SEARCH_LIMIT = 20;
const DEFAULT_AVATAR =
  "https://res.cloudinary.com/dfoj60kx8/image/upload/v1715694760/social-network/avatar-default.png";
const CSV_FIELDS = ["_id", "username", "email", "role", "status", "createdAt", "lastSeenAt"];

// Đổi một giá trị thành ô CSV, ngày được đổi sang chuỗi ISO
const toCsvCell = (value) => {
  const cell = value || "";
  return JSON.stringify(cell instanceof Date ? cell.toISOString() : cell);
};

// Nghiệp vụ quản lý người dùng dành cho admin
export const AdminUserService = {
  // Dựng nội dung file CSV danh sách người dùng
  async buildUsersCsv() {
    const users = await UserRepository.findAllNewestFirst();
    const rows = users.map((user) => CSV_FIELDS.map((field) => toCsvCell(user[field])).join(","));
    return [CSV_FIELDS.join(","), ...rows].join("\n") + "\n";
  },

  // Tìm người dùng theo từ khóa
  async searchUsers(keyword) {
    const users = await UserRepository.searchForAdmin(keyword, ADMIN_SEARCH_LIMIT);
    return users.map(omitPrivateFields);
  },

  // Lấy chi tiết người dùng kèm số liệu thống kê
  async getUserDetails(id) {
    const user = await UserRepository.findDetailsById(id);
    if (!user) throw new AppError(404, "User not found");
    return {
      ...omitPrivateFields(user),
      stats: { friends: user.contacts ? user.contacts.length : 0, reports: 0 },
    };
  },

  // Gửi cảnh báo của admin tới người dùng qua socket
  async sendWarning(id, message) {
    if (!message) throw new AppError(400, "Warning message is required");
    if (!(await UserRepository.existsById(id))) throw new AppError(404, "User not found");

    const io = getIo();
    if (io) io.to(id).emit("admin_warning", { message, timestamp: new Date() });
  },

  // Lấy một trang người dùng theo bộ lọc
  async listUsers({ page, limit, search, status, role }) {
    const filters = { search, status, role };
    const users = await UserRepository.listForAdmin(filters, {
      skip: (page - 1) * limit,
      limit: parseInt(limit),
    });
    const total = await UserRepository.countForAdmin(filters);
    return {
      users: users.map(omitPrivateFields),
      pagination: {
        total,
        page: parseInt(page),
        limit: parseInt(limit),
        pages: Math.ceil(total / limit),
      },
    };
  },

  // Tạo người dùng mới, email không được trùng
  async createUser({ username, email, password, role, avatar, location, slogan }) {
    if (await UserRepository.existsByEmail(email)) {
      throw new AppError(400, "Email already exists");
    }
    const hashedPassword = await bcrypt.hash(password, PASSWORD_SALT_ROUNDS);
    const code = await generateUniqueCode();
    try {
      const user = await UserRepository.create({
        username,
        email,
        password: hashedPassword,
        code,
        role: role || "user",
        avatar: avatar || DEFAULT_AVATAR,
        location,
        slogan,
      });
      return omitPrivateFields(user);
    } catch (error) {
      if (error instanceof DuplicateKeyError && error.field === "username") {
        throw new AppError(400, "Username already exists");
      }
      throw error;
    }
  },

  // Cập nhật người dùng, chỉ đổi mật khẩu khi có gửi lên
  async updateUser(id, { username, email, password, role, status, avatar, location, slogan }) {
    const updateData = { username, email, role, status, avatar, location, slogan };
    if (password) updateData.password = await bcrypt.hash(password, PASSWORD_SALT_ROUNDS);

    const user = await UserRepository.updateByAdmin(id, updateData);
    if (!user) throw new AppError(404, "User not found");
    return omitPrivateFields(user);
  },

  // Xóa người dùng theo id
  async deleteUser(id) {
    if (!(await UserRepository.deleteById(id))) throw new AppError(404, "User not found");
  },
};
