#!/bin/sh
found=$(git ls-files '*.py' '*.sh' | xargs -r grep -nE '^[[:space:]]*#' | grep -vE ':1:#!')
if [ -n "$found" ]; then
  printf 'Comments are not allowed:\n%s\n' "$found" >&2
  exit 1
fi
