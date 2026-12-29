using Bill.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace Bill.Api.Data;

public sealed class AppDbContext(DbContextOptions<AppDbContext> options) : DbContext(options)
{
    public DbSet<AppUser> Users => Set<AppUser>();
    public DbSet<LedgerEntry> LedgerEntries => Set<LedgerEntry>();
    public DbSet<UserSettings> UserSettings => Set<UserSettings>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<AppUser>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => x.NormalizedUsername).IsUnique();
            e.Property(x => x.Username).HasMaxLength(100);
            e.Property(x => x.NormalizedUsername).HasMaxLength(100);
            e.Property(x => x.PasswordHash).IsRequired();
            e.Property(x => x.ActiveSessionId).HasMaxLength(64);
        });
        modelBuilder.Entity<LedgerEntry>(e =>
        {
            e.HasKey(x => x.Id);
            e.HasIndex(x => new { x.UserId, x.Date });
            e.Property(x => x.Amount).HasPrecision(18, 2);
            e.Property(x => x.Type).HasMaxLength(10);
            e.Property(x => x.Category).HasMaxLength(100);
            e.Property(x => x.Subcategory).HasMaxLength(100);
            e.Property(x => x.Note).HasMaxLength(2000);
            e.HasOne(x => x.User).WithMany(x => x.Entries).HasForeignKey(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
        modelBuilder.Entity<UserSettings>(e =>
        {
            e.HasKey(x => x.UserId);
            e.Property(x => x.OpeningBalance).HasPrecision(18, 2);
            e.HasOne(x => x.User).WithOne(x => x.Settings).HasForeignKey<UserSettings>(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
        });
    }
}