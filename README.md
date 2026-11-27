# SmallWizzard collaboration server

This Node.js service hosts Hocuspocus WebSockets for `class:<class_id>` Yjs
documents. Django remains responsible for user access checks and for reading
and writing the `YjsContent` record.

## Requirements

- Node.js 22 or newer
- The Django API reachable from this service
- Matching `COLLABORATION_SERVICE_TOKEN` values in Django and this service

## Configure and run

```powershell
Copy-Item .env.example .env
npm install
npm start
```

Set these values in `.env`:

- `DJANGO_API_BASE_URL`: Django origin, for example `http://localhost:8000`
- `COLLABORATION_SERVICE_TOKEN`: the shared secret used by Django's state API
- `PORT`: WebSocket port (default `1234`)
- `HOST`: bind address (default `0.0.0.0`)

The React Hocuspocus provider must connect to this service and supply the
user's JWT as its `token`. The server validates document names against
`class:<class_id>`, then POSTs to Django's
`/api/classes/v1/<class_id>/yjs-content/` with `Authorization: Bearer <JWT>`.
Non-success responses reject authentication. The successful JSON response
must contain the exact `document_name` and a non-empty `yjs_content_id`.

After authorization, the Hocuspocus database extension loads and stores the
Yjs state through Django:

- `GET /api/classes/v1/<class_id>/yjs-content/state/` with
  `X-Collaboration-Service-Key`; response JSON contains base64 `state`.
- `PUT` to the same URL and header with JSON `{ "state": "<base64>" }`.

The Django state endpoints should reject invalid service keys, scope every
operation to the class ID, and return non-2xx statuses on failure. The POST
endpoint should independently enforce the tutor/student and notebook checks.

Run the integration tests with `npm test`.
