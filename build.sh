#!/bin/sh
cd "$(dirname "$0")/agent" || exit 1
mkdir -p ../dist
for t in windows-amd64 windows-arm64 linux-amd64 linux-arm64 darwin-amd64 darwin-arm64; do
  ext=; [ ${t%-*} = windows ] && ext=.exe
  GOOS=${t%-*} GOARCH=${t#*-} go build -o ../dist/vaultkeep-$t$ext . || exit 1
done
