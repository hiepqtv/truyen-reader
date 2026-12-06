# Hbook AI Translate V1

Branch: experiment/hbook-ai-translate-v1. Keeps existing iPhone reader and bundle identifier.

- Native Gemini key pool, masked list, labels, project labels, Keychain migration from legacy key, authentication failover, and token counters. HTTP 429 respects cooldown (no automatic quota circumvention). Google project ID can be declared for each authorized credential; keys in the same declared project share cooldown.
- EPUB Chinese text detection, Chinese-to-Vietnamese translation with paragraph IDs, per-book dictionary TXT import (Chinese=Vietnamese), shared system/style prompt, per-book instructions and memory. Dictionary rules filtered using the full current chapter. Translated chapters saved separately; original ZIP unchanged.
- Live model discovery via connection test, includes Gemini 3.6 Flash option (availability depends on API project).
- This initial version does not yet automatically learn memory, pretranslate chapters, export Vietnamese EPUB, or validate every number/term. It requires internet for new translations; cached chapters can be read offline. Existing backup capacity remains finite. Install unsigned IPA with your existing ESign process and keep bundle identifier to retain data.
