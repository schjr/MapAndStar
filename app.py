from __future__ import annotations

import re
from pathlib import Path
from typing import List, Set

import pandas as pd
from flask import Flask, jsonify, render_template, request, send_from_directory

BASE_DIR = Path(__file__).resolve().parent
REQUIREMENTS_XLSX = BASE_DIR / "requirements.xlsx"
STUDENT_INFO_XLSX = BASE_DIR / "student_info.xlsx"
ASSETS_DIR = BASE_DIR / "assets"

app = Flask(__name__, template_folder="templates", static_folder="static")


def _norm(value) -> str:
    return str(value).strip()


def _norm_id(value) -> str:
    text = _norm(value)
    m = re.fullmatch(r"(\d+)\.0+", text)
    if m:
        return m.group(1)
    return text


def _norm_col(name: str) -> str:
    return _norm(name).lower().replace("_", "").replace(" ", "")


def _find_column(df: pd.DataFrame, *candidates: str) -> str:
    columns = {_norm_col(col): col for col in df.columns}
    for candidate in candidates:
        col = columns.get(_norm_col(candidate))
        if col is not None:
            return col
    raise KeyError(
        f"Missing required column. Expected one of {list(candidates)}. "
        f"Available columns: {list(df.columns)}"
    )


def _find_optional_column(df: pd.DataFrame, *candidates: str) -> str | None:
    columns = {_norm_col(col): col for col in df.columns}
    for candidate in candidates:
        col = columns.get(_norm_col(candidate))
        if col is not None:
            return col
    return None


def _parse_prereq(raw) -> List[str]:
    if pd.isna(raw):
        return []
    return [_norm_id(item) for item in _norm(raw).split() if item]


def _to_bool(value) -> bool:
    if isinstance(value, bool):
        return value
    if pd.isna(value):
        return False
    if isinstance(value, (int, float)):
        return value != 0
    text = _norm(value).lower()
    return text in {"1", "true", "yes", "y", "t"}


def _load_modules() -> List[dict]:
    df = pd.read_excel(REQUIREMENTS_XLSX, sheet_name=0)
    module_id_col = _find_column(df, "Module_ID", "Module ID")
    module_name_col = _find_column(df, "Module_Name", "Module Name")
    prereq_col = _find_optional_column(df, "Prerequisite", "Requirements")
    modules = []
    for _, row in df.iterrows():
        module_id = _norm_id(row[module_id_col])
        modules.append(
            {
                "id": module_id,
                "name": _norm(row[module_name_col]),
                "prerequisites": _parse_prereq(row[prereq_col]) if prereq_col else [],
            }
        )
    return modules


def _load_awards() -> List[dict]:
    df = pd.read_excel(REQUIREMENTS_XLSX, sheet_name=1)
    award_id_col = _find_column(df, "Award_ID", "Award ID")
    award_name_col = _find_column(df, "Award_Name", "Award Name")
    prereq_col = _find_optional_column(df, "Prerequisite", "Requirements")
    awards = []
    for _, row in df.iterrows():
        awards.append(
            {
                "id": _norm_id(row[award_id_col]),
                "name": _norm(row[award_name_col]),
                "prerequisites": _parse_prereq(row[prereq_col]) if prereq_col else [],
            }
        )
    return awards


def _load_student_info() -> pd.DataFrame:
    return pd.read_excel(STUDENT_INFO_XLSX)


def _get_student(df: pd.DataFrame) -> dict:
    if df.empty:
        raise ValueError("student_info.xlsx has no student data.")
    first = df.iloc[0]
    return {"id": _norm(first["student_id"]), "name": _norm(first["student_name"])}


def _completed_set(df: pd.DataFrame, student_id: str, student_name: str) -> Set[str]:
    subset = df[
        (df["student_id"].astype(str).str.strip() == student_id)
        & (df["student_name"].astype(str).str.strip() == student_name)
    ].copy()
    if subset.empty:
        return set()
    subset["module_id"] = subset["module_id"].apply(_norm_id)
    subset["is_complete"] = subset["is_complete"].apply(_to_bool)
    return set(subset.loc[subset["is_complete"], "module_id"].tolist())


def _earned_awards(awards: List[dict], completed: Set[str]) -> List[dict]:
    return [
        award
        for award in awards
        if set(award["prerequisites"]).issubset(completed)
    ]


def _build_state() -> dict:
    modules = _load_modules()
    awards = _load_awards()
    student_df = _load_student_info()
    student = _get_student(student_df)
    completed = _completed_set(student_df, student["id"], student["name"])

    modules_view = []
    for module in modules:
        prereq = set(module["prerequisites"])
        done = module["id"] in completed
        modules_view.append(
            {
                **module,
                "completed": done,
                "unlocked": done or prereq.issubset(completed),
            }
        )

    earned_awards = _earned_awards(awards, completed)
    earned_ids = {award["id"] for award in earned_awards}
    awards_view = [{**award, "earned": award["id"] in earned_ids} for award in awards]

    return {
        "student": student,
        "modules": modules_view,
        "awards": awards_view,
        "completed_count": len(completed),
    }


def _first_asset_image() -> str | None:
    if not ASSETS_DIR.exists():
        return None
    for suffix in (".png", ".jpg", ".jpeg", ".webp"):
        for file in ASSETS_DIR.glob(f"*{suffix}"):
            return file.name
    return None


@app.get("/")
def index():
    return render_template("index.html", bg_asset=_first_asset_image())


@app.get("/assets/<path:filename>")
def assets(filename: str):
    return send_from_directory(ASSETS_DIR, filename)


@app.get("/api/state")
def api_state():
    return jsonify(_build_state())


@app.post("/api/study")
def api_study():
    payload = request.get_json(silent=True) or {}
    module_id = _norm_id(payload.get("module_id", ""))
    if not module_id:
        return jsonify({"error": "module_id is required"}), 400

    modules = _load_modules()
    module_map = {module["id"]: module for module in modules}
    target = module_map.get(module_id)
    if target is None:
        return jsonify({"error": f"Unknown module_id: {module_id}"}), 404

    awards = _load_awards()
    student_df = _load_student_info()
    student = _get_student(student_df)
    sid, sname = student["id"], student["name"]

    before_completed = _completed_set(student_df, sid, sname)
    if module_id in before_completed:
        return jsonify({"state": _build_state(), "newly_earned_awards": []})

    prereq = set(target["prerequisites"])
    missing = sorted(prereq - before_completed)
    if missing:
        return (
            jsonify({"error": "Prerequisites not completed", "missing_prerequisites": missing}),
            400,
        )

    student_rows = (
        (student_df["student_id"].astype(str).str.strip() == sid)
        & (student_df["student_name"].astype(str).str.strip() == sname)
    )
    module_rows = student_df["module_id"].apply(_norm_id) == module_id
    row_mask = student_rows & module_rows

    if row_mask.any():
        student_df.loc[row_mask, "is_complete"] = True
    else:
        student_df = pd.concat(
            [
                student_df,
                pd.DataFrame(
                    [
                        {
                            "student_id": sid,
                            "student_name": sname,
                            "module_id": module_id,
                            "is_complete": True,
                        }
                    ]
                ),
            ],
            ignore_index=True,
        )

    student_df.to_excel(STUDENT_INFO_XLSX, index=False)

    after_completed = set(before_completed)
    after_completed.add(module_id)
    before_award_ids = {award["id"] for award in _earned_awards(awards, before_completed)}
    after_awards = _earned_awards(awards, after_completed)
    newly_earned = [award for award in after_awards if award["id"] not in before_award_ids]

    return jsonify({"state": _build_state(), "newly_earned_awards": newly_earned})


@app.get("/api/result")
def api_result():
    state = _build_state()
    completed_modules = [m for m in state["modules"] if m["completed"]]
    earned_awards = [a for a in state["awards"] if a["earned"]]
    return jsonify(
        {
            "student": state["student"],
            "completed_modules": completed_modules,
            "earned_awards": earned_awards,
        }
    )


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5000, debug=True)
