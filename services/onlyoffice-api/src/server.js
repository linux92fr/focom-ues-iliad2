import crypto from "node:crypto";
import dns from "node:dns/promises";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import cors from "cors";
import "dotenv/config";
import express from "express";
import jwt from "jsonwebtoken";

function resolvePort(rawValue, fallbackPort = 3001) {
  const trimmed = String(rawValue ?? "").trim();
  if (!trimmed) return fallbackPort;
  if (!/^\d+$/.test(trimmed)) {
    throw new Error("Variable d'environnement PORT invalide : entier entre 1 et 65535 attendu.");
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1 || parsed > 65535) {
    throw new Error("Variable d'environnement PORT invalide : entier entre 1 et 65535 attendu.");
  }
  return parsed;
}

function resolvePositiveInt(rawValue, fallback, envName) {
  const trimmed = String(rawValue ?? "").trim();
  if (!trimmed) return fallback;
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(`Variable d'environnement ${envName} invalide : entier positif attendu.`);
  }
  const parsed = Number(trimmed);
  if (!Number.isSafeInteger(parsed) || parsed < 1) {
    throw new Error(`Variable d'environnement ${envName} invalide : entier positif attendu.`);
  }
  return parsed;
}

function resolveTrustProxy(rawValue) {
  const trimmed = String(rawValue ?? "").trim().toLowerCase();
  if (!trimmed || trimmed === "false" || trimmed === "0") {
    return false;
  }
  if (!/^\d+$/.test(trimmed)) {
    throw new Error(
      "Variable d'environnement TRUST_PROXY invalide : utilisez false/0 ou un entier entre 1 et 10.",
    );
  }
  const hops = Number(trimmed);
  if (!Number.isSafeInteger(hops) || hops < 1 || hops > 10) {
    throw new Error(
      "Variable d'environnement TRUST_PROXY invalide : utilisez false/0 ou un entier entre 1 et 10.",
    );
  }
  return hops;
}

function resolveTimeoutMs(value, fallbackMs = 10000) {
  const trimmed = String(value ?? "").trim();
  if (!trimmed) return fallbackMs;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallbackMs;
}

const PORT = resolvePort(process.env.PORT, 3001);
const TRUST_PROXY = resolveTrustProxy(process.env.TRUST_PROXY);
const GUEST_SESSION_RATE_LIMIT_WINDOW_MS = resolvePositiveInt(
  process.env.GUEST_SESSION_RATE_LIMIT_WINDOW_MS,
  60000,
  "GUEST_SESSION_RATE_LIMIT_WINDOW_MS",
);
const GUEST_SESSION_RATE_LIMIT_MAX = resolvePositiveInt(
  process.env.GUEST_SESSION_RATE_LIMIT_MAX,
  10,
  "GUEST_SESSION_RATE_LIMIT_MAX",
);
const GUEST_DOCUMENTS_RATE_LIMIT_WINDOW_MS = resolvePositiveInt(
  process.env.GUEST_DOCUMENTS_RATE_LIMIT_WINDOW_MS,
  60000,
  "GUEST_DOCUMENTS_RATE_LIMIT_WINDOW_MS",
);
const GUEST_DOCUMENTS_RATE_LIMIT_MAX = resolvePositiveInt(
  process.env.GUEST_DOCUMENTS_RATE_LIMIT_MAX,
  60,
  "GUEST_DOCUMENTS_RATE_LIMIT_MAX",
);
const SOURCE_RATE_LIMIT_WINDOW_MS = resolvePositiveInt(
  process.env.SOURCE_RATE_LIMIT_WINDOW_MS,
  60000,
  "SOURCE_RATE_LIMIT_WINDOW_MS",
);
const SOURCE_RATE_LIMIT_MAX = resolvePositiveInt(
  process.env.SOURCE_RATE_LIMIT_MAX,
  300,
  "SOURCE_RATE_LIMIT_MAX",
);
const RATE_LIMIT_MAX_ENTRIES = resolvePositiveInt(
  process.env.RATE_LIMIT_MAX_ENTRIES,
  10000,
  "RATE_LIMIT_MAX_ENTRIES",
);
const PUBLIC_API_URL = requiredEnv("PUBLIC_API_URL").replace(/\/+$/, "");
const ONLYOFFICE_URL = requiredEnv("ONLYOFFICE_URL").replace(/\/+$/, "");
const ONLYOFFICE_JWT_SECRET = requiredEnv("ONLYOFFICE_JWT_SECRET");
const SUPABASE_URL = requiredEnv("SUPABASE_URL").replace(/\/+$/, "");
const SUPABASE_ANON_KEY = requiredEnv("SUPABASE_ANON_KEY");
const SUPABASE_SERVICE_ROLE_KEY = requiredEnv("SUPABASE_SERVICE_ROLE_KEY");
const DOCUMENTS_BUCKET = process.env.DOCUMENTS_BUCKET || "documents";
const SUPABASE_TIMEOUT_MS = resolveTimeoutMs(process.env.SUPABASE_TIMEOUT_MS, 10000);
const MAX_CALLBACK_FILE_BYTES = 52428800;
const CALLBACK_DOWNLOAD_TIMEOUT_MS = resolveTimeoutMs(
  process.env.CALLBACK_DOWNLOAD_TIMEOUT_MS,
  30000,
);
const SOURCE_TOKEN_TTL_SECONDS = resolvePositiveInt(
  process.env.ONLYOFFICE_SOURCE_TOKEN_TTL_SECONDS,
  120,
  "ONLYOFFICE_SOURCE_TOKEN_TTL_SECONDS",
);
const REQUIRE_SOURCE_DS_JWT =
  String(process.env.ONLYOFFICE_REQUIRE_SOURCE_JWT ?? "true").trim().toLowerCase() !== "false";
const MAX_CALLBACK_CACHE_ENTRIES = 1000;
const documentCallbackQueues = new Map();
const callbackIdempotencyCache = new Map();

const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || "https://focomues-iliad.fr")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

// Permissions des invités (accès par code nominatif) : lecture seule stricte.
const GUEST_PERMISSIONS = {
  can_view: true,
  can_edit: false,
  can_download: false,
  can_print: false,
  can_comment: false,
  can_review: false,
};

function decodeBearerPayload(token) {
  try {
    const decoded = jwt.decode(token);
    return decoded && typeof decoded === "object" ? decoded : null;
  } catch {
    return null;
  }
}

function normalizeName(value) {
  return String(value ?? "").toLowerCase().replace(/\s+/g, " ").trim();
}

function verifyGuestToken(token) {
  let verified;
  try {
    verified = jwt.verify(token, ONLYOFFICE_JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    throw new HttpError(401, "Session invitée invalide ou expirée.");
  }
  if (
    !verified ||
    verified.kind !== "guest" ||
    !verified.name ||
    !/^[0-9a-f-]{36}$/i.test(String(verified.codeId || ""))
  ) {
    throw new HttpError(401, "Session invitée invalide.");
  }
  return verified;
}

function signGuestToken(codeId, name) {
  return jwt.sign({ kind: "guest", codeId, name }, ONLYOFFICE_JWT_SECRET, {
    algorithm: "HS256",
    expiresIn: "12h",
  });
}

function signSourceToken(documentId, key) {
  return jwt.sign(
    { kind: "source", documentId, key, jti: crypto.randomUUID() },
    ONLYOFFICE_JWT_SECRET,
    {
      algorithm: "HS256",
      expiresIn: SOURCE_TOKEN_TTL_SECONDS,
    },
  );
}

function verifySourceToken(token) {
  if (!token || typeof token !== "string") {
    throw new HttpError(401, "Jeton de source documentaire manquant.");
  }
  let verified;
  try {
    verified = jwt.verify(token, ONLYOFFICE_JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    throw new HttpError(401, "Jeton de source documentaire invalide ou expiré.");
  }
  if (
    !verified ||
    typeof verified !== "object" ||
    verified.kind !== "source" ||
    !/^[0-9a-f-]{36}$/i.test(String(verified.documentId || ""))
  ) {
    throw new HttpError(401, "Jeton de source documentaire invalide.");
  }
  return verified;
}

function verifyDocumentServerSourceAuth(request) {
  const token = bearerToken(request);
  let verified;
  try {
    verified = jwt.verify(token, ONLYOFFICE_JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    throw new HttpError(401, "Jeton ONLYOFFICE Document Server invalide ou expiré.");
  }
  if (!verified || typeof verified !== "object") {
    throw new HttpError(401, "Jeton ONLYOFFICE Document Server invalide.");
  }
  const payload =
    verified.payload && typeof verified.payload === "object" ? verified.payload : verified;
  // Rejeter toute réutilisation de config.token, guestToken ou sourceToken.
  if (payload.kind || payload.document || payload.editorConfig) {
    throw new HttpError(403, "Jeton non autorisé pour l'accès source Document Server.");
  }
  if (typeof payload.url !== "string" || payload.url.length === 0) {
    throw new HttpError(403, "URL du jeton Document Server manquante.");
  }
  let parsed;
  try {
    parsed = new URL(payload.url);
  } catch {
    throw new HttpError(403, "URL du jeton Document Server invalide.");
  }
  const expectedOrigin = new URL(PUBLIC_API_URL).origin;
  const requestSourceToken = String(request.query?.token || "");
  if (
    parsed.origin !== expectedOrigin ||
    parsed.pathname !== "/api/onlyoffice/source" ||
    parsed.searchParams.get("token") !== requestSourceToken
  ) {
    throw new HttpError(403, "Portée du jeton Document Server invalide.");
  }
  return payload;
}

const EDITOR_TYPES = {
  doc: "word",
  docm: "word",
  docx: "word",
  dot: "word",
  dotm: "word",
  dotx: "word",
  odt: "word",
  ott: "word",
  rtf: "word",
  txt: "word",
  csv: "cell",
  ods: "cell",
  ots: "cell",
  xls: "cell",
  xlsm: "cell",
  xlsx: "cell",
  xlt: "cell",
  xltm: "cell",
  xltx: "cell",
  odp: "slide",
  otp: "slide",
  pot: "slide",
  potm: "slide",
  potx: "slide",
  pps: "slide",
  ppsm: "slide",
  ppsx: "slide",
  ppt: "slide",
  pptm: "slide",
  pptx: "slide",
  pdf: "pdf",
};

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function requiredEnv(name) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Variable d'environnement manquante : ${name}`);
  return value;
}

function bearerToken(request) {
  const match = String(request.headers.authorization || "").match(/^Bearer\s+(.+)$/i);
  if (!match) throw new HttpError(401, "Session Supabase requise.");
  return match[1];
}

function supabaseHeaders(token, extra = {}) {
  return {
    apikey: SUPABASE_ANON_KEY,
    authorization: `Bearer ${token}`,
    ...extra,
  };
}

async function serviceRoleRows(table, query) {
  const response = await fetch(`${SUPABASE_URL}/rest/v1/${table}?${query}`, {
    headers: {
      apikey: SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
    },
    signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
  });
  if (!response.ok) throw new HttpError(503, "Impossible de charger les autorisations ONLYOFFICE.");
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new HttpError(503, "Réponse d'autorisations ONLYOFFICE invalide.");
  return rows;
}

async function resolveOnlyOfficePermissions(userId) {
  const [roleRows, userRows, assignedRoles] = await Promise.all([
    serviceRoleRows(
      "onlyoffice_role_permissions",
      "select=role,can_view,can_edit,can_download,can_print,can_comment,can_review",
    ),
    serviceRoleRows(
      "onlyoffice_user_permissions",
      `select=can_view,can_edit,can_download,can_print,can_comment,can_review&user_id=eq.${encodeURIComponent(userId)}`,
    ),
    serviceRoleRows("user_roles", `select=role&user_id=eq.${encodeURIComponent(userId)}`),
  ]);

  const roles = assignedRoles.map((row) => row.role);
  if (roles.includes("admin")) {
    return {
      can_view: true,
      can_edit: true,
      can_download: true,
      can_print: true,
      can_comment: true,
      can_review: true,
    };
  }

  const rolePermissions = roleRows.filter((row) => roles.includes(row.role));
  const fields = ["can_view", "can_edit", "can_download", "can_print", "can_comment", "can_review"];
  const resolved = Object.fromEntries(
    fields.map((field) => [
      field,
      rolePermissions.some((row) => row[field] === true),
    ]),
  );
  const override = userRows[0];
  if (override) {
    for (const field of fields) {
      if (typeof override[field] === "boolean") resolved[field] = override[field];
    }
  }
  if (resolved.can_edit) resolved.can_view = true;
  if (!resolved.can_view) resolved.can_edit = false;
  return resolved;
}

async function requireEditorUser(request) {
  const token = bearerToken(request);
  const bearerPayload = decodeBearerPayload(token);
  if (bearerPayload && bearerPayload.kind === "guest") {
    const guest = verifyGuestToken(token);
    return {
      token: null,
      guest,
      user: { id: `guest-${guest.codeId}`, user_metadata: { display_name: guest.name } },
      permissions: GUEST_PERMISSIONS,
    };
  }
  const userResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: {
      apikey: SUPABASE_ANON_KEY,
      authorization: `Bearer ${token}`,
    },
    signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
  });
  if (!userResponse.ok) throw new HttpError(401, "Session Supabase invalide.");

  const user = await userResponse.json();
  const permissions = await resolveOnlyOfficePermissions(user.id);
  if (!permissions.can_view) {
    throw new HttpError(403, "Vous n'êtes pas autorisé à consulter ce document.");
  }
  return { token, user, permissions };
}

async function loadDocument(documentId, token) {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/documents?id=eq.${encodeURIComponent(documentId)}&is_archived=eq.false&select=id,file_name,file_path,file_type,file_size,storage_provider,storage_bucket,updated_at`,
    {
      headers: supabaseHeaders(token),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    },
  );
  if (!response.ok) throw new HttpError(500, "Impossible de charger les informations du document.");
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1) throw new HttpError(404, "Document introuvable.");
  if (rows[0].storage_provider !== "supabase") {
    throw new HttpError(400, "Ce document doit être modifié dans son stockage d'origine.");
  }
  return rows[0];
}

async function validateGuestCode(guest) {
  const rows = await serviceRoleRows(
    "document_access_codes",
    `select=id,full_name,revoked_at&id=eq.${encodeURIComponent(guest.codeId)}`,
  );
  const invite = rows[0];
  if (!invite || invite.revoked_at || normalizeName(invite.full_name) !== normalizeName(guest.name)) {
    throw new HttpError(403, "Le code d'accès a été révoqué ou n'est plus valide.");
  }
}

async function loadGuestAuthorizedDocumentIds(codeId) {
  const rows = await serviceRoleRows(
    "document_access_code_documents",
    `select=document_id&access_code_id=eq.${encodeURIComponent(codeId)}`,
  );
  return rows
    .map((row) => String(row.document_id || "").trim())
    .filter((id) => /^[0-9a-f-]{36}$/i.test(id));
}

async function loadGuestAuthorizedDocuments(codeId) {
  const docIds = await loadGuestAuthorizedDocumentIds(codeId);
  if (docIds.length === 0) return [];

  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/documents?id=in.(${docIds.map(encodeURIComponent).join(",")})&is_archived=eq.false&storage_provider=eq.supabase&select=id,title,description,file_name,file_size,file_type,storage_provider,created_at,document_categories(name)&order=created_at.desc`,
    {
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      },
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    },
  );
  if (!response.ok) throw new HttpError(503, "Impossible de charger les documents autorisés.");
  const rows = await response.json();
  if (!Array.isArray(rows)) throw new HttpError(503, "Réponse de documents autorisés invalide.");
  return rows.map((row) => ({
    id: row.id,
    title: row.title,
    description: row.description ?? null,
    file_name: row.file_name,
    file_size: row.file_size ?? null,
    file_type: row.file_type ?? null,
    storage_provider: row.storage_provider,
    created_at: row.created_at,
    document_categories: row.document_categories ?? null,
  }));
}

async function loadGuestDocument(documentId, codeId) {
  const grants = await serviceRoleRows(
    "document_access_code_documents",
    `select=document_id&access_code_id=eq.${encodeURIComponent(codeId)}&document_id=eq.${encodeURIComponent(documentId)}`,
  );
  if (grants.length === 0) {
    throw new HttpError(403, "Ce document n'est pas autorisé pour ce code d'accès.");
  }

  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/documents?id=eq.${encodeURIComponent(documentId)}&is_archived=eq.false&storage_provider=eq.supabase&select=id,file_name,file_path,file_type,file_size,storage_provider,storage_bucket,updated_at`,
    {
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      },
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    },
  );
  if (!response.ok) throw new HttpError(503, "Impossible de vérifier l'accès au document.");
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1) {
    throw new HttpError(404, "Document introuvable ou non accessible avec un code invité.");
  }
  return rows[0];
}

function fileExtension(fileName) {
  return path.extname(fileName || "").slice(1).toLowerCase();
}

function documentVersionKey(document) {
  const version = crypto
    .createHash("sha256")
    .update(`${document.file_path}:${document.updated_at || ""}:${document.file_size || 0}`)
    .digest("hex")
    .slice(0, 24);
  return `doc-${document.id}-${version}`;
}

function encodeStoragePath(filePath) {
  return filePath.split("/").map(encodeURIComponent).join("/");
}

async function createSignedSourceUrl(filePath, bucket = DOCUMENTS_BUCKET, expiresIn = 60) {
  const targetBucket = bucket || DOCUMENTS_BUCKET;
  const response = await fetch(
    `${SUPABASE_URL}/storage/v1/object/sign/${encodeURIComponent(targetBucket)}/${encodeStoragePath(filePath)}`,
    {
      method: "POST",
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({ expiresIn }),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    },
  );
  if (!response.ok) throw new HttpError(500, "Impossible de générer le lien temporaire du document.");
  const data = await response.json();
  return `${SUPABASE_URL}/storage/v1${data.signedURL}`;
}

async function saveDocumentToSupabase(document, bytes, contentType) {
  const targetBucket = document.storage_bucket || DOCUMENTS_BUCKET;
  const uploadResponse = await fetch(
    `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(targetBucket)}/${encodeStoragePath(document.file_path)}`,
    {
      method: "POST",
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "content-type": contentType,
        "x-upsert": "true",
      },
      body: bytes,
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    },
  );
  if (!uploadResponse.ok) throw new Error("Impossible d'enregistrer le document dans Supabase Storage.");

  const updateResponse = await fetch(
    `${SUPABASE_URL}/rest/v1/documents?id=eq.${encodeURIComponent(document.id)}`,
    {
      method: "PATCH",
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "content-type": "application/json",
        prefer: "return=minimal",
      },
      body: JSON.stringify({
        file_size: bytes.byteLength,
        updated_at: new Date().toISOString(),
      }),
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    },
  );
  if (!updateResponse.ok) throw new Error("Le fichier est enregistré, mais sa fiche n'a pas pu être mise à jour.");
}

function verifyCallbackToken(token) {
  if (!token || typeof token !== "string") {
    throw new HttpError(401, "Jeton de callback ONLYOFFICE manquant.");
  }
  let verified;
  try {
    verified = jwt.verify(token, ONLYOFFICE_JWT_SECRET, {
      algorithms: ["HS256"],
    });
  } catch {
    throw new HttpError(401, "Jeton de callback ONLYOFFICE invalide ou expiré.");
  }
  if (!verified || typeof verified !== "object") {
    throw new HttpError(401, "Jeton de callback ONLYOFFICE invalide.");
  }
  return verified.payload && typeof verified.payload === "object"
    ? verified.payload
    : verified;
}

function createRateLimiter({
  windowMs = 60000,
  maxRequests = 10,
  maxEntries = 10000,
  now = () => Date.now(),
} = {}) {
  const buckets = new Map();
  return (request, response, next) => {
    const currentTime = now();
    const clientIp = request.ip || request.socket?.remoteAddress || "unknown";
    let entry = buckets.get(clientIp);
    if (entry && entry.resetAt <= currentTime) {
      buckets.delete(clientIp);
      entry = undefined;
    }

    if (!entry) {
      if (buckets.size >= maxEntries) {
        for (const [key, value] of buckets) {
          if (value.resetAt <= currentTime) {
            buckets.delete(key);
          }
        }
        if (buckets.size >= maxEntries) {
          const oldestKey = buckets.keys().next().value;
          if (oldestKey !== undefined) {
            buckets.delete(oldestKey);
          }
        }
      }
      buckets.set(clientIp, { count: 1, resetAt: currentTime + windowMs });
      next();
      return;
    }

    if (entry.count >= maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((entry.resetAt - currentTime) / 1000));
      response.setHeader("Retry-After", String(retryAfterSeconds));
      response.status(429).json({
        error: "Trop de tentatives. Merci de réessayer plus tard.",
      });
      return;
    }

    entry.count += 1;
    next();
  };
}

const guestSessionRateLimiter = createRateLimiter({
  windowMs: GUEST_SESSION_RATE_LIMIT_WINDOW_MS,
  maxRequests: GUEST_SESSION_RATE_LIMIT_MAX,
  maxEntries: RATE_LIMIT_MAX_ENTRIES,
});
const guestDocumentsRateLimiter = createRateLimiter({
  windowMs: GUEST_DOCUMENTS_RATE_LIMIT_WINDOW_MS,
  maxRequests: GUEST_DOCUMENTS_RATE_LIMIT_MAX,
  maxEntries: RATE_LIMIT_MAX_ENTRIES,
});
const sourceRateLimiter = createRateLimiter({
  windowMs: SOURCE_RATE_LIMIT_WINDOW_MS,
  maxRequests: SOURCE_RATE_LIMIT_MAX,
  maxEntries: RATE_LIMIT_MAX_ENTRIES,
});

const app = express();
app.disable("x-powered-by");
app.set("trust proxy", TRUST_PROXY);
app.use((_request, response, next) => {
  response.setHeader("X-Content-Type-Options", "nosniff");
  response.setHeader("X-Frame-Options", "DENY");
  response.setHeader("Referrer-Policy", "no-referrer");
  response.setHeader("Cache-Control", "no-store");
  next();
});
app.use(cors({
  origin(origin, callback) {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) return callback(null, true);
    callback(new HttpError(403, "Origine non autorisée."));
  },
  methods: ["GET", "POST", "OPTIONS"],
  allowedHeaders: ["authorization", "content-type"],
  maxAge: 86400,
}));
app.use(express.json({ limit: "256kb" }));

app.get("/api/onlyoffice/health", async (_request, response) => {
  try {
    const upstream = await fetch(`${ONLYOFFICE_URL}/healthcheck`, {
      signal: AbortSignal.timeout(5000),
    });
    response.status(upstream.ok ? 200 : 502).json({
      ok: upstream.ok,
      onlyoffice: upstream.ok,
    });
  } catch {
    response.status(502).json({ ok: false, onlyoffice: false });
  }
});

app.post(
  "/api/onlyoffice/guest-session",
  (request, response, next) =>
    (app.locals.guestSessionRateLimiter ?? guestSessionRateLimiter)(request, response, next),
  async (request, response, next) => {
    try {
      const code = String(request.body?.code ?? "").trim().toUpperCase();
      const name = String(request.body?.name ?? "").trim().slice(0, 80);
      if (!/^[A-Z0-9]{4,16}$/.test(code)) throw new HttpError(400, "Code d'accès invalide.");
      if (name.length < 2) throw new HttpError(400, "Merci d'indiquer votre nom complet.");

      const rows = await serviceRoleRows(
        "document_access_codes",
        `select=id,code,full_name,revoked_at&code=eq.${encodeURIComponent(code)}`,
      );
      const invite = rows[0];
      if (!invite || invite.revoked_at) {
        throw new HttpError(403, "Code d'accès invalide ou révoqué.");
      }

      if (invite.full_name) {
        if (normalizeName(invite.full_name) !== normalizeName(name)) {
          throw new HttpError(403, "Ce code d'accès est nominatif : le nom saisi ne correspond pas.");
        }
      } else {
        const bindResponse = await fetch(
          `${SUPABASE_URL}/rest/v1/document_access_codes?id=eq.${encodeURIComponent(invite.id)}&full_name=is.null`,
          {
            method: "PATCH",
            headers: {
              apikey: SUPABASE_SERVICE_ROLE_KEY,
              authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
              "content-type": "application/json",
              prefer: "return=representation",
            },
            body: JSON.stringify({ full_name: name }),
            signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
          },
        );
        if (!bindResponse.ok) throw new HttpError(500, "Impossible d'enregistrer votre nom.");
        const boundRows = await bindResponse.json();
        if (!Array.isArray(boundRows) || boundRows.length !== 1) {
          throw new HttpError(409, "Ce code d'accès vient d'être attribué à un autre nom.");
        }
      }

      void fetch(`${SUPABASE_URL}/rest/v1/document_access_codes?id=eq.${encodeURIComponent(invite.id)}`, {
        method: "PATCH",
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
          "content-type": "application/json",
          prefer: "return=minimal",
        },
        body: JSON.stringify({ last_used_at: new Date().toISOString() }),
        signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
      }).catch((error) => {
        console.error(
          "Failed to update guest code last_used_at",
          error instanceof Error ? error.message : error,
        );
      });

      response.json({ token: signGuestToken(invite.id, name), name });
    } catch (error) {
      next(error);
    }
  },
);

app.get(
  "/api/onlyoffice/guest-documents",
  (request, response, next) =>
    (app.locals.guestDocumentsRateLimiter ?? guestDocumentsRateLimiter)(request, response, next),
  async (request, response, next) => {
  try {
    const token = bearerToken(request);
    let guest;
    try {
      guest = verifyGuestToken(token);
    } catch (error) {
      if (error instanceof HttpError) throw error;
      throw new HttpError(401, "Session invitée invalide ou expirée.");
    }
    await validateGuestCode(guest);
    const documents = await loadGuestAuthorizedDocuments(guest.codeId);
    const categories = Array.from(
      new Set(
        documents
          .map((doc) => doc.document_categories?.name)
          .filter((name) => typeof name === "string" && name.trim().length > 0),
      ),
    )
      .sort((a, b) => a.localeCompare(b, "fr"))
      .map((name) => ({ id: name, name }));
    response.json({ documents, categories });
  } catch (error) {
    next(error);
  }
});

app.post("/api/onlyoffice/config", async (request, response, next) => {
  try {
    const { token, user, permissions, guest } = await requireEditorUser(request);
    const documentId = String(request.body?.documentId || "").trim();
    const requestedMode = request.body?.mode === "view" ? "view" : "edit";
    const isMobileRequest = /Mobi|Android|iPhone|iPad|iPod/i.test(
      String(request.headers["user-agent"] || ""),
    );
    const mode = isMobileRequest ? "view" : requestedMode;
    if (mode === "edit" && !permissions.can_edit) {
      throw new HttpError(403, "Vous disposez uniquement d'un accès en lecture.");
    }
    if (!/^[0-9a-f-]{36}$/i.test(documentId)) {
      throw new HttpError(400, "Identifiant de document invalide.");
    }

    const document = token
      ? await loadDocument(documentId, token)
      : await (async () => {
          await validateGuestCode(guest);
          return loadGuestDocument(documentId, guest.codeId);
        })();
    const extension = fileExtension(document.file_name);
    const documentType = EDITOR_TYPES[extension];
    if (!documentType) throw new HttpError(415, "Ce format n'est pas pris en charge par ONLYOFFICE.");

    const versionKey = documentVersionKey(document);
    const sourceToken = signSourceToken(document.id, versionKey);

    const config = {
      document: {
        fileType: extension,
        key: versionKey,
        title: document.file_name,
        url: `${PUBLIC_API_URL}/api/onlyoffice/source?token=${encodeURIComponent(sourceToken)}`,
        permissions: {
          edit: mode === "edit" && permissions.can_edit,
          download: permissions.can_download,
          print: permissions.can_print,
          comment: mode === "edit" && permissions.can_comment,
          review: mode === "edit" && permissions.can_review,
        },
      },
      documentType,
      editorConfig: {
        callbackUrl: `${PUBLIC_API_URL}/api/onlyoffice/callback`,
        lang: "fr",
        mode,
        user: {
          id: String(user.id),
          name:
            user.user_metadata?.display_name ||
            user.email ||
            "Utilisateur FO COM",
        },
        customization: {
          compactHeader: false,
          forcesave: true,
          help: false,
          hideRightMenu: true,
          ...(isMobileRequest ? { mobile: { disableForceDesktop: true } } : {}),
        },
      },
      type: isMobileRequest ? "mobile" : "desktop",
      width: "100%",
      height: "100%",
    };
    config.token = jwt.sign(config, ONLYOFFICE_JWT_SECRET, {
      algorithm: "HS256",
      expiresIn: "12h",
    });

    response.json({ config });
  } catch (error) {
    next(error);
  }
});

app.get(
  "/api/onlyoffice/source",
  (request, response, next) =>
    (app.locals.sourceRateLimiter ?? sourceRateLimiter)(request, response, next),
  async (request, response, next) => {
  try {
    const requireDsJwt =
      typeof app.locals.requireSourceDsJwt === "boolean"
        ? app.locals.requireSourceDsJwt
        : REQUIRE_SOURCE_DS_JWT;
    if (requireDsJwt) {
      verifyDocumentServerSourceAuth(request);
    }

    const source = verifySourceToken(String(request.query?.token || ""));
    const document = await loadDocumentWithServiceRole(source.documentId);
    if (source.key && source.key !== documentVersionKey(document)) {
      throw new HttpError(409, "La version du document a changé ; veuillez recharger l'éditeur.");
    }
    const signedUrl = await createSignedSourceUrl(
      document.file_path,
      document.storage_bucket || DOCUMENTS_BUCKET,
      60,
    );

    const upstream = await fetch(signedUrl, {
      redirect: "error",
      signal: AbortSignal.timeout(CALLBACK_DOWNLOAD_TIMEOUT_MS),
    });
    if (!upstream.ok) {
      throw new HttpError(502, "Impossible de récupérer le document source.");
    }

    const contentLengthHeader = upstream.headers.get("content-length");
    if (contentLengthHeader !== null) {
      const declaredLength = Number(contentLengthHeader);
      if (Number.isFinite(declaredLength) && declaredLength > MAX_CALLBACK_FILE_BYTES) {
        throw new HttpError(413, "Le document source dépasse la taille maximale autorisée.");
      }
    }

    let bytes;
    if (upstream.body && typeof upstream.body.getReader === "function") {
      const reader = upstream.body.getReader();
      const chunks = [];
      let totalBytes = 0;
      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          if (!value) continue;
          totalBytes += value.byteLength;
          if (totalBytes > MAX_CALLBACK_FILE_BYTES) {
            chunks.length = 0;
            await reader.cancel().catch(() => {});
            throw new HttpError(413, "Le document source dépasse la taille maximale autorisée.");
          }
          chunks.push(Buffer.from(value.buffer, value.byteOffset, value.byteLength));
        }
      } finally {
        reader.releaseLock();
      }
      const combined = Buffer.concat(chunks, totalBytes);
      bytes = new Uint8Array(combined.buffer, combined.byteOffset, combined.byteLength);
    } else {
      bytes = new Uint8Array(await upstream.arrayBuffer());
      if (bytes.byteLength > MAX_CALLBACK_FILE_BYTES) {
        throw new HttpError(413, "Le document source dépasse la taille maximale autorisée.");
      }
    }

    const safeFileName = String(document.file_name || "document")
      .replace(/[\r\n"\\]/g, "_")
      .trim() || "document";
    response.setHeader(
      "Content-Type",
      upstream.headers.get("content-type") || document.file_type || "application/octet-stream",
    );
    response.setHeader("Content-Disposition", `inline; filename="${safeFileName}"`);
    response.setHeader("Content-Length", String(bytes.byteLength));
    response.send(Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength));
  } catch (error) {
    next(error);
  }
});

app.post("/api/onlyoffice/callback", async (request, response, next) => {
  try {
    const callback = verifyCallbackToken(request.body?.token);
    const status = Number(callback.status);
    const externalDocumentKey = String(callback.key || "");
    const match = externalDocumentKey.match(/^doc-([0-9a-f-]{36})-/i);
    if (!match) throw new HttpError(400, "Clé de document invalide.");

    if (status === 2 || status === 6) {
      const documentUrl = String(callback.url || "");
      if (!documentUrl) throw new HttpError(400, "URL du document modifié manquante.");

      const documentId = match[1];
      const queues = app.locals.documentCallbackQueues ?? documentCallbackQueues;
      const cache = app.locals.callbackIdempotencyCache ?? callbackIdempotencyCache;

      await enqueueDocumentCallback(
        documentId,
        async () => {
          const document = await loadDocumentWithServiceRole(documentId);
          const { bytes, contentType } = await downloadCallbackDocument(
            documentUrl,
            request.body.token,
            app.locals.callbackDownloadOptions,
          );
          const cacheKey = getCallbackCacheKey(documentId, externalDocumentKey);
          const contentSha256 = computeContentSha256(bytes);
          if (isDuplicateCallback(cache, cacheKey, contentSha256)) {
            return;
          }
          await saveDocumentToSupabase(document, bytes, contentType);
          recordCallbackSuccess(cache, cacheKey, contentSha256);
        },
        queues,
      );
    }

    response.json({ error: 0 });
  } catch (error) {
    console.error("ONLYOFFICE callback error", error instanceof Error ? error.message : error);
    response.status(error.status || 500).json({ error: 1 });
  }
});

async function loadDocumentWithServiceRole(documentId) {
  const response = await fetch(
    `${SUPABASE_URL}/rest/v1/documents?id=eq.${encodeURIComponent(documentId)}&select=id,file_name,file_path,file_type,file_size,storage_provider,storage_bucket,is_archived,updated_at`,
    {
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
      },
      signal: AbortSignal.timeout(SUPABASE_TIMEOUT_MS),
    },
  );
  if (!response.ok) throw new Error("Impossible de retrouver le document à enregistrer.");
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1) throw new Error("Document à enregistrer introuvable.");
  if (rows[0].is_archived !== false) {
    throw new HttpError(409, "Ce document est archivé et ne peut pas être enregistré.");
  }
  if (rows[0].storage_provider !== "supabase") {
    throw new HttpError(409, "Ce document doit être modifié dans son stockage d'origine.");
  }
  return rows[0];
}

async function enqueueDocumentCallback(documentId, task, queues = documentCallbackQueues) {
  const previous = queues.get(documentId) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(() => task());
  queues.set(documentId, current);
  try {
    return await current;
  } finally {
    if (queues.get(documentId) === current) {
      queues.delete(documentId);
    }
  }
}

function computeContentSha256(bytes) {
  return crypto.createHash("sha256").update(bytes).digest("hex");
}

function getCallbackCacheKey(documentId, externalDocumentKey) {
  return `${documentId}:${externalDocumentKey}`;
}

function isDuplicateCallback(cache, cacheKey, contentSha256) {
  return cache.get(cacheKey) === contentSha256;
}

function recordCallbackSuccess(
  cache,
  cacheKey,
  contentSha256,
  maxEntries = MAX_CALLBACK_CACHE_ENTRIES,
) {
  if (cache.has(cacheKey)) {
    cache.delete(cacheKey);
  } else if (cache.size >= maxEntries) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.delete(oldestKey);
    }
  }
  cache.set(cacheKey, contentSha256);
}

function parseAllowedOrigins(rawValue) {
  const trimmed = String(rawValue ?? "").trim();
  if (!trimmed) return new Set();
  const origins = new Set();
  for (const item of trimmed.split(",")) {
    const candidate = item.trim();
    if (!candidate) continue;
    let parsed;
    try {
      parsed = new URL(candidate);
    } catch {
      return new Set();
    }
    if (
      (parsed.protocol !== "http:" && parsed.protocol !== "https:") ||
      parsed.username ||
      parsed.password ||
      parsed.origin !== candidate.replace(/\/+$/, "")
    ) {
      return new Set();
    }
    origins.add(parsed.origin);
  }
  return origins;
}

function parseInternalHosts(rawValue) {
  const trimmed = String(rawValue ?? "").trim();
  if (!trimmed) return new Set();
  const hosts = new Set();
  for (const item of trimmed.split(",")) {
    const host = item.trim().replace(/^\[|\]$/g, "").toLowerCase();
    if (!host || /[/@\s]/.test(host)) continue;
    hosts.add(host);
  }
  return hosts;
}

function parseIpv4ToUint32(ip) {
  const parts = ip.split(".");
  if (parts.length !== 4) return null;
  let value = 0;
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const octet = Number(part);
    if (octet < 0 || octet > 255) return null;
    value = (value * 256) + octet;
  }
  return value >>> 0;
}

function inIpv4Range(ipInt, startIp, prefixLen) {
  const startInt = parseIpv4ToUint32(startIp);
  if (startInt === null) return false;
  const mask = prefixLen === 0 ? 0 : (~((1 << (32 - prefixLen)) - 1)) >>> 0;
  return (ipInt & mask) === (startInt & mask);
}

function isDisallowedIpv4Uint32(ipInt, { allowInternalDockerRanges = false } = {}) {
  if (
    inIpv4Range(ipInt, "0.0.0.0", 8) ||
    inIpv4Range(ipInt, "127.0.0.0", 8) ||
    inIpv4Range(ipInt, "169.254.0.0", 16) ||
    inIpv4Range(ipInt, "224.0.0.0", 4) ||
    inIpv4Range(ipInt, "240.0.0.0", 4)
  ) {
    return true;
  }
  const isRfc1918 =
    inIpv4Range(ipInt, "10.0.0.0", 8) ||
    inIpv4Range(ipInt, "172.16.0.0", 12) ||
    inIpv4Range(ipInt, "192.168.0.0", 16);
  if (isRfc1918) {
    return !allowInternalDockerRanges;
  }
  return (
    inIpv4Range(ipInt, "100.64.0.0", 10) ||
    inIpv4Range(ipInt, "192.0.0.0", 24) ||
    inIpv4Range(ipInt, "192.0.2.0", 24) ||
    inIpv4Range(ipInt, "192.88.99.0", 24) ||
    inIpv4Range(ipInt, "198.18.0.0", 15) ||
    inIpv4Range(ipInt, "198.51.100.0", 24) ||
    inIpv4Range(ipInt, "203.0.113.0", 24)
  );
}

function parseIpv6Hextets(ip) {
  const clean = ip.replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  if (!clean) return null;
  const doubleColonParts = clean.split("::");
  if (doubleColonParts.length > 2) return null;

  const parseSegment = (segment) => {
    if (!segment) return [];
    const tokens = segment.split(":");
    const out = [];
    for (let i = 0; i < tokens.length; i += 1) {
      const token = tokens[i];
      if (token.includes(".")) {
        if (i !== tokens.length - 1) return null;
        const ipv4Int = parseIpv4ToUint32(token);
        if (ipv4Int === null) return null;
        out.push((ipv4Int >>> 16) & 0xffff, ipv4Int & 0xffff);
      } else {
        if (!/^[0-9a-f]{1,4}$/.test(token)) return null;
        out.push(Number.parseInt(token, 16));
      }
    }
    return out;
  };

  const head = parseSegment(doubleColonParts[0]);
  if (head === null) return null;
  if (doubleColonParts.length === 1) {
    return head.length === 8 ? head : null;
  }
  const tail = parseSegment(doubleColonParts[1]);
  if (tail === null) return null;
  const missing = 8 - head.length - tail.length;
  if (missing < 1) return null;
  return [...head, ...new Array(missing).fill(0), ...tail];
}

function isDisallowedIpAddress(ip, { allowInternalDockerRanges = false } = {}) {
  const normalized = String(ip ?? "").trim().replace(/^\[|\]$/g, "").split("%")[0].toLowerCase();
  const family = net.isIP(normalized);
  if (family === 4) {
    const ipInt = parseIpv4ToUint32(normalized);
    return ipInt === null ? true : isDisallowedIpv4Uint32(ipInt, { allowInternalDockerRanges });
  }
  if (family === 6) {
    const hextets = parseIpv6Hextets(normalized);
    if (!hextets) return true;
    const isZeroPrefix80 =
      hextets[0] === 0 &&
      hextets[1] === 0 &&
      hextets[2] === 0 &&
      hextets[3] === 0 &&
      hextets[4] === 0;
    if (isZeroPrefix80 && hextets[5] === 0xffff) {
      const ipv4Int = ((hextets[6] << 16) | hextets[7]) >>> 0;
      return isDisallowedIpv4Uint32(ipv4Int, { allowInternalDockerRanges });
    }
    if (isZeroPrefix80 && hextets[5] === 0) return true;
    if ((hextets[0] & 0xffc0) === 0xfe80 || (hextets[0] & 0xff00) === 0xff00) return true;
    if ((hextets[0] & 0xfe00) === 0xfc00) return !allowInternalDockerRanges;
    if ((hextets[0] & 0xe000) !== 0x2000) return true;
    if (hextets[0] === 0x2001 && hextets[1] === 0x0000) return true;
    if (hextets[0] === 0x2001 && hextets[1] === 0x0002) return true;
    if (hextets[0] === 0x2001 && hextets[1] >= 0x0010 && hextets[1] <= 0x002f) return true;
    if (hextets[0] === 0x2001 && hextets[1] === 0x0db8) return true;
    if (hextets[0] === 0x2002) return true;
    return false;
  }
  return true;
}

function parseCallbackDownloadUrl(rawUrl, allowedOrigins) {
  let parsedUrl;
  try {
    parsedUrl = new URL(String(rawUrl || ""));
  } catch {
    throw new HttpError(400, "URL de callback ONLYOFFICE invalide.");
  }
  if (parsedUrl.protocol !== "http:" && parsedUrl.protocol !== "https:") {
    throw new HttpError(400, "Protocole d'URL de callback non autorisé.");
  }
  if (parsedUrl.username || parsedUrl.password) {
    throw new HttpError(400, "Les identifiants dans l'URL de callback sont interdits.");
  }
  if (!allowedOrigins || allowedOrigins.size === 0 || !allowedOrigins.has(parsedUrl.origin)) {
    throw new HttpError(403, "Origine de callback ONLYOFFICE non autorisée.");
  }
  return parsedUrl;
}

async function resolveAndValidateCallbackTarget(
  parsedUrl,
  internalHosts = new Set(),
  dnsLookup = dns.lookup,
) {
  const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const allowInternalDockerRanges = internalHosts.has(hostname);
  const literalFamily = net.isIP(hostname);
  if (literalFamily === 4 || literalFamily === 6) {
    if (isDisallowedIpAddress(hostname, { allowInternalDockerRanges })) {
      throw new HttpError(403, "Adresse IP de callback non autorisée.");
    }
    return { address: hostname, family: literalFamily };
  }

  let records;
  let timer;
  try {
    records = await Promise.race([
      dnsLookup(hostname, { all: true, verbatim: true }),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error("DNS timeout")), 5000);
        timer.unref?.();
      }),
    ]);
  } catch {
    throw new HttpError(502, "Impossible de résoudre l'hôte de callback ONLYOFFICE.");
  } finally {
    if (timer) clearTimeout(timer);
  }
  if (!Array.isArray(records) || records.length === 0) {
    throw new HttpError(502, "Impossible de résoudre l'hôte de callback ONLYOFFICE.");
  }
  for (const record of records) {
    if (!record?.address || isDisallowedIpAddress(record.address, { allowInternalDockerRanges })) {
      throw new HttpError(403, "Adresse IP résolue pour le callback non autorisée.");
    }
  }
  const primary = records[0];
  return {
    address: primary.address,
    family: primary.family || net.isIP(primary.address),
  };
}

async function downloadCallbackDocument(documentUrl, callbackToken, options = {}) {
  const allowedOrigins =
    options.allowedOrigins ??
    parseAllowedOrigins(process.env.ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS);
  const internalHosts =
    options.internalHosts ??
    parseInternalHosts(process.env.ONLYOFFICE_INTERNAL_HOSTS);
  const maxBytes = options.maxBytes ?? MAX_CALLBACK_FILE_BYTES;
  const timeoutMs = options.timeoutMs ?? CALLBACK_DOWNLOAD_TIMEOUT_MS;
  const dnsLookup = options.dnsLookup ?? dns.lookup;

  const parsedUrl = parseCallbackDownloadUrl(documentUrl, allowedOrigins);
  const pinned = await resolveAndValidateCallbackTarget(parsedUrl, internalHosts, dnsLookup);
  const hostname = parsedUrl.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  const isHttps = parsedUrl.protocol === "https:";
  const transport = isHttps ? https : http;

  let agent = false;
  if (typeof options.createConnection === "function") {
    agent = new transport.Agent({ keepAlive: false });
    agent.createConnection = options.createConnection;
  }

  const requestOptions = {
    agent,
    protocol: parsedUrl.protocol,
    hostname,
    port: parsedUrl.port ? Number(parsedUrl.port) : isHttps ? 443 : 80,
    path: `${parsedUrl.pathname}${parsedUrl.search}`,
    method: "GET",
    headers: {
      host: parsedUrl.host,
      authorization: `Bearer ${callbackToken}`,
    },
    signal: AbortSignal.timeout(timeoutMs),
    lookup: (_host, lookupOptions, callback) => {
      if (lookupOptions && lookupOptions.all) {
        callback(null, [{ address: pinned.address, family: pinned.family }]);
        return;
      }
      callback(null, pinned.address, pinned.family);
    },
  };
  if (isHttps) {
    requestOptions.rejectUnauthorized = options.rejectUnauthorized ?? true;
    if (!net.isIP(hostname)) {
      requestOptions.servername = hostname;
    }
    if (options.ca) requestOptions.ca = options.ca;
  }

  return new Promise((resolve, reject) => {
    let settled = false;
    const fail = (err, req, res) => {
      if (settled) return;
      settled = true;
      if (res && !res.destroyed) res.destroy();
      if (req && !req.destroyed) req.destroy();
      reject(err);
    };

    const req = transport.request(requestOptions, (res) => {
      const statusCode = res.statusCode || 0;
      if (statusCode >= 300 && statusCode < 400) {
        res.resume();
        return fail(
          new HttpError(502, "Redirection HTTP refusée lors du téléchargement du document."),
          req,
          res,
        );
      }
      if (statusCode < 200 || statusCode >= 300) {
        res.resume();
        return fail(new Error("Impossible de télécharger le document modifié."), req, res);
      }

      const contentLengthHeader = res.headers["content-length"];
      if (contentLengthHeader !== undefined) {
        const declaredLength = Number(contentLengthHeader);
        if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
          return fail(
            new HttpError(413, "Le document modifié dépasse la taille maximale autorisée."),
            req,
            res,
          );
        }
      }

      const chunks = [];
      let totalBytes = 0;

      res.on("data", (chunk) => {
        totalBytes += chunk.byteLength;
        if (totalBytes > maxBytes) {
          chunks.length = 0;
          fail(
            new HttpError(413, "Le document modifié dépasse la taille maximale autorisée."),
            req,
            res,
          );
          return;
        }
        chunks.push(chunk);
      });

      res.on("end", () => {
        if (settled) return;
        if (!res.complete) {
          return fail(new Error("Téléchargement du document incomplet."), req, res);
        }
        settled = true;
        const combined = Buffer.concat(chunks, totalBytes);
        resolve({
          bytes: new Uint8Array(combined.buffer, combined.byteOffset, combined.byteLength),
          contentType: res.headers["content-type"] || "application/octet-stream",
        });
      });

      res.on("error", (err) => fail(err, req, res));
      res.on("aborted", () => fail(new Error("Téléchargement du document interrompu."), req, res));
    });

    req.on("error", (err) => fail(err, req, null));
    req.end();
  });
}

app.use((error, _request, response, _next) => {
  const status = error.status || 500;
  if (status >= 500) {
    console.error("ONLYOFFICE API error", error instanceof Error ? error.message : error);
  }
  response.status(status).json({
    error: error instanceof Error ? error.message : "Erreur interne.",
  });
});

const isMainModule =
  process.argv[1] &&
  import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href;

if (isMainModule) {
  app.listen(PORT, "0.0.0.0", () => {
    console.log(`ONLYOFFICE API listening on port ${PORT}`);
  });
}

export {
  app,
  computeContentSha256,
  createRateLimiter,
  documentVersionKey,
  downloadCallbackDocument,
  enqueueDocumentCallback,
  fileExtension,
  getCallbackCacheKey,
  isDisallowedIpAddress,
  isDuplicateCallback,
  MAX_CALLBACK_CACHE_ENTRIES,
  MAX_CALLBACK_FILE_BYTES,
  parseAllowedOrigins,
  parseCallbackDownloadUrl,
  parseInternalHosts,
  recordCallbackSuccess,
  resolveAndValidateCallbackTarget,
  resolvePort,
  resolveTimeoutMs,
  resolveTrustProxy,
  signSourceToken,
  verifyCallbackToken,
  verifyDocumentServerSourceAuth,
  verifySourceToken,
};
