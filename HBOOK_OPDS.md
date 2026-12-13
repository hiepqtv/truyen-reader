# OPDS catalogs in Hbook

Open **Thư viện → ＋ Thêm sách → Danh mục OPDS**.
OPDS is a third book source beside EPUB files and story links, not a Settings item.
Add a catalog name and its complete HTTPS URL, then choose **Lưu và đồng bộ**.
The URL is stored on-device in a separate native-backed catalog store; private
feed URLs and query keys are not compiled into the app or committed here.

Each catalog provides **Đồng bộ**, its last sync time, book count, result and a
**Tự động tải xuống khi đồng bộ** switch (off by default). **Đồng bộ tất cả**
checks saved catalogs sequentially. With auto-download off, refresh updates the
catalog only; open a catalog to search titles/authors, download individual EPUBs
or read an already downloaded book. New entries show **Mới**. With the switch on,
sync downloads entries absent from the library, using a serial download queue.
This is a user-triggered sync, not an iOS background polling service.

OPDS1 Atom and OPDS2 JSON support direct EPUB acquisition links, relative links,
XML namespaces/xml:base, navigation subcatalogs and next-page traversal. A sync
visits each URL once, at most30 pages/four navigation levels and2000 EPUB entries.
An incomplete/failed crawl preserves the prior catalog cache instead of replacing
it with a partial snapshot. The current implementation downloads direct public
EPUB acquisitions, not purchase/borrow/DRM flows or password-authenticated feeds.

The native cookie-free transfer follows up to5 validated HTTPS redirects, as
required by Apps Script and Drive. It checks length while receiving bytes:5MB
for feeds and the existing24MiB EPUB import limit. HTML login/confirmation pages
are rejected instead of saved as books. EPUBs are written to the existing native
EPUB folder and parsed through the existing import function. Failed imports clean
up their archive. Archive data does not travel through a web CORS proxy.

Imported books persist their catalog ID, stable entry ID and acquisition URL
before entering the library. Repeated syncs and concurrent download taps do not
create duplicate OPDS imports. Drive acquisition URLs canonicalize their file ID,
so token/redirect-URL changes or another catalog linking the same file can reuse
the existing book. Original EPUBs, reading positions, edits/translations, prompt,
dictionary and appearance settings are not replaced by catalog sync. Removing
a catalog keeps its already imported books. A changed EPUB under an existing ID
does not silently overwrite that book's reading data.

Validation:

- The user's Apps Script feed returned four EPUB entries. Their Drive acquisition
  links resolve to real ZIP content, with sizes about2.3–11.4MB. No private URL or
  key is included in source fixtures.
- A2,279,618-byte EPUB from that feed was downloaded and opened through Hbook's
  real EPUB parser in a390×844 Chromium/Playwright test with a simulated native
  file bridge: Neuromancer,32 readable spine entries. A repeat download reused
  the existing book; a subsequent feed update added exactly one new entry.
  Existing progress/prompt/dictionary/font settings were preserved, with no page
  exceptions or horizontal overflow. The network/file bridge itself needs the
  device test after installing the IPA.
- Unit/integration fixtures cover Atom/JSON navigation, relative URLs, namespaces,
  pagination cycles, coalesced sync/download, failed traversal cache preservation,
  serial automatic imports, cleanup/retry, Drive IDs, native persistence, safe
  display of feed text and packaging. The test DOM normalizes linkedom's XML
  attribute-entity discrepancy to WebKit DOMParser behavior.
- Local full suite:173 tests,172 passed, one Swift-dependent check skipped locally.
  macOS CI compiles the new bounded URLSession transfer and app bridge.

No Gemini call is involved in catalog sync, discovery or EPUB acquisition.
