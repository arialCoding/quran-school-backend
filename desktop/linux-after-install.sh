#!/bin/sh
# Optional: open the LAN port so other devices can reach the host.
# Failures are ignored: many school machines have no host firewall.

PORT=3000

if command -v ufw >/dev/null 2>&1; then
  ufw allow "$PORT/tcp" >/dev/null 2>&1 || true
fi

if command -v firewall-cmd >/dev/null 2>&1; then
  firewall-cmd --permanent --add-port="$PORT/tcp" >/dev/null 2>&1 || true
  firewall-cmd --reload >/dev/null 2>&1 || true
fi

exit 0
