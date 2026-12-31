import http from "node:http";
import zlib from "node:zlib";

const PORT = Number(process.env.MOCK_SUPABASE_PORT || 14000);

function crc32(buf) {
  let crc = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    crc ^= buf[i];
    for (let j = 0; j < 8; j += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function buildZip(entries) {
  const localParts = [];
  const centralParts = [];
  let offset = 0;

  for (const { name, content } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const dataBuf = Buffer.isBuffer(content) ? content : Buffer.from(content, "utf8");
    const compressed = zlib.deflateRawSync(dataBuf);
    const crc = crc32(dataBuf);

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(dataBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, compressed);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0, 8);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(dataBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt32LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, endRecord]);
}

function createSampleDocx() {
  return buildZip([
    {
      name: "[Content_Types].xml",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
        "</Types>",
    },
    {
      name: "_rels/.rels",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
        "</Relationships>",
    },
    {
      name: "word/document.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
        "<w:body><w:p><w:r><w:t>FO COM Integration Test DOCX</w:t></w:r></w:p></w:body>" +
        "</w:document>",
    },
  ]);
}

function createSampleXlsx() {
  return buildZip([
    {
      name: "[Content_Types].xml",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
        '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
        '<Default Extension="xml" ContentType="application/xml"/>' +
        '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
        '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
        "</Types>",
    },
    {
      name: "_rels/.rels",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
        "</Relationships>",
    },
    {
      name: "xl/_rels/workbook.xml.rels",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
        '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
        "</Relationships>",
    },
    {
      name: "xl/workbook.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
        '<sheets><sheet name="Sheet1" sheetId="1" r:id="rId1"/></sheets>' +
        "</workbook>",
    },
    {
      name: "xl/worksheets/sheet1.xml",
      content:
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
        '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
        '<sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>FO COM XLSX</t></is></c></row></sheetData>' +
        "</worksheet>",
    },
  ]);
}

function createSamplePdf() {
  return Buffer.from(
    "%PDF-1.4\n" +
      "1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n" +
      "2 0 obj << /Type /Pages /Kids [3 0 R] /Count 1 >> endobj\n" +
      "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >> endobj\n" +
      "4 0 obj << /Length 44 >> stream\nBT /F1 12 Tf 20 100 Td (FO COM PDF) Tj ET\nendstream endobj\n" +
      "5 0 obj << /Type /Font /Subtype /Type1 /BaseFont /Helvetica >> endobj\n" +
      "xref\n0 6\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \n0000000241 00000 n \n0000000335 00000 n \n" +
      "trailer << /Size 6 /Root 1 0 R >>\nstartxref\n405\n%%EOF\n",
    "utf8",
  );
}

const DOC_ID = "11111111-1111-4111-8111-111111111111";
const XLSX_ID = "22222222-2222-4222-8222-222222222222";
const PDF_ID = "33333333-3333-4333-8333-333333333333";
const FORBIDDEN_DOC_ID = "44444444-4444-4444-8444-444444444444";
const GUEST_CODE_ID = "55555555-5555-4555-8555-555555555555";

const documents = [
  {
    id: DOC_ID,
    title: "Test DOCX",
    file_name: "test.docx",
    file_path: "integration/test.docx",
    file_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    file_size: 0,
    storage_provider: "supabase",
    storage_bucket: "internal-documents",
    is_archived: false,
    updated_at: "2026-12-31T10:00:00.000Z",
    created_at: "2026-12-31T10:00:00.000Z",
    document_categories: { name: "Integration" },
  },
  {
    id: XLSX_ID,
    title: "Test XLSX",
    file_name: "test.xlsx",
    file_path: "integration/test.xlsx",
    file_type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    file_size: 0,
    storage_provider: "supabase",
    storage_bucket: "documents",
    is_archived: false,
    updated_at: "2026-12-31T10:00:00.000Z",
    created_at: "2026-12-31T10:00:00.000Z",
    document_categories: { name: "Integration" },
  },
  {
    id: PDF_ID,
    title: "Test PDF",
    file_name: "test.pdf",
    file_path: "integration/test.pdf",
    file_type: "application/pdf",
    file_size: 0,
    storage_provider: "supabase",
    storage_bucket: "documents",
    is_archived: false,
    updated_at: "2026-12-31T10:00:00.000Z",
    created_at: "2026-12-31T10:00:00.000Z",
    document_categories: { name: "Integration" },
  },
  {
    id: FORBIDDEN_DOC_ID,
    title: "Forbidden Doc",
    file_name: "secret.docx",
    file_path: "integration/secret.docx",
    file_type: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    file_size: 0,
    storage_provider: "supabase",
    storage_bucket: "internal-documents",
    is_archived: false,
    updated_at: "2026-12-31T10:00:00.000Z",
    created_at: "2026-12-31T10:00:00.000Z",
    document_categories: { name: "Restricted" },
  },
];

const storageFiles = new Map([
  ["internal-documents/integration/test.docx", createSampleDocx()],
  ["documents/integration/test.xlsx", createSampleXlsx()],
  ["documents/integration/test.pdf", createSamplePdf()],
  ["internal-documents/integration/secret.docx", createSampleDocx()],
]);

for (const doc of documents) {
  const buf = storageFiles.get(`${doc.storage_bucket}/${doc.file_path}`);
  if (buf) doc.file_size = buf.byteLength;
}

const guestCodes = [
  {
    id: GUEST_CODE_ID,
    code: "ITCODE01",
    full_name: "Invite Test",
    revoked_at: null,
    last_used_at: null,
  },
];

const guestGrants = [{ access_code_id: GUEST_CODE_ID, document_id: DOC_ID }];

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function sendJson(res, status, data) {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    "content-type": "application/json",
    "content-length": Buffer.byteLength(body),
  });
  res.end(body);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${req.headers.host || "localhost"}`);
  const path = url.pathname;

  if (path === "/health") {
    return sendJson(res, 200, { ok: true });
  }

  if (path === "/auth/v1/user") {
    const auth = req.headers.authorization || "";
    if (auth === "Bearer it-admin-token") {
      return sendJson(res, 200, {
        id: "admin-user-1",
        email: "admin-it@focom.invalid",
        user_metadata: { display_name: "Admin IT" },
      });
    }
    return sendJson(res, 401, { error: "invalid_token" });
  }

  if (path === "/rest/v1/onlyoffice_role_permissions") {
    return sendJson(res, 200, [
      { role: "admin", can_view: true, can_edit: true, can_download: true, can_print: true, can_comment: true, can_review: true },
    ]);
  }

  if (path === "/rest/v1/onlyoffice_user_permissions") {
    return sendJson(res, 200, []);
  }

  if (path === "/rest/v1/user_roles") {
    return sendJson(res, 200, [{ role: "admin" }]);
  }

  if (path === "/rest/v1/document_access_codes") {
    if (req.method === "GET") {
      const codeParam = url.searchParams.get("code");
      const idParam = url.searchParams.get("id");
      let result = guestCodes;
      if (codeParam?.startsWith("eq.")) result = result.filter((c) => c.code === codeParam.slice(3));
      if (idParam?.startsWith("eq.")) result = result.filter((c) => c.id === idParam.slice(3));
      return sendJson(res, 200, result);
    }
    if (req.method === "PATCH") {
      const raw = (await readBody(req)).toString("utf8");
      const patch = JSON.parse(raw || "{}");
      const idParam = url.searchParams.get("id");
      const target = guestCodes.find((c) => idParam === `eq.${c.id}`);
      if (target) Object.assign(target, patch);
      return sendJson(res, 200, target ? [target] : []);
    }
  }

  if (path === "/rest/v1/document_access_code_documents") {
    const codeParam = url.searchParams.get("access_code_id");
    const docParam = url.searchParams.get("document_id");
    let result = guestGrants;
    if (codeParam?.startsWith("eq.")) result = result.filter((g) => g.access_code_id === codeParam.slice(3));
    if (docParam?.startsWith("eq.")) result = result.filter((g) => g.document_id === docParam.slice(3));
    return sendJson(res, 200, result);
  }

  if (path === "/rest/v1/documents") {
    if (req.method === "GET") {
      const idParam = url.searchParams.get("id");
      let result = documents.filter((d) => !d.is_archived);
      if (idParam?.startsWith("eq.")) result = result.filter((d) => d.id === idParam.slice(3));
      return sendJson(res, 200, result);
    }
    if (req.method === "PATCH") {
      const raw = (await readBody(req)).toString("utf8");
      const patch = JSON.parse(raw || "{}");
      const idParam = url.searchParams.get("id");
      const target = documents.find((d) => idParam === `eq.${d.id}`);
      if (target) Object.assign(target, patch);
      res.writeHead(204);
      return res.end();
    }
  }

  if (path.startsWith("/storage/v1/object/sign/") && req.method === "POST") {
    const rel = path.slice("/storage/v1/object/sign/".length);
    return sendJson(res, 200, { signedURL: `/object/authenticated/${rel}?token=mock-signed` });
  }

  if (path.startsWith("/storage/v1/object/authenticated/") && req.method === "GET") {
    const key = decodeURIComponent(path.slice("/storage/v1/object/authenticated/".length));
    const buf = storageFiles.get(key);
    if (!buf) {
      res.writeHead(404);
      return res.end("not found");
    }
    res.writeHead(200, {
      "content-type": "application/octet-stream",
      "content-length": buf.byteLength,
    });
    return res.end(buf);
  }

  if (path.startsWith("/storage/v1/object/") && req.method === "POST") {
    const key = decodeURIComponent(path.slice("/storage/v1/object/".length));
    const body = await readBody(req);
    storageFiles.set(key, body);
    return sendJson(res, 200, { Key: key });
  }

  sendJson(res, 404, { error: "not_found", path });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Mock Supabase listening on ${PORT}`);
});
