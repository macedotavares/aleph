#!/bin/sh
# run.sh <test> <size> [--key=value ...]
cd "$(dirname "$0")"
E=../../node_modules/.bin/electron
T=$1; N=$2; shift 2
env -u ELECTRON_RUN_AS_NODE $E main.cjs --test=$T --size=$N "$@" 2>&1 | grep -E "^\[(gm|page)\]" | grep -v "Security Warning" | grep -v "\[gm\] gpu" | cut -c1-600
