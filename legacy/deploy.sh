#!/usr/bin/env bash
# Manual deploy script for vatyutov.com
set -euo pipefail

VPS="root@78.140.246.185"
REMOTE_DIR="/var/www/vatyutov"

echo "📦 Deploying static files to ${VPS}:${REMOTE_DIR}..."

ssh "${VPS}" "mkdir -p ${REMOTE_DIR}/writing"
scp index.html style.css script.js "${VPS}:${REMOTE_DIR}/"
scp -r writing/. "${VPS}:${REMOTE_DIR}/writing/"

echo "✅ Deploy complete. Site is live at https://vatyutov.com"
echo "ℹ️  HTML cache is no-cache, changes are visible immediately."
