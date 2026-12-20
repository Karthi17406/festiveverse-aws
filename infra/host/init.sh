#!/bin/sh
# Run once in the unpacked release directory. Never put private/ under dist/.
set -eu
umask 077
mkdir private
key=$(openssl rand -hex 12)
secret=$(openssl rand -hex 32)
printf 'LIVEKIT_API_KEY=%s\nLIVEKIT_API_SECRET=%s\n' "$key" "$secret" > private/api.env
cat > private/livekit.yaml <<CONFIG
port: 7880
bind_addresses: ["127.0.0.1"]
rtc:
  tcp_port: 7881
  udp_port: 7882
  use_external_ip: true
room:
  auto_create: false
  max_participants: 16
keys:
  "$key": "$secret"
CONFIG
