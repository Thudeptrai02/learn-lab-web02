"""
Learn Lab Student Exam Analytics Script
-------------------------------------
Pulls student exam_attempts from Supabase PostgreSQL REST API (via .env),
prints per-student progress & item-level error analysis, and exports two CSV
files ready for pandas / Jupyter / Excel:
  - attempts_summary.csv  (one row per submitted exam)
  - item_analysis.csv     (one row per question tag / question number)
"""

import csv
import json
import os
import urllib.request
from collections import defaultdict

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ENV_PATH = os.path.join(ROOT, ".env")


def load_env(path):
    env = {}
    if not os.path.exists(path):
        return env
    with open(path, encoding="utf-8") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            env[k.strip()] = v.strip().strip('"').strip("'")
    return env


def fetch_attempts(url, service_key):
    endpoint = (
        f"{url.rstrip('/')}/rest/v1/exam_attempts"
        "?select=id,user_id,guest_id,user_email,exam_type,exam_id,exam_title,mode,"
        "score_total,score_max,score_lc,score_rc,correct_count,total_questions,"
        "accuracy_pct,duration_sec,answers,submitted_at"
        "&order=submitted_at.desc&limit=5000"
    )
    req = urllib.request.Request(
        endpoint,
        headers={
            "apikey": service_key,
            "Authorization": f"Bearer {service_key}",
        },
    )
    with urllib.request.urlopen(req, timeout=15) as r:
        return json.loads(r.read().decode("utf-8"))


def main():
    env = load_env(ENV_PATH)
    url = env.get("PUBLIC_SUPABASE_URL", "")
    key = env.get("SUPABASE_SERVICE_ROLE_KEY", "")
    if not url or not key:
        raise SystemExit("Missing PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env")

    rows = fetch_attempts(url, key)
    print(f"Loaded {len(rows)} exam attempts from Supabase.\n")

    # Export attempts_summary.csv
    summary_fp = os.path.join(ROOT, "scripts", "attempts_summary.csv")
    with open(summary_fp, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow([
            "id", "submitted_at", "student", "exam_type", "exam_id", "mode",
            "score_total", "score_max", "score_lc", "score_rc",
            "correct_count", "total_questions", "accuracy_pct", "duration_sec",
        ])
        for r in rows:
            student = r.get("user_email") or r.get("user_id") or r.get("guest_id") or "guest"
            w.writerow([
                r.get("id"), r.get("submitted_at"), student, r.get("exam_type"),
                r.get("exam_id"), r.get("mode"), r.get("score_total"), r.get("score_max"),
                r.get("score_lc") or "", r.get("score_rc") or "",
                r.get("correct_count"), r.get("total_questions"),
                r.get("accuracy_pct"), r.get("duration_sec"),
            ])

    # Aggregate student stats & item difficulty
    by_student = defaultdict(list)
    by_item = defaultdict(lambda: {"total": 0, "wrong": 0, "tags": set()})

    for r in rows:
        student = r.get("user_email") or r.get("user_id") or r.get("guest_id") or "guest"
        by_student[student].append(r)
        for a in r.get("answers") or []:
            k = (r.get("exam_type"), r.get("exam_id"), a.get("q"))
            by_item[k]["total"] += 1
            if not a.get("ok"):
                by_item[k]["wrong"] += 1
            if a.get("tag"):
                by_item[k]["tags"].add(a.get("tag"))

    item_fp = os.path.join(ROOT, "scripts", "item_analysis.csv")
    with open(item_fp, "w", newline="", encoding="utf-8-sig") as f:
        w = csv.writer(f)
        w.writerow(["exam_type", "exam_id", "question_number", "tags", "attempts", "wrong_count", "error_rate_pct"])
        for (et, eid, qn), st in sorted(by_item.items(), key=lambda x: (-x[1]["wrong"] / max(x[1]["total"], 1), x[0])):
            err_rate = round((st["wrong"] / max(st["total"], 1)) * 100, 1)
            w.writerow([et, eid, qn, "|".join(sorted(st["tags"])), st["total"], st["wrong"], err_rate])

    print("Top Student Summaries:")
    for stu, srows in list(by_student.items())[:15]:
        avg_acc = sum(float(x.get("accuracy_pct") or 0) for x in srows) / max(len(srows), 1)
        best = max(float(x.get("score_total") or 0) for x in srows)
        print(f"  - {stu}: {len(srows)} attempts | best={best} | avg_acc={avg_acc:.1f}%")

    print(f"\nExported CSV files:\n  - {summary_fp}\n  - {item_fp}")


if __name__ == "__main__":
    main()
