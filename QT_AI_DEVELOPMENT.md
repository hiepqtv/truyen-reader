# Hbook QT AI → Gemini: development branch

The active direction now uses [QT dictionary references with direct Gemini translation](QT_REFERENCE_DEVELOPMENT.md).
The draft pipeline documented below is retained as historical context and for Build 302 rollback; it is no longer the normal reader path.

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

1. Add the large QT dictionary engine with separate VP/Name/HV/Pronouns/Rule sources, source-to-target mapping and explicit precedence. The per-book user dictionary stays the private story overlay. Never send the entire shared dictionary to Gemini. Resolve distribution rights before packaging external data.
2. Integrate an iOS local runtime/tokenizer with cancellation, sentence/token limits and protected-term checks. Validate placeholder retention with the chosen model; failure uses QT fallback rather than corrupting names. NER candidates are separate from confirmed user entries.
3. Store local drafts/checkpoints separately from validated Gemini edits. QT cache identity includes source/paragraph IDs, dictionary, local style and model/tokenizer version, independently of Gemini editing preferences. Do not cache an incomplete neural response as a completed chapter.
4. Use QT draft → Gemini Vietnamese editing without the original chapter or Chinese–Vietnamese glossary in Gemini requests. Retain direct translation when QT is explicitly disabled and keep provider cooldowns and paragraph repair/checkpoints.
5. A/B on real chapters with unchanged model/prompt/quality settings; measure final quality, actual tokens/calls, iPhone latency, memory, battery and behavior during 503/cancellation/navigation. Draft-only editing can retain QT meaning errors; measure actual tokens and quality rather than claiming fewer overloads.

Research records outside the application checkout are in `/workspace/hbook-qt-ai-lab/`: `THIET-KE.md`, `DICT-QT.md`, `CONG-CU-VBOOK-GITHUB.md`, model-only probes and synthetic outputs. Those probes are not the complete Vbook QT AI engine or an iPhone benchmark.

## Implemented experimental path

- `ios/qt/` contains an independently written reader for the binary QT dictionaries, numeric rule handling, an exported-table Unigram tokenizer, MNN encoder/decoder execution, six trained name slots, and a guarded QT fallback per sentence. It is not copied from VBookMT, B-Qtrans or the GPL VietPhrase implementation.
- Tokenizer recognizes the model's `[N1]`–`[N6]` IDs outside `src_pieces.txt`. If a sentence needs more slots or the output loses/duplicates a slot, it uses QT fallback rather than dropping names. This does not prove complete semantic correctness.
- A native service serializes local jobs, supports cancellation, keeps downloaded files outside reader storage, validates file lists/digests, and leaves existing installed data intact on a failed update.
- `qt/qt-bridge.js` routes progress and cancellation by request ID. `epub.js` retains original paragraph IDs and sends only Vietnamese drafts, translated context and editing preferences to Gemini in QT mode. Original Chinese and the private glossary stay local; QT always uses matching private terms regardless of the direct-Gemini glossary switch. Stored user prompts remain unchanged; their runtime editing copy resolves known Chinese term examples locally and replaces remaining Han examples. No raw glossary is appended to the editor request.
- A single separate `epubQTDraft` checkpoint per book caches the local result; source/private-dictionary/QT-style/data-version changes invalidate it. Changing only Gemini model, system/style prompt or custom editing instructions reuses the local draft; accepted Gemini work still has its separate full configuration signature. Gemini 503 recovery and paragraph repair reuse a matching draft. Drafts never set `epubEdits[].translated` or replace the reading text.
- Toggle QT AI in translation settings and Save, then download data once. The original direct-Gemini path remains available. Current scope creates drafts for Gemini; there is no automatic switch to reading an unfinished local draft.
- The full NER name-candidate analyzer is not included yet; only the user's glossary and optional common Name table are protected. User preferences for narration/dialogue are still enforced through their existing Gemini instructions; no global pronoun replacement is introduced.

Validation before IPA: reader/JS integration tests; C++ dictionary test against the pinned pack; native tokenizer vs SentencePiece on 1,008 cases including all six slots; C++ inference/pipeline tests for names, codes, numbers, slot overflow fallback, repeated input shapes and cancellation. These Linux tests do not establish iPhone speed, memory, battery or an improvement in Gemini token usage/503 rates.

## Vietnamese-only editing contract

- Normal, structured-repair, capacity-retry and sample requests all use the checked Vietnamese draft. The native Gemini body builder keeps editing probes on this path and rejects Han text before serialization; it cannot silently replace them with the legacy Chinese probe.
- QT responses/caches are checked for IDs, nonempty bounded text, unresolved Han and code integrity. Unresolved Han stops locally rather than falling back to uploading source. Only matching private terms cross the local bridge; an excessive matched glossary is rejected instead of silently truncated.
- The editor preserves code occurrence markers, including reordered codes, and numeric tokens are checked against the local draft before accepting a paragraph. Repairs edit only rejected IDs and reuse accepted paragraphs and QT drafts. These checks cannot establish semantic fidelity without the original.
- QT is a fixed local model, not an instruction-following LLM. Free-form narration, dialogue and style requests are applied by Gemini. No global pronoun replacement is introduced.
- Existing installed model/dictionary assets remain compatible and need no re-download. Existing completed chapter translations, prompts, font settings, reading progress and app identity remain intact.

Additional regression coverage: no original/Chinese glossary in editor payloads or surrounding context; native serialized-body/probe isolation; private glossary priority with over 2,000 unrelated entries; number/code protection; sample/cache isolation; direct-mode compatibility and independent QT cache identity. Run the native Swift request-body check on CI/macOS when Swift is unavailable locally.
