"""Extract the Hershey Simplex Roman set ("futural") into web/src/type/hershey-simplex.json.

Source: npm package `hersheytext` 2.0.0 (MIT, James T), a JSON port of the public-domain Hershey
vector fonts (A. V. Hershey, U.S. National Bureau of Standards). Download it into its OWN folder
and pass hersheytext.min.json as the argument (read as data only, nothing from it is executed):

  npm pack hersheytext@2.0.0 && tar -xzf hersheytext-2.0.0.tgz        # in an empty folder
  python -I web/scripts/vendor_hershey.py <folder>/package/hersheytext.min.json
"""
import json
import os
import sys

src = sys.argv[1]
chars = json.load(open(src, encoding="utf-8"))["futural"]["chars"]
glyphs = {chr(33 + i): dict(d=g["d"], o=int(g["o"])) for i, g in enumerate(chars) if 33 + i <= 126}
out = dict(
    name="Hershey Simplex Roman (futural)",
    source="Hershey vector fonts (public domain, A. V. Hershey), JSON port: npm hersheytext 2.0.0 (MIT)",
    capTop=1, baseline=22, space=10,       # glyph units; y points down
    glyphs=glyphs)
dest = os.path.join(os.path.dirname(__file__), "..", "src", "type", "hershey-simplex.json")
os.makedirs(os.path.dirname(dest), exist_ok=True)
with open(dest, "w", encoding="utf-8", newline="\n") as f:
    json.dump(out, f, separators=(",", ":"))
print(f"wrote {len(glyphs)} glyphs to {os.path.normpath(dest)}")
