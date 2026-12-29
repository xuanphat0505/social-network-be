import net from "node:net";
import path from "node:path";
import maxmind from "maxmind";

const DEFAULT_DB_PATH = "data/dbip-city-lite.mmdb";
const MAX_CACHE_ENTRIES = 500;
const IPV4_MAPPED_PREFIX = "::ffff:";

// Các dải địa chỉ riêng và loopback không có vị trí địa lý nên bỏ qua, không tra
const PRIVATE_RANGES = new net.BlockList();
[
  ["10.0.0.0", 8],
  ["172.16.0.0", 12],
  ["192.168.0.0", 16],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["100.64.0.0", 10],
  ["0.0.0.0", 8],
].forEach(([address, prefix]) => PRIVATE_RANGES.addSubnet(address, prefix, "ipv4"));
[
  ["::", 128],
  ["::1", 128],
  ["fc00::", 7],
  ["fe80::", 10],
].forEach(([address, prefix]) => PRIVATE_RANGES.addSubnet(address, prefix, "ipv6"));

// Chuẩn hóa IP: bỏ khoảng trắng và tiền tố ::ffff: của IPv4 đi qua socket IPv6
const normalizeIp = (rawIp) => {
  if (typeof rawIp !== "string") return "";
  const ip = rawIp.trim();
  return ip.toLowerCase().startsWith(IPV4_MAPPED_PREFIX) ? ip.slice(IPV4_MAPPED_PREFIX.length) : ip;
};

// IP hợp lệ và thuộc dải công khai thì mới đáng để tra
const isPublicIp = (ip) => {
  const family = net.isIP(ip);
  if (family === 0) return false;
  return !PRIVATE_RANGES.check(ip, family === 4 ? "ipv4" : "ipv6");
};

// Bỏ phần chú thích trong ngoặc ở cuối tên, ví dụ "Ho Chi Minh City (HCMC)" thành "Ho Chi Minh City"
const stripParenthetical = (name) => name.replace(/\s*\([^)]*\)\s*$/, "").trim();

// Rút tên thành phố/tỉnh và mã quốc gia từ bản ghi; ưu tiên cấp tỉnh/thành vì cấp quận của IP hay sai, thiếu thì dùng city, không có thì để chuỗi rỗng
const toLocation = (record) => {
  const area = record?.subdivisions?.[0]?.names?.en || record?.city?.names?.en || "";
  return {
    city: stripParenthetical(area),
    countryCode: record?.country?.iso_code ?? "",
  };
};

// Mở file cơ sở dữ liệu thật bằng thư viện maxmind
const openRealReader = (dbPath) => maxmind.open(dbPath);

// Tạo dịch vụ tra vị trí từ IP; openReader được truyền vào để kiểm thử bằng reader giả
export const createGeoIpService = ({ openReader = openRealReader, getDbPath } = {}) => {
  const cache = new Map();
  let readerPromise = null;

  // Nạp reader một lần, thiếu file hoặc lỗi thì tắt tính năng và chỉ cảnh báo một lần
  const loadReader = () => {
    if (!readerPromise) {
      const dbPath = path.resolve(getDbPath?.() || process.env.GEOIP_DB_PATH || DEFAULT_DB_PATH);
      readerPromise = Promise.resolve()
        .then(() => openReader(dbPath))
        .catch((error) => {
          console.warn(`GeoIP disabled, cannot open database: ${error.code || error.message}`);
          return null;
        });
    }
    return readerPromise;
  };

  // Ghi vào cache và loại mục cũ nhất khi vượt giới hạn
  const remember = (ip, location) => {
    if (cache.size >= MAX_CACHE_ENTRIES) cache.delete(cache.keys().next().value);
    cache.set(ip, location);
  };

  // Tra IP ra { city, countryCode }, trả null khi IP riêng, IP sai, không có dữ liệu hoặc tính năng đang tắt
  const lookup = async (rawIp) => {
    const ip = normalizeIp(rawIp);
    if (!isPublicIp(ip)) return null;
    if (cache.has(ip)) return cache.get(ip);

    const reader = await loadReader();
    if (!reader) return null;

    let location = null;
    try {
      const record = reader.get(ip);
      const found = record ? toLocation(record) : null;
      location = found && (found.city || found.countryCode) ? found : null;
    } catch {
      return null;
    }
    remember(ip, location);
    return location;
  };

  return { lookup };
};

export const GeoIpService = createGeoIpService();
