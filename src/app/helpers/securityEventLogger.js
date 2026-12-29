import { SecurityEventRepository } from "../../repositories/SecurityEventRepository.js";
import { GeoIpService } from "../../services/GeoIpService.js";

export const logSecurityEvent = async (eventData) => {
  try {
    return await SecurityEventRepository.create({
      eventType: eventData.eventType,
      userId: eventData.userId || null,
      email: eventData.email || null,
      ipAddress: eventData.ipAddress,
      userAgent: eventData.userAgent || null,
      location: eventData.location || {},
      severity: eventData.severity || "info",
      metadata: eventData.metadata || {},
      success: eventData.success !== undefined ? eventData.success : true,
    });
  } catch (error) {
    console.error("Error logging security event:", error);
    // Don't throw - we don't want security logging to break the main flow
    return null;
  }
};

// Lấy IP client từ req.ip, Express tự bỏ qua phần X-Forwarded-For do client giả theo cấu hình trust proxy
export const getClientIP = (req) => req.ip || req.socket?.remoteAddress || "unknown";

// Tra vị trí từ IP cho nhật ký bảo mật, country là mã quốc gia; không tra được thì để null
export const getLocationFromIP = async (ipAddress) => {
  const location = await GeoIpService.lookup(ipAddress);
  return {
    country: location?.countryCode || null,
    city: location?.city || null,
    coordinates: {
      lat: null,
      lon: null,
    },
  };
};

/**
 * Determine event severity based on event type
 * @param {string} eventType - Event type
 * @param {boolean} success - Whether the event was successful
 * @returns {string} Severity level
 */
export const getEventSeverity = (eventType, success) => {
  if (!success) {
    return "warning";
  }

  const criticalEvents = [
    "account_locked",
    "suspicious_activity",
    "permission_changed",
  ];

  if (criticalEvents.includes(eventType)) {
    return "critical";
  }

  return "info";
};
