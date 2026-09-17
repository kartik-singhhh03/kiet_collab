import path from "path";
import fs from "fs";
import multer from "multer";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import { cloudinary } from "../config/cloudinary.js";

const AVATAR_DIR = path.join(process.cwd(), "uploads", "avatars");
const EVENT_DIR = path.join(process.cwd(), "uploads", "events");
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
const MAX_BANNER_BYTES = 5 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
]);

function ensureDir(dir: string): void {
  fs.mkdirSync(dir, { recursive: true });
}

function imageFileFilter(
  _req: Express.Request,
  file: Express.Multer.File,
  cb: multer.FileFilterCallback,
): void {
  if (!ALLOWED_MIME.has(file.mimetype)) {
    cb(new Error("Image must be a JPG, PNG, or WEBP file"));
    return;
  }
  cb(null, true);
}

function localDiskStorage(dir: string) {
  ensureDir(dir);
  return multer.diskStorage({
    destination: (_req, _file, cb) => cb(null, dir),
    filename: (_req, file, cb) => {
      const ext = path.extname(file.originalname).toLowerCase() || ".jpg";
      const safeExt = [".jpg", ".jpeg", ".png", ".webp"].includes(ext)
        ? ext
        : ".jpg";
      cb(
        null,
        `${Date.now()}-${Math.random().toString(36).slice(2, 10)}${safeExt}`,
      );
    },
  });
}

function cloudinaryFolderStorage(
  folder: string,
  transformation: { width: number; height: number; crop: string },
) {
  return new CloudinaryStorage({
    cloudinary,
    params: async (_req, file) => ({
      folder,
      allowed_formats: ["jpg", "jpeg", "png", "webp"],
      transformation: [transformation],
      public_id: `${Date.now()}-${file.originalname.split(".")[0]}`,
    }),
  });
}

const avatarStorage = process.env.CLOUDINARY_URL
  ? cloudinaryFolderStorage("kiet-collab/avatars", {
      width: 400,
      height: 400,
      crop: "fill",
    })
  : localDiskStorage(AVATAR_DIR);

const eventBannerStorage = process.env.CLOUDINARY_URL
  ? cloudinaryFolderStorage("kiet-collab/events", {
      width: 1200,
      height: 630,
      crop: "fill",
    })
  : localDiskStorage(EVENT_DIR);

const projectCoverStorage = process.env.CLOUDINARY_URL
  ? cloudinaryFolderStorage("kiet-collab/projects", {
      width: 1200,
      height: 630,
      crop: "fill",
    })
  : localDiskStorage(path.join(process.cwd(), "uploads", "projects"));

export const uploadAvatar = multer({
  storage: avatarStorage,
  limits: { fileSize: MAX_AVATAR_BYTES },
  fileFilter: imageFileFilter,
});

export const uploadEventBanner = multer({
  storage: eventBannerStorage,
  limits: { fileSize: MAX_BANNER_BYTES },
  fileFilter: imageFileFilter,
});

export const uploadProjectCover = multer({
  storage: projectCoverStorage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: imageFileFilter,
});
