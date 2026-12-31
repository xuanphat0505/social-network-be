import bcrypt from "bcryptjs";
import { AppError } from "../../utils/AppError.js";
import { assertString } from "../../utils/validators.js";

// Xác nhận lại danh tính trước các thao tác làm yếu bảo mật tài khoản
export const ReauthService = {
  // Bắt buộc người dùng đã tải có mật khẩu nhập vào khớp, sai thì ném lỗi 401
  async assertPassword(user, password) {
    assertString(password, "Password is required");
    if (!(await bcrypt.compare(password, user.password))) {
      throw new AppError(401, "Password is incorrect");
    }
  },
};
