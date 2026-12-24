#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
EXT_DIR="$ROOT_DIR/extension"
DIST_DIR="$ROOT_DIR/dist"
OUT_ZIP="$DIST_DIR/wikifolio.zip"

mkdir -p "$DIST_DIR"
rm -f "$OUT_ZIP"

# Validate manifest.json structure and privacy guarantees
python3 - "$EXT_DIR/manifest.json" <<'PY'
import json, sys

path = sys.argv[1]
with open(path, 'r', encoding='utf-8') as f:
    m = json.load(f)

assert m.get('manifest_version') == 2, 'Expected Manifest V2'
gecko = m.get('browser_specific_settings', {}).get('gecko', {})
assert gecko.get('data_collection_permissions') == {'required': ['none']}, 'Missing data_collection_permissions required: ["none"]'
perms = set(m.get('permissions', []))
assert perms == {'storage', 'https://*.wikipedia.org/*'}, f'Unexpected permissions: {perms}'
cs = m.get('content_scripts', [])
assert len(cs) == 1 and cs[0].get('matches') == ['https://*.wikipedia.org/*'], 'Unexpected content_scripts matches'
assert cs[0].get('run_at') == 'document_start', 'Expected run_at: document_start'
print('Manifest validation passed:', m['name'], m['version'])
PY

(
  cd "$EXT_DIR"
  zip -r -q "$OUT_ZIP" . -x '*.DS_Store' '*.map'
)

echo "Built $OUT_ZIP ($(du -h "$OUT_ZIP" | cut -f1))"
unzip -l "$OUT_ZIP"
