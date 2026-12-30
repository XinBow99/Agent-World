package city;

import com.google.gson.*;
import com.xinbow99.brutalist.worldgen.*;
import java.nio.file.*;
import java.util.*;
import net.minecraft.core.Holder;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.*;
import net.minecraft.world.level.levelgen.*;
import net.minecraft.world.level.levelgen.blending.Blender;
import org.bukkit.*;
import org.bukkit.block.*;
import org.bukkit.block.Biome;
import org.bukkit.block.data.type.*;
import org.bukkit.command.*;
import org.bukkit.craftbukkit.CraftServer;
import org.bukkit.craftbukkit.block.CraftBiome;
import org.bukkit.craftbukkit.generator.CraftChunkData;
import org.bukkit.entity.EntityType;
import org.bukkit.generator.*;
import org.bukkit.loot.LootTable;
import org.bukkit.plugin.java.JavaPlugin;

/** The city as a world for Paper. Its shape comes from the generator beside this, which is the one of the Fabric mod; here it is only handed over. */
public final class City extends JavaPlugin implements CommandExecutor, org.bukkit.event.Listener {
  /** wild monsters around each player. The game's own 70 are far too many here: every building is dark. Those that guard a cache come on top. */
  static final int MONSTERS = Integer.parseInt(Objects.requireNonNullElse(System.getenv("MONSTERS"), "15"));
  static final int GROVE = 56; // one place in each square of this size where a tree may stand
  private final Map<Long, Town> towns = new HashMap<>();

  /** one seed, one city */
  static final class Town {
    final BrutalistChunkGenerator g; final BrutalistBiomeSource biomes; final RandomState r; final Remains left; final long seed;
    Town(long seed) {
      var all = ((CraftServer) Bukkit.getServer()).getServer().registryAccess(); var b = all.lookupOrThrow(Registries.BIOME);
      biomes = new BrutalistBiomeSource(b.getOrThrow(key("cold")), b.getOrThrow(key("temperate")), b.getOrThrow(key("warm")));
      r = RandomState.create(all, NoiseGeneratorSettings.OVERWORLD, seed); g = new BrutalistChunkGenerator(biomes, Settings.DEFAULT); left = new Remains(g, r); this.seed = seed;
    }
    Holder<net.minecraft.world.level.biome.Biome> biome(int x, int z) { return g.biomeAt(r, x, z); }
    static ResourceKey<net.minecraft.world.level.biome.Biome> key(String n) { return ResourceKey.create(Registries.BIOME, Identifier.parse("city:" + n)); }
  }
  synchronized Town town(long seed) { return towns.computeIfAbsent(seed, Town::new); }

  private Fate fate;
  @Override public void onDisable() { if (fate != null) fate.close(); }
  @Override public void onEnable() { getCommand("city").setExecutor(this); getServer().getPluginManager().registerEvents(this, this); }
  @org.bukkit.event.EventHandler public void loaded(org.bukkit.event.world.WorldLoadEvent e) { if (e.getWorld().getGenerator() instanceof Gen) { e.getWorld().setSpawnLimit(org.bukkit.entity.SpawnCategory.MONSTER, MONSTERS); e.getWorld().setGameRule(GameRules.RESPAWN_RADIUS, 4); e.getWorld().setGameRule(GameRules.SPAWN_PATROLS, false); if (fate == null) fate = new Fate(this, e.getWorld()); } }
  @org.bukkit.event.EventHandler public void death(org.bukkit.event.entity.PlayerDeathEvent e) {
    if (e.getDamageSource().getDamageType().getKey().getNamespace().equals("city")) e.deathMessage(net.kyori.adventure.text.Component.text(e.getEntity().getName() + " was eaten away by the rain"));
  }
  @Override public ChunkGenerator getDefaultWorldGenerator(String world, String id) { return new Gen(); }

  final class Gen extends ChunkGenerator {
    @Override public void generateNoise(WorldInfo w, Random d, int cx, int cz, ChunkData c) { Town t = town(w.getSeed()); t.g.fillFromNoise(Blender.empty(), t.r, null, ((CraftChunkData) c).getHandle()); }
    @Override public BiomeProvider getDefaultBiomeProvider(WorldInfo w) {
      return new BiomeProvider() {
        @Override public Biome getBiome(WorldInfo w, int x, int y, int z) { Town t = town(w.getSeed()); return CraftBiome.minecraftHolderToBukkit(t.biome(x, z)); }
        @Override public List<Biome> getBiomes(WorldInfo w) { return town(w.getSeed()).biomes.possibleBiomes().stream().map(CraftBiome::minecraftHolderToBukkit).toList(); }
      };
    }
    @Override public List<BlockPopulator> getDefaultPopulators(World w) { return List.of(new Fill()); }
    /** beside the nearest bus shelter: where one would have got off */
    @Override public Location getFixedSpawnLocation(World w, Random d) {
      Town t = town(w.getSeed()); Shelter best = null;
      for (int far = 64; best == null && far < 2000; far *= 2) for (Shelter s : t.g.sheltersNear(t.r, 0, 0, far)) if (best == null || Math.hypot(s.minX(), s.minZ()) < Math.hypot(best.minX(), best.minZ())) best = s;
      if (best == null) return new Location(w, .5, 80, .5);
      // on the ground beside it, not on whatever hangs over the street there
      for (int far = 3; far < 12; far++) for (int x = best.minX() - far; x <= best.maxX() + far; x++) for (int z = best.minZ() - far; z <= best.maxZ() + far; z++) {
        if (x > best.minX() - far && x < best.maxX() + far && z > best.minZ() - far && z < best.maxZ() + far) continue;
        for (int y = best.baseY() + 3; y > best.baseY() - 4; y--)
          if (w.getBlockAt(x, y - 1, z).getType().isOccluding() && w.getBlockAt(x, y, z).isPassable() && !w.getBlockAt(x, y, z).isLiquid() && w.getBlockAt(x, y + 1, z).isEmpty()) return new Location(w, x + .5, y, z + .5);
      }
      return new Location(w, best.minX() + .5, w.getHighestBlockYAt(best.minX(), best.minZ()) + 1, best.minZ() + .5);
    }
  }

  /** puts the caches in their places, and a tree here and there */
  final class Fill extends BlockPopulator {
    @Override public void populate(WorldInfo w, Random d, int cx, int cz, LimitedRegion at) {
      Town t = town(w.getSeed()); int x0 = cx << 4, z0 = cz << 4;
      for (Remains.Cache c : t.left.in(x0, z0)) {
        Random own = new Random(w.getSeed() ^ c.x() * 31L + c.y() * 1009L + c.z() * 104729L);
        boolean barrel = c.kind().equals("shelter") || c.kind().equals("silo") || own.nextInt(3) == 0;
        at.setType(c.x(), c.y(), c.z(), barrel ? Material.BARREL : Material.CHEST);
        if (at.getBlockState(c.x(), c.y(), c.z()) instanceof Container box && box instanceof org.bukkit.loot.Lootable loot) {
          LootTable table = Bukkit.getLootTable(new NamespacedKey("city", c.kind()));
          if (table == null) getLogger().warning("no loot table city:" + c.kind()); else { loot.setLootTable(table, own.nextLong()); box.update(true, false); }
        }
        if (c.kind().equals("silo")) for (int i = 0; i < 5; i++) set(at, c, own, 3, Material.HAY_BLOCK);
        if (c.lit()) set(at, c, own, 2, Material.LANTERN);
        if (c.guard() != null) { int[] s = set(at, c, own, 3, Material.SPAWNER);
          if (s != null && at.getBlockState(s[0], s[1], s[2]) instanceof CreatureSpawner m) { m.setSpawnedType(EntityType.valueOf(c.guard().toUpperCase(Locale.ROOT))); m.update(true, false); } }
      }
      for (int gx = Math.floorDiv(x0, GROVE); gx <= Math.floorDiv(x0 + 15, GROVE); gx++) for (int gz = Math.floorDiv(z0, GROVE); gz <= Math.floorDiv(z0 + 15, GROVE); gz++) {
        Random own = new Random(w.getSeed() * 31 + gx * 341873128712L + gz * 132897987541L); int x = gx * GROVE + own.nextInt(GROVE), z = gz * GROVE + own.nextInt(GROVE);
        if (x >> 4 != cx || z >> 4 != cz) continue;
        int y = at.getHighestBlockYAt(x, z); while (y > 1 && !at.getType(x, y, z).isSolid()) { if (at.getType(x, y, z) == Material.WATER) { y = 0; break; } y--; }
        if (y < 2) continue;
        Material soil = at.getType(x, y, z);
        if (soil != Material.GRASS_BLOCK && !(soil == Material.DIRT || soil == Material.COARSE_DIRT) || own.nextInt(100) >= (soil == Material.GRASS_BLOCK ? 60 : 14)) continue;
        at.setType(x, y, z, Material.DIRT); at.setType(x, y + 1, z, Material.AIR);
        at.generateTree(new Location(null, x, y + 1, z), own, own.nextInt(3) == 0 ? TreeType.BIRCH : TreeType.TREE);
      }
    }
    /** something on the floor near by; tells where, or null if there was no room */
    private int[] set(LimitedRegion at, Remains.Cache c, Random d, int far, Material m) {
      for (int i = 0; i < 24; i++) {
        int x = c.x() + d.nextInt(far * 2 + 1) - far, z = c.z() + d.nextInt(far * 2 + 1) - far;
        if (x == c.x() && z == c.z() || !at.isInRegion(x, c.y(), z) || !at.getType(x, c.y(), z).isAir() || !at.getType(x, c.y() - 1, z).isOccluding()) continue;
        at.setType(x, c.y(), z, m); return new int[]{x, c.y(), z};
      }
      return null;
    }
  }

  @Override public boolean onCommand(CommandSender who, Command c, String name, String[] a) {
    if (!(who instanceof ConsoleCommandSender)) return true;
    World w = Bukkit.getWorlds().get(0);
    if (!(w.getGenerator() instanceof Gen)) { who.sendMessage("this world is not the city"); return true; }
    if (a.length > 0 && !a[0].matches("\\d+")) {
      if (Fate.KINDS.contains(a[0])) who.sendMessage(fate.start(a[0], a.length > 1 && a[1].equals("now")) ? a[0] + " is on its way" : "not now: that is going on already, or nobody is here to see it");
      else if (a[0].equals("stop") && a.length > 1) who.sendMessage(fate.stop(a[1]) ? a[1] + " stopped" : "that is not going on"); else if (a[0].equals("stop")) { fate.stop(); who.sendMessage("stopped"); } else who.sendMessage(fate.state() + ". Say: city " + String.join(" | ", Fate.KINDS) + " (and now, to skip the warning) | stop (all, or one of them) | fate, or a number");
      return true;
    }
    int far = 500; try { far = Math.min(3000, Integer.parseInt(a[0])); } catch (RuntimeException e) { /* as it is */ }
    Town t = town(w.getSeed()); Location s = w.getSpawnLocation(); Map<String, Integer> n = new TreeMap<>(); JsonArray all = new JsonArray();
    for (int x = s.getBlockX() - far >> 4; x <= s.getBlockX() + far >> 4; x++) for (int z = s.getBlockZ() - far >> 4; z <= s.getBlockZ() + far >> 4; z++)
      for (Remains.Cache k : t.left.in(x << 4, z << 4)) { n.merge(k.kind(), 1, Integer::sum); JsonObject o = new JsonObject(); o.addProperty("kind", k.kind()); o.addProperty("x", k.x()); o.addProperty("y", k.y()); o.addProperty("z", k.z()); o.addProperty("guard", k.guard()); o.addProperty("lit", k.lit()); all.add(o); }
    try { Files.writeString(Path.of("city.json"), all.toString()); } catch (java.io.IOException e) { who.sendMessage("not written: " + e); }
    who.sendMessage("within " + far + " blocks: " + n); return true;
  }
}
