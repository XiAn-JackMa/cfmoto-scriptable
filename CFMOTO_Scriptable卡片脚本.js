// ============= 春风 CFMOTO · Scriptable 车辆卡片 150SCF小马 =============
// 流程：首次运行登录（手机号+密码 或 粘贴 Token）→ 保存 ticket 到本地
//        → GET /app/vehicle/mine?position=1 取 deviceId + data[0].assistantWholeCarPic
//        → 把 deviceId 和图片(base64)缓存到本地，之后直接跳过 mine 接口
//        → GET /app/vehicle/detail/v1?deviceId=xxx&type=2 取车况
//        → 解析后渲染为小组件卡片（小/中/大）。
// 签名算  sign = md5( sha1( query排序串 + "appId=..&nonce=..&timestamp=.." + APP_SECRET ) 11
//   nonce = 16位随机字母数字 + 当前毫秒时间戳
// 签名方式来自 GitHub 同类型签到脚本，已验证与真实抓包一致。

// ================= 配置区 =================
const BASE = "https://c.cfmoto.com";
const APP_ID = "gxNLnk9s";
const APP_SECRET = "6111dac838d2f918347c5bb739483215e4eeb62a";

// 🔑 Token（cookie）不再硬编码：首次运行会弹框输入并保存，之后自动读取。
let TOKEN = "";
const TOKEN_FILE = "cfmoto_token.txt";
// Keychain 在 App 与小组件（Widget extension）之间共享 —— 文件容器 iOS 27.2 上不一定互通。
const KEYCHAIN_TOKEN_KEY = "cfmoto_token_v1";
const KEYCHAIN_DEVICE_KEY = "cfmoto_device_id_v1";
const KEYCHAIN_LOG_KEY = "cfmoto_widget_log_v1";

// 车辆设备ID（可留空，脚本会自动从 mine 接口获取；填了则跳过 mine）
const DEVICE_ID = "";

// detail/v1 的 type 参数（车型类别，固定 2 即可）
const TYPE = "2";

// User-Agent / X-App-Info（固定即可）
const UA = "MOBILE|Android|12|KLICEN_APP|5.9.13| (Linux; U; Android 13; REDMI K60 PRO)|1080*2588||100";

// ================= MD5 / SHA1 =================
function rotl(x, n) {
  return ((x << n) | (x >>> (32 - n))) >>> 0;
}

// UTF-8 编码（兼容 Scriptable 无 TextEncoder 的环境）
function utf8Bytes(str) {
  str = String(str).replace(/\r\n/g, "\n");
  const bytes = [];
  for (let i = 0; i < str.length; i++) {
    let c = str.charCodeAt(i);
    if (c < 0x80) bytes.push(c);
    else if (c < 0x800) { bytes.push(0xC0 | (c >> 6), 0x80 | (c & 0x3F)); }
    else if (c >= 0xD800 && c < 0xDC00) {
      const c2 = str.charCodeAt(++i);
      c = 0x10000 + ((c & 0x3FF) << 10) + (c2 & 0x3FF);
      bytes.push(0xF0 | (c >> 18), 0x80 | ((c >> 12) & 0x3F), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F));
    } else { bytes.push(0xE0 | (c >> 12), 0x80 | ((c >> 6) & 0x3F), 0x80 | (c & 0x3F)); }
  }
  return bytes;
}

function sha1(str) {
  const bytes = utf8Bytes(str);
  const words = [];
  for (let i = 0; i < bytes.length; i++) words[i >> 2] |= bytes[i] << (24 - (i % 4) * 8);
  const bitLen = bytes.length * 8;
  words[bitLen >> 5] |= 0x80 << (24 - (bitLen % 32));
  words[((bitLen + 64 >> 9) << 4) + 15] = bitLen;
  let h0 = 0x67452301, h1 = 0xEFCDAB89, h2 = 0x98BADCFE, h3 = 0x10325476, h4 = 0xC3D2E1F0;
  const w = new Array(80);
  for (let i = 0; i < words.length; i += 16) {
    let a = h0, b = h1, c = h2, d = h3, e = h4;
    for (let j = 0; j < 80; j++) {
      if (j < 16) w[j] = words[i + j] | 0;
      else w[j] = rotl((w[j - 3] ^ w[j - 8] ^ w[j - 14] ^ w[j - 16]) | 0, 1);
      let f, k;
      if (j < 20) { f = (b & c) | ((~b) & d); k = 0x5A827999; }
      else if (j < 40) { f = b ^ c ^ d; k = 0x6ED9EBA1; }
      else if (j < 60) { f = (b & c) | (b & d) | (c & d); k = 0x8F1BBCDC; }
      else { f = b ^ c ^ d; k = 0xCA62C1D6; }
      const tmp = (rotl(a, 5) + f + e + k + w[j]) | 0;
      e = d; d = c; c = rotl(b, 30); b = a; a = tmp;
    }
    h0 = (h0 + a) | 0; h1 = (h1 + b) | 0; h2 = (h2 + c) | 0; h3 = (h3 + d) | 0; h4 = (h4 + e) | 0;
  }
  return [h0, h1, h2, h3, h4].map(x => (x >>> 0).toString(16).padStart(8, "0")).join("");
}

function md5(str) {
  const bytes = utf8Bytes(str);
  const words = [];
  for (let i = 0; i < bytes.length; i++) words[i >> 2] |= bytes[i] << ((i % 4) * 8);
  const bitLen = bytes.length * 8;
  words[bitLen >> 5] |= 0x80 << (bitLen % 32);
  words[(((bitLen + 64) >>> 9) << 4) + 14] = bitLen;
  const K = [0xd76aa478,0xe8c7b756,0x242070db,0xc1bdceee,0xf57c0faf,0x4787c62a,0xa8304613,0xfd469501,0x698098d8,0x8b44f7af,0xffff5bb1,0x895cd7be,0x6b901122,0xfd987193,0xa679438e,0x49b40821,0xf61e2562,0xc040b340,0x265e5a51,0xe9b6c7aa,0xd62f105d,0x02441453,0xd8a1e681,0xe7d3fbc8,0x21e1cde6,0xc33707d6,0xf4d50d87,0x455a14ed,0xa9e3e905,0xfcefa3f8,0x676f02d9,0x8d2a4c8a,0xfffa3942,0x8771f681,0x6d9d6122,0xfde5380c,0xa4beea44,0x4bdecfa9,0xf6bb4b60,0xbebfbc70,0x289b7ec6,0xeaa127fa,0xd4ef3085,0x04881d05,0xd9d4d039,0xe6db99e5,0x1fa27cf8,0xc4ac5665,0xf4292244,0x432aff97,0xab9423a7,0xfc93a039,0x655b59c3,0x8f0ccc92,0xffeff47d,0x85845dd1,0x6fa87e4f,0xfe2ce6e0,0xa3014314,0x4e0811a1,0xf7537e82,0xbd3af235,0x2ad7d2bb,0xeb86d391];
  const s = [7,12,17,22,7,12,17,22,7,12,17,22,7,12,17,22,5,9,14,20,5,9,14,20,5,9,14,20,5,9,14,20,4,11,16,23,4,11,16,23,4,11,16,23,4,11,16,23,6,10,15,21,6,10,15,21,6,10,15,21,6,10,15,21];
  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  for (let i = 0; i < words.length; i += 16) {
    let A = a0, B = b0, C = c0, D = d0;
    for (let j = 0; j < 64; j++) {
      let F, g;
      if (j < 16) { F = (B & C) | (~B & D); g = j; }
      else if (j < 32) { F = (D & B) | (~D & C); g = (5 * j + 1) % 16; }
      else if (j < 48) { F = B ^ C ^ D; g = (3 * j + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * j) % 16; }
      F = (F + A + K[j] + (words[i + g] | 0)) | 0;
      A = D; D = C; C = B;
      B = (B + rotl(F, s[j])) | 0;
    }
    a0 = (a0 + A) | 0; b0 = (b0 + B) | 0; c0 = (c0 + C) | 0; d0 = (d0 + D) | 0;
  }
  return [a0, b0, c0, d0].map(x => {
    const u = x >>> 0;
    return [(u & 0xff), (u >>> 8) & 0xff, (u >>> 16) & 0xff, (u >>> 24) & 0xff]
      .map(b => b.toString(16).padStart(2, "0")).join("");
  }).join("");
}

// ================= 签名 =================
function randomString(n) {
  const chars = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
  let s = "";
  for (let i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
}

function sortQuery(params) {
  return Object.keys(params).sort().map(k => k + "=" + params[k]).join("&");
}

function buildSignHeaders(queryStr) {
  const nonce = randomString(16) + String(Date.now());
  const timestamp = String(Date.now());
  const param = "appId=" + APP_ID + "&nonce=" + nonce + "&timestamp=" + timestamp;
  const signStr = queryStr + param + APP_SECRET;
  const sign = md5(sha1(signStr));
  return {
    "Cfmoto-X-Sign": sign,
    "Cfmoto-X-Param": param,
    "Cfmoto-X-Sign-Type": "0",
    "appId": APP_ID,
    "nonce": nonce,
    "signature": sign,
    "timestamp": timestamp,
  };
}

async function signedRequest(path, queryParams) {
  const queryStr = sortQuery(queryParams || {});
  const url = queryStr ? BASE + path + "?" + queryStr : BASE + path;
  const req = new Request(url);
  req.method = "GET";
  req.timeoutInterval = 15;
  const headers = buildSignHeaders(queryStr);
  headers["cookie"] = TOKEN;
  headers["user-agent"] = UA;
  headers["x-app-info"] = UA;
  headers["interfaceversion"] = "2";
  headers["accept"] = "application/json";
  req.headers = headers;
  return await req.loadJSON();
}

// POST 请求（登录/发验证码用）：签名要包含 JSON body
async function signedPost(path, bodyObj) {
  const body = JSON.stringify(bodyObj || {});
  const nonce = randomString(16) + String(Date.now());
  const timestamp = String(Date.now());
  const param = "appId=" + APP_ID + "&nonce=" + nonce + "&timestamp=" + timestamp;
  const sign = md5(sha1(body + param + APP_SECRET));
  const req = new Request(BASE + path);
  req.method = "POST";
  req.timeoutInterval = 15;
  req.headers = {
    "Cfmoto-X-Sign": sign,
    "Cfmoto-X-Param": param,
    "Cfmoto-X-Sign-Type": "0",
    "appId": APP_ID,
    "nonce": nonce,
    "signature": sign,
    "timestamp": timestamp,
    "cookie": TOKEN,
    "user-agent": UA,
    "x-app-info": UA,
    "interfaceversion": "2",
    "accept": "application/json",
    "Content-Type": "application/json; charset=UTF-8",
  };
  req.body = body;
  return await req.loadJSON();
}

// deviceId 合法性：只接受正整数。服务端在“车型还没同步好 / 账号下没有车”时会回 -1 或 0，
// 旧版本只看“非空”就把它写进缓存，导致以后每次都去请求 detail/v1?deviceId=-1&type=2 → 500。
function normalizeDeviceId(v) {
  if (v === null || v === undefined) return "";
  const s = String(v).trim();
  if (!s || s === "null" || s === "undefined" || s === "NaN") return "";
  const n = Number(s);
  if (!isFinite(n) || n <= 0) return "";
  return s;
}

// ================= 数据获取 =================
async function fetchVehicleData(wantImage) {
  if (wantImage === undefined) wantImage = true;
  const cache = loadCache();
  if (config.runsInWidget) widgetLog("cache dev=" + (cache.deviceId || "none"));
  // 缓存里若有脏值（比如上一版留下的 -1），这里会被 normalizeDeviceId 丢掉、重新走 mine
  let deviceId = normalizeDeviceId(DEVICE_ID) || normalizeDeviceId(cache.deviceId);
  // 小组件只解码 240px 缩略图；App 内预览才用 600px 显示图。
  // 原图/大图在小组件里解码会内存超限被系统杀掉（白屏）。
  let image = null;
  if (wantImage) {
    image = config.runsInWidget
      ? imageFromBase64(loadCarThumbB64())
      : imageFromBase64(loadCarImageB64());
  }
  if (config.runsInWidget) widgetLog("img=" + (image ? "ok" : "none"));

  // 无有效 deviceId 时，调 mine 接口拿 deviceId + 车辆图片，并缓存
  if (!deviceId) {
    let info = null;
    let lastErr = null;
    // 首次登录后车型信息可能晚几秒才同步：mine 多试 4 次，别把坏值写进缓存
    for (let attempt = 1; attempt <= 4; attempt++) {
      if (config.runsInWidget) widgetLog("mine try " + attempt);
      try {
        const mine = await signedRequest("/cfmotoservervehicle/app/vehicle/mine", { position: "1" });
        // mine 自己报错（token 过期、账号异常）也别当成“没同步”，把 code/msg 带出来
        if (mine && mine.code != null && String(mine.code) !== "0") {
          throw new Error("mine 接口 code=" + mine.code + " " + (mine.msg || ""));
        }
        const got = extractMineInfo(mine);
        const id = normalizeDeviceId(got && got.deviceId);
        if (id) {
          got.deviceId = id;
          info = got;
          break;
        }
        lastErr = new Error("mine 返回的 deviceId 无效：" + JSON.stringify(got && got.deviceId));
      } catch (e) {
        lastErr = e;
      }
      console.error("[CFMOTO] mine 第 " + attempt + " 次没拿到有效 deviceId");
      if (attempt < 4) await new Promise(r => setTimeout(r, 1500));
    }
    if (!info || !info.deviceId) {
      throw new Error("车型信息还没同步好（deviceId 无效）。请确认账号已绑定车辆，稍后重试；不要手动填 -1");
    }
    deviceId = info.deviceId;
    // 只缓存**合法**的 deviceId（即使图片下载失败，下次也不用再调 mine）
    saveCache({ deviceId: deviceId });
    if (wantImage) {
      const img = await imageFromField(info.picUrl);
      if (img) {
        // 缩到最长边 600 再存：省内存 / 省缓存
        const smallImg = shrinkImage(img, 600);
        const b64 = imageToBase64(smallImg);
        if (b64) {
          image = smallImg;
          saveCache({ deviceId: deviceId, vehicleImageBase64: b64 });
        }
      }
    }
  }

  // 防御：绝不能拿无效 deviceId 去打 detail（就是这里之前一直 500）
  if (!normalizeDeviceId(deviceId)) {
    throw new Error("deviceId 无效（" + deviceId + "），已跳过 detail 请求");
  }

  if (config.runsInWidget) widgetLog("detail req dev=" + deviceId);
  const resp = await signedRequest("/cfmotoservervehicle/app/vehicle/detail/v1", { deviceId: deviceId, type: TYPE });
  if (config.runsInWidget) widgetLog("detail resp code=" + (resp && resp.code));
  if (resp.code !== 0) {
    // 缓存的 deviceId 可能已失效（换车/换账号）：清掉它，让下次重新走 mine
    saveCache({ deviceId: "" });
    throw new Error("接口返回 code=" + resp.code + " " + (resp.msg || "") + "（已清掉缓存的 deviceId，下次会自动重新获取）");
  }

  // 无缓存图时，回退到 detail 里的 vehicleTypeImageUrl
  if (wantImage && !image && resp.data && resp.data.vehicleTypeImageUrl) {
    const fb = await imageFromField(resp.data.vehicleTypeImageUrl);
    if (fb) image = shrinkImage(fb, 600);
  }

  // App 内拿到了显示图后，顺手生成小组件用的 240px 缩略图
  if (!config.runsInWidget && image) ensureCarThumb(image);

  return { data: resp.data, image: image };
}

// ================= 卡片渲染 =================
function fmt(v, unit) {
  if (v == null || v === "") return "—";
  return String(v) + (unit ? " " + unit : "");
}

function oilPercent(d) {
  const cur = parseFloat(d.remainingOil), total = parseFloat(d.totalOilNum);
  if (isNaN(cur) || isNaN(total) || total <= 0) return null;
  return Math.max(0, Math.min(100, (cur / total) * 100));
}

function oilBarColor(remainingOil) {
  const n = parseFloat(remainingOil);
  if (!isNaN(n) && n <= 1) return new Color("#dc2626");   // 红
  if (!isNaN(n) && n <= 3) return new Color("#f59e0b");   // 黄
  return new Color("#059669");                            // 绿
}

function drawBar(percent, width, height, barColor, bgColor) {
  const p = Math.max(0, Math.min(100, Number(percent || 0)));
  const dc = new DrawContext();
  dc.size = new Size(width, height);
  dc.opaque = false;
  dc.setFillColor(bgColor);
  const r = height / 2;
  dc.fillEllipse(new Rect(0, 0, height, height));
  if (width - height > 0) dc.fillRect(new Rect(r, 0, width - 2 * r, height));
  dc.fillEllipse(new Rect(width - height, 0, height, height));
  const fw = Math.round(width * (p / 100));
  if (fw > 0) {
    dc.setFillColor(barColor);
    if (fw <= height) dc.fillEllipse(new Rect(0, 0, Math.max(2, fw), height));
    else {
      dc.fillEllipse(new Rect(0, 0, height, height));
      if (fw - height > 0) dc.fillRect(new Rect(r, 0, fw - height, height));
      dc.fillEllipse(new Rect(fw - height, 0, height, height));
    }
  }
  return dc.getImage();
}

// ================= 本地缓存（deviceId + 车辆图片 base64）=================
// 照片 base64 单独一个文件，不塞进 JSON —— 小组件内存很紧（官方文档：用多了会崩、渲染不出来），
// deviceId 缓存要尽量小；而且 small 小组件根本不需要图片。
const CACHE_FILE = "cfmoto_cache.json";
const IMG_FILE = "cfmoto_carimg.txt";
const THUMB_FILE = "cfmoto_carthumb.txt";   // 240px 缩略图，专门给小组件用

function loadCarImageB64() {
  try {
    const fm = FileManager.local();
    const p = fm.joinPath(fm.documentsDirectory(), IMG_FILE);
    if (fm.fileExists(p)) return String(fm.readString(p) || "");
  } catch (_) {}
  return "";
}

function loadCarThumbB64() {
  try {
    const fm = FileManager.local();
    const p = fm.joinPath(fm.documentsDirectory(), THUMB_FILE);
    if (fm.fileExists(p)) return String(fm.readString(p) || "");
  } catch (_) {}
  return "";
}

function saveCarThumb(b64) {
  try {
    const fm = FileManager.local();
    fm.writeString(fm.joinPath(fm.documentsDirectory(), THUMB_FILE), String(b64 || ""));
  } catch (_) {}
}

// 有显示图（App 用的 600px）就顺便做一张 240px 缩略图，供小组件低内存解码用。
// 小组件直接解码原图/600px 会内存超限被杀（白屏），只解码 240px 就安全。
function ensureCarThumb(img) {
  try {
    if (!img) return;
    if (loadCarThumbB64()) return;
    const t = shrinkImage(img, 240);
    const b64 = imageToBase64(t);
    if (b64) saveCarThumb(b64);
  } catch (_) {}
}

function clearCarCache() {
  try {
    if (Keychain.contains(KEYCHAIN_DEVICE_KEY)) Keychain.remove(KEYCHAIN_DEVICE_KEY);
  } catch (_) {}
  try {
    const fm = FileManager.local();
    [CACHE_FILE, IMG_FILE, THUMB_FILE].forEach((n) => {
      const p = fm.joinPath(fm.documentsDirectory(), n);
      if (fm.fileExists(p)) fm.remove(p);
    });
  } catch (_) {}
}

function loadCache() {
  try {
    const fm = FileManager.local();
    const p = fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
    if (fm.fileExists(p)) {
      const obj = JSON.parse(fm.readString(p)) || {};
      // 旧版本把照片 base64 放在 JSON 里 —— 顺手迁移到独立文件
      if (obj.vehicleImageBase64) {
        try {
          const ip = fm.joinPath(fm.documentsDirectory(), IMG_FILE);
          if (!fm.fileExists(ip)) fm.writeString(ip, obj.vehicleImageBase64);
        } catch (_) {}
        delete obj.vehicleImageBase64;
      }
      // 文件里没有 deviceId 时，从 Keychain 取
      if (!obj.deviceId) {
        try {
          if (Keychain.contains(KEYCHAIN_DEVICE_KEY)) {
            const kd = String(Keychain.get(KEYCHAIN_DEVICE_KEY) || "");
            if (kd) obj.deviceId = kd;
          }
        } catch (_) {}
      }
      return obj;
    }
  } catch (_) {}
  return {};
}

function saveCache(obj) {
  try {
    const fm = FileManager.local();
    const o = Object.assign({}, obj || {});
    if (typeof o.vehicleImageBase64 === "string" && o.vehicleImageBase64) {
      fm.writeString(fm.joinPath(fm.documentsDirectory(), IMG_FILE), o.vehicleImageBase64);
    }
    delete o.vehicleImageBase64;
    // deviceId 同步一份到 Keychain（App 与小组件的文件容器可能不通）
    if (Object.prototype.hasOwnProperty.call(o, "deviceId")) {
      try {
        const dv = String(o.deviceId || "");
        if (dv) Keychain.set(KEYCHAIN_DEVICE_KEY, dv);
        else if (Keychain.contains(KEYCHAIN_DEVICE_KEY)) Keychain.remove(KEYCHAIN_DEVICE_KEY);
      } catch (_) {}
    }
    fm.writeString(fm.joinPath(fm.documentsDirectory(), CACHE_FILE), JSON.stringify(o));
  } catch (e) {
    console.error("[saveCache]", String(e && e.message || e));
  }
}

// ================= Token 存取（单独文件，不混进缓存）=================
function loadToken() {
  // 1) Keychain 优先（App 与小组件都读得到）
  try {
    if (Keychain.contains(KEYCHAIN_TOKEN_KEY)) {
      const k = String(Keychain.get(KEYCHAIN_TOKEN_KEY) || "").trim();
      if (k) return k;
    }
  } catch (_) {}
  // 2) 老的文件（迁移：读到就顺便写进 Keychain）
  try {
    const fm = FileManager.local();
    const p = fm.joinPath(fm.documentsDirectory(), TOKEN_FILE);
    if (fm.fileExists(p)) {
      const v = String(fm.readString(p) || "").trim();
      if (v) { try { Keychain.set(KEYCHAIN_TOKEN_KEY, v); } catch (_) {} }
      return v;
    }
  } catch (_) {}
  return "";
}

function saveToken(t) {
  const v = String(t || "").trim();
  // Keychain（主）+ 文件（兼容旧版本）
  try { Keychain.set(KEYCHAIN_TOKEN_KEY, v); } catch (e) {
    console.error("[saveToken:keychain]", String(e && e.message || e));
  }
  try {
    const fm = FileManager.local();
    const p = fm.joinPath(fm.documentsDirectory(), TOKEN_FILE);
    fm.writeString(p, v);
    // 换 token/账号时，清掉旧的 deviceId + 车辆图片缓存，强制重新从 mine 获取
    clearCarCache();
  } catch (e) {
    console.error("[saveToken]", String(e && e.message || e));
  }
}

function deleteToken() {
  try {
    try { if (Keychain.contains(KEYCHAIN_TOKEN_KEY)) Keychain.remove(KEYCHAIN_TOKEN_KEY); } catch (_) {}
    const fm = FileManager.local();
    const p = fm.joinPath(fm.documentsDirectory(), TOKEN_FILE);
    if (fm.fileExists(p)) fm.remove(p);
    // 同时清掉车辆缓存（文件 + Keychain）
    clearCarCache();
    return true;
  } catch (e) {
    console.error("[deleteToken]", String(e && e.message || e));
    return false;
  }
}

// —— 通用文本输入（WebView 方式，兼容新版 Scriptable 的 Alert.textFieldValue 失效问题）——
function htmlEscape(s) {
  return String(s == null ? "" : s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

async function webViewPrompt(title, initial, placeholder, hint) {
  const esc = htmlEscape;
  const html = `<!DOCTYPE html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font-family:-apple-system;padding:16px;background:#f2f2f7;margin:0}h3{margin:0 0 10px;font-size:17px}textarea{width:100%;height:36vh;font-size:16px;padding:10px;border-radius:8px;border:1px solid #ccc;box-sizing:border-box}.tip{color:#666;font-size:13px;margin-top:8px}</style></head><body><h3>${esc(title)}</h3>${hint ? `<div class="tip" style="margin-bottom:8px">${esc(hint)}</div>` : ""}<textarea id="t" placeholder="${esc(placeholder || "")}">${esc(initial || "")}</textarea><div class="tip">输入/粘贴后，点左上角「完成」关闭本页返回脚本</div></body></html>`;
  const wv = new WebView();
  await wv.loadHTML(html);
  await wv.present(false);
  try {
    const v = await wv.evaluateJavaScript("String(document.getElementById('t').value || '')");
    return String(v || "").trim();
  } catch (_) {
    return "";
  }
}

function cleanToken(t) {
  return String(t || "").replace(/\s+/g, "").trim();
}

// 弹出 Token 输入框（仅 App 内运行可用；组件内不能弹交互框）
async function promptToken() {
  let clip = "";
  try { clip = String(Pasteboard.paste() || "").trim(); } catch (_) {}
  const initial = clip.indexOf("ticket=") >= 0 ? clip : "";
  const v = await webViewPrompt("输入 Token", initial, "ticket=TK-...; user_id=...; vehicle_id=...", "粘贴完整 Cookie，可整串粘贴到输入框。已尝试从剪贴板读取。");
  return cleanToken(v);
}

// —— 登录：手机号 + 密码，换取 ticket + user_id ——
async function loginByPhone(phone, password) {
  const resp = await signedPost("/cfmotoservermall/user/loginByPhone/", { password: password, phone: phone });
  const raw = resp || {};
  const body = (raw.data && typeof raw.data === "object") ? raw.data : raw;
  const ticket = body.ticket || raw.ticket || "";
  const u = body.user || raw.user || null;
  const userId = (u && (u.user_id || u.id || u.userId)) || body.userId || body.user_id || "";
  if (!ticket) {
    throw new Error(raw.msg || raw.message || ("登录失败 code=" + raw.code));
  }
  return { ticket: String(ticket), userId: String(userId || "") };
}

// —— 密码登录完整流程 ——
async function passwordLoginFlow() {
  const phone = await webViewPrompt("密码登录", "", "11 位手机号", "输入春风 App 注册手机号。");
  if (!phone) return false;
  const password = await webViewPrompt("输入密码", "", "登录密码", "输入账号登录密码（不是短信验证码）。");
  if (!password) return false;
  try {
    const { ticket, userId } = await loginByPhone(phone, password);
    const cookie = "ticket=" + ticket + (userId ? "; user_id=" + userId : "");
    TOKEN = cookie;
    saveToken(cookie);
    return true;
  } catch (e) {
    await webViewPrompt("登录失败", String(e && e.message || e), "", "请确认手机号和密码正确后重试。");
    return false;
  }
}

function imageToBase64(img) {
  try { return Data.fromPNG(img).toBase64String(); } catch (_) { return ""; }
}

function imageFromBase64(b64) {
  if (!b64) return null;
  try { return Image.fromData(Data.fromBase64String(b64)); } catch (_) { return null; }
}

// 兼容：URL / dataURI / 裸 base64 三种来源
async function imageFromField(val) {
  if (!val) return null;
  const s = String(val).trim();
  if (!s) return null;
  if (s.startsWith("data:")) {
    const i = s.indexOf("base64,");
    if (i > 0) return imageFromBase64(s.slice(i + 7));
    return null;
  }
  if (s.startsWith("http://") || s.startsWith("https://")) {
    try {
      const req = new Request(s);
      req.timeoutInterval = 10;
      return await req.loadImage();
    } catch (_) { return null; }
  }
  return imageFromBase64(s);
}

// 车辆照片最长边缩到 <= maxSide 再存 base64：省内存也省缓存体积
function shrinkImage(img, maxSide) {
  try {
    const sz = img.size;
    if (!sz || !sz.width || !sz.height) return img;
    const m = Math.max(sz.width, sz.height);
    if (m <= maxSide) return img;
    const k = maxSide / m;
    const dc = new DrawContext();
    dc.size = new Size(Math.round(sz.width * k), Math.round(sz.height * k));
    dc.opaque = false;
    dc.drawImageInRect(img, new Rect(0, 0, dc.size.width, dc.size.height));
    return dc.getImage() || img;
  } catch (_) { return img; }
}

function extractMineInfo(mine) {
  const d = mine && mine.data;
  const item = Array.isArray(d) ? d[0] : d;
  if (!item) return null;
  return {
    deviceId: item.deviceId || item.device_id || item.vehicleId || null,
    picUrl: item.assistantWholeCarPic || item.vehicleTypeImageUrl || "",
  };
}

function getFeatureNames(d) {
  const map = [
    ["checkVehicleFunctionSign1110", "远程解锁"],
    ["checkVehicleFunctionSign1108", "定位"],
    ["checkVehicleFunctionSign06", "车控"],
    ["checkVehicleFunctionSign12", "F12"],
    ["checkVehicleFunctionSign16", "F16"],
    ["checkVehicleFunctionSign46", "F46"],
    ["checkVehicleFunctionSign48", "F48"],
    ["checkVehicleFunctionSign1123", "F1123"],
  ];
  return map.filter((x) => d[x[0]] === true).map((x) => x[1]);
}

function buildWidget(d, family, vehicleImage) {
  const w = new ListWidget();
  // —— 极核同款配色 ——
  const C_BG = new Color("#ECF5FF");      // 淡蓝背景
  const C_NAME = new Color("#1d4ed8");    // 车名 - 宝蓝
  const C_NUM = new Color("#0f172a");     // 大数字 - 深灰蓝
  const C_TEXT = new Color("#475569");    // 次要文字 - 石板灰
  const C_OK = new Color("#059669");      // 正常/在线 - 翠绿
  const C_DANGER = new Color("#dc2626");  // 警告/离线 - 红

  w.backgroundColor = C_BG;
  try { w.backgroundStyle = "default"; } catch (_) {}   // iOS 27.2+：明确用“自定义底色”而不是系统玻璃外观
  w.setPadding(10, 12, 10, 12);
  w.spacing = 2;

  const online = String(d.deviceState || "").toUpperCase() === "ONLINE";
  const isFuel = String(d.energyType) === "1";
  const imgW = family === "large" ? 160 : 140;

  function statusColor(txt) {
    const s = String(txt || "");
    if (s.includes("充足") || s.includes("正常")) return C_OK;
    if (s.includes("警告") || s.includes("不足") || s.includes("过低") || s.includes("亏电") || s.includes("低")) return C_DANGER;
    return C_TEXT;
  }

  // —— 第一行：车名 + 状态 + 时间 ——
  const rowTop = w.addStack();
  rowTop.layoutHorizontally();
  rowTop.centerAlignContent();
  rowTop.spacing = 4;
  const name = rowTop.addText(String(d.vehicleType || "春风摩托"));
  name.font = Font.boldSystemFont(14);
  name.textColor = C_NAME;
  name.lineLimit = 1;
  name.minimumScaleFactor = 0.8;
  rowTop.addSpacer();
  const st = rowTop.addText((online ? "●在线" : "○离线") + " · " + String(d.gsmRxLevStr || ""));
  st.font = Font.systemFont(8);
  st.textColor = online ? C_OK : C_DANGER;
  st.lineLimit = 1;
  rowTop.addSpacer(2);
  const t = new Date();
  const timeTxt = rowTop.addText("刷新 " + String(t.getHours()).padStart(2, "0") + ":" + String(t.getMinutes()).padStart(2, "0"));
  timeTxt.font = Font.systemFont(8);
  timeTxt.textColor = C_TEXT;
  w.addSpacer(4);

  // —— 主视觉：左数据 + 右照片 ——
  const rowMain = w.addStack();
  rowMain.layoutHorizontally();
  rowMain.topAlignContent();
  rowMain.spacing = 8;

  const leftCol = rowMain.addStack();
  leftCol.layoutVertically();
  leftCol.spacing = 2;

  // 油量进度条（油量上方）
  if (isFuel) {
    const pct = oilPercent(d);
    if (pct != null) {
      const barW = family === "small" ? 115 : (family === "large" ? 128 : 150);
      const barImg = drawBar(pct, barW, 6, oilBarColor(d.remainingOil), new Color("#dbe3ee"));
      const barEl = leftCol.addImage(barImg);
      barEl.imageSize = new Size(barW, 6);
      barEl.leftAlignImage();
    }
  }

  // 油量 大数字
  const oilRow = leftCol.addStack();
  oilRow.layoutHorizontally();
  oilRow.centerAlignContent();
  oilRow.spacing = 3;
  if (isFuel) {
    const oL = oilRow.addText("油量");
    oL.font = Font.systemFont(10);
    oL.textColor = C_TEXT;
    oL.lineLimit = 1;
    const big = oilRow.addText(fmt(d.remainingOil) + "/" + fmt(d.totalOilNum));
    big.font = Font.systemFont(10);
    big.textColor = C_NUM;
    big.lineLimit = 1;
    const unit = oilRow.addText("格");
    unit.font = Font.systemFont(10);
    unit.textColor = C_TEXT;
    unit.lineLimit = 1;
    if (d.remainingOilDisplay) {
      const os = oilRow.addText(String(d.remainingOilDisplay));
      os.font = Font.systemFont(10);
      os.textColor = statusColor(d.remainingOilDisplay);
      os.lineLimit = 1;
    }
  } else {
    const big = oilRow.addText(fmt(d.bmsSoc, "%"));
    big.font = Font.heavySystemFont(22);
    big.textColor = C_NUM;
    big.lineLimit = 1;
  }
  oilRow.addSpacer();

  // 电压
  const voltRow = leftCol.addStack();
  voltRow.layoutHorizontally();
  voltRow.centerAlignContent();
  voltRow.spacing = 3;
  const vL = voltRow.addText("电压");
  vL.font = Font.systemFont(10);
  vL.textColor = C_TEXT;
  const vV = voltRow.addText(fmt(d.fireVoltage, "V"));
  vV.font = Font.systemFont(10);
  vV.textColor = C_NUM;
  vV.lineLimit = 1;
  const vS = voltRow.addText(String(d.fireVoltageDisplay || ""));
  vS.font = Font.systemFont(10);
  vS.textColor = statusColor(d.fireVoltageDisplay);
  vS.lineLimit = 1;
  voltRow.addSpacer();

  // 续航 · 油耗
  const r1 = leftCol.addText("续航 " + fmt(d.hmiRidableMile, "km") + "  ·  " + (isFuel ? "油耗 " : "电耗 ") + fmt(d.powerUseAvg));
  r1.font = Font.systemFont(10);
  r1.textColor = C_TEXT;
  r1.lineLimit = 1;
  // 总里程
  const r2 = leftCol.addText("总里程 " + fmt(d.totalRideMile, "km"));
  r2.font = Font.systemFont(10);
  r2.textColor = C_TEXT;
  r2.lineLimit = 1;

  // 当月里程（接口单位是米，换算成 km）
  const mk = parseFloat(d.rideMileageMonth);
  const r3 = leftCol.addText("当月里程 " + (isNaN(mk) ? "—" : String(Math.round(mk / 100) / 10)) + " km");
  r3.font = Font.systemFont(10);
  r3.textColor = C_TEXT;
  r3.lineLimit = 1;

  // 骑行信息（中/大卡片：日期·里程 一行 + 终点一行）
  if (family !== "small") {
    const h = d.vehicleRideHistoryListVO;
    if (h) {
      const rd = leftCol.addText((h.startTime || "—") + "  ·  " + (h.dayRideMileage != null && h.dayRideMileage !== "" ? h.dayRideMileage : h.rideMileage) + "km");
      rd.font = Font.systemFont(10);
      rd.textColor = C_TEXT;
      rd.lineLimit = 1;
      const ra = leftCol.addText(h.endAddr || "—");
      ra.font = Font.systemFont(10);
      ra.textColor = C_TEXT;
      ra.lineLimit = 2;
    }
  }

  // 右侧照片
  if (family !== "small" && vehicleImage) {
    const rightCol = rowMain.addStack();
    rightCol.layoutVertically();
    rightCol.bottomAlignContent();
    rightCol.size = new Size(imgW + 4, 0);
    const im = rightCol.addImage(vehicleImage);
    let imgH = Math.round(imgW * 0.8);
    try {
      const sz = vehicleImage.size;
      if (sz && sz.width > 0 && sz.height > 0) imgH = Math.round(imgW * (sz.height / sz.width));
    } catch (_) {}
    im.imageSize = new Size(imgW, imgH);
    im.applyFittingContentMode();
    im.rightAlignImage();
    const rt = rightCol.addText("最后上报 " + fmt(d.dataLastUpdateTime));
    rt.font = Font.systemFont(8);
    rt.textColor = C_TEXT;
    rt.lineLimit = 1;
    rt.rightAlignText();
  }

  if (family === "large") {
    w.addSpacer(3);
    const foot = w.addText("更新 " + fmt(d.dataLastUpdateTime));
    foot.font = Font.systemFont(8);
    foot.textColor = C_TEXT;
    foot.lineLimit = 1;
  }
  return w;
}

function buildFallback(title, message) {
  const w = new ListWidget();
  // iOS 27.2：主屏小组件新增玻璃/透明外观（backgroundStyle）。不显式给底色时，
  // 默认底色在深色/玻璃外观下可能是黑色，而下面文字是 Color.black() → 看上去就是“整块纯黑”。
  // 所以 fallback 也强制给浅色底，保证报错文字能看见。
  try {
    w.backgroundColor = new Color("#ECF5FF");
    w.backgroundStyle = "default";
  } catch (_) {}
  w.addSpacer(10);
  const t = w.addText(title);
  t.font = Font.semiboldSystemFont(14);
  t.textColor = Color.black();
  w.addSpacer(8);
  const m = w.addText(message);
  m.font = Font.systemFont(11);
  m.textColor = new Color("#6b7280");
  w.addSpacer();
  return w;
}

// 小组件里跑的时候把关键步骤写进日志文件（App 内运行时会在控制台打印上次日志，方便排查）
function widgetLog(msg) {
  if (!config.runsInWidget) return;
  const line = new Date().toISOString() + " " + msg + "\n";
  let s = line;
  try {
    const fm = FileManager.local();
    const p = fm.joinPath(fm.documentsDirectory(), "cfmoto_widget.log");
    s = (fm.fileExists(p) ? String(fm.readString(p) || "") : "") + line;
    if (s.length > 4000) s = s.slice(-2500);
    fm.writeString(p, s);
  } catch (_) {}
  // 再写一小段进 Keychain：万一小组件与 App 的文件目录不通，App 也能读到
  try { Keychain.set(KEYCHAIN_LOG_KEY, s.slice(-600)); } catch (_) {}
}

function readWidgetLog() {
  try {
    const fm = FileManager.local();
    const p = fm.joinPath(fm.documentsDirectory(), "cfmoto_widget.log");
    if (fm.fileExists(p)) {
      const v = String(fm.readString(p) || "");
      if (v) return v;
    }
  } catch (_) {}
  try {
    if (Keychain.contains(KEYCHAIN_LOG_KEY)) return String(Keychain.get(KEYCHAIN_LOG_KEY) || "");
  } catch (_) {}
  return "";
}

// ================= 入口 =================
async function main() {
  const family = (config.widgetFamily || "medium");
  const isWidget = !!config.runsInWidget || !!config.widgetFamily;
  if (isWidget) widgetLog("start family=" + family);
  if (!isWidget) {
    try { console.log("[CFMOTO] 上次小组件日志:\n" + readWidgetLog().slice(-900)); } catch (_) {}
  }
  try {
    // —— Token：读本地；App 内可登录/删除，组件内只读不弹框 ——
    TOKEN = loadToken();
    if (isWidget) {
      widgetLog("token=" + (TOKEN ? "yes" : "no"));
      if (!TOKEN) {
        // 组件里不能弹交互框，提示去 Scriptable App 里运行登录
        Script.setWidget(buildFallback("⚠️ 未登录", "请打开 Scriptable 运行此脚本，登录后再使用。"));
        Script.complete();
        return;
      }
    } else {
      // App 内运行：弹出操作菜单（含删除 Token）
      const menu = new Alert();
      menu.title = "春风 CFMOTO";
      if (TOKEN) {
        menu.message = "已登录，选择操作";
        menu.addAction("🔄 刷新并显示");
        menu.addAction("🗑 删除 Token");
        menu.addCancelAction("取消");
      } else {
        menu.message = "首次使用请先登录";
        menu.addAction("🔑 密码登录");
        menu.addAction("📋 粘贴 Token");
        menu.addCancelAction("取消");
      }
      const choice = await menu.presentAlert();
      if (TOKEN) {
        if (choice === 1) {
          deleteToken();
          TOKEN = "";
          const w = buildFallback("🗑 已删除 Token", "下次运行会重新弹出登录。");
          await w.presentMedium();
          Script.setWidget(w);
          Script.complete();
          return;
        }
        if (choice === -1) { Script.complete(); return; }
        // choice === 0：刷新并显示，继续往下
      } else {
        let ok = false;
        if (choice === 0) {
          ok = await passwordLoginFlow();
        } else if (choice === 1) {
          const t = await promptToken();
          if (t) { TOKEN = t; saveToken(t); ok = true; }
        }
        if (!ok) {
          const w = buildFallback("⚠️ 未登录", "未完成登录，已取消。");
          await w.presentMedium();
          Script.setWidget(w);
          Script.complete();
          return;
        }
      }
    }

    // small 不加载照片；中/大尺寸小组件只解码 240px 缩略图；App 内用显示图
    const { data: d, image } = await fetchVehicleData(family !== "small");
    if (isWidget) widgetLog("fetched ok");
    const w = buildWidget(d, family, image);
    if (isWidget) {
      Script.setWidget(w);
      widgetLog("setWidget ok");
    } else {
      await w.presentMedium();
      Script.setWidget(w);
    }
  } catch (e) {
    const msg = String(e && e.message || e);
    console.error("[CFMOTO] error:", msg);
    if (isWidget) widgetLog("ERROR " + msg);
    const w = buildFallback("⚠️ 获取失败", msg.slice(0, 60));
    if (isWidget) {
      Script.setWidget(w);
    } else {
      await w.presentMedium();
      Script.setWidget(w);
    }
  }
  Script.complete();
}

main().catch((e) => {
  const msg = String((e && e.message) || e);
  console.error("[CFMOTO 主流程异常]", (e && e.stack) || msg);
  try {
    Script.setWidget(buildFallback("⚠️ 运行失败", msg.slice(0, 60)));
  } catch (_) {}
  Script.complete();
});
