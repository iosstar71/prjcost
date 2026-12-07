# -*- coding: utf-8 -*-
"""[IOSTAR-PM Cost] conf/app.ini → static/js/config/app-config.js · 배포 파일 이름 · 문서 머리 버전

  python3 tools/app_config.py   (버전을 올린 뒤, 또는 로고 그림을 바꾼 뒤)
  파비콘: static/img/iostar_color_32.png (Dark) · iostar_mono_32.png (Light) 를 data URI 로 담음
"""
import base64
import configparser
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DEFAULTS = {"brand": "IOSTAR-PM", "display_name": "IOSTAR-PM Cost", "edition": "SERVERLESS", "edition_name": "Cost",
            "version": "0.0.0", "default_lang": "ko", "default_theme": "light"}


def load(root=None):
    cfg = dict(DEFAULTS)
    path = Path(root or ROOT) / "conf" / "app.ini"
    cp = configparser.ConfigParser(inline_comment_prefixes=(";", "#"))
    cp.read(path, encoding="utf-8-sig")
    for section in cp.sections():
        for k, v in cp.items(section):
            cfg[k] = v.strip()
    return cfg


def package_name(cfg=None):
    """배포 파일 · 폴더 이름: IOSTAR-PM-Cost_v1.3.6"""
    c = cfg or load()
    return f"{c['brand']}-{c['edition_name']}_v{c['version']}"


def _png(name):
    return "data:image/png;base64," + base64.b64encode((ROOT / "static" / "img" / name).read_bytes()).decode()


def build():
    c = load()
    pc = {"APP_NAME": c["display_name"], "VERSION": "v" + c["version"], "FAV_COLOR": _png("iostar_color_32.png"), "FAV_MONO": _png("iostar_mono_32.png")}
    app = {"brand": c["brand"], "displayName": c["display_name"], "productName": c["display_name"], "edition": c["edition"].upper(),
           "editionName": c["edition_name"], "version": c["version"], "defaultLang": c["default_lang"], "defaultTheme": c["default_theme"]}
    js = ("// [IOSTAR-PM Cost] 앱 이름 · 버전 · 파비콘 (conf/app.ini 에서 tools/app_config.py 가 만듦 — 직접 고치지 말 것)\n"
          "(function (root) {\n  \"use strict\";\n  const PC = root.PC || (root.PC = {});\n"
          f"  PC.CONFIG = Object.freeze({json.dumps(pc, ensure_ascii=False)});\n"
          "  PC.VERSION = PC.CONFIG.VERSION;\n"
          f"  root.APP_CONFIG = Object.freeze({json.dumps(app, ensure_ascii=False)});\n"
          "  if (typeof module !== \"undefined\" && module.exports) module.exports = PC.CONFIG;\n"
          "})(typeof window !== \"undefined\" ? window : globalThis);\n")
    out = ROOT / "static" / "js" / "config" / "app-config.js"
    out.write_text(js, encoding="utf-8")
    print(f"[OK] {out.relative_to(ROOT)} ({c['display_name']} v{c['version']})")
    stamp(c["version"])


# 문서 머리의 버전 표기만 바꿈 (릴리즈 노트 · 이력 문장은 그대로)
DOC_STAMPS = [
    ("README.md", [r"(^# IOSTAR-PM Cost — 프로젝트 원가 관리 \(v)\d+\.\d+\.\d+"]),
    ("manual/index.html", [r'(<div class="ver">사용자 매뉴얼 · v)\d+\.\d+\.\d+']),
]


def stamp(version):
    for rel, pats in DOC_STAMPS:
        p = ROOT / rel
        s = p.read_text(encoding="utf-8")
        n = s
        for pat in pats:
            n = re.sub(pat, lambda m: m.group(1) + version, n, flags=re.M)
        if n != s:
            p.write_text(n, encoding="utf-8")
            print(f"[OK] {rel}: v{version}")


if __name__ == "__main__":
    build()
