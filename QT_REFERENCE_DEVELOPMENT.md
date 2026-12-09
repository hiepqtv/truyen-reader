# QT dictionary references with direct Gemini translation

This is the active experimental direction after Build 302 (`eb04383`).
The normal reader no longer runs QT neural drafts. `aiDirectPrefs` disables the
draft flag in the runtime copy only; stored draft settings, model files and old
prompts remain available when returning to Build 302. The stable Hbook branch at
`2618ce1` is untouched. Keep `com.hiepqtv.HbookAI`, its extension, App Group,
Keychain and storage identifiers unchanged when packaging/signing an update.

## Translation and settings

- Reference mode defaults on, with an explicit saved switch for A/B comparison.
  Both switch positions translate the original Chinese directly with Gemini.
  Reference mode always includes matching private glossary entries; the separate
  glossary switch controls direct translation when shared references are off.
- The optional table adds at most 30 suggestions / 1,800 UTF-8 bytes at native
  selection and 1,800 JS characters at prompt validation. Private entries are not
  silently truncated by that budget. Shared entries cannot override private keys.
- Suggestions come from matching Name entries and a conservative set of VP
  technical domains. Single characters, Pronouns, ordinary VP words, private
  spans, unknown meanings and irrelevant entries are excluded. Up to three
  dictionary alternatives remain advisory; these heuristics are not NER or proof
  that a candidate is a correct entity. No automatic learning into user data.
- Gemini receives original paragraph IDs, original text with existing code
  markers, user requirements and a direct-translation prompt. It receives no QT
  prose draft. Repairs retain accepted paragraphs and use the damaged originals.
- Existing direct prompts are retained. Users with the old editing profile see
  a separate direct system prompt; edits save to `qtDirectSystem`/`qtDirectStyle`,
  leaving the original `translationSystem`/`translationStyle` and `qtDraft`
  untouched. The form uses the same effective profile as the job. Closing/viewing
  does not write settings. Per-book requirements and dictionaries are unchanged.

## Local service

- `HbookQTNative(dictionaryFolder:)` constructs only `Dictionary`, never `Model`
  or `Pipeline`. Legacy constructors remain for rollback/regression checks.
- The `lookup` bridge is local, cancellable and bounded by a 15s timeout. Missing
  data, an unsupported bridge or invalid results fall back to direct Gemini once,
  without an extra generation call. Successful/empty results are cached for the
  current job by source, private dictionary and reference version; overload retry
  reuses that cache. Navigation/cancellation ignores late packets.
- `dictionaryReady` is independent of model readiness. Existing downloaded
  dictionary data is reused. Explicit Download installs only the pinned 23 MB
  dictionary archive to `HbookQT/reference-v1`, atomically, after SHA256 and file
  checks. It leaves the old `HbookQT/data-v1` model/dictionary installation intact.
  Nothing is downloaded automatically. No third-party assets enter the IPA.
- No new libraries are introduced. MNN remains linked for historical code but
  reference mode never initializes or calls it. A later cleanup can remove it
  after the reference direction is validated; it is not required for lookup.

## Checks and limits

Run `node --test --test-isolation=none tests/*.test.cjs safari-extension/pronouns.test.cjs`
locally in restricted environments. The existing workflow also compiles/runs
`tests/qt-native-dictionary.cpp` against the pinned dataset and builds the
Swift/Objective-C++ app on macOS. New regressions cover original/private-glossary
payloads, bounded suggestions, cancellation, failure fallback, overload cache,
partial repair, dictionary-only readiness and separate-profile saves.

No actual Gemini quality/token/503 improvement has been established. Compare
reference on/off on the same real chapters, model, thinking level and prompts;
record final quality, actual usage, requests, completion time and iPhone memory.
Adding a reference table can increase input tokens. No reading/font/library,
completed translations, private glossary, API credentials or provider cooldown
behavior is migrated or reset.
