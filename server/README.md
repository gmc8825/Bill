# Bill API

ASP.NET Core 10 API for the Bill ledger. The API uses PostgreSQL and persistent HttpOnly cookies.

## Environment

- `DATABASE_URL`: PostgreSQL connection string (or Render-style `postgresql://user:password@host:port/database` URL).
- `FRONTEND_ORIGIN`: exact browser origin, initially `https://gmc8825.github.io`.

The first deployment must apply the EF Core schema. From this directory:

```powershell
dotnet tool install --global dotnet-ef --version 10.0.0
dotnet ef migrations add InitialCreate --project Bill.Api
dotnet ef database update --project Bill.Api
```

For production, run migrations as a controlled deployment step rather than automatically on every application start.

## Endpoints

- `POST /api/auth/register` — username/password registration.
- `POST /api/auth/login` — creates a persistent session; a later login invalidates the previous device session.
- `POST /api/auth/logout`, `GET /api/auth/me`.
- `GET /api/ledger`, `POST /api/ledger`, `DELETE /api/ledger/{id}`.
- `PUT /api/settings` — account-specific opening balance.

All ledger and settings endpoints require authentication and scope queries by the authenticated user ID.