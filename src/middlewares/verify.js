import jwt from "jsonwebtoken";
import { UserRepository } from "../repositories/UserRepository.js";
import { SessionService } from "../services/auth/SessionService.js";

export const verifyToken = (req, res, next) => {
  const token = req.headers["authorization"];
  // check token
  if (token && token !== "Bearer null") {
    const accessToken = token.split(" ")[1];
    // if token exist => verify
    jwt.verify(accessToken, process.env.JWT_ACCESSTOKEN_KEY, (err, user) => {
      if (err) {
        return res
          .status(401)
          .json({ success: false, message: "Token is invalid" });
      }
      req.user = user;
      next();
    });
  } else {
    return res
      .status(401)
      .json({ success: false, message: "You're not authenticated" });
  }
};
// Như verifyToken nhưng còn kiểm tra phiên đăng nhập của token vẫn tồn tại, dùng cho thao tác nhạy cảm để token đã bị thu hồi không còn dùng được
export const verifyLiveToken = (req, res, next) => {
  verifyToken(req, res, async () => {
    try {
      if (!req.user.sid || !(await SessionService.exists(req.user.sid))) {
        return res
          .status(401)
          .json({ success: false, message: "You're not authenticated" });
      }
      next();
    } catch (error) {
      next(error);
    }
  });
};

export const verifyUser = (req, res, next) => {
  verifyToken(req, res, () => {
    if (req.user._id === req.params.id || req.user.role === "admin") {
      next();
    } else {
      return res
        .status(403)
        .json({ success: false, message: "You're not authenticated" });
    }
  });
};

// Chỉ cho quản trị viên: phiên phải còn và vai trò được đọc lại từ DB chứ không tin vai trò trong token, nên người bị hạ quyền hay bị xóa mất quyền ngay
export const verifyAdmin = (req, res, next) => {
  verifyLiveToken(req, res, async () => {
    try {
      const user = await UserRepository.findById(req.user._id);
      if (!user || user.role !== "admin") {
        return res
          .status(403)
          .json({ success: false, message: "You're not authenticated" });
      }
      req.user.role = user.role;
      next();
    } catch (error) {
      next(error);
    }
  });
};
