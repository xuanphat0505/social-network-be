import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { createGunzip } from "node:zlib";

const OUTPUT_PATH = path.resolve(process.env.GEOIP_DB_PATH || "data/dbip-city-lite.mmdb");
const MONTHS_TO_TRY = 3;

// Tạo link tải bản DB-IP City Lite của tháng cách hiện tại offset tháng
const buildUrl = (offset) => {
  const date = new Date();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() - offset);
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  return `https://download.db-ip.com/free/dbip-city-lite-${date.getUTCFullYear()}-${month}.mmdb.gz`;
};

// Tìm bản mới nhất còn tải được, tháng hiện tại chưa phát hành thì lùi về tháng trước
const fetchLatest = async () => {
  for (let offset = 0; offset < MONTHS_TO_TRY; offset += 1) {
    const url = buildUrl(offset);
    const response = await fetch(url);
    if (response.ok && response.body) return { url, body: response.body };
  }
  throw new Error("Không tìm thấy bản DB-IP City Lite nào để tải");
};

// Tải về, giải nén vào file tạm rồi đổi tên để file đang dùng không bị hỏng nếu tải dở
const run = async () => {
  const { url, body } = await fetchLatest();
  console.log(`Đang tải ${url}`);
  fs.mkdirSync(path.dirname(OUTPUT_PATH), { recursive: true });
  const tempPath = `${OUTPUT_PATH}.download`;
  await pipeline(Readable.fromWeb(body), createGunzip(), fs.createWriteStream(tempPath));
  fs.renameSync(tempPath, OUTPUT_PATH);
  console.log(`Đã lưu ${OUTPUT_PATH}`);
};

run().catch((error) => {
  console.error(error.message);
  process.exit(1);
});
