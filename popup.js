function send(type, payload = {}) {
  return chrome.runtime.sendMessage({ type, ...payload });
}

function setStatus(text) {
  document.getElementById("status").textContent = text || "";
}

function short(value) { return value ? `${value.slice(0, 14)}…${value.slice(-8)}` : "(none)"; }

function renderRecord(record, canCancel) {
  const node = document.createElement("div");
  node.className = "record";
  const title = document.createElement("div");
  title.textContent = record.title || "(untitled)";
  const meta = document.createElement("div");
  meta.className = "meta";
  meta.textContent = `${record.state} · tab ${record.tabId} · ${record.capturedIso}\n${record.url}\nDownload key: ${short(record.provenance_id)}`;
  node.append(title, meta);
  if (record.provenance_id) {
    const copy = document.createElement("button");
    copy.className = "copy"; copy.textContent = "Copy download key";
    copy.addEventListener("click", async () => { await navigator.clipboard.writeText(record.provenance_id); setStatus("Download key copied."); });
    node.append(copy);
  }
  if (record.downloadId !== undefined) {
    const dl = document.createElement("div");
    dl.className = "meta";
    dl.textContent = record.state === "completed" ?
      `Download ownership: proven\nPortable sidecar: ${record.sidecarStatus || "failed"}\nLinux xattr: ${record.xattrStatus || "failed"}\nDownload SHA-256: ${short(record.downloadSha256)}\nFinal path: ${record.finalPath || ""}` :
      `download ID: ${record.downloadId}${record.finalPath ? ` · ${record.finalPath}` : ""}`;
    node.append(dl);
  }
  if (canCancel) {
    const button = document.createElement("button");
    button.className = "cancel";
    button.textContent = "Cancel";
    button.addEventListener("click", async () => {
      await send("cancelQueue", { id: record.id });
      await refresh();
    });
    node.append(button);
  }
  return node;
}

function renderList(id, records, canCancel) {
  const node = document.getElementById(id);
  node.textContent = "";
  if (!records.length) {
    const empty = document.createElement("div");
    empty.className = "empty";
    empty.textContent = "None";
    node.append(empty);
    return;
  }
  records.forEach((record) => node.append(renderRecord(record, canCancel)));
}

async function refresh() {
  const records = await send("getRecords");
  renderList("armed", records.filter((r) => r.state === "armed"), true);
  renderList("bound", records.filter((r) => r.state === "bound"), false);
  renderList("completed", records.filter((r) => r.state === "completed"), false);
}

document.getElementById("snapshot").addEventListener("click", async () => {
  setStatus("Capturing snapshot…");
  const result = await send("snapshotNow");
  setStatus(result && result.ok ? "Snapshot saved." : `Snapshot failed: ${result && result.error ? result.error : "unknown error"}`);
  await refresh();
});

document.getElementById("queue").addEventListener("click", async () => {
  setStatus("Queuing current page…");
  const result = await send("queuePage");
  setStatus(result && result.ok ? "Page queued. Queuing this tab again replaces the previous armed record." : `Queue failed: ${result && result.error ? result.error : "unknown error"}`);
  await refresh();
});

refresh();
