(function (root) {
  const SCHEMA = "url-snapshot-provenance/v1";
  const PREFIX = "usp1-";

  function canonicalCaptureRecord(sourceUrl, capturedIso) {
    return JSON.stringify({ captured_iso: capturedIso, schema: SCHEMA, source_url: sourceUrl });
  }

  function bytesFromString(value) { return new TextEncoder().encode(value); }
  function hexFromBytes(bytes) { return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join(""); }
  async function sha256Bytes(bytes) {
    if (root.crypto && root.crypto.subtle) return new Uint8Array(await root.crypto.subtle.digest("SHA-256", bytes));
    if (typeof require === "function") return new Uint8Array(require("crypto").createHash("sha256").update(Buffer.from(bytes)).digest());
    throw new Error("SHA-256 is unavailable");
  }
  async function sha256Hex(bytes) { return hexFromBytes(await sha256Bytes(bytes)); }
  async function provenanceId(sourceUrl, capturedIso) { return PREFIX + await sha256Hex(bytesFromString(canonicalCaptureRecord(sourceUrl, capturedIso))); }

  function crc32(bytes) {
    let crc = 0xffffffff;
    for (const byte of bytes) {
      crc ^= byte;
      for (let i = 0; i < 8; i += 1) crc = (crc >>> 1) ^ (0xedb88320 & -(crc & 1));
    }
    return (crc ^ 0xffffffff) >>> 0;
  }
  function concatBytes(parts) {
    const size = parts.reduce((n, p) => n + p.length, 0);
    const out = new Uint8Array(size); let offset = 0;
    for (const p of parts) { out.set(p, offset); offset += p.length; }
    return out;
  }
  function u32be(n) { return new Uint8Array([(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]); }
  function readU32be(bytes, offset) { return ((bytes[offset] << 24) | (bytes[offset+1] << 16) | (bytes[offset+2] << 8) | bytes[offset+3]) >>> 0; }
  function pngChunk(type, data) {
    const typeBytes = bytesFromString(type);
    return concatBytes([u32be(data.length), typeBytes, data, u32be(crc32(concatBytes([typeBytes, data])))]);
  }
  function iTXtChunk(keyword, text) {
    // keyword\0 compression-flag\0 compression-method\0 language-tag\0 translated-keyword\0 UTF-8 text
    return pngChunk("iTXt", concatBytes([bytesFromString(keyword), new Uint8Array([0,0,0,0,0]), bytesFromString(text)]));
  }
  function embedPngMetadata(pngBytes, fields) {
    const sig = [137,80,78,71,13,10,26,10];
    if (pngBytes.length < 12 || !sig.every((b,i) => pngBytes[i] === b)) throw new Error("Malformed PNG: invalid signature");
    const chunks = [];
    let offset = 8; let foundIend = false;
    while (offset + 12 <= pngBytes.length) {
      const start = offset;
      const length = readU32be(pngBytes, offset); offset += 4;
      if (offset + 4 + length + 4 > pngBytes.length) throw new Error("Malformed PNG: chunk length exceeds file");
      const type = String.fromCharCode(...pngBytes.slice(offset, offset + 4)); offset += 4;
      const dataStart = offset; offset += length;
      const stored = readU32be(pngBytes, offset); offset += 4;
      const actual = crc32(pngBytes.slice(start + 4, offset - 4));
      if (stored !== actual) throw new Error(`Malformed PNG: bad CRC for ${type}`);
      if (type === "IEND") {
        for (const [k, v] of Object.entries(fields)) chunks.push(iTXtChunk(k, String(v || "")));
        foundIend = true;
      }
      chunks.push(pngBytes.slice(start, offset));
      if (foundIend) break;
    }
    if (!foundIend) throw new Error("Malformed PNG: missing IEND");
    return concatBytes([pngBytes.slice(0,8), ...chunks]);
  }
  function dataUrlToBytes(dataUrl) {
    const m = /^data:([^,]*),(.*)$/s.exec(dataUrl); if (!m) throw new Error("Invalid data URL");
    if (m[1].includes(";base64")) {
      if (typeof atob === "function") return Uint8Array.from(atob(m[2]), c => c.charCodeAt(0));
      return new Uint8Array(Buffer.from(m[2], "base64"));
    }
    return bytesFromString(decodeURIComponent(m[2]));
  }
  function bytesToDataUrl(bytes, mime) {
    let binary = ""; for (let i=0;i<bytes.length;i+=0x8000) binary += String.fromCharCode(...bytes.slice(i,i+0x8000));
    const b64 = typeof btoa === "function" ? btoa(binary) : Buffer.from(bytes).toString("base64");
    return `data:${mime};base64,${b64}`;
  }
  const api = { SCHEMA, canonicalCaptureRecord, provenanceId, sha256Hex, bytesFromString, embedPngMetadata, dataUrlToBytes, bytesToDataUrl, crc32 };
  root.UrlSnapshotProvenance = api;
  if (typeof module !== "undefined") module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : this);
