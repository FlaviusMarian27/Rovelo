#!/usr/bin/env bash
# Oprește tot ce a pornit ./start.sh:
#   Expo, backend-ul Spring Boot, containerele Docker (PostgreSQL, OSRM)
#   și regulile de firewall adăugate pentru rețeaua locală.
# Datele din baza de date rămân (volumul Docker nu se șterge).
set -uo pipefail

ROOT="$(cd "$(dirname "$0")" && pwd)"
BACKEND="$ROOT/backend"
RUN="$ROOT/.run"
API_PORT=8080
EXPO_PORT=8081

step() { printf '\n\033[1;31m▸ %s\033[0m\n' "$*"; }
ok() { printf '  \033[32m✓\033[0m %s\n' "$*"; }
warn() { printf '  \033[33m!\033[0m %s\n' "$*"; }

# ---- Expo ----
step "Opresc Expo"
if pgrep -f "expo start" >/dev/null 2>&1; then
  pkill -f "expo start"
  ok "oprit"
else
  ok "nu rula"
fi

# ---- Backend ----
step "Opresc backend-ul"
stopped=false
if [ -f "$RUN/backend.pid" ]; then
  pid="$(cat "$RUN/backend.pid")"
  if kill -0 "$pid" 2>/dev/null; then
    # tot grupul de procese: mvn + Java-ul pornit de el
    kill -TERM -- "-$pid" 2>/dev/null || kill -TERM "$pid" 2>/dev/null
    for _ in $(seq 1 20); do
      kill -0 "$pid" 2>/dev/null || break
      sleep 0.5
    done
    kill -KILL -- "-$pid" 2>/dev/null || true
    stopped=true
  fi
  rm -f "$RUN/backend.pid"
fi
# pornit de mână (mvn spring-boot:run în alt terminal)? îl găsim după clasa principală
if pgrep -f "ro.rovelo.backend.RoveloApplication" >/dev/null 2>&1; then
  pkill -f "ro.rovelo.backend.RoveloApplication"
  pkill -f "spring-boot:run" 2>/dev/null || true
  stopped=true
fi
$stopped && ok "oprit" || ok "nu rula"

# ---- Docker ----
step "Opresc containerele (datele rămân)"
if command -v docker >/dev/null 2>&1 && docker info >/dev/null 2>&1; then
  (cd "$BACKEND" && docker compose stop >/dev/null 2>&1) && ok "PostgreSQL și OSRM oprite"
else
  warn "Docker nu rulează; nimic de oprit"
fi

# ---- Firewall ----
step "Închid porturile din firewall"
if command -v ufw >/dev/null 2>&1; then
  if [ -f "$RUN/ufw-subnet" ]; then
    subnet="$(cat "$RUN/ufw-subnet")"
    echo "  (îți poate cere parola pentru sudo)"
    for port in "$API_PORT" "$EXPO_PORT"; do
      sudo ufw delete allow from "$subnet" to any port "$port" proto tcp >/dev/null 2>&1 || true
    done
    rm -f "$RUN/ufw-subnet"
    ok "regulile pentru $subnet au fost scoase"
  else
    ok "nicio regulă adăugată de start.sh"
  fi
else
  ok "ufw nu e instalat"
fi

printf '\n  Rovelo oprit. Pornești din nou cu ./start.sh\n\n'
