"""Build the offline-capable GitHub Pages entry point with no dependencies."""
from pathlib import Path
import re

root = Path(__file__).resolve().parent
template = (root / "template.html").read_text(encoding="utf-8")


def include(match):
    key = match.group(1).lower()
    source = root / (key + (".css" if key == "styles" else ".js"))
    content = source.read_text(encoding="utf-8")
    if "</script" in content.lower() or "</style" in content.lower():
        raise ValueError(f"Unexpected closing tag in {source.name}")
    return "\n" + content


html = re.sub(r"/\*([A-Z]+)\*/", include, template)
(root / "index.html").write_text(html, encoding="utf-8")
