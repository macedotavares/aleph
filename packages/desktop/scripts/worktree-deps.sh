#!/bin/bash
# Gives a git worktree of this repo its dependencies with no install
# (docs/testing.md, Working in a worktree). Each package's node_modules
# becomes a folder of links into the main checkout's, with @aleph/* linked to
# the worktree's own packages, so a typecheck, a test and a build read the
# worktree's code. A plain link to the main checkout's node_modules would
# read the main checkout's @aleph packages through their relative links.
#
#   bash packages/desktop/scripts/worktree-deps.sh     from anywhere in the worktree

set -e
W=$(git rev-parse --show-toplevel)
M=$(git worktree list --porcelain | awk '/^worktree /{ print $2; exit }')
if [ "$W" = "$M" ]; then
  echo "This is the main checkout: it has its own node_modules."
  exit 0
fi

for d in . packages/*; do
  src="$M/$d/node_modules"
  [ -d "$src" ] || continue
  dst="$W/$d/node_modules"
  rm -rf "$dst"
  mkdir -p "$dst"
  for e in "$src"/* "$src"/.bin "$src"/.pnpm "$src"/.modules.yaml; do
    [ -e "$e" ] || continue
    name=$(basename "$e")
    if [ "$name" = "@aleph" ]; then
      mkdir -p "$dst/@aleph"
      for p in "$e"/*; do
        pkg=$(basename "$p")
        ln -s "$W/packages/$pkg" "$dst/@aleph/$pkg"
      done
    else
      ln -s "$e" "$dst/$name"
    fi
  done
done
# What a build makes that git ignores (the Map's world, `pnpm package`'s
# map-world step, and the embedding model): linked, so a scratch build from
# the worktree ships them too.
git -C "$M" ls-files --others --ignored --exclude-standard packages/desktop/build | while read -r f; do
  [ -e "$W/$f" ] && continue
  mkdir -p "$(dirname "$W/$f")"
  # A hard link: an ordinary file to the build and to codesign, which
  # rejects a symbolic link inside the app; a copy across volumes.
  ln "$M/$f" "$W/$f" 2>/dev/null || cp "$M/$f" "$W/$f"
done
echo "Linked the main checkout's dependencies into $W, @aleph/* to its own packages, and the build's made files."
