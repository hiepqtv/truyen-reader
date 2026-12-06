# Fanqie experiment

Build 253 is unchanged. This experimental branch imports public chapter links from the official Fanqie page and only accepts ordinary readable Unicode chapter text. It shares the existing Gemini reader and per-book settings. No private APIs, font decoding, login or access bypass. If source text is unavailable, users may open the official page or enter authorized plain Chinese text. Live iPhone retrieval is not verified. Existing Vietnamese and EPUB sources are retained.

## Open web links (experimental)
The add-link form now accepts public HTTPS book URLs; EPUB and legacy Vietnamese sources remain compatible. Fanqie and ixdzs use site-aware catalog parsing, other sites use same-origin chapter-link detection and readable content containers. Explicit chapter URLs and authorized pasted text are available when a catalog is partial. Sort by displayed chapter number, preserving existing translated data by chapter ID. Requests use ordinary public pages without credentials, cookies, or automatic redirects. Live website behavior and iPhone chapter parsing require device testing; traditional-to-simplified conversion is not automatic in this version.
