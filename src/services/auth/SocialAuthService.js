import { OAuth2Client } from "google-auth-library";
import { generateUniqueCode } from "../../app/helpers/generateCode.js";
import { getGoogleClientId } from "../../config/social.js";
import { UserRepository } from "../../repositories/UserRepository.js";
import { AppError } from "../../utils/AppError.js";
import { DuplicateKeyError } from "../../utils/DuplicateKeyError.js";
import { buildUsernameBase, buildUsernameCandidate } from "../../utils/generateUsername.js";
import { assertString } from "../../utils/validators.js";
import { SecurityLogService } from "../SecurityLogService.js";
import { AuthService } from "./AuthService.js";
import { SessionService } from "./SessionService.js";

const MAX_USERNAME_ATTEMPTS = 6;
const googleClient = new OAuth2Client();

// Ảnh đại diện từ nhà cung cấp chỉ được nhận khi là địa chỉ https, ngược lại dùng ảnh mặc định của schema
const pickAvatar = (picture) => (typeof picture === "string" && picture.startsWith("https://") ? { avatar: picture } : {});

// Xác minh ID token của Google: đúng chữ ký, đúng ứng dụng (aud), còn hạn và email đã được Google xác minh; trả về thông tin hồ sơ cần dùng
const verifyGoogleIdToken = async (idToken) => {
  const clientId = getGoogleClientId();
  if (!clientId) throw new AppError(503, "Google login is not configured");

  let payload;
  try {
    const ticket = await googleClient.verifyIdToken({ idToken, audience: clientId });
    payload = ticket.getPayload();
  } catch {
    throw new AppError(401, "Google token is invalid");
  }
  if (!payload?.sub || typeof payload.email !== "string" || payload.email_verified !== true) {
    throw new AppError(401, "Google account email is not verified");
  }
  return { providerId: payload.sub, email: payload.email.trim().toLowerCase(), name: payload.name, picture: payload.picture };
};

// Tạo tài khoản mới từ hồ sơ Google, username sinh tự động và thử lại khi trùng
const createGoogleUser = async ({ providerId, email, name, picture }) => {
  const base = buildUsernameBase(name ?? email.split("@")[0]);
  const code = await generateUniqueCode();
  for (let attempt = 0; attempt < MAX_USERNAME_ATTEMPTS; attempt += 1) {
    const username = buildUsernameCandidate(base, attempt);
    if (await UserRepository.existsByUsername(username)) continue;
    try {
      return await UserRepository.create({
        email,
        username,
        code,
        emailVerified: true,
        authProviders: [{ provider: "google", providerId }],
        ...pickAvatar(picture),
      });
    } catch (error) {
      if (error instanceof DuplicateKeyError && error.field === "username") continue;
      if (error instanceof DuplicateKeyError && error.field === "email") {
        throw new AppError(409, "This email is already registered");
      }
      throw error;
    }
  }
  throw new AppError(500, "Could not create a unique username, please try again");
};

// Nhà cung cấp đã xác thực danh tính nhưng tài khoản admin không được phép vào bằng đường này
const assertNotAdmin = (user) => {
  if (user.role === "admin") throw new AppError(403, "This account cannot sign in with Google");
};

// Người chứng minh được sở hữu email qua Google chiếm lại tài khoản đăng ký bằng mật khẩu nhưng chưa từng xác minh email, vì tài khoản đó có thể do kẻ khác đăng ký trước; thu hồi mọi phiên cũ và trả về tài khoản, null nếu không được phép chiếm
const claimUnverifiedAccount = async (existing, profile, meta) => {
  if (existing.role === "admin" || existing.emailVerified === true) return null;
  const isClaimed = await UserRepository.claimUnverifiedAccount(existing._id, "google", profile.providerId);
  if (!isClaimed) return null;
  await SessionService.revokeAllOf(existing._id);
  await SecurityLogService.record({
    eventType: "social_account_claimed",
    userId: existing._id,
    email: existing.email,
    meta,
    severity: "warning",
    success: true,
    metadata: { provider: "google", reason: "Unverified account claimed by verified email owner" },
  });
  return UserRepository.findByProvider("google", profile.providerId, { notifications: true });
};

// Đăng nhập bằng tài khoản mạng xã hội
export const SocialAuthService = {
  // Đăng nhập hoặc đăng ký bằng ID token Google: đã liên kết thì đăng nhập, email đã có tài khoản khác thì từ chối để tránh chiếm tài khoản, chưa có thì tạo mới
  async loginWithGoogle({ idToken, deviceId, meta }) {
    assertString(idToken, "Google token is required");
    const profile = await verifyGoogleIdToken(idToken);

    const linked = await UserRepository.findByProvider("google", profile.providerId, { notifications: true });
    if (linked) {
      assertNotAdmin(linked);
      return AuthService.loginVerifiedUser({ user: linked, deviceId, meta, provider: "google" });
    }

    const existing = await UserRepository.findByEmailInsensitive(profile.email);
    if (existing) {
      const claimed = await claimUnverifiedAccount(existing, profile, meta);
      if (claimed) return AuthService.loginVerifiedUser({ user: claimed, deviceId, meta, provider: "google" });
      await SecurityLogService.record({
        eventType: "social_login_failed",
        userId: existing._id,
        email: existing.email,
        meta,
        severity: "warning",
        success: false,
        metadata: { provider: "google", reason: "Email already registered" },
      });
      throw new AppError(409, "This email is already registered. Log in with your password, then link Google in Settings");
    }

    const created = await createGoogleUser(profile);
    await SecurityLogService.record({
      eventType: "social_account_created",
      userId: created._id,
      email: created.email,
      meta,
      severity: "info",
      success: true,
      metadata: { provider: "google" },
    });
    return AuthService.loginVerifiedUser({ user: created, deviceId, meta, provider: "google" });
  },
};
