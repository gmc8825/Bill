namespace Bill.Api.Models;

public sealed class AppUser
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public required string Username { get; set; }
    public required string NormalizedUsername { get; set; }
    public required string PasswordHash { get; set; }
    public string ActiveSessionId { get; set; } = Guid.NewGuid().ToString("N");
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime? LastLoginAtUtc { get; set; }
    public List<LedgerEntry> Entries { get; set; } = [];
    public UserSettings? Settings { get; set; }
}

public sealed class LedgerEntry
{
    public Guid Id { get; set; } = Guid.NewGuid();
    public Guid UserId { get; set; }
    public required string Type { get; set; }
    public decimal Amount { get; set; }
    public DateOnly Date { get; set; }
    public required string Category { get; set; }
    public required string Subcategory { get; set; }
    public string Note { get; set; } = "";
    public DateTime CreatedAtUtc { get; set; } = DateTime.UtcNow;
    public DateTime UpdatedAtUtc { get; set; } = DateTime.UtcNow;
    public AppUser? User { get; set; }
}

public sealed class UserSettings
{
    public Guid UserId { get; set; }
    public decimal OpeningBalance { get; set; }
    public AppUser? User { get; set; }
}

public sealed record RegisterRequest(string Username, string Password);
public sealed record LoginRequest(string Username, string Password);
public sealed record EntryRequest(Guid? Id, string Type, decimal Amount, DateOnly Date, string Category, string Subcategory, string? Note);
public sealed record SettingsRequest(decimal OpeningBalance);
public sealed record EntryResponse(Guid Id, string Type, decimal Amount, DateOnly Date, string Category, string Subcategory, string Note, DateTime CreatedAtUtc, DateTime UpdatedAtUtc);