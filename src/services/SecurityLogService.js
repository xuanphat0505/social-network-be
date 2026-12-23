import { getLocationFromIP, logSecurityEvent } from "../app/helpers/securityEventLogger.js";

// Ghi sự kiện bảo mật kèm vị trí tra từ IP, gom khối lặp lại ở nhiều chỗ trong auth
export const SecurityLogService = {
  // Ghi một sự kiện, meta lấy từ getRequestMeta; lỗi ghi log không làm hỏng luồng chính
  async record({ eventType, userId = null, email, meta, severity, success, metadata }) {
    const location = await getLocationFromIP(meta.ipAddress);
    return logSecurityEvent({
      eventType,
      userId,
      email,
      ipAddress: meta.ipAddress,
      userAgent: meta.userAgent,
      location,
      severity,
      success,
      metadata,
    });
  },
};
