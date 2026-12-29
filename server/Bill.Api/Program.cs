using System.Security.Claims;
using Bill.Api.Data;
using Bill.Api.Models;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.EntityFrameworkCore;

var builder = WebApplication.CreateBuilder(args);

var connectionString = Environment.GetEnvironmentVariable("DATABASE_URL")
    ?? builder.Configuration.GetConnectionString("Database")
    ?? throw new InvalidOperationException("Set DATABASE_URL to your PostgreSQL connection string.");

if (connectionString.StartsWith("postgres://", StringComparison.OrdinalIgnoreCase)
    || connectionString.StartsWith("postgresql://", StringComparison.OrdinalIgnoreCase))
{
    var uri = new Uri(connectionString);
    var userInfo = uri.UserInfo.Split(':', 2);
    var csb = new Npgsql.NpgsqlConnectionStringBuilder
    {
        Host = uri.Host,
        Port = uri.Port > 0 ? uri.Port : 5432,
        Username = Uri.UnescapeDataString(userInfo[0]),
        Password = userInfo.Length > 1 ? Uri.UnescapeDataString(userInfo[1]) : "",
        Database = uri.AbsolutePath.TrimStart('/'),
        SslMode = Npgsql.SslMode.Require,
        TrustServerCertificate = true
    };
    connectionString = csb.ConnectionString;
}

builder.Services.AddDbContext<AppDbContext>(o => o.UseNpgsql(connectionString));
var frontendOrigin = builder.Configuration["FrontendOrigin"] ?? Environment.GetEnvironmentVariable("FRONTEND_ORIGIN") ?? "https://gmc8825.github.io";
builder.Services.AddCors(o => o.AddPolicy("frontend", p => p
    .WithOrigins(frontendOrigin)
    .AllowAnyHeader()
    .AllowAnyMethod()
    .AllowCredentials()));

builder.Services.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
    .AddCookie(o =>
    {
        o.Cookie.Name = "__Host-BillSession";
        o.Cookie.HttpOnly = true;
        o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
        o.Cookie.SameSite = SameSiteMode.None;
        o.SlidingExpiration = false;
        o.ExpireTimeSpan = TimeSpan.FromDays(365);
        o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = 401; return Task.CompletedTask; };
        o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = 403; return Task.CompletedTask; };
        o.Events.OnValidatePrincipal = async c =>
        {
            var db = c.HttpContext.RequestServices.GetRequiredService<AppDbContext>();
            var userId = c.Principal?.FindFirstValue(ClaimTypes.NameIdentifier);
            var session = c.Principal?.FindFirstValue("sid");
            if (!Guid.TryParse(userId, out var id) || string.IsNullOrWhiteSpace(session))
            {
                c.RejectPrincipal();
                await c.HttpContext.SignOutAsync();
                return;
            }
            var active = await db.Users.AsNoTracking().AnyAsync(u => u.Id == id && u.ActiveSessionId == session);
            if (!active)
            {
                c.RejectPrincipal();
                await c.HttpContext.SignOutAsync();
            }
        };
    });
builder.Services.AddAuthorization();

var app = builder.Build();
app.UseHttpsRedirection();
app.UseCors("frontend");
app.UseAuthentication();
app.UseAuthorization();

app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));

app.MapPost("/api/auth/register", async (RegisterRequest request, AppDbContext db) =>
{
    var username = request.Username?.Trim() ?? "";
    var password = request.Password ?? "";
    if (string.IsNullOrWhiteSpace(username) || string.IsNullOrWhiteSpace(password))
        return Results.BadRequest(new { error = "用户名和密码不能为空。" });
    if (username.Length > 100 || password.Length > 200)
        return Results.BadRequest(new { error = "用户名或密码长度超出限制。" });

    var normalized = username.ToUpperInvariant();
    if (await db.Users.AnyAsync(u => u.NormalizedUsername == normalized))
        return Results.Conflict(new { error = "这个用户名已经注册，请换一个。" });

    var user = new AppUser
    {
        Username = username,
        NormalizedUsername = normalized,
        PasswordHash = BCrypt.Net.BCrypt.HashPassword(password, workFactor: 12)
    };
    db.Users.Add(user);
    db.UserSettings.Add(new UserSettings { UserId = user.Id, OpeningBalance = 0 });
    try { await db.SaveChangesAsync(); }
    catch (DbUpdateException) { return Results.Conflict(new { error = "这个用户名已经注册，请换一个。" }); }
    return Results.Ok(new { message = "注册成功，请登录。" });
}).AllowAnonymous();

app.MapPost("/api/auth/login", async (LoginRequest request, AppDbContext db, HttpContext http) =>
{
    var normalized = (request.Username ?? "").Trim().ToUpperInvariant();
    var user = await db.Users.SingleOrDefaultAsync(u => u.NormalizedUsername == normalized);
    if (user is null || !BCrypt.Net.BCrypt.Verify(request.Password ?? "", user.PasswordHash))
        return Results.Json(new { error = "用户名或密码错误。" }, statusCode: 401);

    user.ActiveSessionId = Guid.NewGuid().ToString("N");
    user.LastLoginAtUtc = DateTime.UtcNow;
    await db.SaveChangesAsync();
    var claims = new[] { new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()), new Claim(ClaimTypes.Name, user.Username), new Claim("sid", user.ActiveSessionId) };
    await http.SignInAsync(CookieAuthenticationDefaults.AuthenticationScheme,
        new ClaimsPrincipal(new ClaimsIdentity(claims, CookieAuthenticationDefaults.AuthenticationScheme)),
        new AuthenticationProperties { IsPersistent = true, AllowRefresh = false, ExpiresUtc = DateTimeOffset.UtcNow.AddDays(365) });
    return Results.Ok(new { username = user.Username });
}).AllowAnonymous();

app.MapPost("/api/auth/logout", async (HttpContext http) =>
{
    await http.SignOutAsync();
    return Results.Ok(new { message = "已退出登录。" });
}).RequireAuthorization();

app.MapGet("/api/auth/me", (ClaimsPrincipal user) => Results.Ok(new { username = user.Identity?.Name })).RequireAuthorization();

app.MapGet("/api/ledger", async (ClaimsPrincipal principal, AppDbContext db) =>
{
    var userId = Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
    var settings = await db.UserSettings.AsNoTracking().SingleOrDefaultAsync(s => s.UserId == userId);
    var entries = await db.LedgerEntries.AsNoTracking().Where(e => e.UserId == userId).OrderBy(e => e.Date).ThenBy(e => e.CreatedAtUtc)
        .Select(e => new EntryResponse(e.Id, e.Type, e.Amount, e.Date, e.Category, e.Subcategory, e.Note, e.CreatedAtUtc, e.UpdatedAtUtc)).ToListAsync();
    return Results.Ok(new { openingBalance = settings?.OpeningBalance ?? 0, records = entries });
}).RequireAuthorization();

app.MapPost("/api/ledger", async (EntryRequest request, ClaimsPrincipal principal, AppDbContext db) =>
{
    if (request.Type is not ("收入" or "支出") || request.Amount <= 0 || request.Amount > 9999999999999999m)
        return Results.BadRequest(new { error = "账单类型或金额无效。" });
    var userId = Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
    var entry = new LedgerEntry
    {
        UserId = userId, Type = request.Type, Amount = decimal.Round(request.Amount, 2),
        Date = request.Date, Category = request.Category?.Trim() ?? "", Subcategory = request.Subcategory?.Trim() ?? "",
        Note = request.Note?.Trim() ?? ""
    };
    db.LedgerEntries.Add(entry);
    await db.SaveChangesAsync();
    return Results.Ok(new EntryResponse(entry.Id, entry.Type, entry.Amount, entry.Date, entry.Category, entry.Subcategory, entry.Note, entry.CreatedAtUtc, entry.UpdatedAtUtc));
}).RequireAuthorization();

app.MapDelete("/api/ledger/{id:guid}", async (Guid id, ClaimsPrincipal principal, AppDbContext db) =>
{
    var userId = Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
    var entry = await db.LedgerEntries.SingleOrDefaultAsync(e => e.Id == id && e.UserId == userId);
    if (entry is null) return Results.NotFound();
    db.LedgerEntries.Remove(entry);
    await db.SaveChangesAsync();
    return Results.NoContent();
}).RequireAuthorization();

app.MapPut("/api/settings", async (SettingsRequest request, ClaimsPrincipal principal, AppDbContext db) =>
{
    var userId = Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
    var settings = await db.UserSettings.SingleOrDefaultAsync(s => s.UserId == userId);
    if (settings is null) { settings = new UserSettings { UserId = userId }; db.UserSettings.Add(settings); }
    settings.OpeningBalance = decimal.Round(request.OpeningBalance, 2);
    await db.SaveChangesAsync();
    return Results.Ok(new { openingBalance = settings.OpeningBalance });
}).RequireAuthorization();

app.Run();