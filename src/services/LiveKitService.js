import { AccessToken } from "livekit-server-sdk";
import { getLiveKitConfig, LIVEKIT_TOKEN_TTL } from "../config/livekit.js";

// Ký token cho một người vào đúng một phòng, chỉ cho phép phát và nghe, danh tính là id người dùng; trả kèm địa chỉ LiveKit để client kết nối
export const createJoinToken = async ({ userId, name, roomId }) => {
  const { url, apiKey, apiSecret } = getLiveKitConfig();
  const accessToken = new AccessToken(apiKey, apiSecret, {
    identity: userId,
    name,
    ttl: LIVEKIT_TOKEN_TTL,
  });
  accessToken.addGrant({
    roomJoin: true,
    room: roomId,
    canPublish: true,
    canSubscribe: true,
    canPublishData: false,
  });
  return { url, token: await accessToken.toJwt() };
};
