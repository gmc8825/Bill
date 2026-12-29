# Bill API

ASP.NET Core 10 API for the Bill ledger. The API uses PostgreSQL and JWT bearer sessions. The browser keeps a 30-day token locally so GitHub Pages-to-Render requests do not depend on third-party cookies.

## Environment

- `DATABASE_URL`: PostgreSQL connection string (or Render-style `postgresql://user:password@host:port/database` URL).
- `FRONTEND_ORIGIN`: exact browser origin, initially `https://gmc8825.github.io`.
- `JWT_SECRET`: random secret of at least 32 bytes; keep it only in Render environment variables.

The API currently creates the initial empty schema on first startup with EF Core `EnsureCreated`. The database should be empty on first deployment. Before introducing schema changes in later versions, add EF Core migrations and replace this bootstrap approach.

## Endpoints

- `POST /api/auth/register` — username/password registration.
- `POST /api/auth/login` — creates a persistent session; a later login invalidates the previous device session.
- `POST /api/auth/logout`, `GET /api/auth/me`.
- `GET /api/ledger`, `POST /api/ledger`, `DELETE /api/ledger/{id}`.
- `PUT /api/settings` — account-specific opening balance.

All ledger and settings endpoints require authentication and scope queries by the authenticated user ID.