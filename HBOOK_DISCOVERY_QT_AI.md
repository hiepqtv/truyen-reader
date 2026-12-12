# Discovery titles and cover images

Based on `experiment/hbook-fanqie-public` at `8855782` (the two dialogue fixes
following Build 331 are retained). The application remains Hbook with bundle ID
`com.hiepqtv.Hbook` (verified against the Build331 IPA); no Hbook_AI identity or chapter-QT pipeline is introduced.

## Use

In **Cài đặt → QT AI tên truyện**, download the optional model and dictionary
(about 90 MB), then leave **Dịch tên truyện ở Khám phá** enabled. Downloading is
explicit; no Gemini key or token is used. Existing dictionary translation appears
immediately until local inference finishes. The Discover menu's original-language
switch disables both dictionary and neural title display.

Only book-title display in discovery/search/detail uses neural translation.
Author names, categories, descriptions and chapter lists retain the existing
metadata dictionary. Raw source titles, URLs and extension IDs are preserved.
Books, progress, saved translations, fonts, prompts, dictionaries, Gemini
credentials and provider settings do not migrate or reset.

Title inference uses the public QT AI v6 assets and the independently implemented
MNN CPU runtime previously tested in the separate experiment. A translated title
label supplies context to the small sentence model; only a recognized label is
stripped. The UI accepts complete neural results after checking numbers, device
codes, Han leftovers, placeholders, suspiciously short text and repeated words.
Native validation also rejects loss of known genre nouns. Rejected outputs use
the existing dictionary, not the raw VP fallback from the neural pipeline.
These checks do not prove semantic accuracy. QT AI can still mistranslate a name;
turn the option off to compare the dictionary result or use original-language
mode. This is an experimental title feature, not a quality replacement for Gemini.

The title cache is separate and bounded to 600 entries; downloads are hash-pinned
and installed atomically outside user data. A cancelled or failed replacement
keeps the last installed model. Inference runs off the main thread in batches of
24, cancels on page changes, and releases the model when leaving discovery/detail.

## Covers

Legacy HTTP cover metadata is upgraded to HTTPS and HTML-escaped query separators
are normalized. Failed WebKit images have an iOS thumbnail fallback with source
Referer, no cookies/credentials, public HTTPS validation on redirects, a 4 MB
streaming limit, a 510 px decoder thumbnail, and bounded caches/concurrency.
Extension script/backend network permissions are unchanged. The extension ZIP
need not be reimported. Missing source image fields still cannot produce a cover.

The cloud proxy blocks direct live Fanqie requests (tunnel 403). Therefore CDN
success on the user's actual source must be verified on the phone; do not describe
the proxy result as a Fanqie outage or claim all covers have been verified.

## Validation

- `node --test --test-isolation=none tests/*.test.cjs safari-extension/pronouns.test.cjs`
  includes real DOM discovery/settings behavior, cache, cancellation, unsafe title
  rejection, cover queue/coalescing, URL normalization and the prior reader tests.
- `tests/qt-title-native.cpp` exercises real pinned model/dictionary assets with a
  source-built MNN 3.6.2 runtime, number preservation and inference cancellation.
  It deliberately includes titles that produce bad neural output so guards can
  be inspected; a model returning EOS is not evidence of translation quality.
- macOS CI compiles and links Objective-C++, Swift, MNN ARM64 and ZIPFoundation,
  runs the existing Swift quota checks, then packages the same Hbook identity.
- Phone acceptance: compare cover loading, switch categories while titles run,
  toggle title AI/original names, reopen the app offline, open an existing saved
  chapter and confirm the reader settings/progress/prompts are preserved.
