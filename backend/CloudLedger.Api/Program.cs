using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using System.Text.Json;
using CloudLedger.Api.Data;
using CloudLedger.Api.Models;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.EntityFrameworkCore;
using Microsoft.IdentityModel.Tokens;

var builder = WebApplication.CreateBuilder(args);

var connectionString = builder.Configuration.GetConnectionString("Ledger")
    ?? builder.Configuration["DATABASE_URL"]
    ?? throw new InvalidOperationException("Missing ConnectionStrings:Ledger or DATABASE_URL.");
var jwtSecret = builder.Configuration["JWT_SECRET"]
    ?? throw new InvalidOperationException("Missing JWT_SECRET environment variable.");
if (Encoding.UTF8.GetByteCount(jwtSecret) < 32)
    throw new InvalidOperationException("JWT_SECRET must contain at least 32 UTF-8 bytes.");

builder.Services.AddDbContext<LedgerDbContext>(options => options.UseNpgsql(connectionString));
builder.Services.AddCors(options => options.AddDefaultPolicy(policy =>
    policy.WithOrigins(
        "https://gmc8825.github.io",
        "http://localhost:5173",
        "http://localhost:5000")
      .AllowAnyHeader().AllowAnyMethod()));
builder.Services.AddAuthentication(JwtBearerDefaults.AuthenticationScheme).AddJwtBearer(options =>
{
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = false, ValidateAudience = false, ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtSecret)),
        ClockSkew = TimeSpan.FromSeconds(30)
    };
});
builder.Services.AddAuthorization();

var app = builder.Build();
app.UseHttpsRedirection();
app.UseCors();
app.UseAuthentication();
app.UseAuthorization();

await using (var scope = app.Services.CreateAsyncScope())
{
    var db = scope.ServiceProvider.GetRequiredService<LedgerDbContext>();
    await db.Database.EnsureCreatedAsync();
}

app.MapGet("/health", () => Results.Ok(new { status = "ok", service = "CloudLedger API" }));

app.MapPost("/api/auth/register", async (RegisterRequest request, LedgerDbContext db, IConfiguration config) =>
{
    var username = request.Username?.Trim();
    if (string.IsNullOrWhiteSpace(username) || username.Length < 3 || username.Length > 64)
        return Results.BadRequest(new { error = "用户名长度须为 3 至 64 个字符。" });
    if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 8)
        return Results.BadRequest(new { error = "密码至少需要 8 个字符。" });
    if (await db.Users.AnyAsync(x => x.Username == username))
        return Results.Conflict(new { error = "用户名已存在。" });

    var user = new User { Id = Guid.NewGuid(), Username = username, PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password) };
    db.Users.Add(user);
    await db.SaveChangesAsync();
    return Results.Ok(new AuthResponse(CreateToken(user, config), user.Username));
});

app.MapPost("/api/auth/login", async (LoginRequest request, LedgerDbContext db, IConfiguration config) =>
{
    var username = request.Username?.Trim();
    var user = await db.Users.SingleOrDefaultAsync(x => x.Username == username);
    if (user is null || !BCrypt.Net.BCrypt.Verify(request.Password ?? "", user.PasswordHash))
        return Results.Unauthorized();
    return Results.Ok(new AuthResponse(CreateToken(user, config), user.Username));
});

app.MapGet("/api/ledger", async (ClaimsPrincipal principal, LedgerDbContext db) =>
{
    var userId = Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
    var ledger = await db.Ledgers.FindAsync(userId);
    return Results.Ok(ledger is null
        ? new LedgerResponse(0, JsonDocument.Parse("{\"records\":[]}").RootElement, DateTimeOffset.MinValue)
        : new LedgerResponse(ledger.OpeningBalance, JsonDocument.Parse(ledger.RecordsJson).RootElement.Clone(), ledger.UpdatedAt));
}).RequireAuthorization();

app.MapPut("/api/ledger", async (LedgerRequest request, ClaimsPrincipal principal, LedgerDbContext db) =>
{
    if (request.OpeningBalance < 0 || request.Records.ValueKind != JsonValueKind.Array)
        return Results.BadRequest(new { error = "账本数据格式无效。" });
    var userId = Guid.Parse(principal.FindFirstValue(ClaimTypes.NameIdentifier)!);
    var ledger = await db.Ledgers.FindAsync(userId);
    if (ledger is null)
    {
        ledger = new UserLedger { UserId = userId };
        db.Ledgers.Add(ledger);
    }
    ledger.OpeningBalance = request.OpeningBalance;
    ledger.RecordsJson = request.Records.GetRawText();
    ledger.UpdatedAt = DateTimeOffset.UtcNow;
    await db.SaveChangesAsync();
    return Results.Ok(new { saved = true, updatedAt = ledger.UpdatedAt });
}).RequireAuthorization();

app.Run();

static string CreateToken(User user, IConfiguration config)
{
    var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(config["JWT_SECRET"]!));
    var token = new JwtSecurityToken(
        claims: new[] { new Claim(ClaimTypes.NameIdentifier, user.Id.ToString()), new Claim(ClaimTypes.Name, user.Username) },
        expires: DateTime.UtcNow.AddDays(7),
        signingCredentials: new SigningCredentials(key, SecurityAlgorithms.HmacSha256));
    return new JwtSecurityTokenHandler().WriteToken(token);
}

record RegisterRequest(string? Username, string? Password);
record LoginRequest(string? Username, string? Password);
record AuthResponse(string Token, string Username);
record LedgerRequest(decimal OpeningBalance, JsonElement Records);
record LedgerResponse(decimal OpeningBalance, JsonElement Records, DateTimeOffset UpdatedAt);
