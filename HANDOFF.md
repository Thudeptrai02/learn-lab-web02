# Project Handoff — LearnLab (`www.learnlab.vn`)

> Tài liệu bàn giao ngữ cảnh chuẩn (cập nhật 2026-12-19) để bất kỳ cuộc hội thoại mới nào mở workspace `C:\Users\egree\Learn-lab-web` đều nắm trọn hệ thống và làm tiếp ngay lập tức.

## 1. Kiến trúc & Thư mục chính
- **Web App chính (Astro + Tailwind + Vercel + Supabase):** `C:\Users\egree\Learn-lab-web`
  - Dev server: `npm run dev` → `http://localhost:4321/`
    - Windows sandbox hay chặn Vite spawn tiến trình con (`spawn EPERM`) và esbuild ghi Temp hệ thống: chạy với quyền cho phép spawn, đặt `TMP/TMPDIR/TEMP` trỏ vào thư mục trong repo (vd `.tmp`), nếu không sẽ crash `Access is denied`.
  - Production: `https://www.learnlab.vn` (Vercel, auto-deploy từ branch `main` trên `github.com/Thudeptrai02/learn-lab-web02`)
  - Commit mới nhất đã đẩy: `858a22a` (*Hero trang chủ đổi sang demo tương tác, sửa stats dedupe, footer + exam cards*)
  - Dữ liệu đề TOEIC trên web: `src/data/toeic_exams/catalog.json` và `src/data/toeic_exams/FULL_TOEIC_*.json`
- **TOEIC Audio Studio & Exam Factory (FastAPI Python):** `C:\Users\egree\.gemini\antigravity-ide\scratch\BreezeTTS`
  - Server: `python -u breeze_app.py` → `http://127.0.0.1:8002/`
  - Master Prompts: `prompts/PROMPT_MASTER_TOEIC_LISTENING_100Q_JSON.md` & `prompts/PROMPT_MASTER_TOEIC_READING_100Q_JSON.md`
  - Configs: `tts_engine_config.json` (Fish Audio `s3pro`), `bfl_config.json` (Flux `flux-3.1-image` Fast), `r2_config.json` (Cloudflare R2 CDN `pub-57bc69610624430e8c25a24e2893098e.r2.dev`)
- **Kho đề tham chiếu ETS 2017–2026 (15.000 câu gốc):** `C:\Users\egree\Downloads\ETS_TOEIC_MASTER_COLLECTION_2017_2026`
- **Pipeline scripts & validator (mẫu chuẩn 2018):** `C:\Users\egree\.gemini\antigravity\brain\78fec144-0bf6-49f1-a592-cb5be1c74e10\scratch\ets_2018\` (`validate_and_assemble_2018.py`, `render_and_publish_2018.py`, `audit_2018_all.py`).

## 2. Trạng thái Kho Đề & Tính năng hiện có
1. **TOEIC Listening & Reading (40 đề đầy đủ trên R2 CDN):**
   - **Mô phỏng 2017:** Đủ 10 đề (`2017_01` → `2017_10`).
   - **Mô phỏng 2018:** Đủ 10 đề (`2018_01` → `2018_10`), lưu JSON gốc tại `C:\Users\egree\Downloads\ETS_2018_STYLE_TEST_01..10_200Q_FULL.json` và R2 `exams/mo_phong_2018/2018_01..10/`.
   - **Mô phỏng 2019:** Đủ 10 đề (`2019_01` → `2019_10`).
   - **Mô phỏng 2020:** Đủ 10 đề (`2020_01` → `2020_10`, validated 200Q + Pillow graphics, commit `b5aef3b`).
   - Các năm còn lại trong kho gốc chưa gen lên web: `2021` (5), `2022` (10), `2023` (10), `2024` (10), `2026` (10).
   - Lưu ý: thư mục data còn 2 file legacy trùng tên định danh (`FULL_TOEIC_2017_1.json`, `FULL_TOEIC_Đề 2.json` — cùng nội dung 2017_01/02 nhưng audio R2 khác prefix). Stats trang chủ đếm theo `exam_code` qua catalog nên vẫn ra đúng **40 đề**; số đếm "đề" hiển thị = 40.
2. **Cambridge A2 Key (KET) Writing & Speaking (`/cambridge-a2`):**
   - Tranh Writing Part 7 (`w-set1..3-p1..3.webp`): 1 cảnh đơn mỗi khung, nét đen trắng, không chữ.
   - Tranh Speaking Part 2 (`s-set1..3-sheet.webp`): 5 hoạt động gộp trong 1 khổ giấy đen trắng duy nhất, không chữ.
   - Chấm AI & Live 2-way Speaking dùng Gemini API; phần tranh màu Flux rất phù hợp mở rộng sang Starters / Movers / Flyers.
3. **THPT Quốc Gia:** Đã có trang luyện đề & admin (`/toeic-admin`).
4. **Trang chủ (từ 19/12):** Hero slideshow ảnh tốt nghiệp đã bỏ → hero demo tương tác (tab Thử TOEIC part 5 bấm được, Speaking 1-1, Lộ trình 3D) + stats band thật (8.000 câu / 40 đề / 11 THPTQG / 3 kỳ thi) + lưới thẻ kỳ thi luôn bật + footer. Config hero cũ (slides/highlights/effect/glow) đã gỡ khỏi UI `/toeic-admin`, API site-config và cả Supabase row; muốn chỉnh chữ hero vẫn sửa các ô eyebrow/headline/subtitle/CTA.

## 3. Quy chuẩn BẮT BUỘC khi gen đề & tạo ảnh TOEIC
- **Part 1 (6 ảnh Flux đen trắng, 4.5 credits/đề):**
  - Ảnh tràn viền tuyệt đối (`full-bleed edge-to-edge ... NO border, NO frame, NO white margin, NO film border, NO AI gloss, NO bokeh, NO text`), nét sâu `f/9`.
  - **Đa dạng nhân vật qua cả 6 ảnh:** Khác biệt rõ độ tuổi (25–65 tuổi), sắc tộc, kiểu tóc, kính mắt, vóc dáng và trang phục nghề nghiệp — không lặp mặt AI giống nhau giữa Q1–Q6.
- **Part 3 & 4 Graphics (6 cụm cuối Q62–70 & Q92–100):**
  - Chọn **6 loại hình khác nhau** từ `graphic_spec` (`table`, `schedule`, `directory`, `receipt`, `voucher`, `pie_chart`, `bar_chart`, `line_graph`) để Python Pillow vẽ `$0`, đúng **2 trường × 4 mục**.
  - **TUYỆT ĐỐI KHÔNG** cài bẫy `*` / `footnote` / chữ nhỏ ngoại lệ trong Part 3 & 4 Listening (bẫy `*` & `P.S.` chỉ dùng trong Part 7 Reading).
- **Audio & Độ dài:**
  - 5 mã giọng: `proctor`, `c_w_am`, `c_w_br`, `c_m_au`, `c_m_cn`. Part 2 chỉ 3 đáp án A–C (`askerId != respId`).
  - Quote Questions trong P3/P4 phải khớp từng ký tự (`verbatim`) với `dialogue`/`talkText`.
  - Tổng từ đọc P1–4 ~3.800–4.200 từ để ghép chuẩn **45:00 (2.700s)**, mỗi đề render xong đều phải đẩy R2 (`76` files) và sync `catalog.json`.
- **Số dư ví ghi nhận ngày 13/12/2026:** Fish Audio `s3-pro` còn **`$2.664`** (~`$0.40/đề`), Flux BFL còn **`715.4 credits`**.
