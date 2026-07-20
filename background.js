function safePart(value) {
  return String(value || "page")
    .replace(/^www\./i, "")
    .replace(/[^a-z0-9._-]+/gi, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80) || "page";
}

function snapshotName(tab) {
  const now = new Date();
  const stamp = now.toISOString().replace(/:/g, "-").replace(/\.\d{3}Z$/, "Z");

  let site = "page";
  try {
    site = new URL(tab.url).hostname || "page";
  } catch (_) {
    // Opera can expose internal URLs that URL() does not accept.
  }

  return `${stamp}_${safePart(site)}`;
}

function showResult(text, color) {
  chrome.action.setBadgeBackgroundColor({ color });
  chrome.action.setBadgeText({ text });
  setTimeout(() => chrome.action.setBadgeText({ text: "" }), 1200);
}

function download(url, filename, done) {
  chrome.downloads.download(
    {
      url,
      filename: `URL Snapshots/${filename}`,
      conflictAction: "uniquify",
      saveAs: false
    },
    () => {
      const error = chrome.runtime.lastError;
      done(error ? new Error(error.message) : null);
    }
  );
}

chrome.action.onClicked.addListener((tab) => {
  if (!tab || !tab.url) {
    showResult("ERR", "#b91c1c");
    return;
  }

  const base = snapshotName(tab);
  const captured = new Date();
  const text = [
    `URL: ${tab.url}`,
    `Title: ${tab.title || ""}`,
    `Captured: ${captured.toString()}`,
    `Captured ISO: ${captured.toISOString()}`,
    ""
  ].join("\n");
  const textUrl = `data:text/plain;charset=utf-8,${encodeURIComponent(text)}`;

  chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" }, (imageUrl) => {
    const captureError = chrome.runtime.lastError;
    if (captureError || !imageUrl) {
      showResult("ERR", "#b91c1c");
      return;
    }

    let failures = 0;
    let finished = 0;
    const complete = (error) => {
      if (error) failures += 1;
      finished += 1;
      if (finished === 2) {
        showResult(failures ? "ERR" : "OK", failures ? "#b91c1c" : "#15803d");
      }
    };

    download(textUrl, `${base}.txt`, complete);
    download(imageUrl, `${base}.png`, complete);
  });
});
