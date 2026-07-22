importScripts("provenance.js");

const SNAPSHOT_DIR = "URL Snapshots";
const STORE_KEY = "queueRecords";
const INTERNAL_DOWNLOAD_IDS_KEY = "internalDownloadIds";
const HELPER_NAME = "url_snapshot_helper";
const recentRequests = [];

function safePart(value) {
  return String(value || "page")
    .replace(/^www\./i, "")
    .replace(/[^a-z0-9._-]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "page";
}

function snapshotName(tabOrRecord) {
  const now = tabOrRecord.captured ? new Date(tabOrRecord.captured) : new Date();
  const stamp = now.toISOString().replace(/:/g, "-").replace(/\.\d{3}Z$/, "Z");
  let site = "page";
  try { site = new URL(tabOrRecord.url).hostname || "page"; } catch (_) {}
  const shortId = (tabOrRecord.provenance_id || "usp1-unknown").slice(0, 14);
  return `${stamp}_${safePart(site)}_${shortId}`;
}

function download(url, filename) {
  return new Promise((resolve, reject) => {
    chrome.downloads.download(
      { url, filename: `${SNAPSHOT_DIR}/${filename}`, conflictAction: "uniquify", saveAs: false },
      (downloadId) => {
        const error = chrome.runtime.lastError;
        if (error) reject(new Error(error.message));
        else resolve(downloadId);
      }
    );
  });
}

async function getStored(key, fallback) {
  const data = await chrome.storage.local.get(key);
  return data[key] || fallback;
}

async function setStored(key, value) {
  await chrome.storage.local.set({ [key]: value });
}

async function getRecords() {
  return getStored(STORE_KEY, []);
}

async function saveRecords(records) {
  await setStored(STORE_KEY, records.slice(-50));
  await updateBadge(records);
}

async function rememberInternalDownload(id) {
  const ids = await getStored(INTERNAL_DOWNLOAD_IDS_KEY, []);
  ids.push(id);
  await setStored(INTERNAL_DOWNLOAD_IDS_KEY, ids.slice(-200));
}

async function isInternalDownload(id) {
  return (await getStored(INTERNAL_DOWNLOAD_IDS_KEY, [])).includes(id);
}

async function updateBadge(records) {
  const armed = (records || await getRecords()).filter((r) => r.state === "armed").length;
  await chrome.action.setBadgeBackgroundColor({ color: "#2563eb" });
  await chrome.action.setBadgeText({ text: armed ? String(armed) : "" });
}

function textFor(record) {
  return [
    "URL Snapshot Provenance v1",
    `Provenance-ID: ${record.provenance_id}`,
    `Source-URL: ${record.url}`,
    `Title: ${record.title || ""}`,
    `Captured-ISO: ${record.capturedIso}`,
    "",
    `Captured: ${new Date(record.captured).toString()}`,
    ""
  ].join("\n");
}

async function saveArtifacts(record) {
  const P = UrlSnapshotProvenance;
  const base = snapshotName(record);
  const textFilename = `${base}.txt`;
  const pngFilename = `${base}.png`;
  const manifestFilename = `${base}.provenance.json`;
  const txtBytes = P.bytesFromString(textFor(record));
  const pngOriginal = P.dataUrlToBytes(record.pngDataUrl);
  const pngBytes = P.embedPngMetadata(pngOriginal, {
    provenance_schema: P.SCHEMA, provenance_id: record.provenance_id,
    source_url: record.url, page_title: record.title || "", captured_iso: record.capturedIso
  });
  const textSha = await P.sha256Hex(txtBytes);
  const pngSha = await P.sha256Hex(pngBytes);
  const manifest = {
    schema: P.SCHEMA, provenance_id: record.provenance_id,
    source: { url: record.url, title: record.title || "", captured_iso: record.capturedIso },
    artifacts: { text: { filename: textFilename, sha256: textSha }, screenshot: { filename: pngFilename, sha256: pngSha } },
    download: null
  };
  const txtId = await download(P.bytesToDataUrl(txtBytes, "text/plain;charset=utf-8"), textFilename);
  const pngId = await download(P.bytesToDataUrl(pngBytes, "image/png"), pngFilename);
  const manifestId = await download(P.bytesToDataUrl(P.bytesFromString(JSON.stringify(manifest, null, 2) + "\n"), "application/json"), manifestFilename);
  await rememberInternalDownload(txtId); await rememberInternalDownload(pngId); await rememberInternalDownload(manifestId);
  record.snapshotText = textFilename; record.snapshotPng = pngFilename; record.snapshotManifest = manifestFilename;
  return { textFilename, pngFilename, manifestFilename };
}

async function currentTab() {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab;
}

async function captureForTab(tab) {
  return new Promise((resolve, reject) => {
    chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }, (imageUrl) => {
      const error = chrome.runtime.lastError;
      if (error || !imageUrl) reject(new Error(error ? error.message : "No image captured"));
      else resolve(imageUrl);
    });
  });
}

async function snapshotNow() {
  const tab = await currentTab();
  if (!tab || !tab.url) throw new Error("No active page URL");
  const captured = Date.now();
  const pngDataUrl = await captureForTab(tab);
  const record = {
    id: crypto.randomUUID(), tabId: tab.id, frameId: 0, windowId: tab.windowId,
    openerTabId: tab.openerTabId, url: tab.url, title: tab.title || "",
    captured, capturedIso: new Date(captured).toISOString(), pngDataUrl, state: "snapshot"
  };
  record.provenance_id = await UrlSnapshotProvenance.provenanceId(record.url, record.capturedIso);
  await saveArtifacts(record);
}

async function queuePage() {
  const tab = await currentTab();
  if (!tab || !tab.url) throw new Error("No active page URL");
  const captured = Date.now();
  const pngDataUrl = await captureForTab(tab);
  const record = {
    id: crypto.randomUUID(), tabId: tab.id, frameId: 0, windowId: tab.windowId,
    openerTabId: tab.openerTabId, openerLineage: tab.openerTabId ? [tab.openerTabId] : [],
    url: tab.url, title: tab.title || "", captured, capturedIso: new Date(captured).toISOString(),
    pngDataUrl, state: "armed"
  };
  record.provenance_id = await UrlSnapshotProvenance.provenanceId(record.url, record.capturedIso);
  await saveArtifacts(record);
  const storedRecord = { ...record, pngSaved: true };
  delete storedRecord.pngDataUrl;
  const records = (await getRecords()).filter((r) => !(r.state === "armed" && r.tabId === tab.id));
  records.push(storedRecord);
  await saveRecords(records);
  return storedRecord;
}

function ownsRequest(record, request) {
  const sameTab = request.tabId === record.tabId;
  const childTab = record.openerLineage && record.openerLineage.includes(request.tabId);
  const sameFrame = record.frameId === undefined || request.frameId === undefined || request.frameId === record.frameId;
  return record.state === "armed" && (sameTab || childTab) && sameFrame;
}

function rememberRequest(details) {
  if (details.tabId < 0) return;
  recentRequests.push({
    url: details.url, tabId: details.tabId, frameId: details.frameId,
    initiator: details.initiator, timeStamp: details.timeStamp || Date.now()
  });
  const cutoff = Date.now() - 10 * 60 * 1000;
  while (recentRequests.length > 500 || (recentRequests[0] && recentRequests[0].timeStamp < cutoff)) recentRequests.shift();
}

chrome.webRequest.onBeforeRequest.addListener(rememberRequest, { urls: ["<all_urls>"] });

chrome.tabs.onCreated.addListener(async (tab) => {
  if (!tab.openerTabId) return;
  const records = await getRecords();
  let changed = false;
  for (const record of records) {
    if (record.state === "armed" && record.tabId === tab.openerTabId) {
      record.openerLineage = Array.from(new Set([...(record.openerLineage || []), tab.id]));
      changed = true;
    }
  }
  if (changed) await saveRecords(records);
});

chrome.downloads.onCreated.addListener(async (item) => {
  if (item.byExtensionId === chrome.runtime.id || await isInternalDownload(item.id)) return;
  const request = [...recentRequests].reverse().find((r) => r.url === item.url);
  if (!request) return;
  const records = await getRecords();
  const matches = records.filter((r) => ownsRequest(r, request));
  if (matches.length !== 1) return;
  const record = matches[0];
  record.state = "bound";
  record.downloadId = item.id;
  record.boundAt = Date.now();
  await saveRecords(records);
});

function searchDownload(id) {
  return new Promise((resolve) => chrome.downloads.search({ id }, (items) => resolve(items && items[0])));
}

async function sendToHelper(path, record) {
  return new Promise((resolve) => {
    chrome.runtime.sendNativeMessage(HELPER_NAME, {
      path, sourceUrl: record.url, capturedIso: record.capturedIso, provenanceId: record.provenance_id,
      snapshotText: record.snapshotText, snapshotPng: record.snapshotPng, snapshotManifest: record.snapshotManifest
    }, (response) => {
      const error = chrome.runtime.lastError;
      resolve(error ? { ok: false, error: error.message } : response);
    });
  });
}

chrome.downloads.onChanged.addListener(async (delta) => {
  if (!delta.state || delta.state.current !== "complete") return;
  const records = await getRecords();
  const record = records.find((r) => r.state === "bound" && r.downloadId === delta.id);
  if (!record) return;
  const item = await searchDownload(delta.id);
  if (!item || !item.exists || !item.filename) return;
  record.finalPath = item.filename;
  const helper = await sendToHelper(item.filename, record);
  record.helperResult = helper;
  record.helperSent = !!(helper && helper.ok);
  record.sidecarStatus = helper && helper.sidecar ? "written" : "failed";
  record.xattrStatus = helper && helper.xattrStatus ? helper.xattrStatus : "failed";
  record.downloadSha256 = helper && helper.sha256;
  record.state = "completed";
  record.completedAt = Date.now();
  await saveRecords(records);
});

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    if (message.type === "snapshotNow") { await snapshotNow(); return { ok: true }; }
    if (message.type === "queuePage") return { ok: true, record: await queuePage() };
    if (message.type === "getRecords") return await getRecords();
    if (message.type === "cancelQueue") {
      await saveRecords((await getRecords()).filter((r) => r.id !== message.id || r.state !== "armed"));
      return { ok: true };
    }
    return { ok: false, error: "Unknown message" };
  })().then(sendResponse, (error) => sendResponse({ ok: false, error: error.message }));
  return true;
});

chrome.runtime.onStartup.addListener(() => updateBadge());
chrome.runtime.onInstalled.addListener(() => updateBadge());
