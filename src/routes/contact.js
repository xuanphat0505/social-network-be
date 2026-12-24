import express from "express";

import {
  addContact,
  responseContact,
  getContacts,
  searchContacts,
  deleteContact,
} from "../app/controllers/ContactController.js";
import { verifyToken } from "../middlewares/verify.js";
import { createRateLimiter } from "../middlewares/rateLimit.js";
import { FRIEND_REQUEST_LIMIT, FRIEND_REQUEST_WINDOW_MS } from "../config/contact.js";

const router = express.Router();

const limitFriendRequests = createRateLimiter({
  windowMs: FRIEND_REQUEST_WINDOW_MS,
  max: FRIEND_REQUEST_LIMIT,
  message: "Too many friend requests, please try again later",
});

router.get("/", verifyToken, getContacts);
router.post("/response", verifyToken, responseContact);
router.post("/add", verifyToken, limitFriendRequests, addContact);
router.post("/search", verifyToken, searchContacts);
router.delete("/delete/:contactId", verifyToken, deleteContact);

export default router;
