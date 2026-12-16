#!/bin/bash
set -euo pipefail
# Root-only scheduled check. No requests to the inference route.
systemctl is-active --quiet ollama brightai-inference-production haproxy
openssl x509 -in /etc/brightai/tls-cert -noout -checkend 1209600
ss -H -lnt 'sport = :11434' | awk '$4 != "127.0.0.1:11434" {bad=1} END {exit (bad || NR!=1)}'
digest=$(jq -er '.digest' /etc/brightai/approval.json)
curl --max-time 4 -fsS http://127.0.0.1:11434/api/tags |
  jq -e --arg digest "$digest" 'any(.models[]; .name=="qwen3.5:4b" and .digest==$digest)' >/dev/null
jq -e '(.expires | fromdateiso8601) > now and (.approved | length) > 0' /etc/brightai/approval.json >/dev/null
df -P /opt/brightai | awk 'NR==2 {print "disk_used=" $5; if ($5+0>=85) exit 1}'
if command -v nvidia-smi >/dev/null; then
  nvidia-smi --query-gpu=utilization.gpu,memory.used,memory.total,temperature.gpu --format=csv,noheader,nounits
fi
