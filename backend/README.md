# CloudLedger API

ASP.NET Core 10 API for the Bill / CloudLedger GitHub Pages frontend.

## Render deployment
- Create a **Web Service** from this repository.
- Runtime: Docker.
- Dockerfile Path: `backend/CloudLedger.Api/Dockerfile`.
- Add environment variables:
  - `DATABASE_URL`: Npgsql connection string (not the postgres:// URI). Use the Neon host, port, database, username, password and `SSL Mode=Require;Channel Binding=Require`.
  - `JWT_SECRET`: random secret with at least 32 UTF-8 bytes.
- Health check path: `/health`.

## API
- `POST /api/auth/register` with `{"username":"...","password":"..."}`
- `POST /api/auth/login` with the same shape.
- `GET /api/ledger` with `Authorization: Bearer <token>`
- `PUT /api/ledger` with `Authorization: Bearer <token>` and `{"openingBalance":0,"records":[]}`

The API stores each account's opening balance and complete record array independently. A later successful PUT replaces the previous snapshot (last write wins).
