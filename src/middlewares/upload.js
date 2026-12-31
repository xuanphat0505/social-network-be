// middlewares/upload.js
import crypto from "crypto";
import path from "path";
import multer from "multer";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import cloudinary from "../config/cloudinary.js";
import { AppError } from "../utils/AppError.js";

const storage = new CloudinaryStorage({
  cloudinary,
  params: async (req, file) => {
    const isImage = file.mimetype.startsWith("image/");
    const isAudio = file.mimetype.startsWith("audio/");
    // Tên tệp trên Cloudinary là chuỗi ngẫu nhiên để không ghi đè tệp người khác, tệp thô giữ đuôi mở rộng để tải về đúng loại, ảnh và âm thanh để Cloudinary tự giữ định dạng
    const extension = isImage || isAudio ? "" : path.extname(file.originalname).toLowerCase();
    return {
      folder: "chat_files",
      // Cloudinary xếp âm thanh vào nhóm video, tải lên dạng raw thì không phát được trực tiếp
      resource_type: isImage ? "image" : isAudio ? "video" : "raw",
      public_id: `${crypto.randomUUID()}${extension}`,
    };
  },
});

// Separate storage for user avatars
const avatarStorage = new CloudinaryStorage({
  cloudinary,
  params: {
    folder: "avatars",
    resource_type: "image",
    transformation: [
      { width: 400, height: 400, crop: "fill", quality: "auto" },
    ],
  },
});

export const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
});

// Số tệp tối đa và loại tệp được phép đính kèm vào một tin nhắn
const MAX_CHAT_FILES = 10;
const ALLOWED_CHAT_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/vnd.ms-powerpoint",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "text/plain",
  "application/zip",
  "application/x-zip-compressed",
  "audio/webm",
  "audio/ogg",
  "audio/mp4",
]);

const chatUpload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024, files: MAX_CHAT_FILES },
  fileFilter: (req, file, cb) => {
    if (!ALLOWED_CHAT_MIME_TYPES.has(file.mimetype)) {
      return cb(new AppError(400, "File type is not allowed"));
    }
    cb(null, true);
  },
}).array("files", MAX_CHAT_FILES);

// Nhận các tệp đính kèm của tin nhắn ở field files, lỗi của multer (quá lớn, quá nhiều tệp) được đổi thành phản hồi 400
export const uploadChatFiles = (req, res, next) => {
  chatUpload(req, res, (error) => {
    if (error instanceof multer.MulterError) {
      return next(new AppError(400, `Upload error: ${error.code}`));
    }
    next(error);
  });
};

export const avatarUpload = multer({
  storage: avatarStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (!file.mimetype.startsWith("image/")) {
      return cb(new Error("Only image files are allowed"));
    }
    cb(null, true);
  },
});
