# LinguaLink backend

Node.js + Express + WebSocket server for LinguaLink, with translation through the NVIDIA API.

See the [main README](../README.md) for setup, environment variables, the API and WebSocket reference, test cases and deployment.

Quick start:

```bash
npm install
npx prisma migrate dev
npm run dev                  # http://localhost:3000
npm run test:translation     # live translation tests (needs NVIDIA_API_KEY in .env)
```
