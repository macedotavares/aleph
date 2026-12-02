#!/bin/bash
# Readies a cloud session's Linux container to test Aleph (docs/testing.md,
# In the cloud): installs the dependencies, builds, and packages a Linux build
# for the e2e specs into the folder named, the session's scratchpad. About a
# minute and a half.
#
#   bash packages/desktop/scripts/cloud-build.sh $SCRATCH
#
# Prints the E2E_APP to run the specs against.

set -euo pipefail
OUT="${1:?name the folder the build goes in: your scratchpad}"
cd "$(dirname "$0")/../../.."

# On Linux x64 onnxruntime-node's install fetches a CUDA add-on from NuGet,
# which the cloud's proxy cuts off. The container has no GPU, and the CPU
# build ships in the package.
ONNXRUNTIME_NODE_INSTALL=skip pnpm install --frozen-lockfile

cd packages/desktop
node_modules/.bin/electron-vite build

# No native rebuild: the proxy refuses Electron's headers, and
# better-sqlite3's N-API prebuild for linux-x64 loads in Electron as it is.
# Electron comes from node_modules rather than a download. The model and the
# Map's world aren't fetched here, so the build warns that their folders don't
# exist, and search by meaning and the built-in world are off.
node_modules/.bin/electron-builder --linux --dir $(node scripts/aleph-version.mjs --builder) \
  -c.npmRebuild=false \
  -c.electronDist=node_modules/electron/dist \
  -c.linux.executableName=aleph \
  -c.directories.output="$OUT/release"

ASAR="$OUT/release/linux-unpacked/resources/app.asar"
echo "app.asar: $(du -m "$ASAR" | cut -f1) MB (a whole build is 110 to 116)"
echo "E2E_APP=$OUT/release/linux-unpacked/aleph"

# The commit hook's secrets scan and the advisory audit need two Go binaries no
# npm package ships (docs/quality/gates.md). Without gitleaks the hook warns
# and passes, so a cloud commit would go unscanned (board note 1219). Both come
# from their GitHub releases at a pinned version and are checked against the
# release's own SHA-256, into /usr/local/bin when it is writable and into
# $OUT/tools/bin otherwise. A download the cloud's proxy refuses is a warning,
# never a failed build: the hook then says the scan was skipped, as before.
install_quality_tools() {
  local dest=/usr/local/bin
  [ -w "$dest" ] || { dest="$OUT/tools/bin"; mkdir -p "$dest"; }
  local tmp; tmp="$(mktemp -d)"
  local base_g=https://github.com/gitleaks/gitleaks/releases/download/v8.30.1
  local base_o=https://github.com/google/osv-scanner/releases/download/v2.7.1
  if curl -fsSL -o "$tmp/gitleaks.tgz" "$base_g/gitleaks_8.30.1_linux_x64.tar.gz" \
    && echo "551f6fc83ea457d62a0d98237cbad105af8d557003051f41f3e7ca7b3f2470eb  $tmp/gitleaks.tgz" | sha256sum -c --quiet - \
    && tar -xzf "$tmp/gitleaks.tgz" -C "$tmp" gitleaks; then
    install -m 0755 "$tmp/gitleaks" "$dest/gitleaks"
  else
    echo "WARNING: gitleaks was not installed (download or checksum failed): the commit hook will skip the secrets scan."
  fi
  if curl -fsSL -o "$tmp/osv-scanner" "$base_o/osv-scanner_linux_amd64" \
    && echo "fb7dab19a8bd9bbe5c3189f09d4b7ee1820c9553a23bac202648a56efd2f6ee8  $tmp/osv-scanner" | sha256sum -c --quiet -; then
    install -m 0755 "$tmp/osv-scanner" "$dest/osv-scanner"
  else
    echo "WARNING: osv-scanner was not installed (download or checksum failed): pnpm audit:osv will not run."
  fi
  rm -rf "$tmp"
  if [ "$dest" != /usr/local/bin ]; then
    echo "QUALITY_TOOLS=$OUT/tools   (export it before committing: the hook finds the binaries under \$QUALITY_TOOLS/bin)"
  fi
}
install_quality_tools

# The unit tests want the Node that Electron 44 runs, 24: the container's
# default is 22, which has no Float16Array (40 of the first run's 51 failures).
if [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
  echo "Node $(node -v) here: run the unit tests with Node 24 first on the PATH,"
  echo "  export PATH=/opt/node24/bin:\$PATH"
fi
