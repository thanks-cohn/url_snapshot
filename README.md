# URL Snapshot for Opera

URL Snapshot saves explicit provenance for pages you choose. It has two operations:

- **Snapshot now** preserves the original behavior: it freezes the exact `tab.url`, page title, and capture time for the active page, captures the visible webpage viewport as a PNG immediately, and saves a matching `.txt` and `.png` pair under `Downloads/URL Snapshots/`.
- **Queue this page for download** freezes the active page URL, title, tab/window provenance, opener lineage when available, capture time, and immediate viewport PNG. The queued record is armed for the tab that created it; switching tabs later does not change the frozen URL or PNG.

Queued records are independent. By default there is one armed record per tab: pressing **Queue this page for download** again in the same tab replaces that tab's previous armed record so ownership is never ambiguous.

When Opera reports a real external download that can be uniquely proven to come from an armed tab/frame or inherited child tab, the extension binds that queued record to Opera's unique download ID. When that exact download completes, the extension retrieves the final filename with `chrome.downloads.search({id})` and sends the frozen source URL plus final path to the native helper as `user.source_page_url`. If ownership cannot be proven uniquely, the download is left untagged rather than guessed.

The extension explicitly excludes its own snapshot `.txt` and `.png` downloads from media matching, so snapshot artifacts never consume an armed queue record.

## Install in Opera

1. Download this repository and extract it.
2. Open `opera://extensions` in Opera.
3. Enable **Developer mode**.
4. Click **Load unpacked**.
5. Select the folder containing `manifest.json`.
6. Pin **URL Snapshot** to the toolbar.

Click the extension icon to open the queue manager. It shows **Snapshot now**, **Queue this page for download**, armed records, bound/in-progress records, completed records, and cancel buttons for armed records. The badge shows the number of armed records.

The PNG is a screenshot of the webpage viewport captured by Opera; it is not a photograph of Opera's toolbar or physical address-bar interface. “Snapshot the URL field” means the exact page URL exposed as `tab.url` at button-press time.

## Native helper contract

On completed bound downloads, the service worker calls a native messaging host named `url_snapshot_helper` with:

```json
{
  "path": "/absolute/path/to/downloaded/file",
  "sourceUrl": "https://example.test/page",
  "xattr": "user.source_page_url"
}
```

The helper is responsible for verifying/writing the extended attribute on the local filesystem, for example so this command prints the frozen source page URL:

```sh
python3 -c 'import os,sys; print(os.getxattr(sys.argv[1], "user.source_page_url").decode())' "/absolute/path/to/file"
```
