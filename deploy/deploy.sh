#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/var/www/pixel-extraction"
ENV_FILE="${APP_DIR}/api.env"
SERVICE_FILE="/etc/systemd/system/pixel-extraction-api.service"
NGINX_CONF="/etc/nginx/sites-available/pixel-extraction"

echo "[1/5] Checking Node.js >= 22..."
NEED_NODE=1
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
  if [ "${NODE_MAJOR}" -ge 22 ]; then
    NEED_NODE=0
    echo "  -> Node.js $(node -v) already installed."
  fi
fi

if [ "${NEED_NODE}" -eq 1 ]; then
  apt-get update -y
  apt-get install -y curl ca-certificates gnupg
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash -
  apt-get install -y nodejs
  echo "  -> Installed Node.js $(node -v)"
fi

echo "[2/5] Installing Nginx..."
if ! command -v nginx >/dev/null 2>&1; then
  apt-get update -y
  apt-get install -y nginx
fi

echo "[3/5] Preparing ${APP_DIR}..."
mkdir -p "${APP_DIR}/server" "${APP_DIR}/dist" "${APP_DIR}/node_modules"
if [ -d "./dist" ]; then
  rm -rf "${APP_DIR}/dist"/*
  cp -a ./dist/. "${APP_DIR}/dist/"
fi
if [ -f "./package.json" ]; then
  cp -a ./package.json "${APP_DIR}/package.json"
fi
if [ -d "./server" ]; then
  for f in ./server/*.mjs; do
    [ -f "$f" ] && cp -a "$f" "${APP_DIR}/server/"
  done
fi
if [ -d "./node_modules/ws" ]; then
  rm -rf "${APP_DIR}/node_modules/ws"
  cp -a ./node_modules/ws "${APP_DIR}/node_modules/ws"
fi

# Preserve existing TOKEN_SECRET across redeploys so players stay logged in
if [ ! -f "${ENV_FILE}" ]; then
  SECRET="$(node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))")"
  cat > "${ENV_FILE}" <<EOF
API_PORT=3001
DB_PATH=${APP_DIR}/server/game.db
TOKEN_SECRET=${SECRET}
EOF
  chmod 600 "${ENV_FILE}"
  echo "  -> Created ${ENV_FILE} with random TOKEN_SECRET."
fi

echo "[4/5] Configuring systemd service (pixel-extraction-api)..."
cat > "${SERVICE_FILE}" <<EOF
[Unit]
Description=Pixel Extraction API Server
After=network.target

[Service]
Type=simple
WorkingDirectory=${APP_DIR}/server
EnvironmentFile=${ENV_FILE}
ExecStart=/usr/bin/node ${APP_DIR}/server/index.mjs
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
EOF

systemctl daemon-reload
systemctl enable pixel-extraction-api
systemctl restart pixel-extraction-api

echo "[5/5] Configuring Nginx reverse proxy on port 80..."
cat > "${NGINX_CONF}" <<'EOF'
server {
    listen 80 default_server;
    listen [::]:80 default_server;
    server_name _;

    root /var/www/pixel-extraction/dist;
    index index.html;
    client_max_body_size 10m;

    gzip on;
    gzip_types text/plain text/css application/javascript application/json image/svg+xml;
    gzip_min_length 1024;

    location /api/ {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location /ws {
        proxy_pass http://127.0.0.1:3001;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_read_timeout 3600s;
        proxy_send_timeout 3600s;
    }

    location /assets/ {
        expires 7d;
        add_header Cache-Control "public, max-age=604800";
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
EOF

rm -f /etc/nginx/sites-enabled/default
ln -sf "${NGINX_CONF}" /etc/nginx/sites-enabled/pixel-extraction
nginx -t
systemctl enable nginx
systemctl restart nginx

echo ""
echo "=== Deployment Complete ==="
systemctl is-active pixel-extraction-api nginx || true
echo "Open in browser: http://114.55.254.12"
echo "Default admin account: admin / admin123 (please change password in admin/account!)"
