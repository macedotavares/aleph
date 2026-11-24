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

# The unit tests want the Node that Electron 44 runs, 24: the container's
# default is 22, which has no Float16Array (40 of the first run's 51 failures).
if [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 24 ]; then
  echo "Node $(node -v) here: run the unit tests with Node 24 first on the PATH,"
  echo "  export PATH=/opt/node24/bin:\$PATH"
fi
