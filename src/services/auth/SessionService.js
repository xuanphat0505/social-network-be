import {
  LEGACY_REFRESH_UNTIL,
  MAX_SESSIONS_PER_USER,
  REFRESH_GRACE_MS,
  SESSION_TTL_MS,
} from "../../config/auth.js";
import { SessionRepository } from "../../repositories/SessionRepository.js";
import { UserRepository } from "../../repositories/UserRepository.js";
import { disconnectSessions } from "../../socket/sessionSockets.js";
import { AppError } from "../../utils/AppError.js";
import { GeoIpService } from "../GeoIpService.js";
import { SecurityLogService } from "../SecurityLogService.js";
import { TokenService } from "./TokenService.js";

const MAX_TEXT_LENGTH = 300;

// Cắt chuỗi do client gửi lên để không lưu dữ liệu quá dài
const clip = (value) => (typeof value === "string" ? value.slice(0, MAX_TEXT_LENGTH) : "");

// Lỗi chung cho mọi trường hợp refresh token không dùng được, không tiết lộ lý do cụ thể
const invalidTokenError = () => new AppError(401, "Refreshtoken is invalid");

// Tính thời điểm phiên hết hạn kể từ lúc dùng
const expiryFrom = (now) => new Date(now.getTime() + SESSION_TTL_MS);

// Tạo phiên mới cho người dùng và trả refresh token gốc, đồng thời đẩy bớt phiên cũ nếu vượt giới hạn thiết bị
const start = async (user, { deviceId, meta, legacyTokenHash }) => {
  const refreshToken = TokenService.generateRefreshToken();
  const now = new Date();
  const location = await GeoIpService.lookup(meta?.ipAddress);
  const session = await SessionRepository.create({
    userId: user._id,
    refreshTokenHash: TokenService.hashRefreshToken(refreshToken),
    ...(legacyTokenHash && { legacyTokenHash }),
    deviceId: clip(deviceId),
    userAgent: clip(meta?.userAgent),
    ipAddress: clip(meta?.ipAddress),
    city: clip(location?.city),
    countryCode: clip(location?.countryCode),
    lastUsedAt: now,
    expiresAt: expiryFrom(now),
  });
  await SessionRepository.pruneOldest(user._id, MAX_SESSIONS_PER_USER);
  return { session, refreshToken };
};

// Vô hiệu hóa mọi refresh token JWT cũ của người dùng, gọi mỗi khi có thu hồi phiên để token cũ bị đánh cắp không đổi lại được phiên mới
const invalidateLegacyTokens = (userId) => UserRepository.invalidateLegacyTokens(userId);

// Token JWT cũ được cấp trước thời điểm bị vô hiệu hóa của người dùng thì không còn hợp lệ
const isInvalidatedLegacyToken = (payload, user) =>
  Boolean(user.tokensValidAfter) && payload.iat * 1000 < new Date(user.tokensValidAfter).getTime();

// Đổi refresh token JWT của hệ thống cũ lấy một phiên mới trong thời gian chuyển tiếp; mỗi token cũ chỉ đổi được một lần, quá hạn chót hoặc đã bị vô hiệu hóa thì từ chối
const refreshFromLegacy = async (token, meta) => {
  if (Date.now() >= LEGACY_REFRESH_UNTIL.getTime()) throw invalidTokenError();
  let payload;
  try {
    payload = TokenService.verifyLegacyRefreshToken(token);
  } catch {
    throw invalidTokenError();
  }
  const user = await UserRepository.findById(payload._id);
  if (!user || isInvalidatedLegacyToken(payload, user)) throw invalidTokenError();

  try {
    const { session, refreshToken } = await start(user, {
      deviceId: "",
      meta,
      legacyTokenHash: TokenService.hashRefreshToken(token),
    });
    return { user, sessionId: session._id, refreshToken };
  } catch (error) {
    // Token cũ này đã được đổi trước đó
    if (error?.code === 11000) throw invalidTokenError();
    throw error;
  }
};

// Ghi sự kiện token bị dùng lại, lỗi ghi log không được làm hỏng luồng chính
const logTokenReuse = (user, session, meta) =>
  SecurityLogService.record({
    eventType: "token_reuse_detected",
    userId: user._id,
    email: user.email,
    meta: { ipAddress: meta?.ipAddress || "unknown", userAgent: meta?.userAgent },
    severity: "critical",
    success: false,
    metadata: { sessionId: String(session._id) },
  }).catch(() => {});

// Quyết định cho token đã bị thay thế: còn trong khoảng ân hạn thì chỉ cấp access token, quá khoảng đó coi là bị dùng lại, hủy cả phiên, ngắt socket và ghi log
const resolveReplacedToken = async (session, hash, user, meta) => {
  const rotatedAt = session.rotatedAt ? session.rotatedAt.getTime() : 0;
  const isWithinGrace =
    session.previousTokenHash === hash && Date.now() - rotatedAt <= REFRESH_GRACE_MS;
  if (!isWithinGrace) {
    await SessionRepository.deleteById(session._id);
    disconnectSessions([session._id]);
    await logTokenReuse(user, session, meta);
    throw invalidTokenError();
  }
  return { user, sessionId: session._id, refreshToken: null };
};

// Đăng xuất bằng refresh token JWT cũ: không có phiên để xóa nên chỉ vô hiệu hóa các token cũ của người đó, token hỏng hoặc hết hạn thì bỏ qua
const revokeLegacy = async (token) => {
  try {
    const payload = TokenService.verifyLegacyRefreshToken(token);
    await invalidateLegacyTokens(payload._id);
  } catch {
    // Token không hợp lệ thì không có gì để thu hồi
  }
};

// Nghiệp vụ phiên đăng nhập: tạo phiên, xoay vòng refresh token và thu hồi
export const SessionService = {
  start,

  // Làm mới phiên bằng refresh token trong cookie; refreshToken trả về là null khi không có token mới để đặt lại cookie
  async refresh(token, meta) {
    if (typeof token !== "string" || !token) throw new AppError(401, "You're not authenticated");
    if (TokenService.isLegacyRefreshToken(token)) return refreshFromLegacy(token, meta);

    const hash = TokenService.hashRefreshToken(token);
    let session = await SessionRepository.findByTokenHash(hash);
    if (!session) throw invalidTokenError();
    if (session.expiresAt <= new Date()) {
      await SessionRepository.deleteById(session._id);
      throw invalidTokenError();
    }
    const user = await UserRepository.findById(session.userId);
    if (!user) {
      await SessionRepository.deleteById(session._id);
      throw invalidTokenError();
    }

    if (session.refreshTokenHash === hash) {
      const refreshToken = TokenService.generateRefreshToken();
      const now = new Date();
      const rotated = await SessionRepository.rotate(session._id, {
        currentHash: hash,
        nextHash: TokenService.hashRefreshToken(refreshToken),
        now,
        expiresAt: expiryFrom(now),
      });
      if (rotated) return { user, sessionId: session._id, refreshToken };
      // Một yêu cầu khác vừa xoay trước, đọc lại để xử lý như token đã bị thay thế
      session = await SessionRepository.findByTokenHash(hash);
      if (!session) throw invalidTokenError();
    }
    return resolveReplacedToken(session, hash, user, meta);
  },

  // Phiên còn tồn tại hay không, dùng khi kết nối socket
  exists(sessionId) {
    return SessionRepository.existsById(sessionId);
  },

  // Thu hồi phiên ứng với refresh token và ngắt socket của phiên đó, token không còn hoặc không hợp lệ thì bỏ qua
  async revoke(token) {
    if (typeof token !== "string") return;
    if (TokenService.isLegacyRefreshToken(token)) return revokeLegacy(token);
    const session = await SessionRepository.findByTokenHash(TokenService.hashRefreshToken(token));
    if (!session) return;
    await SessionRepository.deleteById(session._id);
    disconnectSessions([session._id]);
    await invalidateLegacyTokens(session.userId);
  },

  // Thu hồi mọi phiên của người dùng, có thể giữ lại phiên hiện tại; trả về số phiên đã thu hồi
  async revokeAllOf(userId, { exceptSessionId } = {}) {
    const ids = await SessionRepository.deleteByUser(userId, exceptSessionId);
    disconnectSessions(ids);
    await invalidateLegacyTokens(userId);
    return ids.length;
  },

  // Thu hồi một phiên của chính người dùng, không có phiên đó thì báo 404
  async revokeOne(userId, sessionId) {
    const deleted = await SessionRepository.deleteOwned(userId, sessionId);
    if (!deleted) throw new AppError(404, "Session not found");
    disconnectSessions([deleted._id]);
    await invalidateLegacyTokens(userId);
  },

  // Danh sách thiết bị đang đăng nhập, đánh dấu phiên hiện tại
  async list(userId, currentSessionId) {
    const sessions = await SessionRepository.findByUser(userId);
    return sessions.map((session) => ({
      id: String(session._id),
      userAgent: session.userAgent,
      ipAddress: session.ipAddress,
      city: session.city || "",
      countryCode: session.countryCode || "",
      createdAt: session.createdAt,
      lastUsedAt: session.lastUsedAt,
      isCurrent: String(session._id) === String(currentSessionId),
    }));
  },
};
