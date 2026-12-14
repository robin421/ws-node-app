# ws-node-app

Small Node.js web app. Listens on port 8080.

- `GET /` returns `ok`
- `GET /sub?token=...` returns a base64-encoded subscription
- `/ws` accepts WebSocket connections

Configuration via environment variables: `UUID`, `SUB_TOKEN`, `DOMAIN_US`, `DOMAIN_SG`.

Run: `npm install && npm start`
