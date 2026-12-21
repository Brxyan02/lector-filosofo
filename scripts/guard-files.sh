#!/bin/sh
blocked=$(git -c core.quotePath=false ls-files --cached | grep -iE '(^|/)(\.env($|\.)|\.npmrc$|id_(rsa|ed25519)|google-services\.json$|[^/]*service-account[^/]*\.json$)|\.(env|pem|key|p8|p12|pfx|keystore|jks|mobileprovision|dump|sqlite3?|db|pdf|epub|mp3|m4a|m4b|mp4|wav|ogg|flac|aac|opus|webm|pt|safetensors|ckpt|onnx|apk|aab)$' | grep -vE '(^|/)\.env\.example$')
if [ -n "$blocked" ]; then
  printf 'These files must not be committed:\n%s\n' "$blocked" >&2
  exit 1
fi
