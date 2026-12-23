import { AdminUserService } from "../../services/AdminUserService.js";

// Xuất danh sách người dùng ra file CSV
export const exportUsers = async (req, res) => {
  const csv = await AdminUserService.buildUsersCsv();
  res.header("Content-Type", "text/csv");
  res.attachment("users.csv");
  return res.send(csv);
};

// Tìm người dùng theo từ khóa
export const searchUsersAdmin = async (req, res) => {
  const data = await AdminUserService.searchUsers(req.query.keyword);
  return res.status(200).json({ success: true, data });
};

// Lấy chi tiết người dùng cho khung xem của admin
export const getUserDetails = async (req, res) => {
  const data = await AdminUserService.getUserDetails(req.params.id);
  return res.status(200).json({ success: true, data });
};

// Gửi cảnh báo tới người dùng
export const sendUserWarning = async (req, res) => {
  await AdminUserService.sendWarning(req.params.id, req.body.message);
  return res.status(200).json({ success: true, message: "Warning sent successfully" });
};

// Lấy danh sách người dùng có phân trang
export const getUsers = async (req, res) => {
  const { page = 1, limit = 10, search, status, role } = req.query;
  const { users, pagination } = await AdminUserService.listUsers({ page, limit, search, status, role });
  return res.status(200).json({ success: true, data: users, pagination });
};

// Tạo người dùng mới
export const createUser = async (req, res) => {
  const data = await AdminUserService.createUser(req.body);
  return res.status(201).json({ success: true, message: "User created successfully", data });
};

// Cập nhật người dùng
export const updateUser = async (req, res) => {
  const data = await AdminUserService.updateUser(req.params.id, req.body);
  return res.status(200).json({ success: true, message: "User updated successfully", data });
};

// Xóa người dùng
export const deleteUser = async (req, res) => {
  await AdminUserService.deleteUser(req.params.id);
  return res.status(200).json({ success: true, message: "User deleted successfully" });
};
