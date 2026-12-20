#!/bin/sh
# Local packaging only. Install locked dependencies with npm ci --prefix backend.
set -eu
cd "$(dirname "$0")/../backend"
test -f node_modules/@aws-sdk/client-dynamodb/package.json
mkdir -p ../.artifacts
bundle=$(mktemp -d)
zip -qr "$bundle/rooms.zip" index.mjs live.mjs capacity.mjs hunt.mjs huntSites.mjs rooms.mjs cloudWonder.mjs exchange.mjs wonder.mjs social.mjs profiles.mjs activities.mjs frost.mjs frostPhysics.mjs package.json node_modules -x '*/.env*' '*/.aws/*'
unzip -tq "$bundle/rooms.zip"
mv "$bundle/rooms.zip" ../.artifacts/rooms.zip
rmdir "$bundle"
shasum -a 256 ../.artifacts/rooms.zip
