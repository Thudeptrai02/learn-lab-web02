# LearnLab Workspace Instructions

Read `HANDOFF.md` at the repo root for the full project map.
Key external studio path (outside this repo):
- **TOEIC Audio Studio (`8002`), Fish S3 Pro (`tts_engine_config.json`), Flux BFL (`bfl_config.json`), R2 (`r2_config.json`), Master Prompts (`prompts/`)**: `C:\Users\egree\.gemini\antigravity-ide\scratch\BreezeTTS`
- **ETS 2017–2026 Reference Dataset**: `C:\Users\egree\Downloads\ETS_TOEIC_MASTER_COLLECTION_2017_2026`

## Mandatory Pre-Flight Rules for TOEIC Exam Generation (NEVER SKIP)

Before generating, converting, or rendering **any** TOEIC exam (especially before calling Fish Audio or BFL Flux, which cost real money):

1. **Read ALL Master Prompts & Validators First**:
   - Read `HANDOFF.md`
   - Read `C:\Users\egree\.gemini\antigravity-ide\scratch\BreezeTTS\prompts\PROMPT_MASTER_TOEIC_LISTENING_100Q_JSON.md`
   - Read `C:\Users\egree\.gemini\antigravity-ide\scratch\BreezeTTS\prompts\PROMPT_MASTER_TOEIC_READING_100Q_JSON.md`
   - Inspect an existing validated exam (`src/data/toeic_exams/FULL_TOEIC_2019_01.json` or `FULL_TOEIC_2018_01.json`) and the validator (`validate_and_assemble_2019.py` / `validate_and_assemble_2018.py`).
2. **NEVER Blindly Convert Reference Dataset Files**:
   - Files in `ETS_TOEIC_MASTER_COLLECTION_2017_2026\ETS_20XX\00_FULL_200Q_EXAM\*.json` may contain **template/placeholder text** (e.g., `"Alternative option for B..."`, generic short transcripts, missing `graphic_spec` and 3-tier fields). Use them for style/topic reference only, and author full 200Q content per the Master Prompts.
3. **NEVER Let Flux Draw Part 3/4 Tables/Charts Without `graphic_spec`**:
   - Part 3 (Q62–70) and Part 4 (Q92–100) graphics MUST include `graphic_spec` (2 fields × 4 items, NO `*` footnote traps) so Python Pillow renders crisp `$0` graphics. Omitting `graphic_spec` causes `breeze_app.py` to fall back to Flux, which wastes credits and hallucinates fake question text inside the image.
4. **Validate 0 Errors BEFORE Spending API Credits & Test 01 First**:
   - Run `validate_and_assemble` and confirm **0 errors** (including placeholder ban checks, `~3,800–4,250` spoken words, verbatim quotes, 3-tier `vocabulary_vault`, balanced A/B/C/D answers).
   - Render, upload, and visually inspect **Test 01 first** (open Part 1 & Part 3/4 `.webp` images and verify on web) before batch-running Tests 02–10.
