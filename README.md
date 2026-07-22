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

## Portable provenance format

Every capture event now receives one deterministic `provenance_id` shared by the TXT snapshot, embedded PNG metadata, portable capture manifest, downloaded-file sidecar, and Linux convenience xattrs. The ID is `usp1-` plus the SHA-256 of compact, stable-key JSON containing only:

```json
{"captured_iso":"2026-07-22T19:27:08.329Z","schema":"url-snapshot-provenance/v1","source_url":"https://example.test/page"}
```

Different capture timestamps produce different IDs even for the same page URL. Tab IDs, window IDs, paths, and filenames are intentionally excluded because they are not portable.

TXT files start with a machine-readable header:

```text
URL Snapshot Provenance v1
Provenance-ID: usp1-...
Source-URL: https://example.test/page
Title: Example
Captured-ISO: 2026-07-22T19:27:08.329Z
```

PNG screenshots are not re-rendered, resized, or recompressed. The extension inserts standard UTF-8 PNG `iTXt` chunks before `IEND` for `provenance_schema`, `provenance_id`, `source_url`, `page_title`, and `captured_iso` while preserving the original PNG image chunks.

Each capture also writes `<capture-base>.provenance.json`, including per-artifact SHA-256 values for the actual TXT bytes and final PNG bytes. Filenames include a short `usp1-xxxxxxxx` convenience prefix, but recovery never depends on names or directories.

## Native helper installation

The native host writes downloaded-media provenance after Opera completes a uniquely bound external download. It uses Chromium native messaging length-prefixed stdin/stdout, streams SHA-256 hashing for large files, writes an adjacent `<downloaded-file>.provenance.json` atomically, and attempts Linux xattrs `user.source_page_url` and `user.url_snapshot.provenance_id` when supported. Xattr failure does not block the portable JSON sidecar.

Opera documents native messaging hosts as stdio programs listed in a host manifest whose `allowed_origins` grants exact extension IDs, with Linux manifests under `/etc/opt/chrome/native-messaging-hosts` and Windows manifests registered through the Google Chrome NativeMessagingHosts registry key. Install the unpacked extension first, then copy the actual extension ID from `opera://extensions`. Install the native host manifest with that exact ID:

```sh
sudo python3 native/install_opera_native_host.py --extension-id YOUR_ACTUAL_EXTENSION_ID
```

On Windows, run:

```powershell
py native\install_opera_native_host.py --extension-id YOUR_ACTUAL_EXTENSION_ID
```

The generated native-host manifest restricts `allowed_origins` to `chrome-extension://YOUR_ACTUAL_EXTENSION_ID/`. On Windows, the installer writes a manifest file and prints the `HKCU\Software\Google\Chrome\NativeMessagingHosts\url_snapshot_helper` value to register to that manifest path.

## Verification and recovery scanner

The scanner is standard-library-only and read-only except for the explicit migration command.

Show provenance carried inside one file:

```sh
python3 tools/scan_provenance.py --show "/path/to/file"
```

Group disorganized artifacts without hashing large media by default:

```sh
python3 tools/scan_provenance.py --group "/path/to/directory"
python3 tools/scan_provenance.py --group "/path/one" "/path/two"
```

Match unidentified downloaded media by streamed SHA-256 only when explicitly requested:

```sh
python3 tools/scan_provenance.py --group "/path/to/directory" --hash-media
```

Windows examples:

```powershell
py tools\scan_provenance.py --show "C:\Users\Name\Downloads\capture.png"
py tools\scan_provenance.py --group "C:\Users\Name\Downloads"
```

To inspect the example PNG after recapturing or migrating it so it contains embedded portable PNG provenance:

```sh
python3 tools/scan_provenance.py --show \
  "/home/big-bro/Desktop/fun_articles/fun and interesting stories/funny/dreamworld/download (1).png"
```

The Linux convenience xattr check remains:

```sh
getfattr -d -m - -- \
  "/home/big-bro/Desktop/fun_articles/fun and interesting stories/funny/dreamworld/download (1).png"
```

`getfattr` checks only Linux extended attributes. `tools/scan_provenance.py` checks portable metadata carried within TXT headers, PNG `iTXt` chunks, `.provenance.json` files, and xattrs when available, so it works after files are copied through Windows or moved into unrelated directories.

## Migrating old snapshot pairs

Existing snapshot TXT/PNG files without provenance remain valid files. Migration never guesses pairs from filenames or timestamps; the user must supply the exact TXT and PNG pair:

```sh
python3 tools/scan_provenance.py --migrate-pair old.txt old.png
```

Migration validates the URL and timestamp from the TXT, deterministically generates the `provenance_id`, creates backups and migrated output files, embeds PNG `iTXt` metadata, updates the TXT header, and writes a portable provenance manifest.
