#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# HatLock PRO — One-Command Full VPS Bootstrap, SSL, Database & Deploy Script
# Usage on Ubuntu 22.04 / 24.04 VPS (as root or sudo):
#   curl -fsSL https://raw.githubusercontent.com/luxeenet/hatlock/main/deploy-vps.sh | sudo bash
#
# Optional overrides:
#   DOMAIN=ido.luxeenet.com SSL_EMAIL=admin@luxeenet.com BRANCH=main sudo -E bash deploy-vps.sh
# ==============================================================================

main() {
  local DOMAIN="${DOMAIN:-ido.luxeenet.com}"
  local SSL_EMAIL="${SSL_EMAIL:-admin@luxeenet.com}"
  local INSTALL_DIR="${INSTALL_DIR:-/opt/hatlock}"
  local REPO_URL="${REPO_URL:-https://github.com/luxeenet/hatlock.git}"
  local BRANCH="${BRANCH:-main}"
  local API_HOST_PORT="${API_HOST_PORT:-3000}"
  local WEB_HOST_PORT="${WEB_HOST_PORT:-3002}"
  local PORTAL_HOST_PORT="${PORTAL_HOST_PORT:-3003}"

  echo "======================================================================"
  echo " HatLock PRO — Automated Production Deployment"
  echo " Domain:      https://${DOMAIN}"
  echo " Portal URL:  https://${DOMAIN}/portal"
  echo " Install Dir: ${INSTALL_DIR}"
  echo "======================================================================"

  if [ "${EUID}" -ne 0 ]; then
    echo "[ERROR] Please run this script as root (use sudo)."
    exit 1
  fi

  export DEBIAN_FRONTEND=noninteractive

  # ------------------------------------------------------------------------------
  # Phase 1: Install System Packages, Docker, Nginx, Certbot & Firewall
  # ------------------------------------------------------------------------------
  echo "[1/6] Installing required system packages..."
  apt-get update -qq </dev/null
  apt-get install -y -qq curl git openssl ca-certificates gnupg nginx certbot python3-certbot-nginx ufw dnsutils </dev/null

  if ! command -v docker >/dev/null 2>&1; then
    echo "[1/6] Installing Docker Engine & Compose plugin..."
    local docker_script
    docker_script="$(mktemp)"
    curl -fsSL https://get.docker.com -o "${docker_script}"
    sh "${docker_script}" </dev/null
    rm -f "${docker_script}"
  fi

  systemctl enable --now docker
  systemctl enable --now nginx

  if command -v ufw >/dev/null 2>&1; then
    ufw allow OpenSSH >/dev/null 2>&1 || ufw allow 22/tcp >/dev/null 2>&1 || true
    ufw allow 80/tcp >/dev/null 2>&1 || true
    ufw allow 443/tcp >/dev/null 2>&1 || true
    if ufw status | grep -qi "inactive"; then
      ufw --force enable >/dev/null 2>&1 || true
    fi
  fi

  # ------------------------------------------------------------------------------
  # Phase 2: Clone or Update Repository (preserving .env and Docker volumes)
  # ------------------------------------------------------------------------------
  echo "[2/6] Fetching HatLock source (${BRANCH})..."
  if [ ! -d "${INSTALL_DIR}/.git" ]; then
    mkdir -p "${INSTALL_DIR}"
    git clone --branch "${BRANCH}" --depth 1 "${REPO_URL}" "${INSTALL_DIR}" </dev/null
  else
    git -C "${INSTALL_DIR}" fetch origin "${BRANCH}" </dev/null
    git -C "${INSTALL_DIR}" reset --hard "origin/${BRANCH}" </dev/null
  fi

  cd "${INSTALL_DIR}"

  # ------------------------------------------------------------------------------
  # Phase 3: Generate Production .env & ECDSA P-256 Keypairs (Idempotent)
  # ------------------------------------------------------------------------------
  generate_ec_keypair_env() {
    local prefix="$1"
    local tmp_priv tmp_pub priv_esc pub_esc
    tmp_priv="$(mktemp)"
    tmp_pub="$(mktemp)"
    openssl ecparam -name prime256v1 -genkey -noout 2>/dev/null | openssl pkcs8 -topk8 -nocrypt -out "${tmp_priv}" 2>/dev/null
    openssl pkey -in "${tmp_priv}" -pubout -out "${tmp_pub}" 2>/dev/null
    priv_esc="$(awk '{printf "%s\\n", $0}' "${tmp_priv}")"
    pub_esc="$(awk '{printf "%s\\n", $0}' "${tmp_pub}")"
    rm -f "${tmp_priv}" "${tmp_pub}"
    echo "${prefix}_PRIVATE_KEY=\"${priv_esc}\""
    echo "${prefix}_PUBLIC_KEY=\"${pub_esc}\""
  }

  upsert_env_var() {
    local key="$1"
    local value="$2"
    local file=".env"
    if grep -q "^${key}=" "${file}"; then
      sed -i "s|^${key}=.*|${key}=${value}|" "${file}"
    else
      echo "${key}=${value}" >> "${file}"
    fi
  }

  if [ ! -f .env ]; then
    echo "[3/6] Generating production .env and fresh ECDSA P-256 cryptographic keys..."
    local POSTGRES_PASS REFRESH_SECRET ENC_KEY INIT_ADMIN_PASS
    POSTGRES_PASS="$(openssl rand -hex 16)"
    REFRESH_SECRET="$(openssl rand -hex 32)"
    ENC_KEY="$(openssl rand -hex 32)"
    INIT_ADMIN_PASS="$(openssl rand -base64 15 | tr -d '/+=' | cut -c1-16)"

    {
      echo "# HatLock PRO Production Environment (auto-generated)"
      echo "NODE_ENV=production"
      echo "PORT=3000"
      echo "APP_VERSION=2.0.0"
      echo "LOG_LEVEL=info"
      echo ""
      echo "# Database & Redis (internal Docker network)"
      echo "POSTGRES_USER=hatlock"
      echo "POSTGRES_PASSWORD=${POSTGRES_PASS}"
      echo "POSTGRES_DB=hatlock_db"
      echo "DATABASE_URL=\"postgresql://hatlock:${POSTGRES_PASS}@postgres:5432/hatlock_db?schema=public\""
      echo "REDIS_URL=\"redis://redis:6379\""
      echo ""
      echo "# Unified Domain Configuration"
      echo "API_BASE_URL=https://${DOMAIN}"
      echo "NEXT_PUBLIC_API_URL=https://${DOMAIN}"
      echo "NEXT_PUBLIC_BASE_PATH=/portal"
      echo "CORS_ORIGINS=https://${DOMAIN},https://admin.luxeenet.com,https://portal.luxeenet.com"
      echo ""
      echo "# Initial Bootstrap Admin"
      echo "SUPER_ADMIN_EMAIL=\"${SSL_EMAIL}\""
      echo "INITIAL_ADMIN_PASSWORD=\"${INIT_ADMIN_PASS}\""
      echo ""
      echo "# Secrets"
      echo "REFRESH_TOKEN_SECRET=\"${REFRESH_SECRET}\""
      echo "ENCRYPTION_KEY=\"${ENC_KEY}\""
      echo ""
      echo "# JWT ES256 Signing Keys"
      generate_ec_keypair_env "JWT"
      echo ""
      echo "# Device Command & Android Policy ECDSA P-256 Signing Keys"
      generate_ec_keypair_env "COMMAND_SIGNING"
      echo ""
      echo "# Payment Providers (configure keys when ready for live mobile money)"
      echo "HATPESA_BASE_URL=\"https://api.hatpesa.com\""
      echo "HATPESA_TEST_MODE=true"
      echo "SONICPESA_BASE_URL=\"https://api.sonicpesa.com/api/v1\""
      echo "SONICPESA_TEST_MODE=true"
      echo ""
      echo "# Android Enterprise Factory Reset Protection (optional comma-separated Google Account IDs)"
      echo "ANDROID_FRP_ACCOUNT_IDS=\"\""
    } > .env

    chmod 600 .env
    echo "[3/6] Created .env with fresh keys and random database password."
  else
    echo "[3/6] Existing .env found — preserving database password and cryptographic keys."
    upsert_env_var "API_BASE_URL" "https://${DOMAIN}"
    upsert_env_var "NEXT_PUBLIC_API_URL" "https://${DOMAIN}"
    upsert_env_var "NEXT_PUBLIC_BASE_PATH" "/portal"
    if ! grep -q "${DOMAIN}" .env; then
      upsert_env_var "CORS_ORIGINS" "https://${DOMAIN},https://admin.luxeenet.com,https://portal.luxeenet.com"
    fi
  fi

  # ------------------------------------------------------------------------------
  # Phase 4: Build Containers, Start Databases, Migrate & Bootstrap Admin
  # ------------------------------------------------------------------------------
  echo "[4/6] Starting PostgreSQL & Redis containers..."
  docker compose up -d postgres redis </dev/null

  echo "[4/6] Waiting for PostgreSQL to become ready..."
  local PG_READY=0
  for i in $(seq 1 30); do
    if docker compose exec -T postgres sh -c 'pg_isready -U "${POSTGRES_USER:-hatlock}" -d "${POSTGRES_DB:-hatlock_db}"' </dev/null >/dev/null 2>&1; then
      PG_READY=1
      echo "[4/6] PostgreSQL is ready."
      break
    fi
    sleep 2
  done

  if [ "${PG_READY}" -ne 1 ]; then
    echo "[ERROR] PostgreSQL did not become ready within 60 seconds. Check logs with: docker compose logs postgres"
    exit 1
  fi

  echo "[4/6] Building production Docker images (API, Admin Dashboard, Customer Portal)..."
  docker compose build </dev/null

  echo "[4/6] Running Prisma database migrations..."
  docker compose run --rm -T api npx prisma migrate deploy --schema packages/database/prisma/schema.prisma </dev/null

  echo "[4/6] Verifying schema alignment..."
  docker compose run --rm -T api node packages/database/src/repair_schema.cjs </dev/null

  echo "[4/6] Bootstrapping initial Super Admin account (idempotent)..."
  local BOOTSTRAP_OUT
  BOOTSTRAP_OUT="$(docker compose run --rm -T api node packages/database/src/bootstrap-admin.cjs </dev/null)"
  echo "${BOOTSTRAP_OUT}"

  echo "[4/6] Launching full HatLock stack..."
  docker compose up -d --remove-orphans </dev/null

  # ------------------------------------------------------------------------------
  # Phase 5: Configure Nginx Reverse Proxy & Let's Encrypt SSL Certificate
  # ------------------------------------------------------------------------------
  echo "[5/6] Configuring Nginx reverse proxy for ${DOMAIN}..."
  cat > /etc/nginx/sites-available/hatlock.conf <<EOF
server {
    listen 80;
    listen [::]:80;
    server_name ${DOMAIN};

    client_max_body_size 50M;
    keepalive_timeout 65;

    add_header X-Frame-Options "SAMEORIGIN" always;
    add_header X-Content-Type-Options "nosniff" always;
    add_header Referrer-Policy "strict-origin-when-cross-origin" always;

    location ~ ^/(api|downloads|webhooks|docs)(/|$) {
        proxy_pass http://127.0.0.1:${API_HOST_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
        proxy_buffering off;
    }

    location = /health {
        proxy_pass http://127.0.0.1:${API_HOST_PORT}/health;
        proxy_http_version 1.1;
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
    }

    location ~ ^/portal(/|$) {
        proxy_pass http://127.0.0.1:${PORTAL_HOST_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
    }

    location / {
        proxy_pass http://127.0.0.1:${WEB_HOST_PORT};
        proxy_http_version 1.1;
        proxy_set_header Upgrade \$http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host \$host;
        proxy_set_header X-Real-IP \$remote_addr;
        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto \$scheme;
        proxy_connect_timeout 60s;
        proxy_send_timeout 60s;
        proxy_read_timeout 60s;
    }
}
EOF

  ln -sfn /etc/nginx/sites-available/hatlock.conf /etc/nginx/sites-enabled/hatlock.conf
  rm -f /etc/nginx/sites-enabled/default
  nginx -t
  systemctl reload nginx

  echo "[5/6] Issuing/renewing Let's Encrypt HTTPS certificate for ${DOMAIN}..."
  local SSL_OK=0
  if certbot --nginx -d "${DOMAIN}" --non-interactive --agree-tos --email "${SSL_EMAIL}" --redirect </dev/null; then
    SSL_OK=1
    systemctl enable --now certbot.timer >/dev/null 2>&1 || true
    echo "[5/6] SSL certificate active and auto-renewal enabled."
  else
    echo "[WARN] Certbot could not issue a certificate yet (verify DNS A record for ${DOMAIN} points to this VPS IP)."
    echo "[WARN] Once DNS propagates, run:"
    echo "       sudo certbot --nginx -d ${DOMAIN} --non-interactive --agree-tos --email ${SSL_EMAIL} --redirect"
  fi

  # ------------------------------------------------------------------------------
  # Phase 6: Verify Live Services & Print Summary
  # ------------------------------------------------------------------------------
  echo "[6/6] Verifying local container health..."
  local API_HEALTH="FAILED"
  for i in $(seq 1 20); do
    if curl -fsS http://127.0.0.1:${API_HOST_PORT}/health >/dev/null 2>&1; then
      API_HEALTH="OK"
      break
    fi
    sleep 2
  done

  local WEB_CODE="000" PORTAL_CODE="000" APK_CODE="000" PROTO
  for i in $(seq 1 10); do
    WEB_CODE="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:${WEB_HOST_PORT}/login || true)"
    [ "${WEB_CODE}" = "200" ] && break
    sleep 2
  done
  for i in $(seq 1 10); do
    PORTAL_CODE="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:${PORTAL_HOST_PORT}/portal/login || true)"
    [ "${PORTAL_CODE}" = "200" ] && break
    sleep 2
  done
  APK_CODE="$(curl -s -o /dev/null -w '%{http_code}' http://127.0.0.1:${API_HOST_PORT}/downloads/android/HatLockEnterpriseAgent.apk || true)"

  PROTO="http"
  if [ "${SSL_OK}" -eq 1 ]; then
    PROTO="https"
  fi

  echo ""
  docker compose ps </dev/null
  echo ""
  echo "======================================================================"
  echo " HatLock PRO Deployment Summary"
  echo "======================================================================"
  echo " Admin Dashboard:    ${PROTO}://${DOMAIN}/"
  echo " Customer Portal:    ${PROTO}://${DOMAIN}/portal/"
  echo " API Health:         ${PROTO}://${DOMAIN}/health  (local: ${API_HEALTH})"
  echo " API Docs (Swagger): ${PROTO}://${DOMAIN}/docs"
  echo " Android DPC APK:    ${PROTO}://${DOMAIN}/downloads/android/HatLockEnterpriseAgent.apk (HTTP ${APK_CODE})"
  echo " Windows Installer:  ${PROTO}://${DOMAIN}/downloads/windows/install.ps1"
  echo " Web Login HTTP:     ${WEB_CODE}"
  echo " Portal Login HTTP:  ${PORTAL_CODE}"
  echo " Environment File:   ${INSTALL_DIR}/.env"
  echo "======================================================================"
}

main "$@"
