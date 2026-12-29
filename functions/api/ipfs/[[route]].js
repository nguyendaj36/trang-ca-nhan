const PINATA_URL = "https://api.pinata.cloud/pinning";
const MAX_IMAGE_SIZE = 10 * 1024 * 1024;
const IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/svg+xml",
];

export async function onRequest(context) {
  const { request, env } = context;
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const allowedOrigins = parseAllowedOrigins(env.ALLOWED_ORIGINS);
  const originAllowed =
    !origin || origin === url.origin || allowedOrigins.includes(origin);
  const corsOrigin = origin && originAllowed ? origin : null;

  if (request.method === "OPTIONS") {
    if (!originAllowed) {
      return jsonResponse(403, { error: "Origin không được phép truy cập API IPFS." });
    }
    return new Response(null, {
      status: 204,
      headers: buildCorsHeaders(corsOrigin),
    });
  }

  if (!originAllowed) {
    return jsonResponse(403, { error: "API IPFS chỉ nhận yêu cầu từ website đã cấu hình." });
  }

  const jwt = (env.PINATA_JWT || "").trim();
  const demoCode = (env.PINATA_DEMO_CODE || "").trim();
  const route = url.pathname.replace(/^\/api\/ipfs/, "") || "/";

  if (request.method === "GET" && route === "/status") {
    return jsonResponse(
      200,
      {
        configured: Boolean(jwt && demoCode),
        requiresAccessCode: Boolean(jwt && demoCode),
      },
      corsOrigin
    );
  }

  if (request.method !== "POST" || route !== "/nft") {
    return jsonResponse(404, { error: "Đường dẫn API IPFS không tồn tại." }, corsOrigin);
  }

  if (!jwt || !demoCode) {
    return jsonResponse(503, { error: "Máy chủ chưa cấu hình đủ dịch vụ tải ảnh IPFS." }, corsOrigin);
  }

  const auth = request.headers.get("Authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!(await secureEqual(token, demoCode))) {
    return jsonResponse(
      401,
      { error: "Mã truy cập IPFS chưa đúng. Hãy kiểm tra và thử lại." },
      corsOrigin
    );
  }

  try {
    const { file, metadata } = await readUpload(request);

    const imageBody = new FormData();
    imageBody.append("file", file, file.name || "artwork");
    imageBody.append("pinataMetadata", JSON.stringify({ name: metadata.name }));
    imageBody.append("pinataOptions", JSON.stringify({ cidVersion: 1 }));

    const imageCID = await pinToPinata("pinFileToIPFS", jwt, imageBody);
    const nftMetadata = {
      name: metadata.name,
      description: metadata.description,
      image: `ipfs://${imageCID}`,
      external_url: "",
      attributes: metadata.attributes,
      created_at: new Date().toISOString(),
    };

    const metadataCID = await pinToPinata(
      "pinJSONToIPFS",
      jwt,
      JSON.stringify({
        pinataContent: nftMetadata,
        pinataMetadata: { name: `${metadata.name} - Metadata` },
        pinataOptions: { cidVersion: 1 },
      }),
      { "Content-Type": "application/json" }
    );

    return jsonResponse(
      200,
      { imageCID, metadataCID, tokenURI: `ipfs://${metadataCID}` },
      corsOrigin
    );
  } catch (error) {
    return jsonResponse(
      error.status || 502,
      {
        error: error.status
          ? error.message
          : "Không kết nối được với Pinata. Hãy thử lại sau.",
      },
      corsOrigin
    );
  }
}

function parseAllowedOrigins(raw) {
  if (!raw || !raw.trim()) return [];
  return raw
    .split(",")
    .map((item) => item.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function buildCorsHeaders(corsOrigin) {
  const headers = {
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Authorization, Content-Type",
    "Access-Control-Max-Age": "86400",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
    "Referrer-Policy": "strict-origin-when-cross-origin",
    "X-Frame-Options": "DENY",
    "X-Content-Type-Options": "nosniff",
    Vary: "Origin",
  };
  if (corsOrigin) {
    headers["Access-Control-Allow-Origin"] = corsOrigin;
  }
  return headers;
}

function jsonResponse(status, data, corsOrigin = null) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      ...buildCorsHeaders(corsOrigin),
    },
  });
}

async function secureEqual(actual, expected) {
  if (!actual || !expected) return false;
  const encoder = new TextEncoder();
  const [hashA, hashB] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(actual)),
    crypto.subtle.digest("SHA-256", encoder.encode(expected)),
  ]);
  const bytesA = new Uint8Array(hashA);
  const bytesB = new Uint8Array(hashB);
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

async function readUpload(request) {
  const contentType = request.headers.get("Content-Type") || "";
  if (!contentType.startsWith("multipart/form-data;")) {
    throw requestError(415, "Yêu cầu tải lên phải có tệp ảnh và metadata.");
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    throw requestError(400, "Dữ liệu tải lên không hợp lệ.");
  }

  const file = formData.get("image");
  let metadata;
  try {
    metadata = JSON.parse(String(formData.get("metadata") || ""));
  } catch {
    throw requestError(400, "Metadata tải lên không hợp lệ.");
  }

  if (!(file instanceof Blob) || file.size === 0 || !IMAGE_TYPES.includes(file.type)) {
    throw requestError(400, "Vui lòng chọn ảnh JPG, PNG, GIF, WebP hoặc SVG hợp lệ.");
  }
  if (file.size > MAX_IMAGE_SIZE) {
    throw requestError(413, "Tệp ảnh phải có dung lượng tối đa 10 MB.");
  }
  if (
    !metadata ||
    typeof metadata.name !== "string" ||
    !metadata.name.trim() ||
    typeof metadata.description !== "string" ||
    !Array.isArray(metadata.attributes) ||
    metadata.attributes.some(
      (item) => !item || typeof item.trait_type !== "string" || typeof item.value !== "string"
    )
  ) {
    throw requestError(400, "Tên tác phẩm và metadata không hợp lệ.");
  }

  return { file, metadata };
}

async function pinToPinata(endpoint, jwt, body, headers = {}) {
  const response = await fetch(`${PINATA_URL}/${endpoint}`, {
    method: "POST",
    headers: { ...headers, Authorization: `Bearer ${jwt}` },
    body,
    signal: AbortSignal.timeout(30000),
  });

  if (!response.ok) {
    await response.body?.cancel();
    const message =
      response.status === 401 || response.status === 403
        ? "Pinata từ chối JWT. Kiểm tra khóa và quyền ghim tệp, JSON trên Cloudflare."
        : `Pinata từ chối yêu cầu tải lên (HTTP ${response.status}).`;
    throw requestError(502, message);
  }

  const { IpfsHash } = await response.json();
  if (!/^(Qm[1-9A-HJ-NP-Za-km-z]{44}|b[a-z2-7]{20,})$/.test(IpfsHash)) {
    throw requestError(502, "Pinata trả về CID không hợp lệ.");
  }
  return IpfsHash;
}

function requestError(status, message) {
  return Object.assign(new Error(message), { status });
}
