# Rovelo backend

Spring Boot 4.1 (Java 21) + PostgreSQL 17 în Docker. Auth cu JWT (HS256), parole BCrypt.

## Prima dată
```bash
cd backend
cp .env.example .env        # schimbă POSTGRES_PASSWORD și JWT_SECRET în .env
docker compose up -d        # pornește PostgreSQL
mvn spring-boot:run         # pornește serverul pe portul 8080
```
`JWT_SECRET`: minim 32 de caractere, ex. `openssl rand -base64 48`.

## Locurile din OpenStreetMap (pentru generarea de rute)
Generarea de rute caută locuri (muzee, biserici, cafenele, parcuri…) în tabela `places`,
importată o dată din OpenStreetMap. Pentru zone neimportate încearcă serverele publice Overpass,
care sunt adesea lente sau ocupate.

```bash
sudo apt install osmium-tool        # o singură dată
cd backend
./scripts/import-places.sh          # România: descarcă ~300 MB, filtrează, importă
```
Scriptul pornește apoi serverul ca de obicei. Fișierele OSM stau în `backend/data/` (nu intră în git).
Verificare: `docker exec -it rovelo-db psql -U rovelo -d rovelo -c 'select kind, count(*) from places group by kind;'`

## Rutare pe jos (drumul pe străzi)
Minutele și metrii dintre opriri și linia de pe hartă vin de la OSRM. Întâi încearcă serverul
nostru din Docker, apoi pe cel public al comunității OSM. Dacă niciunul nu merge, aplicația
păstrează estimarea (linie dreaptă × 1.3).

```bash
cd backend
./scripts/prepare-routing.sh        # o singură dată, ~10–15 min (folosește harta de la import-places)
docker compose up -d osrm           # apoi pornește odată cu baza: docker compose start
```

## Rovi (asistentul AI)
Rovi folosește un model AI prin API „compatibil OpenAI”, implicit Gemini (Google AI Studio, nivel gratuit).
Cheia o faci pe https://aistudio.google.com/apikey și o pui în `backend/.env` (vezi `.env.example`):
`AI_BASE_URL`, `AI_API_KEY`, `AI_MODEL`, `AI_TIMEOUT_SECONDS`. Fără cheie, chatul răspunde „Rovi nu e configurat”.
Modelul poate folosi două unelte pe datele noastre: `search_places` (tabela `places`) și `plan_walk`
(generatorul de rute). Limită: 8 mesaje / minut / IP.

## Endpoint-uri
| Metodă | Cale                  | Auth   | Ce face                                        |
|--------|-----------------------|--------|------------------------------------------------|
| GET    | `/api/health`         | –      | serverul rulează + conexiunea la DB            |
| POST   | `/api/auth/register`  | –      | `{firstName, lastName, email, password}` → `{token, user}` |
| POST   | `/api/auth/login`     | –      | `{email, password}` → `{token, user}`          |
| GET    | `/api/me`             | Bearer | contul logat                                   |
| PUT    | `/api/me`             | Bearer | `{firstName, lastName, nickname?, bio?, email}` → contul actualizat |
| PUT    | `/api/me/preferences` | Bearer | `{theme: system\|light\|dark}` → contul actualizat |
| DELETE | `/api/me`             | Bearer | șterge contul (și rutele salvate)              |
| POST   | `/api/routes/generate` | –     | `{start:{latitude,longitude}, duration: 1h\|2h\|3h+, interests:[...]}` → `{stops:[{id,name,kind,coord,visitMinutes}], totalMinutes}` (locuri reale din OpenStreetMap) |
| POST   | `/api/routes/walk`    | –      | `{points:[coord,...]}` → `{legs:[{meters,walkMinutes}], path, waypoints}` (drumul pe jos, OSRM) |
| POST   | `/api/assistant/chat` | –      | `{messages:[{role,text}], city:{name,coord}, location?, lang}` → `{reply, route?, places?}` (Rovi) |
| POST   | `/api/assistant/story` | –      | `{id, lang, city?}` → `{story, tip?, source: wikipedia\|ai}` (povestea unui loc, după Wikipedia când există) |
| POST   | `/api/assistant/replan` | –     | `{lateMin, stops:[{id,name,kind,visitMinutes,savesMinutes}], interests, lang}` → `{remove:[id], reason}` (Rovi alege ce scoatem când întârzii) |
| POST   | `/api/assistant/recognize` | –   | `{image (JPEG base64), location?, city:{name,coord}, lang}` → `{place}` sau 404 (Scan: ce clădire e în poză, dintre locurile din jur) |
| GET    | `/api/explore`        | –      | `?lat&lon&radius&kinds=cafe,bar` sau `?lat&lon&q=catedrala` → locuri din `places` |
| GET    | `/api/explore/place`  | –      | `?id=osm:way/123` → `{id, name, kind, coord, visitMinutes, details}` („Despre loc”: an, arhitect, stil, monument, program, adresă din OSM) |
| GET    | `/api/routes`         | Bearer | rutele salvate, cele mai noi primele           |
| POST   | `/api/routes`         | Bearer | body = ruta (JSON) → `{id, savedAt, route}`    |
| DELETE | `/api/routes/{id}`    | Bearer | șterge o rută salvată (doar a ta)              |
| GET    | `/api/places`         | Bearer | locurile salvate, cele mai noi primele         |
| PUT    | `/api/places/{key}`   | Bearer | body = locul (JSON); salvează / actualizează   |
| DELETE | `/api/places/{key}`   | Bearer | scoate locul din salvate                       |

`user` = `{id, firstName, lastName, nickname, bio, email, theme}`. Nickname-ul e unic (3–30: litere, cifre, `.` `_`, salvat cu litere mici), bio max 160 caractere.

Erorile sunt JSON: `{"error": "..."}`, plus `"fields"` la validare.
Coduri: 400 date invalide, 401 fără token / token invalid / parolă greșită, 409 email deja folosit.

## Test rapid cu curl
```bash
# health
curl http://localhost:8080/api/health

# register (o singură dată per email)
curl -X POST http://localhost:8080/api/auth/register \
  -H 'Content-Type: application/json' \
  -d '{"firstName":"Flavius","lastName":"Marian","email":"demo@rovelo.app","password":"rovelo123"}'

# generează o rută (merge și fără token), din Piața Victoriei, Timișoara
curl -X POST http://localhost:8080/api/routes/generate \
  -H 'Content-Type: application/json' \
  -d '{"start":{"latitude":45.7537,"longitude":21.2257},"duration":"2h","interests":["architecture","history"]}'

# login → copiază "token" din răspuns
curl -X POST http://localhost:8080/api/auth/login \
  -H 'Content-Type: application/json' \
  -d '{"email":"demo@rovelo.app","password":"rovelo123"}'

# contul meu
TOKEN=<token-ul de mai sus>
curl http://localhost:8080/api/me -H "Authorization: Bearer $TOKEN"

# salvează o rută, apoi listează
curl -X POST http://localhost:8080/api/routes -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"id":"r-test","title":"Test route","stops":[]}'
curl http://localhost:8080/api/routes -H "Authorization: Bearer $TOKEN"
```
De pe telefon (aceeași rețea): `http://<IP-laptop>:8080/...` (IP-ul din `hostname -I`).

## Baza de date
Tabelele le creează Hibernate la pornire (`ddl-auto: update`). Ca să te uiți în ea:
```bash
docker exec -it rovelo-db psql -U rovelo -d rovelo -c 'select id, first_name, last_name, nickname, email, theme from users;'
docker exec -it rovelo-db psql -U rovelo -d rovelo -c 'select id, user_id, saved_at, left(route_json, 60) from saved_routes;'
docker exec -it rovelo-db psql -U rovelo -d rovelo -c 'select place_key, saved_at, left(place_json, 60) from saved_places;'
```
