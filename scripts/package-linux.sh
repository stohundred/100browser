#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."
base="$PWD"
dest="${1:-$base/dist/100-browser}"
if [[ -e "$dest" ]]; then echo "Output exists: $dest" >&2;exit 1;fi
mkdir -p "$dest"
runtime="$base/node_modules/electron/dist"
test -x "$runtime/electron" || node node_modules/electron/install.js
cp -a "$runtime"/. "$dest/"
app="$dest/resources/app"
mkdir -p "$app"
# Runtime and JS dependencies are self-contained; install/build time uses npm,
# application startup does not. Never copy a browser profile.
cp package.json package-lock.json *.js *.html *.css "$app/"
cp -a assets filters "$app/"
rm -f "$app/adblock-list.js"
# Copy only runtime dependencies from tree; no network needed for installed app.
mkdir -p "$app/node_modules"
for pkg in @ghostery/adblocker @ghostery/adblocker-content @ghostery/adblocker-extended-selectors @ghostery/adblocker-serialization @ghostery/adblocker-matching @remusao/guess-url-type @remusao/small @remusao/uint8-array tldts-experimental tldts-core; do
  if [[ -e "$base/node_modules/$pkg" ]]; then mkdir -p "$(dirname "$app/node_modules/$pkg")";cp -a "$base/node_modules/$pkg" "$app/node_modules/$pkg";fi
done
# npm lists exactly installed production dependency packages, including nested deps.
# Use this instead of assuming a fixed package graph.
node - "$base" "$app" <<'JS'
const fs=require('fs'),path=require('path');const[b,a]=process.argv.slice(2);
const lock=require(path.join(b,'package-lock.json'));
for(const [name,info] of Object.entries(lock.packages)) {
 if(!name||info.dev||!name.startsWith('node_modules/'))continue;
 const src=path.join(b,name),dest=path.join(a,name);
 if(fs.existsSync(src)){fs.mkdirSync(path.dirname(dest),{recursive:true});fs.cpSync(src,dest,{recursive:true});}
}
JS
cat > "$dest/100-browser" <<'LAUNCH'
#!/usr/bin/env bash
set -e
base="$(cd -- "$(dirname -- "$(readlink -f -- "$0")")" && pwd)"
exec "$base/electron" --class=100browser "$@"
LAUNCH
chmod +x "$dest/100-browser"
cp packaging/100browser.desktop "$dest/"
cp assets/100browser.svg "$dest/100browser.svg"
printf 'Standalone app: %s\n' "$dest/100-browser"
