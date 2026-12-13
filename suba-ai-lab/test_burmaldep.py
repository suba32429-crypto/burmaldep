#!/usr/bin/env python3
"""Read-only regression checks for the public Burmaldep main branch."""
from html.parser import HTMLParser
from pathlib import Path
import subprocess
import tempfile
import re
import sys
import os

ROOT = Path(os.environ.get('BURMALDEP_ROOT', Path(__file__).resolve().parents[1]))
errors = []

class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.scripts = []
        self.in_script = False
        self.current = []
        self.local_refs = []
    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == "script":
            self.in_script = True
            self.current = []
            src = attrs.get("src")
            if src:
                self.local_refs.append(src)
        for key in ("src", "href"):
            value = attrs.get(key, "")
            if value and not value.startswith(("http://", "https://", "data:", "blob:", "#", "javascript:", "mailto:")):
                self.local_refs.append(value.split("#", 1)[0].split("?", 1)[0])
    def handle_endtag(self, tag):
        if tag == "script" and self.in_script:
            self.scripts.append("\n".join(self.current))
            self.in_script = False
    def handle_data(self, data):
        if self.in_script:
            self.current.append(data)

def fail(message):
    errors.append(message)

for required in ("index.html", "api/[...route].js", "sw.js", "burmald-ai.js", "wrangler.jsonc"):
    if not (ROOT / required).is_file():
        fail(f"Missing required file: {required}")

page = ROOT / "index.html"
if page.exists():
    source = page.read_text(encoding="utf-8")
    parser = PageParser()
    parser.feed(source)
    parser.close()
    if "<html" not in source.lower() or "</html>" not in source.lower():
        fail("index.html is missing a basic html document boundary")
    for ref in sorted(set(parser.local_refs)):
        if not ref or ref.startswith(("/", "./", "../")):
            candidate = (ROOT / ref.lstrip("/")).resolve()
        else:
            candidate = (ROOT / ref).resolve()
        if not candidate.exists():
            fail(f"Broken local HTML asset reference: {ref}")
    for i, js in enumerate(parser.scripts, 1):
        if not js.strip():
            continue
        with tempfile.NamedTemporaryFile("w", suffix=".js", encoding="utf-8", delete=False) as f:
            f.write(js)
            temp_name = f.name
        result = subprocess.run(["node", "--check", temp_name], capture_output=True, text=True)
        Path(temp_name).unlink(missing_ok=True)
        if result.returncode:
            fail(f"Inline script #{i} syntax error: {result.stderr.strip()}")

for rel in ("api/[...route].js", "sw.js", "burmald-ai.js"):
    path = ROOT / rel
    if path.exists():
        result = subprocess.run(["node", "--check", str(path)], capture_output=True, text=True)
        if result.returncode:
            fail(f"{rel} syntax error: {result.stderr.strip()}")

if errors:
    print("BURMALDEP REGRESSION CHECKS: FAILED")
    for error in errors:
        print(" - " + error)
    sys.exit(1)

print("BURMALDEP REGRESSION CHECKS: PASSED")
print(f"Checked required files, {len(parser.local_refs) if page.exists() else 0} local references, "
      f"{len(parser.scripts) if page.exists() else 0} inline script blocks, and JavaScript syntax.")
