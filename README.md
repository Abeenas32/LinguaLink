# LinguaLink

**Real-time chat where everyone writes in their own language.**

LinguaLink is a full-stack chat app that translates every message before it reaches the other person. A user in Madrid types *"¿Dónde está la biblioteca?"* and their friend in London reads *"Where is the library?"*. The friend replies in English, and it arrives in Spanish. Nobody picks a language per message: each user sets their language once and the backend handles the rest.

---

## Table of contents

- [Features](#features)
- [Tech stack](#tech-stack)
- [How it works](#how-it-works)
- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Environment variables](#environment-variables)
- [Translation engine](#translation-engine)
- [REST API reference](#rest-api-reference)
- [WebSocket protocol](#websocket-protocol)
- [Data model](#data-model)
- [Testing](#testing)
- [Deployment](#deployment)
- [Development workflow](#development-workflow)
- [Known issues and roadmap](#known-issues-and-roadmap)
- [Troubleshooting](#troubleshooting)

---

## Features

- **Automatic two-way translation.** Each user reads every message in their own language.
- **Real-time delivery** over WebSockets, with typing indicators and join/leave events.
- **Fast translation (~0.3–0.7s per message)** using NVIDIA's hosted Riva Translate model. Nothing runs locally and there's no model to download.
- **10 languages:** English, Spanish, French, German, Arabic, Portuguese, Korean, Japanese, Russian, Chinese (Simplified).
- **Group chats:** a message is translated for every receiver in parallel.
- **Translations are stored**, so chat history loads instantly in the reader's language.
- **Graceful fallback:** if translation fails, the receiver still gets the original text.
- **JWT authentication** for both the REST API and the WebSocket connection.
- **User search** by username to start a conversation.

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, TypeScript, Vite, Tailwind CSS, shadcn/ui, Framer Motion, React Router, TanStack Query |
| Backend | Node.js 22, Express 5, TypeScript, `ws` (WebSocket server) |
| Database | PostgreSQL with Prisma ORM |
| Auth | JWT (`jsonwebtoken`), passwords hashed with `bcrypt` (12 rounds) |
| Validation | Zod, `sanitize-html` |
| Translation | NVIDIA API: `nvidia/riva-translate-4b-instruct-v2` (OpenAI-compatible chat completions) |
| Security | Helmet, CORS restricted to `CLIENT_URL` |
| Deployment | Docker (multi-stage build) |

## How it works

### Architecture

```mermaid
flowchart LR
    subgraph Browser
        FE[React app<br/>Vite :8080]
    end
    subgraph Backend [Node.js backend :3000]
        REST[Express REST API<br/>/auth /users /chat]
        WS[WebSocket server<br/>path /chat]
        TS[Translation service]
    end
    DB[(PostgreSQL)]
    NV[NVIDIA API<br/>Riva Translate]

    FE -- HTTP + JWT --> REST
    FE -- WebSocket ?token=JWT --> WS
    REST --> DB
    WS --> DB
    WS --> TS
    TS -- HTTPS --> NV
```

### Message flow

What happens when Alice (English) sends a message to Bruno (Spanish):

```mermaid
sequenceDiagram
    participant A as Alice (en)
    participant S as Backend (WebSocket)
    participant DB as PostgreSQL
    participant N as NVIDIA API
    participant B as Bruno (es)

    A->>S: send-message { roomId, text: "Where is the library?" }
    S->>S: Verify JWT and room membership
    S->>DB: Save original message
    S-->>A: message-sent (original text, shown instantly)
    S->>N: Translate en → es (one call per receiver, in parallel)
    N-->>S: "¿Dónde está la biblioteca?"
    S->>DB: Store translatedText on the message
    S-->>B: new-message (translated text)
    Note over S,B: If Bruno is offline, the translation is stored<br/>and shown when he opens the chat history.
```

Key points:
1. The **sender sees their message immediately**. Translation never delays their own view.
2. **Each receiver** gets the message translated into *their* language. Receivers who share the sender's language skip translation.
3. If translation fails (timeout, rate limit, API down), the receiver gets the **original text** and the message is still delivered.
4. In chat history (`GET /chat/rooms/:roomId/messages`), the sender sees their original text and everyone else sees the stored translation.

## Project structure

```
LinguaLink/
├── backend/
│   ├── prisma/
│   │   ├── schema.prisma          # User, ChatRoom, Message models
│   │   └── migrations/            # SQL migrations
│   ├── scripts/
│   │   └── test-translation.ts    # Live translation test suite
│   ├── src/
│   │   ├── app.ts                 # Entry point: HTTP + WebSocket server
│   │   ├── server.ts              # Express app, middleware, /health
│   │   ├── controller/            # login, register, user search
│   │   ├── middleware/            # JWT auth, Zod validation
│   │   ├── route/                 # /auth, /users, /chat routers
│   │   ├── services/
│   │   │   ├── translation.service.ts   # NVIDIA translation client
│   │   │   ├── chat.service.ts          # Rooms and access checks
│   │   │   ├── message.service.ts       # Message queries
│   │   │   └── ...
│   │   ├── utils/                 # jwt, prisma client, supportedLanguage, sendResponse
│   │   ├── validators/            # Zod schemas (login, register)
│   │   └── websocket/index.ts     # Real-time chat and translation fan-out
│   ├── dockerfile
│   └── package.json
└── frontend/lingualinkfrtnd/
    ├── src/
    │   ├── pages/                 # Index, Login, Signup, Dashboard, ChatRoom, Settings
    │   ├── context/               # AuthContext, ChatContext
    │   ├── lib/api.ts             # REST client
    │   ├── lib/websocket.ts       # WebSocket client
    │   └── components/ui/         # shadcn/ui components
    ├── vite.config.ts             # Dev server on port 8080
    └── package.json
```

## Getting started

### Prerequisites

- **Node.js 22.x**
- **PostgreSQL 14+**, local or hosted (Neon, Supabase, Railway, etc.)
- **An NVIDIA API key** from [build.nvidia.com](https://build.nvidia.com). Open any model, click **Get API Key**. Keys start with `nvapi-`.

### 1. Clone

```bash
git clone <your-repo-url> LinguaLink
cd LinguaLink
```

### 2. Backend

```bash
cd backend
npm install
```

Create `backend/.env` (see [Environment variables](#environment-variables)):

```env
DATABASE_URL=postgresql://user:password@localhost:5432/lingualink
ACCESS_TOKEN_SECRET=<a-long-random-string>
PORT=3000
NODE_ENV=development
CLIENT_URL=http://localhost:8080

NVIDIA_API_KEY=nvapi-...
NVIDIA_MODEL=nvidia/riva-translate-4b-instruct-v2
```

> ⚠️ The NVIDIA key belongs in **`backend/.env` only**. Never put it in the frontend `.env`: Vite bundles frontend env values into JavaScript that anyone can read in the browser.

Set up the database and start the dev server:

```bash
npx prisma migrate dev     # creates tables and generates the Prisma client
npm run dev                # http://localhost:3000, restarts on file changes
```

You should see:

```
✅ Server running on port 3000
✅ Translation via NVIDIA (nvidia/riva-translate-4b-instruct-v2) ready
✨ LinguaLink is fully operational!
```

Check it: open http://localhost:3000/health. It should report `"translation": "ready"`.

### 3. Frontend

```bash
cd frontend/lingualinkfrtnd
npm install
```

Create `frontend/lingualinkfrtnd/.env`:

```env
VITE_API_URL=http://localhost:3000
VITE_WS_URL=ws://localhost:3000
```

```bash
npm run dev                # http://localhost:8080
```

### 4. Try it

1. Open http://localhost:8080 and sign up as **Alice** with language **English**.
2. In a private/incognito window, sign up as **Bruno** with language **Spanish**.
3. Log in as both. From Alice's dashboard, search for Bruno's username and start a chat.
4. Alice types *"Where is the library?"* and Bruno sees *"¿Dónde está la biblioteca?"*.

## Environment variables

### Backend (`backend/.env`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `DATABASE_URL` | ✅ | | PostgreSQL connection string |
| `ACCESS_TOKEN_SECRET` | ✅ | | Secret for signing JWTs. Use a long random string. |
| `NVIDIA_API_KEY` | ✅ | | NVIDIA API key (`nvapi-...`). Without it, messages are delivered untranslated. |
| `PORT` | | `3000` | HTTP and WebSocket port |
| `NODE_ENV` | | | `development` or `production` |
| `CLIENT_URL` | | `http://localhost:8080` | Frontend origin allowed by CORS |
| `NVIDIA_MODEL` | | `nvidia/riva-translate-4b-instruct-v2` | Translation model (see [below](#switching-models)) |
| `NVIDIA_BASE_URL` | | `https://integrate.api.nvidia.com/v1` | NVIDIA API base URL |
| `TRANSLATION_TIMEOUT_MS` | | `10000` | Maximum time for one translation, including retries |

### Frontend (`frontend/lingualinkfrtnd/.env`)

| Variable | Example | Description |
|---|---|---|
| `VITE_API_URL` | `http://localhost:3000` | Backend REST base URL |
| `VITE_WS_URL` | `ws://localhost:3000` | Backend WebSocket base URL (`wss://` in production) |

## Translation engine

Translation lives in [`backend/src/services/translation.service.ts`](backend/src/services/translation.service.ts).

### How it works

- Calls NVIDIA's OpenAI-compatible endpoint `POST /v1/chat/completions` with model **`nvidia/riva-translate-4b-instruct-v2`**, a model built for translation.
- Riva expects a **language-pair tag** as the system message (e.g. `en-es`, `en-zh-cn`) and the text as the user message. A plain-English instruction makes it reply in the wrong language.
- Riva translates **to or from English**. For two non-English languages (e.g. French → German), the service **goes through English**: `fr → en → de`. That's two calls, ~0.6–0.7s total.
- **Rate limits and server errors** (HTTP 429/5xx) are retried up to 3 times with backoff, within `TRANSLATION_TIMEOUT_MS`.
- On any failure, `translateText` returns `{ success: false, translatedText: <original>, error }`, so callers always have text to show.

| Error message | Cause |
|---|---|
| `Translation timeout` | No response within `TRANSLATION_TIMEOUT_MS` |
| `Invalid NVIDIA API key` | HTTP 401/403 |
| `Translation rate limited` | HTTP 429 after all retries |
| `Translation model unavailable` | HTTP 404/410: model retired or not enabled for your key |
| `Unsupported language` | Language code not in `SUPPORTED_LANGUAGES` |
| `Translation service not ready` | `NVIDIA_API_KEY` not set |

### Supported languages

Defined in [`backend/src/utils/supportedLanguage.ts`](backend/src/utils/supportedLanguage.ts):

| Code | Language | Code | Language |
|---|---|---|---|
| `en` | English | `pt` | Portuguese |
| `es` | Spanish | `ko` | Korean |
| `fr` | French | `ja` | Japanese |
| `de` | German | `ru` | Russian |
| `ar` | Arabic | `zh` | Chinese (Simplified) |

To add a language, add it to `SUPPORTED_LANGUAGES`, check that Riva supports it, and add it to the frontend language lists in `Signup.tsx` and `Settings.tsx`.

### Switching models

Set `NVIDIA_MODEL` to any chat model your key can use. Models other than Riva get a normal "translate from X to Y, reply with only the translation" prompt, and Nemotron models get reasoning turned off for speed. To list the models your key can use:

```bash
curl -s https://integrate.api.nvidia.com/v1/models -H "Authorization: Bearer $NVIDIA_API_KEY"
```

> NVIDIA retires models over time. If translations suddenly fail with `Translation model unavailable`, pick a current model from that list.

## REST API reference

Base URL: `http://localhost:3000`. Every response has the same shape:

```json
{ "success": true, "message": "…", "data": { } }
```

Protected routes need `Authorization: Bearer <token>`. Tokens expire after **1 hour**.

### Health

| Method | Path | Auth | Description |
|---|---|---|---|
| GET | `/` | | API running check |
| GET | `/health` | | Server status, plus `translation: "ready" \| "not_configured"` |

### Auth and users

| Method | Path | Auth | Body / query | Description |
|---|---|---|---|---|
| POST | `/users/register` | | `{ firstName, lastName, email, password, language }` | Create an account. Username is the part of the email before `@`. |
| POST | `/auth/login` | | `{ email, password }` | Returns `{ token, user }` |
| GET | `/users/search` | | `?q=<username>` | Up to 4 users whose username contains `q` (case-insensitive) |

Registration rules (Zod, strict: extra fields are rejected):
- `firstName`, `lastName`: 2–50 characters
- `email`: valid email, unique
- `password`: at least 6 characters, with at least one lowercase letter, one uppercase letter, one number and one special character
- `language`: a language code such as `es`. It isn't checked against the supported list, so an unsupported code means that user's messages aren't translated.

### Chat (all require a JWT)

| Method | Path | Body | Description |
|---|---|---|---|
| POST | `/chat/rooms` | `{ userIds: string[] }` | Create a room with these users plus you. **Returns the existing room** if one already has exactly these members. |
| GET | `/chat/rooms` | | Your rooms |
| GET | `/chat/users/:userId/rooms` | | Rooms for a user |
| GET | `/chat/rooms/:roomId` | | Room details (403 if you're not a member) |
| GET | `/chat/rooms/:roomId/messages` | | Message history. You see your own messages in the original and others' in your language. |
| POST | `/chat/rooms/:roomId/messages` | `{ text }` | Send a message over HTTP. Saved but **not translated or broadcast**; use the WebSocket for real chat. |

## WebSocket protocol

Connect to `ws://localhost:3000/chat?token=<JWT>`. All frames are JSON.

### Client → server

| `type` | Payload | Description |
|---|---|---|
| `join-room` | `{ roomId }` | Join a room (must be a member) |
| `send-message` | `{ roomId, text }` | Send a message. It's translated for each receiver. |
| `typing` / `stop-typing` | `{ roomId }` | Typing indicator for others in the room |
| `leave-room` | `{ roomId }` | Leave the room |
| `ping` | | Keep-alive; the server replies `pong` |

### Server → client

| `type` | Description |
|---|---|
| `connected` | Auth succeeded; includes `userId` and `language` |
| `joined-room` | Joined; includes room details |
| `message-sent` | Confirmation to the sender, with the original text |
| `new-message` | Message for a receiver, with `translatedText`, `translationSuccess`, `translationError` |
| `user-typing` / `user-stop-typing` | Another user's typing state |
| `left-room` / `user-left` | Leave events |
| `pong` | Reply to `ping` |
| `error` | `{ message, code }`; see codes below |

Error codes: `AUTH_MISSING_TOKEN`, `AUTH_INVALID_TOKEN` (socket closed with code 4001), `CONNECTION_ERROR`, `AUTH_REQUIRED`, `MISSING_ROOM_ID`, `ACCESS_DENIED`, `ROOM_NOT_FOUND`, `MISSING_FIELDS`, `NOT_ROOM_MEMBER`, `NO_RECEIVERS`, `SEND_MESSAGE_ERROR`, `UNKNOWN_TYPE`, `PROCESSING_ERROR`.

The server pings every client every 30 seconds and drops connections that don't answer.

## Data model

```mermaid
erDiagram
    User }o--o{ ChatRoom : "member of"
    User ||--o{ Message : sends
    ChatRoom ||--o{ Message : contains

    User {
        string id PK "uuid"
        string username UK
        string email UK
        string password "bcrypt hash"
        string firstName
        string lastName
        string language "default en"
    }
    ChatRoom {
        string id PK "cuid"
        datetime createdAt
        datetime updatedAt
    }
    Message {
        string id PK "cuid"
        string text "original text"
        string translatedText "receiver's language"
        string roomId FK
        string senderId FK
        datetime createdAt
    }
```

## Testing

### 1. Automated: translation suite (live)

A script runs real translations against the NVIDIA API and checks each result:

```bash
cd backend
npm run test:translation
```

It needs `NVIDIA_API_KEY` in `backend/.env`, makes about 30 API calls, and exits with code 1 if any test fails. Latest run, all passing:

| # | Test case | Input | Output | Time |
|---|---|---|---|---|
| T1 | en → es | Hey! Are we still meeting tomorrow at 5pm? 😊 | Oye, ¿sigues reuniéndonos mañana a las 5 de la tarde? 😊 | 652ms |
| T2 | en → fr | *(same)* | Hey ! On se retrouve encore demain à 17h ? 😊 | 404ms |
| T3 | en → de | *(same)* | Hey! Treffen wir uns morgen um 17 Uhr? 😊 | 416ms |
| T4 | en → ar | *(same)* | اهلا! هل سنلتقي غدا في الساعة 5 مساءً؟ 😊 | 457ms |
| T5 | en → pt | *(same)* | Ei! Ainda vamos nos encontrar amanhã às 17h? 😊 | 455ms |
| T6 | en → ko | *(same)* | 야! 내일 오후 5시에 여전히 만나기로 한 거야? 😊 | 431ms |
| T7 | en → ja | *(same)* | やあ！明日は5時に会う予定だよね？😊 | 442ms |
| T8 | en → ru | *(same)* | Эй! Мы все еще встречаемся завтра в 17:00? 😊 | 485ms |
| T9 | en → zh | *(same)* | 嘿! 我们明天下午5点还要见面吗? 😊 | 475ms |
| T10 | es → en | ¿Dónde está la biblioteca? | Where is the library? | 294ms |
| T11 | ja → en | 明日は雨が降るそうです。 | It's going to rain tomorrow. | 316ms |
| T12 | zh → en | 我今天很忙，晚点聊。 | I'm busy today, let's talk later. | 465ms |
| T13 | fr → de *(via English)* | Bonjour, je m'appelle Marie. | Hallo, mein Name ist Marie. | 683ms |
| T14 | es → zh *(via English)* | Hola amigo, ¿qué tal? | 你好,朋友,你好吗? | 696ms |
| T15 | URLs and names kept | Check https://example.com and call Ram at 9pm | Comprueba https://example.com y llama a Ram a las 21:00 horas. | 503ms |
| T16 | Same language | hello (en → en) | hello (no API call) | 1ms |
| T17 | Empty text | `"   "` | rejected: `Empty text provided` | 0ms |
| T18 | Unsupported language | hi (en → xx) | rejected: `Unsupported language` | 0ms |
| T19 | Group fan-out (9 receivers at once) | Good morning everyone | 9/9 translated | 518ms |

### 2. Manual: REST API

Start the backend (`npm run dev`), then run these in Git Bash or any shell with `curl`.

```bash
API=http://localhost:3000

# Register two users
curl -s -X POST $API/users/register -H "Content-Type: application/json" \
  -d '{"firstName":"Alice","lastName":"Smith","email":"alice@test.com","password":"Passw0rd!","language":"en"}'
curl -s -X POST $API/users/register -H "Content-Type: application/json" \
  -d '{"firstName":"Bruno","lastName":"Diaz","email":"bruno@test.com","password":"Passw0rd!","language":"es"}'

# Log in and save the tokens
TOKEN_A=$(curl -s -X POST $API/auth/login -H "Content-Type: application/json" \
  -d '{"email":"alice@test.com","password":"Passw0rd!"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.token')
TOKEN_B=$(curl -s -X POST $API/auth/login -H "Content-Type: application/json" \
  -d '{"email":"bruno@test.com","password":"Passw0rd!"}' | node -pe 'JSON.parse(require("fs").readFileSync(0)).data.token')

# Find Bruno and create a room
curl -s "$API/users/search?q=bruno"
curl -s -X POST $API/chat/rooms -H "Authorization: Bearer $TOKEN_A" -H "Content-Type: application/json" \
  -d '{"userIds":["<bruno-id-from-search>"]}'
```

| ID | Test case | Request | Expected |
|---|---|---|---|
| A1 | Health check | `GET /health` | 200, `translation: "ready"` |
| A2 | Register a valid user | `POST /users/register` | 200, user returned without `password` |
| A3 | Duplicate email | Register `alice@test.com` again | 400, `User with this email already exists` |
| A4 | Weak password | `password: "abc"` | 400, Zod validation errors |
| A5 | Unknown field | Add `"role":"admin"` | 400 (strict schema rejects it) |
| A6 | Valid login | `POST /auth/login` | 200, `data.token` and `data.user` |
| A7 | Wrong password | Correct email, wrong password | 400, `Password deosnot match` |
| A8 | Unknown email | `nobody@test.com` | 400, `Email doesnot exists` |
| A9 | Search users | `GET /users/search?q=bru` | 200, includes `bruno` |
| A10 | Search with no matches | `?q=zzzz` | 404, `No users found` |
| A11 | Chat without token | `GET /chat/rooms` with no header | 401, `Access token is required…` |
| A12 | Chat with bad token | `Authorization: Bearer abc` | 401, `Invalid or expired token…` |
| A13 | Create a room | `POST /chat/rooms` `{userIds:[brunoId]}` | 201, room with both users |
| A14 | Create the same room again | Repeat A13 | Same room `id` returned (no duplicate) |
| A15 | Create a room with no users | `{userIds:[]}` | 400 |
| A16 | Open someone else's room | A third user calls `GET /chat/rooms/:roomId` | 403 |
| A17 | History per reader | After chatting (W-tests), `GET /chat/rooms/:roomId/messages` as Alice, then as Bruno | Alice sees her text in English; Bruno sees it in Spanish |

### 3. Manual: WebSocket

Use [`wscat`](https://github.com/websockets/wscat) (`npm i -g wscat`) in two terminals:

```bash
wscat -c "ws://localhost:3000/chat?token=$TOKEN_A"   # terminal 1 (Alice, en)
wscat -c "ws://localhost:3000/chat?token=$TOKEN_B"   # terminal 2 (Bruno, es)
```

In both terminals:

```json
{"type":"join-room","roomId":"<room-id>"}
```

| ID | Test case | Action | Expected |
|---|---|---|---|
| W1 | Connect without a token | `wscat -c ws://localhost:3000/chat` | `error` `AUTH_MISSING_TOKEN`, closed with 4001 |
| W2 | Connect with a bad token | `?token=abc` | `error` `AUTH_INVALID_TOKEN`, closed with 4001 |
| W3 | Valid connect | Alice's token | `connected` with `language: "en"` |
| W4 | Join a room you're not in | `join-room` with someone else's room | `error` `ACCESS_DENIED` |
| W5 | Translated message | Alice: `{"type":"send-message","roomId":"…","text":"Where is the library?"}` | Alice gets `message-sent` (English). Bruno gets `new-message` with `translatedText: "¿Dónde está la biblioteca?"`. |
| W6 | Reverse direction | Bruno sends `"Hola, ¿cómo estás?"` | Alice gets English (`"Hello, how are you?"`) |
| W7 | Missing fields | `{"type":"send-message","roomId":"…"}` | `error` `MISSING_FIELDS` |
| W8 | Typing indicator | Alice: `{"type":"typing","roomId":"…"}` | Bruno gets `user-typing` |
| W9 | Unknown type | `{"type":"dance"}` | `error` `UNKNOWN_TYPE` |
| W10 | Ping | `{"type":"ping"}` | `pong` |
| W11 | Offline receiver | Close Bruno's terminal, Alice sends a message | Alice gets `message-sent`; Bruno sees the translation later through A17 |
| W12 | Translation failure fallback | Set an invalid `NVIDIA_API_KEY`, restart, send a message | Bruno gets the **original** text with `translationSuccess: false` |

### 4. End-to-end (browser)

| ID | Scenario | Steps | Expected |
|---|---|---|---|
| E1 | Sign up | Fill the form, choose Spanish | Account created and redirected |
| E2 | Log in and stay logged in | Log in, refresh the page | Still logged in (token in `localStorage`) |
| E3 | Start a chat | Dashboard → search a username → open chat | Chat room opens at `/chat/:roomId` |
| E4 | Real-time translation | Two browsers with different languages, send messages both ways | Each side reads the other in their own language within ~1s |
| E5 | History | Reload the chat room | Past messages load, translated for the reader |
| E6 | Protected pages | Log out, open `/dashboard` | Redirected to login |
| E7 | Token expiry | Wait over 1 hour, send a message | Auth error; logging in again fixes it |

## Deployment

### Backend with Docker

```bash
cd backend
docker build -t lingualink-backend -f dockerfile .
docker run -p 3000:3000 --env-file .env lingualink-backend
```

Run migrations against the production database once per schema change:

```bash
npx prisma migrate deploy
```

### Hosting checklist (Render, Railway, Fly.io, …)

- [ ] Set **all backend env vars** on the host: `DATABASE_URL`, `ACCESS_TOKEN_SECRET`, `NVIDIA_API_KEY`, `CLIENT_URL` (the deployed frontend URL), `NODE_ENV=production`. `.env` files are not deployed.
- [ ] Build: `npm install && npm run build`. Start: `npm start`.
- [ ] Run `npx prisma migrate deploy`.
- [ ] Frontend: set `VITE_API_URL=https://<backend>` and `VITE_WS_URL=wss://<backend>`, then `npm run build` and serve `dist/`.
- [ ] Open `https://<backend>/health` and confirm `translation: "ready"`.
- [ ] Run `npm run test:translation` locally with the production key to confirm the model is still available.

## Development workflow

```
main ── feature/<name> ── PR ── review ── merge
```

1. Branch from `main`: `git checkout -b feature/<short-name>`.
2. Make the change. Run the backend with `npm run dev` and the frontend with `npm run dev`.
3. Check your work:
   - Backend type-check: `cd backend && npx tsc --noEmit`
   - Frontend lint: `cd frontend/lingualinkfrtnd && npm run lint`
   - If you touched translation: `cd backend && npm run test:translation`
   - Run the relevant manual test cases above (A-, W-, E- tables)
4. If you changed `schema.prisma`: `npx prisma migrate dev --name <change>` and commit the migration folder.
5. Commit with a conventional prefix, as the history already does: `feat:`, `fix:`, `chore:`, `docs:`.
6. Open a pull request to `main`.

**Never commit secrets.** `backend/.env` is git-ignored. Keep API keys out of the frontend `.env` entirely (see [Known issues](#known-issues-and-roadmap)).

### Useful scripts

| Where | Command | What it does |
|---|---|---|
| backend | `npm run dev` | Dev server with auto-restart |
| backend | `npm run build` | `prisma generate` + compile TypeScript to `dist/` |
| backend | `npm start` | Run the compiled server |
| backend | `npm run test:translation` | Live translation test suite |
| backend | `npx prisma studio` | Browse the database in a web UI |
| frontend | `npm run dev` | Vite dev server on :8080 |
| frontend | `npm run build` | Production build to `dist/` |
| frontend | `npm run lint` | ESLint |

## Known issues and roadmap

Found while reviewing the code. These are not fixed yet.

| # | Issue | Impact |
|---|---|---|
| 1 | **Changing language in Settings doesn't reach the server.** The frontend calls `PATCH /users/language`, which doesn't exist, and `updateLanguage` only updates `localStorage`. | Translations keep using the language chosen at signup. |
| 2 | **Signup doesn't log the user in.** `/users/register` returns the user without a token, but the frontend expects `{ token, user }`. | After signing up, the user has to log in. |
| 3 | `GET /users/me` and `GET /users/languages` are called by the frontend but don't exist. | Settings falls back to a hard-coded language list; profile loading fails. |
| 4 | **Group chats store only one `translatedText` per message.** Each receiver's translation overwrites the last one in the database. | Live delivery is correct for everyone, but in chat **history** some group members may see another member's language. A `MessageTranslation(messageId, language, text)` table would fix this. |
| 5 | `/users/search` doesn't require login. | Anyone can list usernames. |
| 6 | `GET /chat/users/:userId/rooms` doesn't check that `:userId` is the caller. | Any logged-in user can list another user's rooms. |
| 7 | The register endpoint sets an `access_token` cookie, but the auth middleware reads `accessToken`. | Cookie auth doesn't work; only the Bearer header does. |
| 8 | JWTs expire after 1 hour and there's no refresh token. | Users are logged out every hour. |
| 9 | `frontend/lingualinkfrtnd/.env` and `backend/dist/` are tracked in git. | Risk of committing secrets; build output in diffs. Add both to `.gitignore` and `git rm --cached` them. |
| 10 | `POST /chat/rooms/:roomId/messages` (HTTP) doesn't translate or broadcast. | Only WebSocket messages are translated. |

**Roadmap ideas:** per-language translation storage (#4), language update endpoint (#1), refresh tokens, automatic language detection, read receipts, message editing/deletion, and automated API/WebSocket tests in CI.

## Troubleshooting

| Symptom | Fix |
|---|---|
| `/health` shows `translation: "not_configured"` | `NVIDIA_API_KEY` is missing from `backend/.env` (not the frontend one). Restart the backend after adding it. |
| Messages arrive untranslated | Check the backend logs for `❌ Translation failed:`, then match the error in the [error table](#how-it-works-1). |
| `Translation model unavailable` | NVIDIA retired the model. List current models (see [Switching models](#switching-models)) and update `NVIDIA_MODEL`. |
| `Translation rate limited` | The free tier limits requests per minute. Wait, or upgrade your NVIDIA plan. |
| Translation comes back in the wrong language | If you changed `NVIDIA_MODEL` to another Riva model, it needs the pair-tag format; keep the default. |
| CORS errors in the browser | `CLIENT_URL` must exactly match the frontend origin (scheme, host and port). |
| WebSocket closes immediately with 4001 | Token missing or expired. Log in again. |
| `PrismaClientInitializationError` | Check `DATABASE_URL` and that PostgreSQL is running, then run `npx prisma migrate dev`. |
| Frontend calls `undefined/auth/login` | `VITE_API_URL` isn't set. Restart `npm run dev` after editing `.env`. |
