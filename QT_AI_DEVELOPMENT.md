# Hbook QT AI → Gemini: development branch

## Independent Hbook_AI app

This branch now packages **Hbook_AI**, installed alongside the original Hbook.
The app bundle ID is `com.hiepqtv.HbookAI`, the Safari extension ID is
`com.hiepqtv.HbookAI.Extension`, the App Group is `group.com.hiepqtv.hbookai`,
the Gemini Keychain service is `com.hiepqtv.hbookai.gemini-api`, and inbound links
use `hbook-ai://`. The app starts with its own library, preferences and credentials;
it does not migrate or share the original Hbook data automatically. Import books,
prompts and glossary files into this app separately when needed.

CI checks the packaged IPA's actual identifiers, scheme and native namespaces
before publishing `Hbook_AI-BuildN.ipa`. Keep this new bundle ID when signing.
The original `experiment/hbook-fanqie-public` worktree remains unchanged.

## Branch and return point

- Development: `experiment/hbook-qt-ai-gemini`, worktree `/workspace/hbook-qt-ai`.
- Existing reader/fixes: `experiment/hbook-fanqie-public`, worktree `/workspace/truyen-reader`.
- Branch point: `2618ce1b19f4f8fe8c9be5859da4b22f83700046`, Hbook Build 293, descended from the packaged Build 288 baseline `ab002a3`. Do not return to `main` for this work.
- Both worktrees are usable independently. Fix the reader in the original worktree and commit on its branch. Bring a selected fix into this development branch with `git cherry-pick <fix-commit>` after inspection; do not reset or force-push either branch.
- This branch now runs a separate QT/native validation workflow and the IPA workflow. The original branch keeps its own unchanged workflow/source state. QT model/dictionary assets are downloaded on the device, not redistributed in the IPA.

## Initial implementation

`qt/qt-terms.js` is an independent, side-effect-free foundation for confirmed names and story terms. It parses the same first-definition-wins TXT convention as the reader, reports bad/duplicate lines, indexes overlapping terms, prioritizes story definitions over common names, retains source offsets and creates/validates independent protected slots for every occurrence. It rejects lost/duplicated/modified slots; it does not replace pronouns globally.

The optional QT draft path is now connected to the reader and disabled by default. It adds a local MNN CPU runtime and a separate data installer. Reader formats, prompt/glossary handling, font controls and provider cooldown behavior are retained. Hbook_AI has an independent app identity and storage; it starts with its own library, preferences and credentials. Model weights and shared dictionaries are downloaded directly from the public Vbook source after the user selects Download; pinned SHA256 digests are checked before an atomic installation. The ZIPFoundation package and MNN runtime are pinned dependencies with their own licenses.

Validation: `node --test tests/hbook-qt-terms.test.cjs` and the existing reader suites. In restricted local environments use `node --test --test-isolation=none tests/*.test.cjs safari-extension/pronouns.test.cjs`.

## Following stages

1. Add the large QT dictionary engine with separate VP/Name/HV/Pronouns/Rule sources, source-to-target mapping and explicit precedence. The 844-entry user dictionary stays the story overlay. Never send the entire shared dictionary to Gemini. Resolve distribution rights before packaging external data.
2. Integrate an iOS local runtime/tokenizer with cancellation, sentence/token limits and protected-term checks. Validate placeholder retention with the chosen model; failure uses QT fallback rather than corrupting names. NER candidates are separate from confirmed user entries.
3. Store local drafts/checkpoints separately from validated Gemini edits. Cache identity includes source, book, model/tokenizer version, dictionaries and style. Do not cache an incomplete neural response as a completed chapter.
4. Add an opt-in QT draft → Gemini completion path using original source, paragraph IDs, relevant terms and the checked draft. Keep the direct Gemini path available and all provider cooldowns. Reuse Build 293's partial repair/checkpoint behavior.
5. A/B on real chapters with unchanged model/prompt/quality settings; measure final quality, actual tokens/calls, iPhone latency, memory, battery and behavior during 503/cancellation/navigation. A draft can increase input tokens and bias style; do not claim reduced load without measurements.

Research records outside the application checkout are in `/workspace/hbook-qt-ai-lab/`: `THIET-KE.md`, `DICT-QT.md`, `CONG-CU-VBOOK-GITHUB.md`, model-only probes and synthetic outputs. Those probes are not the complete Vbook QT AI engine or an iPhone benchmark.

## Implemented experimental path

- `ios/qt/` contains an independently written reader for the binary QT dictionaries, numeric rule handling, an exported-table Unigram tokenizer, MNN encoder/decoder execution, six trained name slots, and a guarded QT fallback per sentence. It is not copied from VBookMT, B-Qtrans or the GPL VietPhrase implementation.
- Tokenizer recognizes the model's `[N1]`–`[N6]` IDs outside `src_pieces.txt`. If a sentence needs more slots or the output loses/duplicates a slot, it uses QT fallback rather than dropping names. This does not prove complete semantic correctness.
- A native service serializes local jobs, supports cancellation, keeps downloaded files outside reader storage, validates file lists/digests, and leaves existing installed data intact on a failed update.
- `qt/qt-bridge.js` routes progress and cancellation by request ID. `epub.js` retains original paragraph IDs and sends original Chinese + draft + matching terms to Gemini. The existing prompts and glossary remain authoritative.
- A single separate `epubQTDraft` checkpoint per book caches the local result; source/settings/data-version changes invalidate it. Gemini 503 recovery and paragraph repair reuse a matching draft. Drafts never set `epubEdits[].translated` or replace the reading text.
- Toggle QT AI in translation settings and Save, then download data once. The original direct-Gemini path remains available. Current scope creates drafts for Gemini; there is no automatic switch to reading an unfinished local draft.
- The full NER name-candidate analyzer is not included yet; only the user's glossary and optional common Name table are protected. User preferences for narration/dialogue are still enforced through their existing Gemini instructions; no global pronoun replacement is introduced.

Validation before IPA: reader/JS integration tests; C++ dictionary test against the pinned pack; native tokenizer vs SentencePiece on 1,008 cases including all six slots; C++ inference/pipeline tests for names, codes, numbers, slot overflow fallback, repeated input shapes and cancellation. These Linux tests do not establish iPhone speed, memory, battery or an improvement in Gemini token usage/503 rates.
