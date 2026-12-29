using CloudLedger.Api.Models;
using Microsoft.EntityFrameworkCore;

namespace CloudLedger.Api.Data;

public sealed class LedgerDbContext(DbContextOptions<LedgerDbContext> options) : DbContext(options)
{
    public DbSet<User> Users => Set<User>();
    public DbSet<UserLedger> Ledgers => Set<UserLedger>();

    protected override void OnModelCreating(ModelBuilder modelBuilder)
    {
        modelBuilder.Entity<User>().HasIndex(x => x.Username).IsUnique();
        modelBuilder.Entity<UserLedger>().HasKey(x => x.UserId);
        modelBuilder.Entity<UserLedger>().HasOne<User>().WithOne().HasForeignKey<UserLedger>(x => x.UserId).OnDelete(DeleteBehavior.Cascade);
    }
}
