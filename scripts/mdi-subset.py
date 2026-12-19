#!/usr/bin/env python3
"""Makes khana/mdi.js: the Material Design Icons the helper uses, as a small font inside the extension.

The font and the CSS for exactly those icons go into one JS string (window.__DH_MDI_CSS), so the খানা নিরীক্ষা page
and every page made as text (print, compare, the downloaded report) carry their icons with them — no CDN.

Run again after using a new icon (any "mdi-<name>" in the code, or a new entry in ICONS in khana/icons.js):
  npm pack @mdi/font@7.4.47 && tar -xzf mdi-font-7.4.47.tgz
  pip install fonttools brotli
  python3 scripts/mdi-subset.py package          # the folder unpacked from the npm package
"""
import base64, io, os, re, sys
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
PKG = sys.argv[1] if len(sys.argv) > 1 else 'package'
SKIP = {'lib', 'dist', '.git', 'sync', 'scripts'}

names = set()
for d, dirs, files in os.walk(ROOT):
    dirs[:] = [x for x in dirs if x not in SKIP]
    for f in files:
        if not f.endswith(('.js', '.html', '.css')) or f == 'mdi.js':
            continue
        t = open(os.path.join(d, f), encoding='utf-8').read()
        names.update(re.findall(r'\bmdi-([a-z0-9]+(?:-[a-z0-9]+)*)', t))
        if f == 'icons.js':                                   # ICONS = {'🧾': 'clipboard-check-outline', …}
            m = re.search(r'const ICONS = \{(.*?)\};', t, re.S)
            names.update(re.findall(r":\s*'([a-z0-9-]+)'", m.group(1)))
names.discard('set')

css = open(os.path.join(PKG, 'css', 'materialdesignicons.css'), encoding='utf-8').read()
code = dict(re.findall(r'\.mdi-([a-z0-9-]+)::before \{\s*content: "\\([0-9A-Fa-f]+)";', css))
missing = sorted(n for n in names if n not in code)
if missing:
    sys.exit('unknown icon(s): ' + ', '.join(missing))
names = sorted(names)

font = TTFont(os.path.join(PKG, 'fonts', 'materialdesignicons-webfont.ttf'))
opt = subset.Options()
opt.flavor = 'woff2'
opt.layout_features = []
opt.name_IDs = []
opt.notdef_outline = False
sub = subset.Subsetter(opt)
sub.populate(unicodes=[int(code[n], 16) for n in names])
sub.subset(font)
buf = io.BytesIO()
font.flavor = 'woff2'
font.save(buf)
b64 = base64.b64encode(buf.getvalue()).decode()

rules = ''.join('.mdi-%s::before{content:"\\\\%s"}' % (n, code[n]) for n in names)
out = ("// Made by scripts/mdi-subset.py from @mdi/font 7.4.47 (Apache-2.0 / OFL): only the icons the helper uses.\n"
       "// Do not edit by hand. The font is named \"DH Material Design Icons\" so it never clashes with the site's own.\n"
       "window.__DH_MDI_CSS = '@font-face{font-family:\"DH Material Design Icons\";font-display:block;"
       "src:url(data:font/woff2;base64,%s) format(\"woff2\");font-weight:normal;font-style:normal}"
       ".mdi:before,.mdi-set{display:inline-block;font:normal normal normal 24px/1 \"DH Material Design Icons\";"
       "font-size:inherit;text-rendering:auto;line-height:inherit;-webkit-font-smoothing:antialiased;"
       "-moz-osx-font-smoothing:grayscale}%s';\n") % (b64, rules)
open(os.path.join(ROOT, 'khana', 'mdi.js'), 'w', encoding='utf-8').write(out)
print('%d icons, %d bytes of font -> khana/mdi.js' % (len(names), len(buf.getvalue())))
