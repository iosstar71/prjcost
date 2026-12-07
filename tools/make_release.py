# -*- coding: utf-8 -*-
"""배포 zip 만들기 — python3 tools/make_release.py <출력 폴더> [--tablet]

  zip 이름 · 안의 폴더: IOSTAR-PM-Cost_v<버전> (conf/app.ini)
  zip 안: index.html · static(css · js · fonts · img) · manual · data(master · templates, 빈 projects · backups)
          · README.md · RELEASE_NOTES.md · legal/THIRD_PARTY_NOTICES.txt — 시험 · 도구 · 설정 원본은 넣지 않음
  --tablet: 파일 하나로 여는 태블릿 시험판(IOSTAR-PM-Cost_v<버전>_Tablet.html)도 만듦
            (CSS · JS · 글꼴을 모두 안에 담음, 샘플 프로젝트로 시작, 매뉴얼 버튼 숨김 — SimpleL 과 같은 옵션 이름)
"""
import base64
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
import app_config  # noqa: E402


def release_files():
    files = [ROOT / "index.html", ROOT / "README.md", ROOT / "RELEASE_NOTES.md", ROOT / "legal" / "THIRD_PARTY_NOTICES.txt"]
    files += sorted(p for p in (ROOT / "static").rglob("*") if p.is_file())
    files += sorted(p for p in (ROOT / "manual").rglob("*") if p.is_file())
    files += [ROOT / "data" / "master" / "master_rates.xlsx", ROOT / "data" / "templates" / "project_upload_template.xlsx"]
    files += sorted((ROOT / "data" / "templates").glob("Offline사업검토서*.xlsx"))
    return [f for f in files if f.is_file() and "__pycache__" not in f.parts]


def make_zip(out_dir, top):
    zpath = out_dir / f"{top}.zip"
    files = release_files()
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for f in files:
            z.write(f, f"{top}/{f.relative_to(ROOT).as_posix()}")
        for empty in ("data/projects/", "data/backups/deleted/"):
            z.writestr(f"{top}/{empty}", "")
    print(f"[OK] {zpath} ({zpath.stat().st_size:,} bytes, {len(files)} files)")


# ---------- 태블릿용 파일 하나 ----------
TABLET_BOOT = """
(function () {
  "use strict";
  // 태블릿 시험판: 폴더 없이 샘플 프로젝트로 바로 시작 (저장은 [엑셀 내보내기]로)
  document.documentElement.dataset.tablet = "1";
  window.addEventListener("load", function () {
    setTimeout(function () {
      try {
        var A = window.PC && PC.App;
        if (!A || !PC.Model) return;
        A.setProject(PC.Model.sampleProject(A.S.master), null, null);
      } catch (e) { console.warn("[Tablet] sample", e); }
    }, 0);
  });
})();
"""


def _inline_css(css_path):
    css = css_path.read_text(encoding="utf-8")

    def inline(m):
        f = (css_path.parent / m.group(1)).resolve()
        mime = "font/woff2" if f.suffix == ".woff2" else "image/png"
        return f'url("data:{mime};base64,{base64.b64encode(f.read_bytes()).decode()}")'
    return re.sub(r'url\("([^"]+\.(?:woff2|png))"\)', inline, css)


def make_tablet(out_dir, top):
    html = (ROOT / "index.html").read_text(encoding="utf-8")
    html = re.sub(r'<link rel="stylesheet" href="([^"]+)" />',
                  lambda m: "<style>\n" + _inline_css(ROOT / m.group(1)) + "\n</style>", html)
    html = re.sub(r'<script src="([^"]+)"></script>',
                  lambda m: "<script>\n" + (ROOT / m.group(1)).read_text(encoding="utf-8").replace("</script", "<\\/script") + "\n</script>", html)
    html = html.replace("</body>", "<script>" + TABLET_BOOT + "</script>\n</body>")
    # 파일 하나라 인라인 스크립트를 허용 (배포 zip 의 index.html 은 엄격 CSP 그대로)
    html = html.replace("script-src 'self';", "script-src 'self' 'unsafe-inline';")
    # 매뉴얼은 따로 된 파일이라 이 판에서는 숨김
    html = re.sub(r'<a class="manual-link"[^>]*>.*?</a>', "", html, flags=re.S)
    left = re.findall(r'(?:src|href)="((?:static|js|assets)/[^"]+)"', html)
    if left:
        raise SystemExit(f"[FAIL] tablet html still links files: {left[:5]}")
    out = out_dir / f"{top}_Tablet.html"
    out.write_text(html, encoding="utf-8")
    print(f"[OK] {out} ({out.stat().st_size:,} bytes)")


def main():
    args = [a for a in sys.argv[1:] if not a.startswith("--")]
    out_dir = Path(args[0] if args else ROOT / "dist")
    out_dir.mkdir(parents=True, exist_ok=True)
    top = app_config.package_name()
    make_zip(out_dir, top)
    if "--tablet" in sys.argv or "--demo" in sys.argv:
        make_tablet(out_dir, top)


if __name__ == "__main__":
    main()
