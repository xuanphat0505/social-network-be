import cookieParser from "cookie-parser";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { corsOrigin } from "./config/cors.js";
import { errorHandler } from "./middlewares/errorHandler.js";
import adminRoutes from "./routes/admin.js";
import authRoutes from "./routes/auth.js";
import callRoutes from "./routes/call.js";
import contactRoutes from "./routes/contact.js";
import dashboardRoutes from "./routes/dashboard.js";
import healthRoutes from "./routes/health.js";
import messageRoutes from "./routes/message.js";
import notificationRoutes from "./routes/notifications.js";
import securityAnalyticsRoutes from "./routes/securityAnalytics.js";
import userRoutes from "./routes/user.js";

// Dựng ứng dụng Express: middleware chung, các route và middleware xử lý lỗi đặt sau cùng
export const createApp = () => {
  const app = express();

  app.set("trust proxy", 1); // trust ngrok/reverse proxy for secure cookies
  app.disable("x-powered-by");
  // Cho phép tài nguyên được nhúng từ origin khác để ảnh và tệp vẫn tải được từ giao diện
  app.use(helmet({ crossOriginResourcePolicy: { policy: "cross-origin" } }));
  app.use(cors({ origin: corsOrigin, credentials: true }));
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  app.use("/api/v1/auth", authRoutes);
  app.use("/api/v1/user", userRoutes);
  app.use("/api/v1/contacts", contactRoutes);
  app.use("/api/v1/health-check", healthRoutes);
  app.use("/api/v1/messages", messageRoutes);
  app.use("/api/v1/calls", callRoutes);
  app.use("/api/v1/dashboard", dashboardRoutes);
  app.use("/api/v1/notifications", notificationRoutes);
  app.use("/api/v1/admin", adminRoutes);
  app.use("/api/v1/security-analytics", securityAnalyticsRoutes);

  app.use(errorHandler);
  return app;
};
