#!/usr/bin/env bash
# Pornește tot Rovelo pe laptop, într-o singură comandă:
#   1. află IP-ul laptopului și îl scrie în mobile/.env (EXPO_PUBLIC_API_URL)
#   2. deschide în firewall porturile 8080 (API) și 8081 (Expo) pentru rețeaua locală
#   3. pornește PostgreSQL (și OSRM, dacă ai pregătit harta) în Docker
#   4. pornește backend-ul Spring Boot în fundal (log în .run/backend.log)
#   5. pornește Expo pentru Expo Go (aici, cu codul QR)
#
# Folosire:   ./start.sh              (IP-ul se află singur; rețeaua căminului are prioritate)
#             ./start.sh 10.14.9.143  (alt IP, ex. altă rețea)
# Oprire:     Ctrl+C oprește doar Expo; ./stop.sh oprește tot.
set -euo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$ROOT/backend"
MOBILE="$ROOT/mobile"
RUN="$ROOT/.run" # pid-uri, loguri, regulile de firewall adăugate (nu intră în git)
API_PORT=8080
EXPO_PORT=8081

step() { printf '\n\033[1;31m▸ %s\033[0m\n' "$*"; }
ok() { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }
die() {
  printf '\n\033[1;31m✗ %s\033[0m\n' "$*" >&2
  exit 1
}

mkdir -p "$RUN"

# ---- 0. Ce trebuie să existe pe laptop ----
step "Verific programele"
for cmd in docker mvn node npx curl; do
  command -v "$cmd" >/dev/null 2>&1 || die "Lipsește '$cmd'. Instalează-l și încearcă din nou."
done
docker info >/dev/null 2>&1 || die "Docker nu rulează (sau userul tău nu e în grupul docker)."
[ -f "$BACKEND/.env" ] || die "Lipsește backend/.env. Copiază backend/.env.example în backend/.env și completează-l."
ok "docker, mvn, node, npx, curl, backend/.env"

# ---- 1. IP-ul laptopului ----
step "Aflu IP-ul laptopului"
IP="${1:-${ROVELO_IP:-}}"
if [ -z "$IP" ]; then
  # rețeaua căminului (192.168.0.x, pe cablu) are prioritate; altfel prima adresă locală
  IP="$(hostname -I | tr ' ' '\n' | grep -E '^192\.168\.0\.' | head -n1 || true)"
  [ -n "$IP" ] || IP="$(hostname -I | awk '{print $1}')"
fi
[[ "$IP" =~ ^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$ ]] || die "Nu am găsit un IP valid (am găsit: '$IP'). Dă-l ca argument: ./start.sh 192.168.0.100"
SUBNET="${IP%.*}.0/24"
ok "IP: $IP (rețeaua $SUBNET)"

# mobile/.env: doar linia cu adresa API-ului, restul fișierului rămâne cum e
ENV_FILE="$MOBILE/.env"
API_LINE="EXPO_PUBLIC_API_URL=http://$IP:$API_PORT"
if [ -f "$ENV_FILE" ] && grep -q '^EXPO_PUBLIC_API_URL=' "$ENV_FILE"; then
  sed -i "s#^EXPO_PUBLIC_API_URL=.*#$API_LINE#" "$ENV_FILE"
else
  echo "$API_LINE" >>"$ENV_FILE"
fi
ok "mobile/.env → $API_LINE"

# ---- 2. Firewall ----
step "Firewall (porturile $API_PORT și $EXPO_PORT pentru $SUBNET)"
if command -v ufw >/dev/null 2>&1; then
  echo "  (îți poate cere parola pentru sudo)"
  for port in "$API_PORT" "$EXPO_PORT"; do
    sudo ufw allow from "$SUBNET" to any port "$port" proto tcp >/dev/null
  done
  echo "$SUBNET" >"$RUN/ufw-subnet" # ca stop.sh să știe ce reguli să scoată
  ok "reguli adăugate"
else
  warn "ufw nu e instalat; sar peste firewall"
fi

# ---- 3. Docker: PostgreSQL (+ OSRM) ----
step "Pornesc baza de date"
cd "$BACKEND"
docker compose up -d db >/dev/null
for _ in $(seq 1 60); do
  status="$(docker inspect -f '{{.State.Health.Status}}' rovelo-db 2>/dev/null || echo starting)"
  [ "$status" = "healthy" ] && break
  sleep 1
done
[ "$status" = "healthy" ] || die "PostgreSQL nu a pornit. Vezi: cd backend && docker compose logs db"
ok "PostgreSQL gata"

if compgen -G "$BACKEND/data/osm/*.osrm*" >/dev/null; then
  docker compose up -d osrm >/dev/null && ok "OSRM (rutare pe jos) pornit"
else
  warn "OSRM nu e pregătit (scripts/prepare-routing.sh); backend-ul folosește serverul public"
fi

# ---- 4. Backend-ul ----
step "Pornesc backend-ul"
health() { curl -sf -m 3 "http://127.0.0.1:$API_PORT/api/health" >/dev/null 2>&1; }
if health; then
  ok "rula deja pe portul $API_PORT"
else
  # setsid: backend-ul are grupul lui de procese, ca stop.sh să-l poată opri cu tot cu Java
  setsid nohup mvn -q spring-boot:run >"$RUN/backend.log" 2>&1 </dev/null &
  echo $! >"$RUN/backend.pid"
  printf '  aștept să pornească'
  for _ in $(seq 1 180); do
    health && break
    if ! kill -0 "$(cat "$RUN/backend.pid")" 2>/dev/null; then
      echo
      tail -n 30 "$RUN/backend.log" >&2
      die "Backend-ul s-a oprit la pornire (log complet: .run/backend.log)."
    fi
    printf '.'
    sleep 1
  done
  echo
  health || die "Backend-ul nu răspunde după 3 minute. Vezi .run/backend.log"
  ok "backend pe http://$IP:$API_PORT (log: .run/backend.log)"
fi

# ---- 5. Expo ----
step "Pornesc Expo"
cd "$MOBILE"
# un Expo vechi rămas pe port: îl oprim, altfel întreabă de portul 8082 (blocat de firewall)
if pgrep -f "expo start" >/dev/null 2>&1; then
  pkill -f "expo start" || true
  sleep 1
  ok "am oprit un Expo vechi"
fi
if [ ! -d node_modules ]; then
  echo "  instalez pachetele (prima dată)…"
  npm install --no-audit --no-fund
fi

cat <<EOF

  Rovelo pornit
    API      http://$IP:$API_PORT
    Expo     exp://$IP:$EXPO_PORT  (scanează codul QR cu Expo Go)
    Loguri   .run/backend.log

  Ctrl+C oprește Expo; ./stop.sh oprește tot (backend, Docker, firewall).

EOF
REACT_NATIVE_PACKAGER_HOSTNAME="$IP" exec npx expo start --lan -c --port "$EXPO_PORT"
