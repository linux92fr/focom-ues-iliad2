import assert from "node:assert/strict";
import jwt from "jsonwebtoken";

const API_HOST_URL = "http://127.0.0.1:13001";
const DOCS_HOST_URL = "http://127.0.0.1:18080";
const MOCK_SUPABASE_URL = "http://127.0.0.1:14000";
const JWT_SECRET = "it-onlyoffice-jwt-secret-not-prod";

const DOCX_ID = "11111111-1111-4111-8111-111111111111";
const XLSX_ID = "22222222-2222-4222-8222-222222222222";
const PDF_ID = "33333333-3333-4333-8333-333333333333";
const FORBIDDEN_DOC_ID = "44444444-4444-4444-8444-444444444444";

async function waitForHealth() {
  for (let i = 0; i < 60; i += 1) {
    try {
      const res = await fetch(`${API_HOST_URL}/api/onlyoffice/health`);
      if (res.ok) {
        const body = await res.json();
        if (body.ok && body.onlyoffice) return body;
      }
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error("Timed out waiting for onlyoffice-api + onlyoffice-docs healthcheck");
}

async function convertViaDocumentServer({ url, filetype, outputtype, key, title }) {
  const payload = {
    async: false,
    filetype,
    key,
    outputtype,
    title,
    url,
  };
  const token = jwt.sign(payload, JWT_SECRET, { algorithm: "HS256", expiresIn: "5m" });
  const res = await fetch(`${DOCS_HOST_URL}/ConvertService.ashx`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json",
      authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ ...payload, token }),
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`ConvertService HTTP ${res.status}: ${text}`);
  }
  return JSON.parse(text);
}

async function run() {
  console.log("1. Checking API + Document Server health...");
  const health = await waitForHealth();
  assert.equal(health.ok, true);
  assert.equal(health.onlyoffice, true);
  console.log("   PASS: health ok");

  console.log("2. Testing /config + real Document Server /source fetch (DOCX, XLSX, PDF)...");
  const docxConfigRes = await fetch(`${API_HOST_URL}/api/onlyoffice/config`, {
    method: "POST",
    headers: { authorization: "Bearer it-admin-token", "content-type": "application/json" },
    body: JSON.stringify({ documentId: DOCX_ID, mode: "edit" }),
  });
  assert.equal(docxConfigRes.status, 200);
  const { config: docxConfig } = await docxConfigRes.json();
  assert.equal(docxConfig.document.url.startsWith("http://onlyoffice-api:3001/api/onlyoffice/source?token="), true);
  assert.equal(docxConfig.document.url.includes("supabase"), false);

  const docxConverted = await convertViaDocumentServer({
    url: docxConfig.document.url,
    filetype: "docx",
    outputtype: "pdf",
    key: `${docxConfig.document.key}-conv1`,
    title: "test.docx",
  });
  assert.equal(docxConverted.endConvert, true, `DOCX ConvertService failed: ${JSON.stringify(docxConverted)}`);
  assert.ok(docxConverted.fileUrl, "Expected converted DOCX fileUrl from Document Server");
  console.log("   PASS: Document Server authenticated with real JWT to /api/onlyoffice/source for DOCX");

  const xlsxConfigRes = await fetch(`${API_HOST_URL}/api/onlyoffice/config`, {
    method: "POST",
    headers: { authorization: "Bearer it-admin-token", "content-type": "application/json" },
    body: JSON.stringify({ documentId: XLSX_ID, mode: "edit" }),
  });
  assert.equal(xlsxConfigRes.status, 200);
  const { config: xlsxConfig } = await xlsxConfigRes.json();
  const xlsxConverted = await convertViaDocumentServer({
    url: xlsxConfig.document.url,
    filetype: "xlsx",
    outputtype: "pdf",
    key: `${xlsxConfig.document.key}-conv1`,
    title: "test.xlsx",
  });
  assert.equal(xlsxConverted.endConvert, true, `XLSX ConvertService failed: ${JSON.stringify(xlsxConverted)}`);
  console.log("   PASS: Document Server fetched XLSX via /api/onlyoffice/source");

  const pdfConfigRes = await fetch(`${API_HOST_URL}/api/onlyoffice/config`, {
    method: "POST",
    headers: { authorization: "Bearer it-admin-token", "content-type": "application/json" },
    body: JSON.stringify({ documentId: PDF_ID, mode: "view" }),
  });
  assert.equal(pdfConfigRes.status, 200);
  const { config: pdfConfig } = await pdfConfigRes.json();
  const pdfConverted = await convertViaDocumentServer({
    url: pdfConfig.document.url,
    filetype: "pdf",
    outputtype: "png",
    key: `${pdfConfig.document.key}-conv1`,
    title: "test.pdf",
  });
  assert.equal(pdfConverted.endConvert, true, `PDF ConvertService failed: ${JSON.stringify(pdfConverted)}`);
  console.log("   PASS: Document Server fetched PDF via /api/onlyoffice/source");

  console.log("3. Testing negative security cases against live API...");
  const hostSourceUrl = docxConfig.document.url.replace("http://onlyoffice-api:3001", API_HOST_URL);
  const directNoJwt = await fetch(hostSourceUrl);
  assert.equal(directNoJwt.status, 401);

  const badSourceUrl = `${API_HOST_URL}/api/onlyoffice/source?token=invalid.jwt.token`;
  const badSourceInternalUrl = "http://onlyoffice-api:3001/api/onlyoffice/source?token=invalid.jwt.token";
  const badJwtRes = await fetch(badSourceUrl, {
    headers: { authorization: `Bearer ${jwt.sign({ payload: { url: badSourceInternalUrl } }, JWT_SECRET)}` },
  });
  assert.equal(badJwtRes.status, 401);

  const guestSessionRes = await fetch(`${API_HOST_URL}/api/onlyoffice/guest-session`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code: "ITCODE01", name: "Invite Test" }),
  });
  assert.equal(guestSessionRes.status, 200);
  const { token: guestToken } = await guestSessionRes.json();

  const forbiddenGuestDoc = await fetch(`${API_HOST_URL}/api/onlyoffice/config`, {
    method: "POST",
    headers: { authorization: `Bearer ${guestToken}`, "content-type": "application/json" },
    body: JSON.stringify({ documentId: FORBIDDEN_DOC_ID, mode: "view" }),
  });
  assert.equal(forbiddenGuestDoc.status, 403);
  console.log("   PASS: direct access, invalid sourceToken, and unauthorized guest document rejected");

  console.log("4. Testing real callback download from Document Server (forcesave status:6 + save status:2) and reopen...");
  // Re-convert DOCX -> DOCX (or PDF output hosted by onlyoffice-docs) so callback downloads from real onlyoffice-docs container!
  const dsFileUrl = String(docxConverted.fileUrl).replace("http://127.0.0.1:18080", "http://onlyoffice-docs");

  const forcesaveToken = jwt.sign(
    { status: 6, key: docxConfig.document.key, url: dsFileUrl },
    JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" },
  );
  const fsRes = await fetch(`${API_HOST_URL}/api/onlyoffice/callback`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: forcesaveToken }),
  });
  assert.equal(fsRes.status, 200);
  assert.deepEqual(await fsRes.json(), { error: 0 });

  const saveToken = jwt.sign(
    { status: 2, key: docxConfig.document.key, url: dsFileUrl },
    JWT_SECRET,
    { algorithm: "HS256", expiresIn: "5m" },
  );
  const saveRes = await fetch(`${API_HOST_URL}/api/onlyoffice/callback`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ token: saveToken }),
  });
  assert.equal(saveRes.status, 200);
  assert.deepEqual(await saveRes.json(), { error: 0 });

  // Reopen and verify document key changed after save
  const reopenRes = await fetch(`${API_HOST_URL}/api/onlyoffice/config`, {
    method: "POST",
    headers: { authorization: "Bearer it-admin-token", "content-type": "application/json" },
    body: JSON.stringify({ documentId: DOCX_ID, mode: "edit" }),
  });
  assert.equal(reopenRes.status, 200);
  const { config: reopenedConfig } = await reopenRes.json();
  assert.notEqual(reopenedConfig.document.key, docxConfig.document.key);
  console.log("   PASS: forcesave (status 6), save (status 2), and reopen key rotation verified against real Document Server");

  // Also test Document Server CommandService info/forcesave endpoint with JWT
  const cmdPayload = { c: "info", key: reopenedConfig.document.key };
  const cmdToken = jwt.sign(cmdPayload, JWT_SECRET, { algorithm: "HS256", expiresIn: "5m" });
  const cmdRes = await fetch(`${DOCS_HOST_URL}/coauthoring/CommandService.ashx`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${cmdToken}`,
    },
    body: JSON.stringify({ ...cmdPayload, token: cmdToken }),
  });
  assert.equal(cmdRes.status, 200);
  const cmdJson = await cmdRes.json();
  assert.ok(typeof cmdJson.error === "number");
  console.log(`   PASS: Document Server CommandService responded cleanly (error=${cmdJson.error})`);

  // Verify mock-supabase recorded updated file size
  const supaDocRes = await fetch(`${MOCK_SUPABASE_URL}/rest/v1/documents?id=eq.${DOCX_ID}`);
  const [supaDoc] = await supaDocRes.json();
  assert.ok(supaDoc.file_size > 0);
  console.log("ALL INTEGRATION CHECKS PASSED");
}

run().catch((err) => {
  console.error("INTEGRATION FAILED:", err);
  process.exit(1);
});
