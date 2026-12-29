package com.xinbow99.brutalist.worldgen;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.levelgen.RandomState;

/**
 * What people left behind, and where. Like the city itself it follows from the seed alone, so each
 * chunk can work out its own share. The rule: common things lie in the street, better ones where it is
 * dark, high up and guarded.
 */
public final class Remains {
  /** @param kind the loot table; @param guard a monster that lives beside it, or null; @param lit someone left a lantern */
  public record Cache(int x, int y, int z, String kind, String guard, boolean lit) {}
  private static final String[] BEASTS = {"zombie", "zombie", "skeleton", "spider"};
  private static final int APART = 20; // blocks between two caches of one building

  private final BrutalistChunkGenerator g; private final RandomState r; private final long salt;
  private final Map<Long, List<Cache>> known = new ConcurrentHashMap<>();
  public Remains(BrutalistChunkGenerator g, RandomState r) { this.g = g; this.r = r; salt = g.groundSalt(r); }

  /** the caches in the chunk that begins at x0, z0 */
  public List<Cache> in(int x0, int z0) {
    List<Cache> out = new ArrayList<>();
    for (Plot p : g.overlapping(r, x0, z0)) for (Cache c : of(p)) if (c.x >> 4 == x0 >> 4 && c.z >> 4 == z0 >> 4) out.add(c);
    for (Shelter s : g.street(r, x0, z0)) for (Cache c : of(s)) if (c.x >> 4 == x0 >> 4 && c.z >> 4 == z0 >> 4) out.add(c);
    return out;
  }
  private Random dice(int x, int z, int what) { return new Random((x * 341873128712L + z * 132897987541L ^ salt * 0x9E3779B97F4A7C15L) + what); }

  /** a bus shelter: a barrel in the dry, in some of them */
  private List<Cache> of(Shelter s) {
    return known.computeIfAbsent(((long) s.minX() << 32 ^ s.minZ() & 0xFFFFFFFFL) * 2 + 1, k -> {
      Random d = dice(s.minX(), s.minZ(), 1);
      if (d.nextInt(100) >= 60) return List.of();
      for (int i = 0; i < 80; i++) {
        int x = s.minX() + d.nextInt(s.maxX() - s.minX() + 1), z = s.minZ() + d.nextInt(s.maxZ() - s.minZ() + 1);
        for (int y = s.baseY(); y < s.baseY() + 3; y++)
          if (s.blockAt(x, y, z) == null && s.blockAt(x, y + 1, z) == null && full(s.blockAt(x, y - 1, z))) {
            boolean dry = false; for (int h = y + 2; h <= s.maxY(); h++) dry |= s.blockAt(x, h, z) != null;
            if (dry) return List.of(new Cache(x, y, z, "shelter", null, false));
          }
      }
      return List.of();
    });
  }

  private List<Cache> of(Plot p) {
    long key = ((long) p.minX() << 32 ^ p.minZ() & 0xFFFFFFFFL) * 2;
    List<Cache> hit = known.get(key);
    if (hit == null) { if (known.size() > 4096) known.clear(); known.put(key, hit = roll(p, dice(p.minX(), p.minZ(), 2))); }
    return hit;
  }
  private List<Cache> roll(Plot p, Random d) {
    List<Cache> out = new ArrayList<>();
    int low = p.baseY(), tall = p.maxY() - low;
    if (p.precinct() != null) switch (p.precinct().kind()) {
      case Precinct.DEPOT -> some(p, d, out, 2 + d.nextInt(4), low - 3, low + 4, false, (y, in) -> new String[]{"depot", null, d.nextInt(3) == 0 ? "lit" : null});
      case Precinct.HALL -> some(p, d, out, 2 + d.nextInt(3), low - 18, low + 6, false, (y, in) -> new String[]{"market", null, d.nextInt(3) == 0 ? "lit" : null});
      case Precinct.SILO -> some(p, d, out, 2 + d.nextInt(3), low, low + 8, true, (y, in) -> new String[]{"silo", d.nextInt(100) < 25 ? "spider" : null, null});
      case Precinct.PLANT -> some(p, d, out, 1 + d.nextInt(2), low - 3, low + 5, false, (y, in) -> new String[]{"plant", d.nextInt(2) == 0 ? "skeleton" : null, null});
      case Precinct.TOWER -> some(p, d, out, d.nextInt(2), low + 20, p.maxY(), false, (y, in) -> new String[]{"roof", null, null});
      case Precinct.MAST -> {
        some(p, d, out, 1, low + tall * 55 / 100, p.maxY(), true, (y, in) -> new String[]{"summit", "cave_spider", null});
        some(p, d, out, 3, low, low + tall / 2, true, (y, in) -> new String[]{"middle", d.nextInt(100) < 35 ? beast(d) : null, null});
      }
      default -> { }
    }
    else {
      // about one for every 250000 blocks of room: a storey the size of a football field has one, or none
      if (p.hollow()) some(p, d, out, (int) Math.min(24, 2 + (long) p.width() * p.depth() * p.height() / 250000), low + 2, low + p.height() - 3, true, (y, in) -> {
        int at = (y - low) * 100 / p.height();
        if (at < 34) return new String[]{"lower", null, d.nextInt(100) < 45 ? "lit" : null};
        if (at < 70) return new String[]{"middle", d.nextInt(100) < 35 ? beast(d) : null, null};
        return new String[]{"upper", d.nextInt(100) < 75 ? beast(d) : null, null};
      });
      if (p.climbable() && d.nextInt(100) < 45) some(p, d, out, 1, low + p.height(), p.maxY(), false, (y, in) -> new String[]{"roof", null, null});
    }
    return out;
  }
  private static String beast(Random d) { return BEASTS[d.nextInt(BEASTS.length)]; }
  private interface Kind { String[] at(int y, boolean in); } // table, guard, "lit"

  /** throws a dart into the building and lets it fall on the floor, until enough have landed well */
  private void some(Plot p, Random d, List<Cache> out, int n, int from, int to, boolean indoors, Kind kind) {
    if (to < from) return;
    boolean thin = p.precinct() != null && (p.precinct().kind() == Precinct.MAST || p.precinct().kind() == Precinct.TOWER); // one shaft in an empty square: aim at it
    int mx = (p.minX() + p.maxX()) / 2, mz = (p.minZ() + p.maxZ()) / 2;
    for (int i = 0, got = 0; i < (thin ? 600 : n * 25 + 25) && got < n; i++) {
      int x = thin ? mx + d.nextInt(33) - 16 : p.minX() + d.nextInt(p.maxX() - p.minX() + 1), z = thin ? mz + d.nextInt(33) - 16 : p.minZ() + d.nextInt(p.maxZ() - p.minZ() + 1), y = from + d.nextInt(to - from + 1);
      if (!air(p, x, y, z)) continue;
      while (y >= from && air(p, x, y - 1, z)) y--;
      if (y < from || !floor(p, x, y - 1, z) || !air(p, x, y + 1, z)) continue;
      if (indoors && !walled(p, x, y + 1, z)) continue;
      boolean near = false; for (Cache c : out) near |= Math.abs(c.x - x) + Math.abs(c.z - z) < APART && Math.abs(c.y - y) < 6;
      if (near) continue;
      String[] k = kind.at(y, indoors);
      out.add(new Cache(x, y, z, k[0], k[1], k[2] != null)); got++;
    }
  }
  private static boolean air(Plot p, int x, int y, int z) { if (y <= p.precinctLevel(x, z)) return false; BlockState b = p.blockAt(x, y, z); return b == null || b.isAir(); }
  private static boolean floor(Plot p, int x, int y, int z) { return y == p.precinctLevel(x, z) || full(p.blockAt(x, y, z)); }
  private static boolean full(BlockState b) { return b != null && b.isSolidRender(); }
  /** a wall on every side and a roof: a room, not a yard */
  private static boolean walled(Plot p, int x, int y, int z) {
    boolean roof = false; for (int h = y + 1; h <= p.maxY() && !roof; h++) roof = !air(p, x, h, z);
    if (!roof) return false;
    for (int[] s : new int[][]{{1, 0}, {-1, 0}, {0, 1}, {0, -1}}) {
      boolean wall = false;
      for (int i = 1; !wall; i++) { int X = x + s[0] * i, Z = z + s[1] * i; if (X < p.minX() || X > p.maxX() || Z < p.minZ() || Z > p.maxZ()) return false; wall = !air(p, X, y, Z); }
    }
    return true;
  }
}
