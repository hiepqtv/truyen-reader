# Hbook AI — Translation only

- New Chinese-to-Vietnamese translation pipeline. One request per normal chapter; immutable paragraph markers and translated chapter titles. Longer chapters are grouped by paragraph, with validated checkpoints and no partial chapter saves.
- Gemini SSE streaming on iOS 15+, ordinary generateContent fallback on older iOS. Preview and progress update during the request; the reader replaces the full chapter only after validation.
- Filter the book glossary by matching the current group; retain user prompts, manual memory, keys and old EPUB data. Automatic prefetch of one next chapter is optional and stops when leaving the reader. No AI convert-editor or extra per-chapter analysis calls.
- Respect 429 and billing limits; bounded failover never clears recorded limits. Keychain account and app bundle ID unchanged. Build number in IPA filename, app settings and CFBundleVersion.
- On 503/504 without a provider-directed wait, try one eligible alternate API key before a local model pause. Keep the same request body, model and quality settings; share the one recovery budget with network/stream recovery. Honor Retry-After/RetryInfo and existing model pauses. If no alternate is eligible, retain the bounded same-key wait/retry.
- Source inspiration: LN-Translator-Public (paragraph consistency), epub-translator (thinking settings and lightweight markers), Translator_Web (local glossary), vibetranslate (previous chapter context). Independently implemented; no third-party source copied.
- Device tests require real Gemini credentials and an iPhone. Existing native backup limit remains in place. Only validated full chapters replace reader content; a temporary streaming preview is available in settings.
