#!/bin/sh
# git hands a pre-push hook the remote and its address as arguments, and the refs on stdin.
exec pnpm -s check:push-history "$@"
