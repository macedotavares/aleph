#!/bin/sh
cd "$(dirname "$0")"
B="./node_modules/.bin/esbuild"
O="--bundle --format=iife --platform=browser --log-level=warning"
$B src/page.ts $O --external:fs --external:path --external:electron --define:import.meta.url=location.href --outfile=out/page.js &&
$B ../../src/lib/graph-load.worker.ts $O --outfile=out/graph-load-worker.js &&
$B src/d3worker.ts $O --outfile=out/d3worker.js &&
$B src/fa2worker.ts $O --outfile=out/fa2worker.js
