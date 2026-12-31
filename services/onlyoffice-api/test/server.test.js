import assert from "node:assert/strict";
import http from "node:http";
import https from "node:https";
import net from "node:net";
import test from "node:test";
import tls from "node:tls";
import jwt from "jsonwebtoken";

process.env.PORT = "3001";
process.env.PUBLIC_API_URL = "https://api.test";
process.env.ONLYOFFICE_URL = "https://docs.test";
process.env.ONLYOFFICE_JWT_SECRET = "onlyoffice-test-secret";
process.env.SUPABASE_URL = "https://project.supabase.co";
process.env.SUPABASE_ANON_KEY = "anon-test";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service-test";
process.env.CORS_ORIGINS = "https://focomues-iliad.fr";
process.env.ONLYOFFICE_CALLBACK_ALLOWED_ORIGINS = "https://docs.test";

// Throwaway self-signed test certificate for CN=docs.test (local test server only).
const TEST_DOCS_KEY = [
  "-----BEGIN PRIVATE KEY-----",
  "MIIEvgIBADANBgkqhkiG9w0BAQEFAASCBKgwggSkAgEAAoIBAQDnyqwzi8K4zAbp",
  "/7p/TLoI5urlWfRoRBa2MpoHqK16OrPEhvee0lGMaLJv/XqlmYMFSuLDlKSz+wYX",
  "qUJZt2fHep5JD+u9Z6jPQLuqlrkphhuWOS7ajYoCRp0bUloMley9zZRFNOddfPY9",
  "J6H9Q9umpmk0JrkKYECv49OXX9IJq0RNxpICmHaGn7vA0IQO+BPJLYTii/COoMC7",
  "jxwv6BzGOiU6TwIEB2we6fgVU2KafkZsFWAxNnchmY0xMQTFB04qKT7FLBtKJiqY",
  "bm6gSp2N9WDtM5twOhUNY6zyktuT+MuwAUpbMGr2K3H+rvLB2LXIysYXzFEboGXK",
  "TNhq4JJPAgMBAAECggEAKssowrV9ZEfKyP3dLS55tDYJzQEwFeXoOYgbFunl6UiY",
  "MuLmKYzT4HPd6b4nHBa88UezmP9C7zWbmNe3d7/cKaByQ7PsRoIyUN03KJX+JnPr",
  "eO8ivtfd0HDABbDNDkDJvfsL8kEDrCdrgLvl9M/H6DsV9jpl9Evz9WU/BdX7fawm",
  "kXnJXsEi8fb/8MUZg2k4cH46Bz6RaAo5d/yGo1rESbPz077REup7SGStBPG8SD/L",
  "ycBrWV5ltcT/dIK+jztf7xBTUqQcE6IznUZSPAk1w4NmwlaxSYANzUTWNMnWdwrE",
  "+0LOAj3jVfuIQd1mJjgJCNiU1/gDDJu8BN4nXBox1QKBgQD3YtUdvhmgEJAYkuPX",
  "q1AndWgJNFeU1cqajJfPxGIZpu4wnJxJhxYLwlINwLo11Skcvo0IG74Crs8Slg88",
  "+XJAEVJc+2poYPBNczLQeOnD9Ka9rWuhvRdD2wJukmwUXC6YeJbcn6LzxbQw7PTM",
  "t8KJ9LaGDCamLTgTaLzj+Hn8/QKBgQDv3NV8l6Kh915mUtVnf7o/wkaOcrpGJjWi",
  "cy3faA47/BhvdxT4n5ENBfwD5bGeOEVzyEr+n0b8bTuKv9DGpIP82snRwv+EhGMa",
  "0jtXsMH6xQwyNT7b5Q+58rEP9o0tVBgaWvR3t9oml059CGzI0LEgVOWCJEcqYkiH",
  "hFpTStWUOwKBgQCiDdETmbsJmq/6GQc9+VAZeRR8qxgQPHhrA1xTUw78RNjVaVIL",
  "7HzpmRLNRYn1x7wVw1F5lUrEUST+xOQYikNoarBsjpmm5JGl+qe33u0rW3F64UaX",
  "fdnmrmoKasp4D+bKJHyW69AAJmuifSbjkCDU5ERIzV7oDskkFcFfCR9INQKBgGwA",
  "bmwURtlQ7cN7BrX8kBtHWceoJvGRINNNs1kFnGsr/sCpyNqN1p0blbcXhJtuUO9q",
  "P0JY63ibopS9+76Fsxx2UytM9wpvJcSc5rV8VEuaz/wHd49Bm4wpl8pNRJIlbFjp",
  "nWwOb36y4FdyJLFjLm4Va+Xmedi+ulOyp40bhAGjAoGBALP0UVCeP5c0Zo0Xabv2",
  "JWTIylFxxyrpx9su6AOLx/tALwC7AivxS2T3rcZPwLBsiWJjDk87G+vCUOLYJKoM",
  "JBg2NWwU6xuNR/066+KqnOlgt8ZfKGk4UKZjZ4VHOeSeoEgmgc3GBOx4RE2fPOm9",
  "K2/9v8K9/qakvSm7wzjrorbk",
  "-----END PRIVATE KEY-----",
].join("\n");
const TEST_DOCS_CERT = [
  "-----BEGIN CERTIFICATE-----",
  "MIIC/jCCAeagAwIBAgIUXBkS6TAvGOEJPPlQQfCMkV2OOEUwDQYJKoZIhvcNAQEL",
  "BQAwFDESMBAGA1UEAwwJZG9jcy50ZXN0MB4XDTI2MTIzMTEwNDgwMloXDTM2MTIy",
  "ODEwNDgwMlowFDESMBAGA1UEAwwJZG9jcy50ZXN0MIIBIjANBgkqhkiG9w0BAQEF",
  "AAOCAQ8AMIIBCgKCAQEA58qsM4vCuMwG6f+6f0y6CObq5Vn0aEQWtjKaB6itejqz",
  "xIb3ntJRjGiyb/16pZmDBUriw5Sks/sGF6lCWbdnx3qeSQ/rvWeoz0C7qpa5KYYb",
  "ljku2o2KAkadG1JaDJXsvc2URTTnXXz2PSeh/UPbpqZpNCa5CmBAr+PTl1/SCatE",
  "TcaSAph2hp+7wNCEDvgTyS2E4ovwjqDAu48cL+gcxjolOk8CBAdsHun4FVNimn5G",
  "bBVgMTZ3IZmNMTEExQdOKik+xSwbSiYqmG5uoEqdjfVg7TObcDoVDWOs8pLbk/jL",
  "sAFKWzBq9itx/q7ywdi1yMrGF8xRG6BlykzYauCSTwIDAQABo0gwRjAdBgNVHQ4E",
  "FgQUIkBcvjuGHY4g60yqxbiakRKZG+QwDwYDVR0TAQH/BAUwAwEB/zAUBgNVHREE",
  "DTALgglkb2NzLnRlc3QwDQYJKoZIhvcNAQELBQADggEBAHtnSYKEnWeEBoEhQHTI",
  "+cP5oHW4/w8OgzQ8ycjyvJHhI2vj3wrpLu4yRjX1nrUAWXV5GH4L+3kGiyZdBZdF",
  "INbFQKVeBP3L+1sXixJ7zY565zgrX8vD9DH2JtlKfx+CYXApQ1baUQJ6hCFzEjVy",
  "4l0BNPQXk5/9g9acDYrJGH+YsRdEU7emt3UWZhimh6Dt0ljoXyB9xxeL7EKIxgO/",
  "/hR4coEaH1flIf8k8lvExR5W20E502OqvqxeZhNuiP2FIBmOchi/VICB12kf4iz2",
  "yXfn9i3fYQYs3SVVT5qQvGRtZGwhXmubENTRXvffP4jSrzJuWPuqMZ1KmMUEv2At",
  "kEI=",
  "-----END CERTIFICATE-----",
].join("\n");

const realFetch = globalThis.fetch;
const uploads = [];
const updates = [];
let guestCodeRevoked = false;
let currentMemberRoles = ["admin"];
let currentUserOverride = null;
let failLastUsedAtPatch = false;
let anonCodeBoundName = null;
let failNextStorageUpload = false;
const fetchSignals = [];

const guestCodeAId = "33333333-3333-4333-8333-333333333333";
const guestCodeBId = "55555555-5555-4555-8555-555555555555";
const guestCodeAnonId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const archivedDocumentId = "77777777-7777-4777-8777-777777777777";
const nonSupabaseDocumentId = "88888888-8888-4888-8888-888888888888";
const nullArchivedDocumentId = "99999999-9999-4999-8999-999999999999";

const documentRow = {
  id: "11111111-1111-4111-8111-111111111111",
  title: "Document Public",
  description: "Description publique",
  file_name: "document.docx",
  file_path: "public/document.docx",
  file_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  file_size: 1024,
  storage_provider: "supabase",
  storage_bucket: "documents",
  is_archived: false,
  created_at: "2026-11-23T12:00:00.000Z",
  updated_at: "2026-11-23T12:00:00.000Z",
  document_categories: { name: "Accords" },
};
const internalDocumentRow = {
  id: "44444444-4444-4444-8444-444444444444",
  title: "Document Interne B",
  description: "Confidentiel B",
  file_name: "internal.docx",
  file_path: "onlyoffice-tests/internal.docx",
  file_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  file_size: 2048,
  storage_provider: "supabase",
  storage_bucket: "internal-documents",
  is_archived: false,
  created_at: "2026-12-30T12:00:00.000Z",
  updated_at: "2026-12-30T12:00:00.000Z",
  document_categories: { name: "CSE" },
};
const accessCodeGrants = {
  [guestCodeAId]: [documentRow.id],
  [guestCodeBId]: [internalDocumentRow.id],
};

globalThis.fetch = async (input, init = {}) => {
  const url = String(input);
  const method = String(init.method || "GET").toUpperCase();
  if (url.startsWith("https://project.supabase.co/")) {
    fetchSignals.push({ url, hasAbortSignal: init?.signal instanceof AbortSignal });
  }

  if (url === "https://project.supabase.co/auth/v1/user") {
    if (init.headers?.authorization !== "Bearer supabase-user-token") {
      return jsonResponse({ error: "invalid_jwt" }, 401);
    }
    return jsonResponse({
      id: "22222222-2222-4222-8222-222222222222",
      email: "admin@example.com",
      user_metadata: { display_name: "Admin FO COM" },
    });
  }
  if (url.includes("/rest/v1/onlyoffice_role_permissions?")) {
    return jsonResponse([
      { role: "admin", can_view: true, can_edit: true, can_download: true, can_print: true, can_comment: true, can_review: true },
      { role: "representant", can_view: true, can_edit: false, can_download: false, can_print: false, can_comment: false, can_review: false },
      { role: "redacteur", can_view: true, can_edit: true, can_download: false, can_print: false, can_comment: true, can_review: false },
      { role: "gestionnaire_documents", can_view: true, can_edit: true, can_download: true, can_print: true, can_comment: true, can_review: true },
      { role: "adherent", can_view: false, can_edit: false, can_download: false, can_print: false, can_comment: false, can_review: false },
    ]);
  }
  if (url.includes("/rest/v1/onlyoffice_user_permissions?")) {
    return jsonResponse(currentUserOverride ? [currentUserOverride] : []);
  }
  if (url.includes("/rest/v1/user_roles?")) {
    return jsonResponse(currentMemberRoles.map((role) => ({ role })));
  }
  if (url.includes("/rest/v1/document_access_code_documents?")) {
    const parsedUrl = new URL(url);
    const codeFilter = (parsedUrl.searchParams.get("access_code_id") || "").replace(/^eq\./, "");
    const docFilter = (parsedUrl.searchParams.get("document_id") || "").replace(/^eq\./, "");
    const grantedIds = accessCodeGrants[codeFilter] || [];
    if (docFilter) {
      return jsonResponse(grantedIds.includes(docFilter) ? [{ document_id: docFilter }] : []);
    }
    return jsonResponse(grantedIds.map((document_id) => ({ document_id })));
  }
  if (url.includes("/rest/v1/document_access_codes?")) {
    if (method === "PATCH") {
      const parsedPatchUrl = new URL(url);
      if (parsedPatchUrl.searchParams.get("full_name") === "is.null") {
        const body = JSON.parse(String(init.body || "{}"));
        if (anonCodeBoundName !== null) return jsonResponse([]);
        anonCodeBoundName = body.full_name;
        return jsonResponse([{ id: guestCodeAnonId, full_name: anonCodeBoundName }]);
      }
      if (failLastUsedAtPatch) return Promise.reject(new Error("Simulated last_used_at failure"));
      return new Response(null, { status: 204 });
    }
    const parsedUrl = new URL(url);
    const idFilter = (parsedUrl.searchParams.get("id") || "").replace(/^eq\./, "");
    const codeFilter = (parsedUrl.searchParams.get("code") || "").replace(/^eq\./, "");
    if (codeFilter === "BADCODE") return jsonResponse([]);
    if (codeFilter === "ANON123") {
      return jsonResponse([{ id: guestCodeAnonId, code: "ANON123", full_name: anonCodeBoundName, revoked_at: null }]);
    }
    if (codeFilter === "RACE123") {
      return jsonResponse([{ id: guestCodeAnonId, code: "RACE123", full_name: null, revoked_at: null }]);
    }
    const resolvedId = idFilter || guestCodeAId;
    const nameMap = { [guestCodeAId]: "Invité Test", [guestCodeBId]: "Invité B" };
    return jsonResponse([{
      id: resolvedId,
      code: codeFilter || "VALID123",
      full_name: nameMap[resolvedId] || "Invité Test",
      revoked_at: guestCodeRevoked ? "2026-12-17T00:00:00.000Z" : null,
    }]);
  }
  if (url.includes("/rest/v1/documents?id=in.(")) {
    const parsedUrl = new URL(url);
    const match = (parsedUrl.searchParams.get("id") || "").match(/^in\.\((.*)\)$/);
    const requestedIds = match ? match[1].split(",").filter(Boolean) : [];
    return jsonResponse([documentRow, internalDocumentRow].filter((d) => requestedIds.includes(d.id)));
  }
  if (url.includes("&is_archived=eq.false&storage_provider=eq.supabase")) {
    if (url.includes(archivedDocumentId)) return jsonResponse([]);
    if (url.includes(internalDocumentRow.id)) return jsonResponse([internalDocumentRow]);
    return jsonResponse([documentRow]);
  }
  if (url.startsWith("https://project.supabase.co/rest/v1/documents?id=eq.")) {
    if (method === "PATCH") {
      updates.push(JSON.parse(String(init.body || "{}")));
      return new Response(null, { status: 204 });
    }
    if (url.includes(archivedDocumentId)) {
      if (url.includes("is_archived=eq.false")) return jsonResponse([]);
      return jsonResponse([{ ...documentRow, id: archivedDocumentId, is_archived: true }]);
    }
    if (url.includes(nullArchivedDocumentId)) {
      return jsonResponse([{ ...documentRow, id: nullArchivedDocumentId, is_archived: null }]);
    }
    if (url.includes(nonSupabaseDocumentId)) {
      return jsonResponse([{ ...documentRow, id: nonSupabaseDocumentId, is_archived: false, storage_provider: "kdrive" }]);
    }
    if (url.includes(internalDocumentRow.id)) return jsonResponse([internalDocumentRow]);
    return jsonResponse([documentRow]);
  }
  if (url === "https://project.supabase.co/storage/v1/object/sign/documents/public/document.docx") {
    return jsonResponse({ signedURL: "/object/sign/documents/public/document.docx?token=source-token" });
  }
  if (url === "https://project.supabase.co/storage/v1/object/sign/internal-documents/onlyoffice-tests/internal.docx") {
    return jsonResponse({ signedURL: "/object/sign/internal-documents/onlyoffice-tests/internal.docx?token=internal-source-token" });
  }
  if (url === "https://project.supabase.co/storage/v1/object/sign/documents/public/document.docx?token=source-token") {
    return new Response(new TextEncoder().encode("SOURCE-DOCX-BYTES"), {
      status: 200,
      headers: { "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
    });
  }
  if (url === "https://project.supabase.co/storage/v1/object/sign/internal-documents/onlyoffice-tests/internal.docx?token=internal-source-token") {
    return new Response(new TextEncoder().encode("INTERNAL-DOCX-BYTES"), {
      status: 200,
      headers: { "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document" },
    });
  }
  if (url === "https://project.supabase.co/storage/v1/object/documents/public/document.docx") {
    if (failNextStorageUpload) {
      failNextStorageUpload = false;
      return jsonResponse({ error: "Simulated outage" }, 500);
    }
    uploads.push({ bucket: "documents", body: new TextDecoder().decode(init.body), contentType: init.headers["content-type"] });
    return jsonResponse({});
  }
  if (url === "https://project.supabase.co/storage/v1/object/internal-documents/onlyoffice-tests/internal.docx") {
    uploads.push({ bucket: "internal-documents", body: new TextDecoder().decode(init.body), contentType: init.headers["content-type"] });
    return jsonResponse({});
  }

  throw new Error(`Unexpected unmocked fetch call in test: ${method} ${url}`);
};

let dynamicDocBody = "%PDF-1.7 dynamic-v1";
const concurrentHttpTrace = [];
const redirectTargetHits = [];
let slowCallbackDelayMs = 0;

function handleMockDocsRequest(req, res) {
  if (req.url === "/cache/document.docx") {
    res.writeHead(200, { "content-type": "application/pdf" });
    res.end("%PDF-1.7 edited");
    return;
  }
  if (req.url === "/cache/internal.docx") {
    res.writeHead(200, { "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    res.end("%DOCX-internal-edited");
    return;
  }
  if (req.url === "/cache/dynamic.docx") {
    res.writeHead(200, { "content-type": "application/pdf" });
    res.end(dynamicDocBody);
    return;
  }
  if (req.url === "/cache/concurrent-a.docx") {
    concurrentHttpTrace.push("a-start");
    setTimeout(() => {
      concurrentHttpTrace.push("a-end");
      res.writeHead(200, { "content-type": "application/pdf" });
      res.end("%PDF-1.7 concurrent-a");
    }, 35);
    return;
  }
  if (req.url === "/cache/concurrent-b.docx") {
    concurrentHttpTrace.push("b-start");
    res.writeHead(200, { "content-type": "application/pdf" });
    res.end("%PDF-1.7 concurrent-b");
    concurrentHttpTrace.push("b-end");
    return;
  }
  if (req.url?.startsWith("/redirect/")) {
    const code = Number(req.url.split("/")[2]) || 302;
    res.writeHead(code, { location: "/redirect-target" });
    res.end();
    return;
  }
  if (req.url === "/redirect-target") {
    redirectTargetHits.push(req.headers.authorization || "");
    res.writeHead(200);
    res.end("never");
    return;
  }
  if (req.url === "/oversized-header") {
    res.writeHead(200, { "content-length": String(52428801) });
    res.end("big");
    return;
  }
  if (req.url === "/oversized-stream") {
    res.writeHead(200);
    const chunk = Buffer.alloc(1024, 0x41);
    for (let i = 0; i < 6; i += 1) res.write(chunk);
    res.end();
    return;
  }
  if (req.url === "/slow") {
    const timer = setTimeout(() => {
      if (!res.destroyed) {
        res.writeHead(200);
        res.end("late");
      }
    }, slowCallbackDelayMs || 250);
    timer.unref?.();
    return;
  }
  res.writeHead(500);
  res.end("error");
}

const mockDocsHttpServer = http.createServer(handleMockDocsRequest);
mockDocsHttpServer.listen(0, "127.0.0.1");
await new Promise((resolve) => mockDocsHttpServer.once("listening", resolve));
const mockDocsHttpPort = mockDocsHttpServer.address().port;

const mockDocsHttpsServer = https.createServer({ key: TEST_DOCS_KEY, cert: TEST_DOCS_CERT }, handleMockDocsRequest);
mockDocsHttpsServer.listen(0, "127.0.0.1");
await new Promise((resolve) => mockDocsHttpsServer.once("listening", resolve));
const mockDocsHttpsPort = mockDocsHttpsServer.address().port;

const {
  app,
  computeContentSha256,
  downloadCallbackDocument,
  enqueueDocumentCallback,
  getCallbackCacheKey,
  isDisallowedIpAddress,
  isDuplicateCallback,
  MAX_CALLBACK_CACHE_ENTRIES,
  MAX_CALLBACK_FILE_BYTES,
  parseAllowedOrigins,
  parseCallbackDownloadUrl,
  parseInternalHosts,
  recordCallbackSuccess,
  resetRateLimiters,
  resolveAndValidateCallbackTarget,
  resolvePort,
  resolveTimeoutMs,
  resolveTrustProxy,
  serviceRoleHeaders,
  supabaseHeaders,
} = await import(`../src/server.js?test=${Date.now()}`);

function makePinnedLocalOptions({ port = mockDocsHttpsPort, protocol = "https:", extra = {} } = {}) {
  return {
    allowedOrigins: new Set([`${protocol}//docs.test`]),
    dnsLookup: async () => [{ address: "93.184.216.34", family: 4 }],
    ca: TEST_DOCS_CERT,
    createConnection: (opts) => {
      assert.equal(typeof opts.lookup, "function");
      const socket =
        protocol === "https:"
          ? tls.connect({
              host: "127.0.0.1",
              port,
              servername: opts.servername,
              rejectUnauthorized: opts.rejectUnauthorized,
              ca: opts.ca,
            })
          : net.connect({ host: "127.0.0.1", port });
      opts.lookup(opts.hostname, { all: false }, (err, resolvedAddress) => {
        if (err) socket.destroy(err);
        else if (resolvedAddress !== "93.184.216.34") {
          socket.destroy(new Error(`Unexpected address: ${resolvedAddress}`));
        }
      });
      return socket;
    },
    ...extra,
  };
}

app.locals.callbackDownloadOptions = makePinnedLocalOptions();

const server = app.listen(0, "127.0.0.1");
await new Promise((resolve) => server.once("listening", resolve));
const baseUrl = `http://127.0.0.1:${server.address().port}`;

test("proxy security: /config never exposes Supabase signed URLs and /source blocks direct browser downloads when can_download=false", async () => {
  currentMemberRoles = ["representant"];
  currentUserOverride = null;

  const configRes = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
    method: "POST",
    headers: {
      authorization: "Bearer supabase-user-token",
      "content-type": "application/json",
      origin: "https://focomues-iliad.fr",
    },
    body: JSON.stringify({ documentId: documentRow.id, mode: "view" }),
  });
  assert.equal(configRes.status, 200);
  const { config } = await configRes.json();

  assert.equal(config.document.permissions.download, false);
  assert.equal(config.document.permissions.edit, false);
  assert.equal(config.document.url.includes("supabase.co"), false);
  assert.equal(config.document.url.startsWith("https://api.test/api/onlyoffice/source?token="), true);

  const sourcePath = new URL(config.document.url).pathname + new URL(config.document.url).search;

  // Direct browser access without DS Authorization header -> 401
  const directNoAuth = await realFetch(`${baseUrl}${sourcePath}`);
  assert.equal(directNoAuth.status, 401);

  // Replay of config.token (visible in browser) as DS Authorization -> 403
  const replayConfigToken = await realFetch(`${baseUrl}${sourcePath}`, {
    headers: { authorization: `Bearer ${config.token}` },
  });
  assert.equal(replayConfigToken.status, 403);

  // Legitimate ONLYOFFICE Document Server request with DS-signed JWT -> 200 + no-store
  const dsJwt = jwt.sign(
    { payload: { url: config.document.url } },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" },
  );
  const dsRes = await realFetch(`${baseUrl}${sourcePath}`, {
    headers: { authorization: `Bearer ${dsJwt}` },
  });
  assert.equal(dsRes.status, 200);
  assert.equal(dsRes.headers.get("cache-control"), "no-store");
  assert.equal(dsRes.headers.get("x-content-type-options"), "nosniff");
  assert.equal(await dsRes.text(), "SOURCE-DOCX-BYTES");

  // Expired source token -> 401
  const expiredSourceToken = jwt.sign(
    { kind: "source", documentId: documentRow.id, key: "k1" },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: "-1s" },
  );
  const dsJwtExpired = jwt.sign(
    { payload: { url: `${process.env.PUBLIC_API_URL}/api/onlyoffice/source?token=${encodeURIComponent(expiredSourceToken)}` } },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" },
  );
  const expiredSourceRes = await realFetch(
    `${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(expiredSourceToken)}`,
    { headers: { authorization: `Bearer ${dsJwtExpired}` } },
  );
  assert.equal(expiredSourceRes.status, 401);

  currentMemberRoles = ["admin"];
});

test("permissions: multi-role union, admin priority over restrictive override, individual overrides, and adherent denied", async () => {
  // Multi-role: representant (view only) + redacteur (view + edit + comment)
  currentMemberRoles = ["representant", "redacteur"];
  currentUserOverride = null;
  const multiRes = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
    method: "POST",
    headers: {
      authorization: "Bearer supabase-user-token",
      "content-type": "application/json",
      origin: "https://focomues-iliad.fr",
    },
    body: JSON.stringify({ documentId: internalDocumentRow.id, mode: "edit" }),
  });
  assert.equal(multiRes.status, 200);
  const multiConfig = (await multiRes.json()).config;
  assert.equal(multiConfig.document.permissions.edit, true);
  assert.equal(multiConfig.document.permissions.download, false);

  // Individual override restricts can_edit and grants can_download
  currentUserOverride = { can_edit: false, can_download: true };
  const overrideEditDenied = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
    method: "POST",
    headers: {
      authorization: "Bearer supabase-user-token",
      "content-type": "application/json",
      origin: "https://focomues-iliad.fr",
    },
    body: JSON.stringify({ documentId: internalDocumentRow.id, mode: "edit" }),
  });
  assert.equal(overrideEditDenied.status, 403);

  // Admin role ignores restrictive user override
  currentMemberRoles = ["admin"];
  currentUserOverride = { can_view: false, can_edit: false, can_download: false };
  const adminRes = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
    method: "POST",
    headers: {
      authorization: "Bearer supabase-user-token",
      "content-type": "application/json",
      origin: "https://focomues-iliad.fr",
    },
    body: JSON.stringify({ documentId: internalDocumentRow.id, mode: "edit" }),
  });
  assert.equal(adminRes.status, 200);
  const adminConfig = (await adminRes.json()).config;
  assert.equal(adminConfig.document.permissions.edit, true);
  assert.equal(adminConfig.document.permissions.download, true);

  // Adherent denied unless granted via user override
  currentMemberRoles = ["adherent"];
  currentUserOverride = null;
  const adherentDenied = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
    method: "POST",
    headers: {
      authorization: "Bearer supabase-user-token",
      "content-type": "application/json",
      origin: "https://focomues-iliad.fr",
    },
    body: JSON.stringify({ documentId: documentRow.id, mode: "view" }),
  });
  assert.equal(adherentDenied.status, 403);

  currentMemberRoles = ["admin"];
});

test("guests: strict read-only, isolation, revocation, atomic full_name binding and rate limiting", async () => {
  resetRateLimiters();
  try {
    const sessionRes = await realFetch(`${baseUrl}/api/onlyoffice/guest-session`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://focomues-iliad.fr" },
      body: JSON.stringify({ code: "VALID123", name: "Invité   Test" }),
    });
    assert.equal(sessionRes.status, 200);
    const { token } = await sessionRes.json();

    const docsRes = await realFetch(`${baseUrl}/api/onlyoffice/guest-documents`, {
      headers: { authorization: `Bearer ${token}`, origin: "https://focomues-iliad.fr" },
    });
    assert.equal(docsRes.status, 200);
    const docsPayload = await docsRes.json();
    assert.deepEqual(docsPayload.documents.map((d) => d.id), [documentRow.id]);

    // Guest edit rejected
    const editRes = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        origin: "https://focomues-iliad.fr",
      },
      body: JSON.stringify({ documentId: documentRow.id, mode: "edit" }),
    });
    assert.equal(editRes.status, 403);

    // Guest view allowed, strict read-only & no download
    const viewRes = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        origin: "https://focomues-iliad.fr",
      },
      body: JSON.stringify({ documentId: documentRow.id, mode: "view" }),
    });
    assert.equal(viewRes.status, 200);
    const guestCfg = (await viewRes.json()).config;
    assert.equal(guestCfg.document.permissions.download, false);
    assert.equal(guestCfg.document.permissions.edit, false);

    // Guest token replayed on /source -> 403
    const sourcePath = new URL(guestCfg.document.url).pathname + new URL(guestCfg.document.url).search;
    const replayGuestOnSource = await realFetch(`${baseUrl}${sourcePath}`, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(replayGuestOnSource.status, 403);

    // Guest isolation: code A cannot open B's document
    const forbiddenDoc = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        origin: "https://focomues-iliad.fr",
      },
      body: JSON.stringify({ documentId: internalDocumentRow.id, mode: "view" }),
    });
    assert.equal(forbiddenDoc.status, 403);

    // Revoked code rejected
    guestCodeRevoked = true;
    const revokedRes = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
        origin: "https://focomues-iliad.fr",
      },
      body: JSON.stringify({ documentId: documentRow.id, mode: "view" }),
    });
    assert.equal(revokedRes.status, 403);
    guestCodeRevoked = false;

    // Atomic full_name binding + 409 on race
    anonCodeBoundName = null;
    const bindRes = await realFetch(`${baseUrl}/api/onlyoffice/guest-session`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://focomues-iliad.fr" },
      body: JSON.stringify({ code: "ANON123", name: "Premier" }),
    });
    assert.equal(bindRes.status, 200);
    const raceRes = await realFetch(`${baseUrl}/api/onlyoffice/guest-session`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://focomues-iliad.fr" },
      body: JSON.stringify({ code: "RACE123", name: "Second" }),
    });
    assert.equal(raceRes.status, 409);

    // Remaining requests up to 10 succeed, 11th returns 429 + Retry-After on /guest-session
    for (let i = 0; i < 7; i += 1) {
      const okRes = await realFetch(`${baseUrl}/api/onlyoffice/guest-session`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: "https://focomues-iliad.fr" },
        body: JSON.stringify({ code: "VALID123", name: "Invité Test" }),
      });
      assert.equal(okRes.status, 200);
    }
    const blockedRes = await realFetch(`${baseUrl}/api/onlyoffice/guest-session`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: "https://focomues-iliad.fr" },
      body: JSON.stringify({ code: "VALID123", name: "Invité Test" }),
    });
    assert.equal(blockedRes.status, 429);
    assert.ok(Number(blockedRes.headers.get("retry-after")) >= 1);
    assert.deepEqual(await blockedRes.json(), {
      error: "Trop de tentatives. Merci de réessayer plus tard.",
    });
  } finally {
    resetRateLimiters();
    anonCodeBoundName = null;
  }
});

test("SSRF, DNS pinning, IPv4/IPv6, redirects, 50 MiB limit, timeouts, serialization and idempotency", async () => {
  assert.equal(parseAllowedOrigins(undefined).size, 0);
  assert.equal(parseInternalHosts(undefined).size, 0);
  assert.throws(() => parseCallbackDownloadUrl("https://user:pass@docs.test/x", new Set(["https://docs.test"])), { status: 400 });
  assert.equal(isDisallowedIpAddress("127.0.0.1"), true);
  assert.equal(isDisallowedIpAddress("::1"), true);
  assert.equal(isDisallowedIpAddress("::ffff:127.0.0.1"), true);
  assert.equal(isDisallowedIpAddress("169.254.169.254", { allowInternalDockerRanges: true }), true);
  assert.equal(isDisallowedIpAddress("172.18.0.5", { allowInternalDockerRanges: true }), false);
  assert.equal(isDisallowedIpAddress("93.184.216.34"), false);

  await assert.rejects(
    () =>
      resolveAndValidateCallbackTarget(new URL("https://docs.test/x"), new Set(), async () => [
        { address: "93.184.216.34", family: 4 },
        { address: "10.0.0.1", family: 4 },
      ]),
    { status: 403 },
  );

  for (const code of [301, 302, 307, 308]) {
    await assert.rejects(
      () =>
        downloadCallbackDocument(
          `http://docs.test/redirect/${code}`,
          "cb-token",
          makePinnedLocalOptions({ port: mockDocsHttpPort, protocol: "http:" }),
        ),
      { status: 502 },
    );
  }
  assert.equal(redirectTargetHits.length, 0);
  assert.equal(MAX_CALLBACK_FILE_BYTES, 52428800);

  await assert.rejects(
    () =>
      downloadCallbackDocument(
        "http://docs.test/oversized-header",
        "cb-token",
        makePinnedLocalOptions({ port: mockDocsHttpPort, protocol: "http:" }),
      ),
    { status: 413 },
  );
  await assert.rejects(
    () =>
      downloadCallbackDocument(
        "http://docs.test/oversized-stream",
        "cb-token",
        makePinnedLocalOptions({ port: mockDocsHttpPort, protocol: "http:", extra: { maxBytes: 4096 } }),
      ),
    { status: 413 },
  );
  slowCallbackDelayMs = 200;
  await assert.rejects(
    () =>
      downloadCallbackDocument(
        "http://docs.test/slow",
        "cb-token",
        makePinnedLocalOptions({ port: mockDocsHttpPort, protocol: "http:", extra: { timeoutMs: 40 } }),
      ),
  );

  // Concurrent HTTP callbacks serialized + status 6 -> status 2 idempotency
  const queues = new Map();
  const cache = new Map();
  app.locals.documentCallbackQueues = queues;
  app.locals.callbackIdempotencyCache = cache;
  concurrentHttpTrace.length = 0;

  try {
    const tA = jwt.sign({ status: 2, key: `doc-${documentRow.id}-c1`, url: "https://docs.test/cache/concurrent-a.docx" }, process.env.ONLYOFFICE_JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });
    const tB = jwt.sign({ status: 2, key: `doc-${documentRow.id}-c2`, url: "https://docs.test/cache/concurrent-b.docx" }, process.env.ONLYOFFICE_JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });
    const [rA, rB] = await Promise.all([
      realFetch(`${baseUrl}/api/onlyoffice/callback`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: tA }) }),
      realFetch(`${baseUrl}/api/onlyoffice/callback`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ token: tB }) }),
    ]);
    assert.equal(rA.status, 200);
    assert.equal(rB.status, 200);
    assert.deepEqual(concurrentHttpTrace, ["a-start", "a-end", "b-start", "b-end"]);
    assert.equal(queues.size, 0);

    // Cache eviction at 1000 entries + refresh
    const bounded = new Map();
    for (let i = 0; i < MAX_CALLBACK_CACHE_ENTRIES; i += 1) {
      recordCallbackSuccess(bounded, getCallbackCacheKey(`d-${i}`, `k-${i}`), computeContentSha256(new TextEncoder().encode(`v-${i}`)), MAX_CALLBACK_CACHE_ENTRIES);
    }
    assert.equal(bounded.size, 1000);
    recordCallbackSuccess(bounded, getCallbackCacheKey("d-0", "k-0"), computeContentSha256(new TextEncoder().encode("v2-0")), MAX_CALLBACK_CACHE_ENTRIES);
    assert.equal(bounded.size, 1000);
    recordCallbackSuccess(bounded, getCallbackCacheKey("d-1000", "k-1000"), computeContentSha256(new TextEncoder().encode("v-1000")), MAX_CALLBACK_CACHE_ENTRIES);
    assert.equal(isDuplicateCallback(bounded, getCallbackCacheKey("d-1", "k-1"), computeContentSha256(new TextEncoder().encode("v-1"))), false);
    assert.equal(isDuplicateCallback(bounded, getCallbackCacheKey("d-0", "k-0"), computeContentSha256(new TextEncoder().encode("v2-0"))), true);
  } finally {
    delete app.locals.documentCallbackQueues;
    delete app.locals.callbackIdempotencyCache;
  }
});

test("config validation, security headers, archived/non-supabase rejection and AbortSignal", async () => {
  assert.equal(resolvePort(undefined), 3001);
  assert.throws(() => resolvePort("0"), /PORT/);
  assert.equal(resolveTrustProxy(undefined), false);
  assert.throws(() => resolveTrustProxy("true"), /TRUST_PROXY/);
  assert.equal(resolveTimeoutMs("abc"), 10000);

  const archivedCbToken = jwt.sign({ status: 2, key: `doc-${archivedDocumentId}-v1`, url: "https://docs.test/cache/document.docx" }, process.env.ONLYOFFICE_JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });
  const archivedRes = await realFetch(`${baseUrl}/api/onlyoffice/callback`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: archivedCbToken }),
  });
  assert.equal(archivedRes.status, 409);
  assert.deepEqual(await archivedRes.json(), { error: 1 });
  assert.equal(archivedRes.headers.get("cache-control"), "no-store");
  assert.equal(archivedRes.headers.get("x-content-type-options"), "nosniff");
  assert.ok(fetchSignals.every((s) => s.hasAbortSignal === true));
});

test("adversarial security: expired/tampered/mismatched tokens, DS JWT without url, wrong headers, revoked user, concurrent /source, and unsigned callback key", async () => {
  const cfgRes = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
    method: "POST",
    headers: { authorization: "Bearer supabase-user-token", "content-type": "application/json" },
    body: JSON.stringify({ documentId: documentRow.id, mode: "view" }),
  });
  assert.equal(cfgRes.status, 200);
  const { config } = await cfgRes.json();
  const sourceUrl = new URL(config.document.url);
  const validSourceToken = sourceUrl.searchParams.get("token");
  const dsJwtForDoc = jwt.sign({ payload: { url: config.document.url } }, process.env.ONLYOFFICE_JWT_SECRET, { algorithm: "HS256", expiresIn: "5m" });

  // 1. Expired sourceToken
  const expiredSourceToken = jwt.sign(
    { kind: "source", documentId: documentRow.id, key: config.document.key, jti: "exp-1" },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: -10 },
  );
  const dsJwtExpired = jwt.sign(
    { payload: { url: `${process.env.PUBLIC_API_URL}/api/onlyoffice/source?token=${encodeURIComponent(expiredSourceToken)}` } },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" },
  );
  const expiredRes = await realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(expiredSourceToken)}`, {
    headers: { authorization: `Bearer ${dsJwtExpired}` },
  });
  assert.equal(expiredRes.status, 401);

  // 2. Tampered sourceToken signature
  const tamperedSourceToken = `${validSourceToken.slice(0, -4)}XXXX`;
  const dsJwtTampered = jwt.sign(
    { payload: { url: `${process.env.PUBLIC_API_URL}/api/onlyoffice/source?token=${encodeURIComponent(tamperedSourceToken)}` } },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" },
  );
  const tamperedRes = await realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(tamperedSourceToken)}`, {
    headers: { authorization: `Bearer ${dsJwtTampered}` },
  });
  assert.equal(tamperedRes.status, 401);

  // 3. Replayed DS JWT from another token/document
  const otherSourceToken = jwt.sign(
    { kind: "source", documentId: internalDocumentRow.id, key: "doc-other-key", jti: "other-1" },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: 120 },
  );
  const mismatchRes = await realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(otherSourceToken)}`, {
    headers: { authorization: `Bearer ${dsJwtForDoc}` },
  });
  assert.equal(mismatchRes.status, 403);

  // 4. DS JWT without payload.url (e.g., callback status:1 token replay)
  const noUrlDsJwt = jwt.sign({ key: config.document.key, status: 1 }, process.env.ONLYOFFICE_JWT_SECRET, { algorithm: "HS256", expiresIn: "5m" });
  const noUrlRes = await realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(validSourceToken)}`, {
    headers: { authorization: `Bearer ${noUrlDsJwt}` },
  });
  assert.equal(noUrlRes.status, 403);

  // 5. Wrong Authorization header format
  const badHeaderRes = await realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(validSourceToken)}`, {
    headers: { authorization: `Basic ${dsJwtForDoc}` },
  });
  assert.equal(badHeaderRes.status, 401);

  // 6. Revoked/invalid Supabase user rejected on /config
  const revokedUserRes = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
    method: "POST",
    headers: { authorization: "Bearer revoked-user-token", "content-type": "application/json" },
    body: JSON.stringify({ documentId: documentRow.id, mode: "view" }),
  });
  assert.equal(revokedUserRes.status, 401);

  // 7. Archived document rejected on /source
  const archivedSourceToken = jwt.sign(
    { kind: "source", documentId: archivedDocumentId, key: "doc-archived-key", jti: "arch-1" },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: 120 },
  );
  const dsJwtArchived = jwt.sign(
    { payload: { url: `${process.env.PUBLIC_API_URL}/api/onlyoffice/source?token=${encodeURIComponent(archivedSourceToken)}` } },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" },
  );
  const archivedSourceRes = await realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(archivedSourceToken)}`, {
    headers: { authorization: `Bearer ${dsJwtArchived}` },
  });
  assert.equal(archivedSourceRes.status, 409);

  // 8. Stale version key rejected on /source
  const staleSourceToken = jwt.sign(
    { kind: "source", documentId: documentRow.id, key: `doc-${documentRow.id}-stale`, jti: "stale-1" },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: 120 },
  );
  const dsJwtStale = jwt.sign(
    { payload: { url: `${process.env.PUBLIC_API_URL}/api/onlyoffice/source?token=${encodeURIComponent(staleSourceToken)}` } },
    process.env.ONLYOFFICE_JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" },
  );
  const staleRes = await realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(staleSourceToken)}`, {
    headers: { authorization: `Bearer ${dsJwtStale}` },
  });
  assert.equal(staleRes.status, 409);

  // 9. Concurrent /source downloads succeed cleanly
  const concurrent = await Promise.all([
    realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(validSourceToken)}`, {
      headers: { authorization: `Bearer ${dsJwtForDoc}` },
    }),
    realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(validSourceToken)}`, {
      headers: { authorization: `Bearer ${dsJwtForDoc}` },
    }),
    realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(validSourceToken)}`, {
      headers: { authorization: `Bearer ${dsJwtForDoc}` },
    }),
  ]);
  for (const res of concurrent) {
    assert.equal(res.status, 200);
    assert.equal(await res.text(), "SOURCE-DOCX-BYTES");
  }

  // 10. Callback without key inside signed JWT rejects even if body.key is provided
  const noKeyCbToken = jwt.sign({ status: 2, url: "https://docs.test/cache/document.docx" }, process.env.ONLYOFFICE_JWT_SECRET, { algorithm: "HS256", expiresIn: "1h" });
  const noKeyCbRes = await realFetch(`${baseUrl}/api/onlyoffice/callback`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key: `doc-${documentRow.id}-v1`, token: noKeyCbToken }),
  });
  assert.equal(noKeyCbRes.status, 400);
  assert.deepEqual(await noKeyCbRes.json(), { error: 1 });
});

test("rate limiting on /guest-documents and /source: normal requests, 429 + Retry-After, client isolation, TRUST_PROXY behavior, concurrent /source, and invalid token rejection", async () => {
  const prevTrustProxy = app.get("trust proxy");
  resetRateLimiters();
  app.locals.guestDocumentsRateLimitMax = 2;
  app.locals.sourceRateLimitMax = 5;

  try {
    // 1. With TRUST_PROXY=false, X-Forwarded-For is ignored (all requests share 127.0.0.1)
    app.set("trust proxy", false);
    const sessionRes = await realFetch(`${baseUrl}/api/onlyoffice/guest-session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "VALID123", name: "Invité Test" }),
    });
    assert.equal(sessionRes.status, 200);
    const { token: guestToken } = await sessionRes.json();

    const tpFalse1 = await realFetch(`${baseUrl}/api/onlyoffice/guest-documents`, {
      headers: { authorization: `Bearer ${guestToken}`, "x-forwarded-for": "198.51.100.1" },
    });
    const tpFalse2 = await realFetch(`${baseUrl}/api/onlyoffice/guest-documents`, {
      headers: { authorization: `Bearer ${guestToken}`, "x-forwarded-for": "198.51.100.2" },
    });
    const tpFalse3 = await realFetch(`${baseUrl}/api/onlyoffice/guest-documents`, {
      headers: { authorization: `Bearer ${guestToken}`, "x-forwarded-for": "198.51.100.3" },
    });
    assert.equal(tpFalse1.status, 200);
    assert.equal(tpFalse2.status, 200);
    assert.equal(tpFalse3.status, 429);

    // 2. With TRUST_PROXY=1, X-Forwarded-For separates distinct client IPs
    resetRateLimiters();
    app.set("trust proxy", 1);

    const g1 = await realFetch(`${baseUrl}/api/onlyoffice/guest-documents`, {
      headers: { authorization: `Bearer ${guestToken}`, "x-forwarded-for": "198.51.100.10" },
    });
    const g2 = await realFetch(`${baseUrl}/api/onlyoffice/guest-documents`, {
      headers: { authorization: `Bearer ${guestToken}`, "x-forwarded-for": "198.51.100.10" },
    });
    const g3 = await realFetch(`${baseUrl}/api/onlyoffice/guest-documents`, {
      headers: { authorization: `Bearer ${guestToken}`, "x-forwarded-for": "198.51.100.10" },
    });
    assert.equal(g1.status, 200);
    assert.equal(g2.status, 200);
    assert.equal(g3.status, 429);
    assert.ok(Number(g3.headers.get("retry-after")) >= 1);
    assert.deepEqual(await g3.json(), { error: "Trop de tentatives. Merci de réessayer plus tard." });

    // Distinct client IP is isolated and still succeeds
    const gOtherClient = await realFetch(`${baseUrl}/api/onlyoffice/guest-documents`, {
      headers: { authorization: `Bearer ${guestToken}`, "x-forwarded-for": "198.51.100.11" },
    });
    assert.equal(gOtherClient.status, 200);

    // 3. /source: 5 concurrent document openings allowed, 6th returns 429 + Retry-After
    const cfgRes = await realFetch(`${baseUrl}/api/onlyoffice/config`, {
      method: "POST",
      headers: { authorization: "Bearer supabase-user-token", "content-type": "application/json" },
      body: JSON.stringify({ documentId: documentRow.id, mode: "view" }),
    });
    assert.equal(cfgRes.status, 200);
    const { config } = await cfgRes.json();
    const sourceUrl = new URL(config.document.url);
    const validSourceToken = sourceUrl.searchParams.get("token");
    const dsJwt = jwt.sign({ payload: { url: config.document.url } }, process.env.ONLYOFFICE_JWT_SECRET, { algorithm: "HS256", expiresIn: "5m" });

    const concurrent = await Promise.all(
      Array.from({ length: 5 }, () =>
        realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(validSourceToken)}`, {
          headers: { authorization: `Bearer ${dsJwt}`, "x-forwarded-for": "198.51.100.20" },
        }),
      ),
    );
    for (const res of concurrent) {
      assert.equal(res.status, 200);
    }

    const s6 = await realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(validSourceToken)}`, {
      headers: { authorization: `Bearer ${dsJwt}`, "x-forwarded-for": "198.51.100.20" },
    });
    assert.equal(s6.status, 429);
    assert.ok(Number(s6.headers.get("retry-after")) >= 1);
    assert.deepEqual(await s6.json(), { error: "Trop de tentatives. Merci de réessayer plus tard." });

    // Distinct client IP on /source with invalid token still gets 401 (no rate limit bypass of auth)
    const sInvalid = await realFetch(`${baseUrl}/api/onlyoffice/source?token=${encodeURIComponent(validSourceToken)}`, {
      headers: { authorization: "Bearer invalid.ds.jwt", "x-forwarded-for": "198.51.100.21" },
    });
    assert.equal(sInvalid.status, 401);
  } finally {
    app.set("trust proxy", prevTrustProxy);
    delete app.locals.guestDocumentsRateLimitMax;
    delete app.locals.sourceRateLimitMax;
    resetRateLimiters();
  }
});

test("serviceRoleHeaders and supabaseHeaders handle legacy JWT, sb_secret_, extra headers, and user auth", () => {
  const legacyHeaders = serviceRoleHeaders({}, "eyJhbGciOiJIUzI1NiJ9.payload.sig");
  assert.equal(legacyHeaders.apikey, "eyJhbGciOiJIUzI1NiJ9.payload.sig");
  assert.equal(legacyHeaders.authorization, "Bearer eyJhbGciOiJIUzI1NiJ9.payload.sig");

  const secretHeaders = serviceRoleHeaders({}, "sb_secret_test_key_123");
  assert.equal(secretHeaders.apikey, "sb_secret_test_key_123");
  assert.equal("authorization" in secretHeaders, false);

  const mergedSecretHeaders = serviceRoleHeaders(
    {
      "content-type": "application/json",
      "x-upsert": "true",
      prefer: "return=minimal",
      apikey: "should-not-overwrite",
    },
    "sb_secret_test_key_123",
  );
  assert.equal(mergedSecretHeaders.apikey, "sb_secret_test_key_123");
  assert.equal("authorization" in mergedSecretHeaders, false);
  assert.equal(mergedSecretHeaders["content-type"], "application/json");
  assert.equal(mergedSecretHeaders["x-upsert"], "true");
  assert.equal(mergedSecretHeaders.prefer, "return=minimal");

  const userHeaders = supabaseHeaders("user-session-jwt", { "content-type": "application/json" });
  assert.equal(userHeaders.apikey, process.env.SUPABASE_ANON_KEY);
  assert.equal(userHeaders.authorization, "Bearer user-session-jwt");
  assert.equal(userHeaders["content-type"], "application/json");
});

test("all nine service_role calls and user auth calls use sb_secret_ and sb_publishable_ headers correctly", async () => {
  const prevAnon = process.env.SUPABASE_ANON_KEY;
  const prevService = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const prevFetch = globalThis.fetch;
  const recordedSupabaseCalls = [];
  let sbServer;

  try {
    process.env.SUPABASE_ANON_KEY = "sb_publishable_test_key";
    process.env.SUPABASE_SERVICE_ROLE_KEY = "sb_secret_test_key";

    const { app: sbApp, resetRateLimiters: sbResetRateLimiters } = await import(
      `../src/server.js?sbkeys=${Date.now()}`
    );
    sbResetRateLimiters();
    sbApp.locals.callbackDownloadOptions = makePinnedLocalOptions();

    sbServer = http.createServer(sbApp);
    await new Promise((resolve) => sbServer.listen(0, "127.0.0.1", resolve));
    const sbBaseUrl = `http://127.0.0.1:${sbServer.address().port}`;

    let boundGuestName = null;
    globalThis.fetch = async (input, init = {}) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.startsWith(process.env.SUPABASE_URL)) {
        const headers = Object.fromEntries(new Headers(init.headers || {}).entries());
        recordedSupabaseCalls.push({
          method: (init.method || "GET").toUpperCase(),
          url,
          headers,
        });

        if (url.includes("/auth/v1/user")) {
          return jsonResponse({ id: "user-123", email: "user@example.com" });
        }
        if (url.includes("/rest/v1/onlyoffice_role_permissions")) {
          return jsonResponse([
            { role: "admin", can_view: true, can_edit: true, can_download: true, can_print: true, can_comment: true, can_review: true },
          ]);
        }
        if (url.includes("/rest/v1/onlyoffice_user_permissions")) {
          return jsonResponse([]);
        }
        if (url.includes("/rest/v1/user_roles")) {
          return jsonResponse([{ role: "admin" }]);
        }
        if (url.includes("/rest/v1/document_access_codes") && (init.method || "GET").toUpperCase() === "GET") {
          return jsonResponse([{ id: guestCodeAnonId, code: "GUESTSBSEC123", full_name: boundGuestName, revoked_at: null }]);
        }
        if (url.includes("/rest/v1/document_access_codes") && (init.method || "GET").toUpperCase() === "PATCH") {
          if (url.includes("full_name=is.null")) {
            boundGuestName = "Invite Test";
            return jsonResponse([{ id: guestCodeAnonId, full_name: boundGuestName }]);
          }
          return new Response(null, { status: 204 });
        }
        if (url.includes("/rest/v1/document_access_code_documents")) {
          return jsonResponse([{ document_id: documentRow.id }]);
        }
        if (url.includes("/rest/v1/documents") && (init.method || "GET").toUpperCase() === "GET") {
          return jsonResponse([documentRow]);
        }
        if (url.includes("/rest/v1/documents") && (init.method || "GET").toUpperCase() === "PATCH") {
          return new Response(null, { status: 204 });
        }
        if (url.includes("/storage/v1/object/sign/")) {
          return jsonResponse({ signedURL: "/object/sign/documents/public/document.docx?token=signed-1" });
        }
        if (url.includes("/storage/v1/object/documents/")) {
          return jsonResponse({ Key: "documents/public/document.docx" });
        }
      }
      return prevFetch(input, init);
    };

    const gsRes = await realFetch(`${sbBaseUrl}/api/onlyoffice/guest-session`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ code: "GUESTSBSEC123", name: "Invite Test" }),
    });
    assert.equal(gsRes.status, 200);
    const { token: guestToken } = await gsRes.json();

    const gdRes = await realFetch(`${sbBaseUrl}/api/onlyoffice/guest-documents`, {
      headers: { authorization: `Bearer ${guestToken}` },
    });
    assert.equal(gdRes.status, 200);

    const gCfgRes = await realFetch(`${sbBaseUrl}/api/onlyoffice/config`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${guestToken}` },
      body: JSON.stringify({ documentId: documentRow.id, mode: "view" }),
    });
    assert.equal(gCfgRes.status, 200);

    const uCfgRes = await realFetch(`${sbBaseUrl}/api/onlyoffice/config`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: "Bearer user-jwt-123" },
      body: JSON.stringify({ documentId: documentRow.id, mode: "edit" }),
    });
    assert.equal(uCfgRes.status, 200);
    const { config: userConfig } = await uCfgRes.json();

    const srcToken = new URL(userConfig.document.url).searchParams.get("token");
    const dsJwt = jwt.sign(
      { payload: { url: userConfig.document.url } },
      process.env.ONLYOFFICE_JWT_SECRET,
      { algorithm: "HS256", expiresIn: "5m" },
    );
    const srcRes = await realFetch(
      `${sbBaseUrl}/api/onlyoffice/source?token=${encodeURIComponent(srcToken)}`,
      { headers: { authorization: `Bearer ${dsJwt}` } },
    );
    assert.equal(srcRes.status, 200);

    const cbJwt = jwt.sign(
      {
        key: userConfig.document.key,
        status: 2,
        url: "https://docs.test/cache/concurrent-a.docx",
        users: ["user-123"],
      },
      process.env.ONLYOFFICE_JWT_SECRET,
      { algorithm: "HS256", expiresIn: "5m" },
    );
    const cbRes = await realFetch(
      `${sbBaseUrl}/api/onlyoffice/callback?documentId=${encodeURIComponent(documentRow.id)}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token: cbJwt }),
      },
    );
    assert.equal(cbRes.status, 200);
    assert.deepEqual(await cbRes.json(), { error: 0 });

    await new Promise((resolve) => setTimeout(resolve, 25));

    const userCalls = recordedSupabaseCalls.filter(
      (c) =>
        c.url.includes("/auth/v1/user") ||
        (c.url.includes("/rest/v1/documents?id=eq.") && c.headers.authorization === "Bearer user-jwt-123"),
    );
    assert.ok(userCalls.length >= 2);
    for (const c of userCalls) {
      assert.equal(c.headers.apikey, "sb_publishable_test_key");
      assert.equal(c.headers.authorization, "Bearer user-jwt-123");
    }

    const serviceCalls = recordedSupabaseCalls.filter((c) => c.headers.apikey === "sb_secret_test_key");
    assert.ok(serviceCalls.length >= 9, `Expected >= 9 service_role calls, got ${serviceCalls.length}`);
    for (const c of serviceCalls) {
      assert.equal("authorization" in c.headers, false, `Unexpected Authorization header on ${c.method} ${c.url}`);
    }
    assert.ok(serviceCalls.some((c) => c.method === "GET" && c.url.includes("/rest/v1/document_access_codes")));
    assert.ok(serviceCalls.some((c) => c.method === "PATCH" && c.url.includes("full_name=is.null")));
    assert.ok(serviceCalls.some((c) => c.method === "PATCH" && c.url.includes("/rest/v1/document_access_codes?id=eq.") && !c.url.includes("full_name=is.null")));
    assert.ok(serviceCalls.some((c) => c.method === "GET" && c.url.includes("/rest/v1/documents?id=in.")));
    assert.ok(serviceCalls.some((c) => c.method === "GET" && c.url.includes("/rest/v1/documents?id=eq.")));
    assert.ok(serviceCalls.some((c) => c.method === "POST" && c.url.includes("/storage/v1/object/sign/")));
    assert.ok(serviceCalls.some((c) => c.method === "POST" && c.url.includes("/storage/v1/object/documents/")));
    assert.ok(serviceCalls.some((c) => c.method === "PATCH" && c.url.includes("/rest/v1/documents?id=eq.")));
  } finally {
    globalThis.fetch = prevFetch;
    process.env.SUPABASE_ANON_KEY = prevAnon;
    process.env.SUPABASE_SERVICE_ROLE_KEY = prevService;
    if (sbServer) {
      await new Promise((resolve) => sbServer.close(resolve));
    }
  }
});

test.after(() => {
  server.close();
  mockDocsHttpServer.close();
  mockDocsHttpsServer.close();
  globalThis.fetch = realFetch;
});

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}
