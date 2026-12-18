#!/usr/bin/env bash
# Ultra Live — automatic installer (Ubuntu 22.04+/Debian 12+, run as root).
#
#   bash <(curl -fsSL https://raw.githubusercontent.com/primeshock/ultralive/ultralive/install.sh)
#
# First run: creates a NEW empty database. Re-run: keeps your data and updates in place
# (use --fresh to start over; move data between servers with the owner panel's Backup / Restore).
# Options (all optional, otherwise you are asked):
#   --domain example.com    serve over this domain (Let's Encrypt certificate)
#   --email you@mail.com    contact e-mail for Let's Encrypt
#   --owner-user NAME  --owner-pass PASS
#   --branch NAME           git branch to install (default: ultralive)
#   --local-src DIR         install from a local source folder (offline / no GitHub access)
#   --fresh                 wipe the existing install (a backup is taken first) and start clean
#   --no-ufw                skip UFW firewall configuration (for cloud firewalls)
#   --with-ingress          also install LiveKit OBS Ingress (Studio mode; off by default to save RAM/disk)
#   --with-egress           also install LiveKit Egress recording (off by default; needs >=2 vCPU)
#   --yes                   never ask; use defaults / generate passwords
# Re-running on a server that already has Ultra Live KEEPS all data and just updates it.
set -Eeuo pipefail

REPO_URL="${ULTRALIVE_REPO:-https://github.com/primeshock/ultralive.git}"
BRANCH="ultralive"
APP_DIR="/opt/unlimited-stream"
LIVEKIT_DIR="/opt/livekit"
NODE_MAJOR=22
DOMAIN=""; EMAIL=""; OWNER_USER=""; OWNER_PASS=""; ASSUME_YES="false"; FORCE_FRESH="false"; NO_UFW="false"; SKIP_INGRESS="true"; SKIP_EGRESS="true"; LOCAL_SRC=""

c_ok=$'\e[32m'; c_warn=$'\e[33m'; c_err=$'\e[31m'; c_cyan=$'\e[36m'; c_blue=$'\e[34m'; c_mag=$'\e[35m'; c_b=$'\e[1m'; c_dim=$'\e[2m'; c_off=$'\e[0m'
INSTALL_STARTED_AT="$(date +%s)"
step_bar() {
  local cur="$1" total="$2" title="$3"
  local pct=$(( cur * 100 / total ))
  local filled=$(( pct / 5 ))
  local empty=$(( 20 - filled ))
  local bar_f="" bar_e=""
  (( filled > 0 )) && bar_f="$(printf '█%.0s' $(seq 1 "$filled"))"
  (( empty > 0 )) && bar_e="$(printf '░%.0s' $(seq 1 "$empty"))"
  local elapsed=$(( $(date +%s) - INSTALL_STARTED_AT ))
  echo
  printf '%s%s[%s%s%s%s]%s %s%3d%%%s  %s(%d/%d)%s  %s%s%s  %s(%ds)%s\n' \
    "$c_b" "$c_cyan" "$c_ok" "$bar_f" "$c_dim" "$bar_e" "$c_off" \
    "$c_b" "$pct" "$c_off" \
    "$c_cyan" "$cur" "$total" "$c_off" \
    "$c_b" "$title" "$c_off" \
    "$c_dim" "$elapsed" "$c_off"
}
log()  { echo; echo "${c_ok}${c_b}▶ $*${c_off}"; }
warn() { echo "${c_warn}⚠ $*${c_off}"; }
die()  { echo "${c_err}✖ $*${c_off}" >&2; exit 1; }
trap 'die "Install stopped at line $LINENO. Log: /var/log/ultralive-install.log"' ERR

while [[ $# -gt 0 ]]; do
  case "$1" in
    --domain) DOMAIN="${2:-}"; shift 2 ;;
    --email) EMAIL="${2:-}"; shift 2 ;;
    --owner-user) OWNER_USER="${2:-}"; shift 2 ;;
    --owner-pass) OWNER_PASS="${2:-}"; shift 2 ;;
    --branch) BRANCH="${2:-}"; shift 2 ;;
    --local-src) LOCAL_SRC="${2:-}"; shift 2 ;;
    --yes|-y) ASSUME_YES="true"; shift ;;
    --fresh) FORCE_FRESH="true"; shift ;;
    --no-ufw) NO_UFW="true"; shift ;;
    --skip-ingress) SKIP_INGRESS="true"; shift ;;
    --skip-egress) SKIP_EGRESS="true"; shift ;;
    --with-ingress) SKIP_INGRESS="false"; shift ;;
    --with-egress) SKIP_EGRESS="false"; shift ;;
    *) die "Unknown option: $1" ;;
  esac
done

[[ $EUID -eq 0 ]] || die "Run this script as root (sudo)."
exec > >(tee -a /var/log/ultralive-install.log) 2>&1

TTY=/dev/tty
ask() { # ask "prompt" default -> echoes answer
  local prompt="$1" default="${2:-}" reply=""
  if [[ "$ASSUME_YES" == "true" || ! -r $TTY ]]; then echo "$default"; return; fi
  read -r -p "$prompt" reply < $TTY || true
  echo "${reply:-$default}"
}
ask_secret() {
  local prompt="$1" reply=""
  if [[ "$ASSUME_YES" == "true" || ! -r $TTY ]]; then echo ""; return; fi
  read -r -s -p "$prompt" reply < $TTY || true; echo >&2
  echo "$reply"
}
# Next.js needs ~2 GB to build; small VPS plans get killed (SIGKILL) without swap.
ensure_swap() {
  local mem_mb swap_mb size
  mem_mb="$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)"
  swap_mb="$(awk '/SwapTotal/{print int($2/1024)}' /proc/meminfo)"
  if (( mem_mb + swap_mb < 4000 )); then
    size=$(( 4096 - mem_mb - swap_mb )); (( size < 1024 )) && size=1024
    log "Low memory (${mem_mb} MB RAM): creating ${size} MB swap"
    if [[ ! -f /swapfile ]]; then
      fallocate -l "${size}M" /swapfile 2>/dev/null || dd if=/dev/zero of=/swapfile bs=1M count="$size" status=none
      chmod 600 /swapfile; mkswap /swapfile >/dev/null
    fi
    swapon /swapfile 2>/dev/null || true
    grep -q '^/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
  fi
}
apt_retry() {
  for i in 1 2 3; do
    if DEBIAN_FRONTEND=noninteractive apt-get "$@"; then return 0; fi
    warn "apt-get retry $i/3 ..."
    sleep 4
  done
  return 1
}

configure_docker_mirrors() {
  if [[ -f /etc/docker/daemon.json ]] && grep -q 'registry-mirrors' /etc/docker/daemon.json 2>/dev/null; then
    return 0
  fi
  warn "Docker Hub blocked or timed out — configuring registry mirrors automatically..."
  mkdir -p /etc/docker
  cat > /etc/docker/daemon.json <<'MEOF'
{
  "registry-mirrors": [
    "https://docker.arvancloud.ir",
    "https://focker.ir"
  ]
}
MEOF
  systemctl daemon-reload >/dev/null 2>&1 || true
  systemctl restart docker >/dev/null 2>&1 || true
  sleep 2
}

docker_pull_retry() {
  local img="$1"
  if docker image inspect "$img" >/dev/null 2>&1; then
    echo "${c_ok}✔ Image already cached: ${img}${c_off}"
    return 0
  fi
  for attempt in 1 2 3 4 5; do
    echo "${c_dim}Pulling ${img} (attempt ${attempt}/5)...${c_off}"
    if (trap - ERR; docker pull "$img"); then return 0; fi
    if [[ $attempt -eq 1 ]]; then configure_docker_mirrors; fi
    warn "Pull of ${img} failed (attempt ${attempt}/5); retrying in 4s..."
    sleep 4
  done
  die "Failed to pull Docker image ${img} after 5 attempts."
}

npm_ci_retry() {
  local dir="$1"; shift
  for attempt in 1 2 3; do
    if (trap - ERR; cd "$dir" && npm ci "$@" --no-audit --no-fund); then return 0; fi
    warn "npm ci in ${dir} failed (attempt ${attempt}/3); retrying in 5s..."
    sleep 5
  done
  die "npm ci failed in ${dir} after 3 attempts."
}

# ---------------------------------------------------------------------------
clear 2>/dev/null || true
echo "${c_cyan}${c_b}"
cat <<'BANNER'
  ██╗   ██╗██╗  ████████╗██████╗  █████╗     ██╗     ██╗██╗   ██╗███████╗
  ██║   ██║██║  ╚══██╔══╝██╔══██╗██╔══██╗    ██║     ██║██║   ██║██╔════╝
  ██║   ██║██║     ██║   ██████╔╝███████║    ██║     ██║██║   ██║█████╗  
  ██║   ██║██║     ██║   ██╔══██╗██╔══██║    ██║     ██║╚██╗ ██╔╝██╔══╝  
  ╚██████╔╝███████╗██║   ██║  ██║██║  ██║    ███████╗██║ ╚████╔╝ ███████╗
   ╚═════╝ ╚══════╝╚═╝   ╚═╝  ╚═╝╚═╝  ╚═╝    ╚══════╝╚═╝  ╚═══╝  ╚══════╝
BANNER
echo "${c_off}  ${c_b}${c_mag}Ultra Live${c_off} ${c_dim}— Interactive Classroom & Streaming Platform Auto Installer${c_off}"
echo "  ${c_dim}────────────────────────────────────────────────────────────────────────${c_off}"
echo

PUBLIC_IP="$(curl -fsS --max-time 6 https://api.ipify.org 2>/dev/null || curl -fsS --max-time 6 https://ifconfig.me 2>/dev/null || hostname -I | awk '{print $1}')"
[[ -n "$PUBLIC_IP" ]] || die "Could not detect the server's public IP."
echo "Server IP: ${PUBLIC_IP}"

BACKEND_DIR="$APP_DIR/unlimited-stream-backend"; FRONT_DIR="$APP_DIR/unlimited-stream-front"; ENV_FILE="$BACKEND_DIR/.env"
env_get() { grep -m1 "^$1=" "$ENV_FILE" 2>/dev/null | cut -d= -f2- || true; }
env_set_if_missing() { grep -q "^$1=" "$ENV_FILE" || echo "$1=$2" >> "$ENV_FILE"; }

MODE="fresh"
if [[ -f "$ENV_FILE" && -d "$APP_DIR/.git" && "$FORCE_FRESH" != "true" ]]; then
  MODE="keep"
  if [[ "$ASSUME_YES" != "true" && -r $TTY ]]; then
    echo "An existing Ultra Live install was found in ${APP_DIR}."
    case "$(ask '[K]eep data and update (default)  /  [F]resh install (backup, then wipe): ' K)" in f|F) MODE="fresh" ;; esac
  fi
fi
echo "Install mode: ${MODE}"

if [[ "$MODE" == "keep" ]]; then
  HOST="$(env_get PUBLIC_BASE_URL)"; HOST="${HOST#https://}"; HOST="${HOST#http://}"; HOST="${HOST%%/*}"
  [[ -n "$HOST" ]] || HOST="$PUBLIC_IP"
  if [[ "$HOST" =~ ^[0-9.]+$ ]]; then DOMAIN=""; else DOMAIN="$HOST"; fi
  LK_KEY="$(env_get LIVEKIT_API_KEY)"; LK_SECRET="$(env_get LIVEKIT_API_SECRET)"
  [[ -n "$LK_KEY" && -n "$LK_SECRET" ]] || die "The existing .env is incomplete; re-run with --fresh."
  OWNER_USER="(unchanged)"; GENERATED_PASS="false"
else
if [[ -z "$OWNER_USER" ]]; then OWNER_USER="$(ask 'Owner username [admin]: ' admin)"; fi
if [[ -z "$OWNER_PASS" ]]; then
  OWNER_PASS="$(ask_secret 'Owner password (min 8 chars; empty = generate one): ')"
  if [[ -n "$OWNER_PASS" ]]; then
    CONFIRM="$(ask_secret 'Repeat password: ')"
    [[ "$OWNER_PASS" == "$CONFIRM" ]] || die "Passwords do not match."
  fi
fi
GENERATED_PASS="false"
if [[ -z "$OWNER_PASS" ]]; then OWNER_PASS="$(openssl rand -base64 18 | tr -d '/+=' | head -c 16)"; GENERATED_PASS="true"; fi
[[ ${#OWNER_PASS} -ge 8 ]] || die "Password must be at least 8 characters."
[[ "$OWNER_USER" =~ ^[A-Za-z0-9_]{3,24}$ ]] || die "Username must be 3-24 characters (letters, digits or _)."

if [[ -z "$DOMAIN" ]]; then DOMAIN="$(ask 'Domain (optional; empty = IP only): ' '')"; fi
DOMAIN="${DOMAIN#http://}"; DOMAIN="${DOMAIN#https://}"; DOMAIN="${DOMAIN%%/*}"
if [[ -n "$DOMAIN" && -z "$EMAIL" ]]; then EMAIL="$(ask 'E-mail for Let'"'"'s Encrypt (optional): ' '')"; fi
HOST="${DOMAIN:-$PUBLIC_IP}"
[[ -n "$DOMAIN" ]] && echo "Mode: domain ($DOMAIN) + automatic SSL" || echo "Mode: IP only ($PUBLIC_IP) + IP SSL (Let's Encrypt)"
fi

# ---------------------------------------------------------------------------
echo
echo "  ${c_cyan}${c_b}Install Summary${c_off}"
echo "  ${c_dim}──────────────────────────────────────────────${c_off}"
echo "  ${c_dim}Server IP:${c_off}   ${c_b}${PUBLIC_IP}${c_off}"
echo "  ${c_dim}Host:${c_off}        ${c_b}https://${HOST}${c_off}"
echo "  ${c_dim}Mode:${c_off}        ${c_ok}${MODE}${c_off}  ${c_dim}(branch: ${BRANCH})${c_off}"
echo "  ${c_dim}Firewall:${c_off}    $( [[ "$NO_UFW" == "true" ]] && echo "${c_warn}skipped (--no-ufw)${c_off}" || echo "${c_ok}auto UFW${c_off}" )"
  echo "  ${c_dim}Studio/OBS:${c_off}  $( [[ "$SKIP_INGRESS" == "true" ]] && echo "${c_warn}disabled (Desktop-only lightweight mode)${c_off}" || echo "${c_ok}LiveKit Ingress enabled${c_off}" )"
  echo "  ${c_dim}Recording:${c_off}   $( [[ "$SKIP_EGRESS" == "true" ]] && echo "${c_warn}disabled (lightweight mode)${c_off}" || echo "${c_ok}LiveKit Egress enabled${c_off}" )"
  echo "  ${c_dim}──────────────────────────────────────────────${c_off}"

ensure_swap
step_bar 1 9 "Base packages (curl, git, nginx, ffmpeg, ufw)"
# If Docker is already installed, remove any sanctioned docker.list repo before apt-get update
if command -v docker >/dev/null 2>&1 && [[ -f /etc/apt/sources.list.d/docker.list ]]; then
  rm -f /etc/apt/sources.list.d/docker.list
fi
apt_retry update -qq || warn "apt-get update had warnings; continuing with available package lists."
apt_retry install -y -qq curl git ca-certificates gnupg ufw openssl nginx tar >/dev/null
if [[ "$SKIP_INGRESS" != "true" ]]; then
  apt_retry install -y -qq ffmpeg >/dev/null || warn "ffmpeg install skipped."
fi

step_bar 2 9 "Docker Engine & Compose"
if ! command -v docker >/dev/null 2>&1; then curl -fsSL https://get.docker.com | sh; fi
systemctl enable --now docker >/dev/null 2>&1 || true

step_bar 3 9 "Node.js ${NODE_MAJOR} & PM2"
if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | tr -dc '0-9.' | cut -d. -f1)" -lt 20 ]]; then
  curl -fsSL "https://deb.nodesource.com/setup_${NODE_MAJOR}.x" | bash - >/dev/null
  apt_retry install -y -qq nodejs >/dev/null
fi
command -v pm2 >/dev/null 2>&1 || npm install -g pm2 >/dev/null

# ---------------------------------------------------------------------------
step_bar 4 9 "Application source (${LOCAL_SRC:-$BRANCH})"
fresh_cleanup() {
  local stamp; stamp="$(date +%Y%m%d-%H%M%S)"
  if [[ -f "$ENV_FILE" ]]; then
    mkdir -p /root/ultralive-backups
    echo "Backing up the existing database to /root/ultralive-backups/before-fresh-${stamp}.tar.gz ..."
    if ! (trap - ERR; cd "$BACKEND_DIR" && timeout 180 node scripts/backup.js "/root/ultralive-backups/before-fresh-${stamp}.tar.gz") >/dev/null 2>&1; then
      [[ "$ASSUME_YES" == "true" ]] || [[ "$(ask 'Backup failed. Wipe anyway? [y/N]: ' N)" =~ ^[yY] ]] || die "Aborted; nothing was deleted."
      warn "Could not back up the old database; continuing."
    fi
  fi
  pm2 delete all >/dev/null 2>&1 || true
  rm -rf "$APP_DIR" "${APP_DIR}".old-*
  local c v
  for c in $(docker ps -a --format '{{.Names}}' | grep -E '^(ultralive-mongo|unlimited-stream-mongo)' || true); do docker rm -f "$c" >/dev/null 2>&1 || true; done
  for v in $(docker volume ls -q | grep -E '^ultralive-mongo-' || true); do docker volume rm "$v" >/dev/null 2>&1 || true; done
}
if [[ -n "$LOCAL_SRC" ]]; then
  [[ -d "$LOCAL_SRC/unlimited-stream-backend" && -d "$LOCAL_SRC/unlimited-stream-front" ]] || die "Invalid --local-src directory: $LOCAL_SRC"
  if [[ "$MODE" == "fresh" ]]; then
    fresh_cleanup
    mkdir -p "$APP_DIR"
  fi
  echo "Copying application source from local directory: ${LOCAL_SRC}"
  cp -a "$LOCAL_SRC"/. "$APP_DIR"/
elif [[ "$MODE" == "keep" ]]; then
  git -C "$APP_DIR" fetch --quiet origin "$BRANCH"
  git -C "$APP_DIR" checkout -q -B "$BRANCH" "origin/$BRANCH"
else
  fresh_cleanup
  git clone --depth 50 -b "$BRANCH" "$REPO_URL" "$APP_DIR"
fi

# ---------------------------------------------------------------------------
step_bar 5 9 "MongoDB 7 database"
if [[ "$MODE" == "keep" ]]; then
  docker start ultralive-mongo >/dev/null 2>&1 || true
  echo "Keeping the existing database."
else
  MONGO_USER="ul_$(openssl rand -hex 4)"; MONGO_PASS="$(openssl rand -hex 16)"; MONGO_DB="ultralive"
  MONGO_VOLUME="ultralive-mongo-$(date +%s)"
  docker volume create "$MONGO_VOLUME" >/dev/null
  echo "${c_dim}Ensuring mongo:7 image is available...${c_off}"
  docker_pull_retry "mongo:7"
  docker run -d --name ultralive-mongo --restart unless-stopped -p 127.0.0.1:27017:27017 \
    -e MONGO_INITDB_ROOT_USERNAME="$MONGO_USER" -e MONGO_INITDB_ROOT_PASSWORD="$MONGO_PASS" \
    -v "${MONGO_VOLUME}:/data/db" mongo:7 --bind_ip_all >/dev/null
  echo -n "Waiting for Mongo"; for _ in $(seq 1 40); do
    docker exec ultralive-mongo mongosh --quiet -u "$MONGO_USER" -p "$MONGO_PASS" --authenticationDatabase admin --eval 'db.runCommand({ping:1}).ok' >/dev/null 2>&1 && break; echo -n "."; sleep 2
  done; echo
fi

# ---------------------------------------------------------------------------
step_bar 6 9 "LiveKit SFU, Redis & Ingress"
mkdir -p "$LIVEKIT_DIR"
# pipefail + missing files on first install would trip the ERR trap, hence the trailing || true
CONFIG_HASH_BEFORE="$(cat "$LIVEKIT_DIR"/*.yaml "$LIVEKIT_DIR"/docker-compose.yml 2>/dev/null | md5sum | cut -d" " -f1)" || true
if [[ "$MODE" == "fresh" ]]; then LK_KEY="lk$(openssl rand -hex 8)"; LK_SECRET="$(openssl rand -hex 32)"; fi
cat > "$LIVEKIT_DIR/livekit.yaml" <<EOF
port: 7880
bind_addresses: ["127.0.0.1"]
log_level: info
rtc:
  tcp_port: 7881
  udp_port: 7882          # one multiplexed UDP port: simpler firewall, same performance
  use_external_ip: true
  congestion_control:
    enabled: true
    allow_pause: false
room:
  auto_create: true
  empty_timeout: 300
  departure_timeout: 20
redis:
  address: 127.0.0.1:6379
keys:
  ${LK_KEY}: ${LK_SECRET}
webhook:
  api_key: ${LK_KEY}
  urls:
    - http://127.0.0.1:5050/api/livekit/webhook
ingress:
  rtmp_base_url: rtmp://${PUBLIC_IP}:1936/live
EOF
cat > "$LIVEKIT_DIR/ingress.yaml" <<EOF
api_key: ${LK_KEY}
api_secret: ${LK_SECRET}
ws_url: ws://127.0.0.1:7880
redis:
  address: 127.0.0.1:6379
rtmp_port: 1936
whip_port: 8089
EOF
mkdir -p /opt/ultralive-recordings && chmod 777 /opt/ultralive-recordings
cat > "$LIVEKIT_DIR/egress.yaml" <<EOF
api_key: ${LK_KEY}
api_secret: ${LK_SECRET}
ws_url: ws://127.0.0.1:7880
redis:
  address: 127.0.0.1:6379
health_port: 9091
# default needs 4 free cores per recording and silently refuses on smaller servers (requests then just time out)
cpu_cost:
  max_cpu_utilization: 0.85
  room_composite_cpu_cost: 1.5
EOF
cat > "$LIVEKIT_DIR/docker-compose.yml" <<EOF
services:
  redis:
    image: redis:7
    restart: unless-stopped
    network_mode: host
    command: redis-server --bind 127.0.0.1 --save ""
  livekit:
    image: livekit/livekit-server:latest
    restart: unless-stopped
    network_mode: host
    volumes: ["${LIVEKIT_DIR}/livekit.yaml:/livekit.yaml:ro"]
    command: --config /livekit.yaml --node-ip=${PUBLIC_IP}
    depends_on: [redis]
EOF
if [[ "$SKIP_INGRESS" != "true" ]]; then
cat >> "$LIVEKIT_DIR/docker-compose.yml" <<EOF
  ingress:
    image: livekit/ingress:latest
    restart: unless-stopped
    network_mode: host
    volumes: ["${LIVEKIT_DIR}/ingress.yaml:/ingress.yaml:ro"]
    command: --config /ingress.yaml
    depends_on: [redis, livekit]
EOF
fi
if [[ "$SKIP_EGRESS" != "true" ]]; then
cat >> "$LIVEKIT_DIR/docker-compose.yml" <<EOF
  egress:
    image: livekit/egress:latest
    restart: unless-stopped
    network_mode: host
    cap_add: [SYS_ADMIN]
    environment:
      EGRESS_CONFIG_FILE: /egress.yaml
    volumes:
      - ${LIVEKIT_DIR}/egress.yaml:/egress.yaml:ro
      - /opt/ultralive-recordings:/out
    depends_on: [redis, livekit]
EOF
fi
docker_pull_retry "redis:7"
docker_pull_retry "livekit/livekit-server:latest"
if [[ "$SKIP_INGRESS" != "true" ]]; then docker_pull_retry "livekit/ingress:latest"; fi
if [[ "$SKIP_EGRESS" != "true" ]]; then docker_pull_retry "livekit/egress:latest"; fi
# LiveKit only reads its config at start: a changed key/config MUST recreate the containers,
# otherwise the old server keeps running with old keys ("invalid API key").
CONFIG_HASH_AFTER="$(cat "$LIVEKIT_DIR"/*.yaml "$LIVEKIT_DIR"/docker-compose.yml | md5sum | cut -d" " -f1)"
if [[ "$CONFIG_HASH_BEFORE" != "$CONFIG_HASH_AFTER" ]]; then
  (cd "$LIVEKIT_DIR" && docker compose up -d --force-recreate --remove-orphans)
else
  (cd "$LIVEKIT_DIR" && docker compose up -d --remove-orphans)
fi
docker image prune -f >/dev/null 2>&1 || true

# ---------------------------------------------------------------------------
step_bar 7 9 "Environment config, npm install & Next.js build"
SCHEME="https"
if [[ "$MODE" == "fresh" ]]; then
JWT_SECRET="$(openssl rand -hex 32)"; WP_SECRET="$(openssl rand -hex 32)"; ROOM_SECRET="$(openssl rand -hex 32)"
cat > "$BACKEND_DIR/.env" <<EOF
NODE_ENV=production
PORT=5050
PUBLIC_PORT=443
RTMP_PORT=1935
HTTP_MEDIA_PORT=8000
MONGO_URI=mongodb://${MONGO_USER}:${MONGO_PASS}@127.0.0.1:27017/${MONGO_DB}?authSource=admin
JWT_SECRET=${JWT_SECRET}
ROOM_SESSION_SECRET=${ROOM_SECRET}
WP_JOIN_SECRET=${WP_SECRET}
SERVER_IP=${PUBLIC_IP}
CORS_ORIGIN=${SCHEME}://${HOST}
PUBLIC_BASE_URL=${SCHEME}://${HOST}
FFMPEG_PATH=$(command -v ffmpeg || echo /usr/bin/ffmpeg)
COOKIE_SECURE=true
ALLOW_PUBLIC_REGISTER=false
ALLOW_PANEL_UPDATE=true
ENABLE_STUDIO_MODE=$( [[ "$SKIP_INGRESS" == "true" ]] && echo "false" || echo "true" )
LIVEKIT_ENABLED=true
LIVEKIT_URL=http://127.0.0.1:7880
LIVEKIT_WS_URL=wss://${HOST}/livekit
LIVEKIT_API_KEY=${LK_KEY}
LIVEKIT_API_SECRET=${LK_SECRET}
RECORDINGS_DIR=/opt/ultralive-recordings
EOF
chmod 600 "$BACKEND_DIR/.env"
else
  env_set_if_missing NODE_ENV production
  env_set_if_missing COOKIE_SECURE true
  env_set_if_missing ALLOW_PANEL_UPDATE true
  env_set_if_missing RECORDINGS_DIR /opt/ultralive-recordings
fi
mkdir -p "$BACKEND_DIR/media/class-files" "$BACKEND_DIR/media/organizations" "$BACKEND_DIR/media/thumbnails"
cat > "$FRONT_DIR/.env.production" <<EOF
INTERNAL_API_URL=http://127.0.0.1:5050
NEXT_PUBLIC_API_URL=${SCHEME}://${HOST}
NEXT_PUBLIC_MEDIA_URL=${SCHEME}://${HOST}
NEXT_PUBLIC_RTMP_URL=rtmp://${PUBLIC_IP}:1935/live
EOF
npm_ci_retry "$BACKEND_DIR" --omit=dev
npm_ci_retry "$FRONT_DIR"
MEM_MB_NOW="$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)"
BUILD_HEAP_MB="$( (( MEM_MB_NOW <= 2200 )) && echo 1536 || echo 2048 )"
if [[ "$MODE" == "keep" ]]; then
  # build beside the running site, then swap, so the live UI is never half-built
  (cd "$FRONT_DIR" && rm -rf .next-build && NODE_OPTIONS="--max-old-space-size=${BUILD_HEAP_MB}" NEXT_DIST_DIR=.next-build npm run build && test -f .next-build/BUILD_ID && rm -rf .next && mv .next-build .next)
else
  (cd "$FRONT_DIR" && NODE_OPTIONS="--max-old-space-size=${BUILD_HEAP_MB}" npm run build)
  (cd "$BACKEND_DIR" && SEED_OWNER_USERNAME="$OWNER_USER" SEED_OWNER_PASSWORD="$OWNER_PASS" node scripts/seed-owner.js)
fi
chmod +x "$APP_DIR/update.sh"
pm2 startOrReload "$APP_DIR/ecosystem.config.js" --update-env && pm2 save >/dev/null
env PATH="$PATH" pm2 startup systemd -u root --hp /root >/dev/null 2>&1 || true

# ---------------------------------------------------------------------------
step_bar 8 9 "Nginx reverse proxy, Firewall & SSL"
# shellcheck source=deploy/ssl-lib.sh
source "$APP_DIR/deploy/ssl-lib.sh"
mkdir -p "$UL_WEBROOT"
SSL_CERT=""; SSL_KEY=""; SSL_MODE=""

# temporary self-signed cert so nginx can start and answer the ACME challenge on :80
ul_self_signed "$HOST"; ul_write_nginx "$HOST" "$SSL_CERT" "$SSL_KEY"

if [[ "$NO_UFW" != "true" ]]; then
  SSH_PORT="$(grep -E '^[[:space:]]*Port[[:space:]]+[0-9]+' /etc/ssh/sshd_config /etc/ssh/sshd_config.d/*.conf 2>/dev/null | awk '{print $2}' | head -1 || true)"
  ufw --force reset >/dev/null; ufw default deny incoming >/dev/null; ufw default allow outgoing >/dev/null
  ufw allow OpenSSH >/dev/null
  if [[ -n "$SSH_PORT" && "$SSH_PORT" != "22" ]]; then ufw allow "${SSH_PORT}/tcp" >/dev/null; fi
  for r in 80/tcp 443/tcp 1935/tcp 1936/tcp 7881/tcp 7882/udp; do ufw allow "$r" >/dev/null; done
  ufw --force enable >/dev/null
else
  warn "Skipped UFW configuration (--no-ufw). Ensure ports 80/tcp, 443/tcp, 1935/tcp, 1936/tcp, 7881/tcp, 7882/udp are open."
fi

if [[ -n "$DOMAIN" ]]; then
  RESOLVED="$(getent hosts "$DOMAIN" | awk '{print $1}' | head -1 || true)"
  [[ "$RESOLVED" == "$PUBLIC_IP" ]] || warn "DNS for the domain (${RESOLVED:-unknown}) does not match this server (${PUBLIC_IP}); getting a certificate may fail."
fi
ul_install_certbot || warn "Could not install certbot."
if ul_obtain_cert "$HOST" "$EMAIL"; then
  ul_write_nginx "$HOST" "$SSL_CERT" "$SSL_KEY"; ul_setup_renewal
else
  ul_self_signed "$HOST"
  warn "No trusted certificate (see the certbot error above); using a self-signed one. Fix later with:  ultralive ssl"
fi

# capacity tuning for large classes
# shellcheck source=deploy/tune.sh
source "$APP_DIR/deploy/tune.sh"
ul_tune_system || warn "System tuning was skipped."
ulimit -n 65535 2>/dev/null || true

# `ultralive` command: update, logs, status, domain/SSL, backup ...
chmod +x "$APP_DIR/deploy/ultralive"
ln -sf "$APP_DIR/deploy/ultralive" /usr/local/bin/ultralive

# ---------------------------------------------------------------------------
step_bar 9 9 "Final health checks & verification"
HEALTH="FAILED (check: pm2 logs)"
for _ in $(seq 1 10); do
  if curl -ksf --max-time 4 "https://127.0.0.1/api/health" -H "Host: ${HOST}" >/dev/null 2>&1; then
    HEALTH="OK"
    break
  fi
  sleep 2
done
LK_STATUS="FAILED (run: ultralive doctor)"
if [[ "$(curl -ksS --max-time 4 "https://127.0.0.1/livekit/" -H "Host: ${HOST}" 2>/dev/null || true)" == "OK" ]]; then
  LK_STATUS="OK"
fi
echo "${c_ok}"
cat <<EOF
╔════════════════════════════════════════════════════════════╗
  ✅ Ultra Live installation complete
╚════════════════════════════════════════════════════════════╝
EOF
echo "${c_off}"
echo "Site:               ${SCHEME}://${HOST}"
echo "Organization login: ${SCHEME}://${HOST}/login"
echo "Master admin login: ${SCHEME}://${HOST}/adminlogin"
if [[ "$MODE" == "keep" ]]; then echo "Data:               kept (owner login unchanged)"; else echo "Owner username:     ${OWNER_USER}"; fi
if [[ "$MODE" == "fresh" ]]; then
  [[ "$GENERATED_PASS" == "true" ]] && echo "Owner password:     ${OWNER_PASS}   ${c_warn}(save it now)${c_off}" || echo "Owner password:     (the one you entered)"
fi
echo "SSL:                ${SSL_MODE}"
echo "API status:         ${HEALTH}"
echo "LiveKit status:     ${LK_STATUS}"
echo "Custom Nginx dir:   /etc/nginx/ultralive-custom/*.conf"
echo "RTMP (OBS):         rtmp://${PUBLIC_IP}:1935/live   — or the LiveKit key from the class panel"
echo "Manage from shell:  ultralive   (update · logs · status · domain · ssl · doctor · backup · reset-owner)"
echo "Install log:        /var/log/ultralive-install.log"
