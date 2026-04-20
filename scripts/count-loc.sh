#!/usr/bin/env bash
#
# count-loc.sh — Count lines of code per file, excluding:
#   node_modules, .next, .git, .netlify, .yarn,
#   auto-generated files (package-lock.json, deno.lock, next-env.d.ts, *.tsbuildinfo),
#   markdown files (*.md), and binary/image assets.

set -euo pipefail

ROOT="${1:-.}"

printf "%-55s %8s\n" "FILE" "LOC"
printf "%-55s %8s\n" "$(printf '%0.s-' {1..55})" "$(printf '%0.s-' {1..8})"

total=0

find "$ROOT" -type f \
  ! -path '*/node_modules/*' \
  ! -path '*/.next/*' \
  ! -path '*/.git/*' \
  ! -path '*/.netlify/*' \
  ! -path '*/.yarn/*' \
  ! -path '*/out/*' \
  ! -path '*/build/*' \
  ! -path '*/coverage/*' \
  ! -name '*.md' \
  ! -name 'package-lock.json' \
  ! -name 'deno.lock' \
  ! -name 'next-env.d.ts' \
  ! -name '*.tsbuildinfo' \
  ! -name '.DS_Store' \
  ! -name '*.pem' \
  ! -name '*.png' \
  ! -name '*.jpg' \
  ! -name '*.jpeg' \
  ! -name '*.gif' \
  ! -name '*.svg' \
  ! -name '*.ico' \
  ! -name '*.webp' \
  ! -name '*.woff' \
  ! -name '*.woff2' \
  ! -name '*.ttf' \
  ! -name '*.eot' \
  -print0 |
sort -z |
while IFS= read -r -d '' file; do
  loc=$(wc -l < "$file" 2>/dev/null || echo 0)
  loc=$(echo "$loc" | tr -d ' ')
  rel="${file#$ROOT/}"
  printf "%-55s %8s\n" "$rel" "$loc"
  total=$((total + loc))
  echo "$total" > /tmp/_loc_total
done

total=$(cat /tmp/_loc_total 2>/dev/null || echo 0)
printf "%-55s %8s\n" "$(printf '%0.s-' {1..55})" "$(printf '%0.s-' {1..8})"
printf "%-55s %8s\n" "TOTAL" "$total"
rm -f /tmp/_loc_total
