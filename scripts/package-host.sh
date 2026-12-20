#!/bin/sh
# Creates a local release archive only. Public identifiers are the only build inputs.
set -eu
cd "$(dirname "$0")/.."
name=festiveverse
if [ "${1:-}" = --check ]; then
  name=fixture
  FV_DOMAIN=game.invalid
  FV_POOL_ID=ap-southeast-2_Fixture
  FV_CLIENT_ID=fixture
fi
export FV_DOMAIN FV_POOL_ID FV_CLIENT_ID
node --input-type=module <<'JS'
import { cognitoVerifier } from "./backend/hostedAuth.mjs";
const { FV_DOMAIN, FV_POOL_ID, FV_CLIENT_ID }=process.env;
cognitoVerifier(FV_POOL_ID,FV_CLIENT_ID);
if(!/^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/.test(FV_DOMAIN || "")) throw Error("FV_DOMAIN must be a lowercase DNS hostname");
JS
mkdir -p .artifacts
dir=$(mktemp -d)
trap 'rm -rf "$dir"' EXIT
mkdir -p "$dir/app/backend"
cp infra/host/Caddyfile infra/host/init.sh infra/host/compose.yaml "$dir/"
cp infra/host/Dockerfile package.json package-lock.json "$dir/app/"
for file in backend/*.mjs backend/starterTracks.json; do
  case "$file" in *.test.mjs|backend/index.mjs|backend/cloudWonder.mjs|backend/media.mjs) continue ;; esac
  cp "$file" "$dir/app/backend/"
done
printf 'FV_DOMAIN=%s\nFV_ORIGIN=https://%s\nFV_POOL_ID=%s\nFV_CLIENT_ID=%s\n' "$FV_DOMAIN" "$FV_DOMAIN" "$FV_POOL_ID" "$FV_CLIENT_ID" > "$dir/public.env"
VITE_BACKEND=hosted VITE_MEDIA_PROVIDER=livekit VITE_COGNITO_USER_POOL_ID="$FV_POOL_ID" VITE_COGNITO_CLIENT_ID="$FV_CLIENT_ID" npm run build -- --outDir "$dir/dist"
COPYFILE_DISABLE=1 tar -czf ".artifacts/$name.tar.gz" -C "$dir" .
echo "Created .artifacts/$name.tar.gz"
