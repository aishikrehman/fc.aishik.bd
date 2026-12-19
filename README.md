# DSS Helper — fc.aishik.bd

ফ্যামিলি কার্ড (fc.bhata.gov.bd) সহায়ক: খানা নিরীক্ষা, সব আবেদন চেক, প্রিন্ট, নোট।
One browser extension for **Chrome/Edge** and **Firefox (desktop and Android, 128+)**. All code ships inside the extension.

- **Try it**: Chrome → `chrome://extensions` → Developer mode → Load unpacked → this folder. Firefox → `about:debugging` → This Firefox → Load Temporary Add-on → `manifest.json`.
- **Build**: `sh scripts/build.sh` → `dist/dss-helper-<version>.zip` (and the same file as `.xpi`).
- **Release**: every push builds `dss-helper.zip` and `dss-helper.xpi` on the `extension` release (`.github/workflows/extension.yml`).
  For Firefox on Android the `.xpi` must be signed by Mozilla: add the repository secrets `AMO_JWT_ISSUER` and
  `AMO_JWT_SECRET` (addons.mozilla.org → Developer Hub → Manage API Keys) and the workflow signs it (unlisted channel).
- Bump `"version"` in `manifest.json` for each release (Firefox refuses to sign the same version twice).

How it runs: `launch.js` (content script) adds `web/loader.js` from the extension into the page; the loader asks
`launch.js` to add every other file, so the site's own security rules cannot block them. `web/shim.js` gives the
page-side code `chrome.storage` (IndexedDB) and messaging; `bg.js` opens tabs and handles the toolbar button.
- Icons: `khana/mdi.js` holds only the Material Design Icons the helper uses (a ~2 KB font, no CDN). After using a
  new `mdi-<name>` icon, run `scripts/mdi-subset.py` again (steps at the top of that file).
