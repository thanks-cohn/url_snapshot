# URL Snapshot for Opera

A deliberately tiny Opera extension that saves the current tab as a matching pair:

```text
URL Snapshots/2026-07-20T20-30-52Z_example.com.txt
URL Snapshots/2026-07-20T20-30-52Z_example.com.png
```

The text file contains only information Opera already has: the exact URL, page title, and capture time. The PNG contains the currently visible tab. There is no page extraction, content script, network request, scrolling, stitching, OCR, hashing, analytics, or external dependency.

## Install in Opera

1. Download this repository and extract it.
2. Open `opera://extensions` in Opera.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the folder containing `manifest.json`.
6. Pin **URL Snapshot** to the toolbar.

Click the extension button whenever you want a snapshot. Both files are saved automatically under `Downloads/URL Snapshots/`. An `OK` badge means both downloads started; `ERR` means Opera could not capture or save one of them.

Opera's own internal/restricted pages may refuse screenshots. Normal webpages work without requesting access to every website.
