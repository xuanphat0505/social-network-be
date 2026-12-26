import express from "express";
import { createCallToken, getCallHistory } from "../app/controllers/CallController.js";
import { CALL_TOKEN_LIMIT_PER_MINUTE } from "../config/livekit.js";
import { createRateLimiter } from "../middlewares/rateLimit.js";
import { verifyToken } from "../middlewares/verify.js";

const router = express.Router();

// Giới hạn tần suất xin token theo người dùng
const tokenLimiter = createRateLimiter({
  windowMs: 60 * 1000,
  max: CALL_TOKEN_LIMIT_PER_MINUTE,
  message: "Too many call requests, please try again later",
});

router.post("/token", verifyToken, tokenLimiter, createCallToken);
router.get("/history", verifyToken, getCallHistory);

export default router;
