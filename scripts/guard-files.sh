#!/bin/sh
blocked=$(git ls-files --cached | grep -iE '(^|/)\.env($|\.)|\.(pem|key|p12|pfx|keystore|jks|dump|sqlite|pdf|epub|mp3|m4a|mp4|wav|ogg|apk|aab)$' | grep -vE '(^|/)\.env\.example$')
if [ -n "$blocked" ]; then
  printf 'These files must not be committed:\n%s\n' "$blocked" >&2
  exit 1
fi
