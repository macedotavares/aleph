#!/bin/sh
# EA14a's GPU half: every test that draws, at each size, in a hidden
# window. About 25 minutes; nothing shows on screen. Results go to
# results.jsonl and pictures to shots/ beside this script.
cd "$(dirname "$0")"
E=../../node_modules/.bin/electron
run() { env -u ELECTRON_RUN_AS_NODE "$E" main.cjs "$@" 2>&1 | grep -E "^\[(gm|page)\]" | grep -v "Security Warning" | cut -c1-300; }
echo "== the GPU, as Electron sees it"
GPU=$(env -u ELECTRON_RUN_AS_NODE "$E" gpuinfo2.cjs 2>&1 | grep "renderer:")
echo "$GPU" | cut -c1-300
case "$GPU" in
  *Metal*|*Apple*) ;;
  *) echo "== WebGL has no GPU here: nothing measured"; exit 1 ;;
esac
for n in 100000 340000 1000000; do
  echo "== $n nodes"
  run --test=draw-webgl --size=$n
  run --test=draw-webgl --size=$n --layout=fa2-$n.bin
  run --test=draw-canvas --size=$n
  run --test=draw-cosmos --size=$n
  run --test=layout-cosmos --size=$n --maxMs=300000
  run --test=draw-cosmos --size=$n --layout=cosmos-$n.bin
  run --test=draw-webgl --size=$n --layout=cosmos-$n.bin
  run --test=draw-canvas --size=$n --layout=cosmos-$n.bin
  run --test=picture --size=$n --layout=cosmos-$n.bin --alpha=0.15
done
echo "== today's layout drawn as it lands, 100,000 nodes"
run --test=layout-d3 --size=100000 --draw=1 --sendEvery=1
echo "== done"
