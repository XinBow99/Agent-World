package hands;

import com.google.gson.JsonObject;
import com.mojang.serialization.Lifecycle;
import io.papermc.paper.world.PaperWorldLoader;
import java.io.DataInputStream;
import java.nio.file.*;
import java.util.*;
import net.minecraft.core.Holder;
import net.minecraft.core.registries.Registries;
import net.minecraft.nbt.*;
import net.minecraft.resources.*;
import net.minecraft.server.dedicated.*;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.Difficulty;
import net.minecraft.world.entity.ai.village.VillageSiege;
import net.minecraft.world.entity.npc.CatSpawner;
import net.minecraft.world.level.*;
import net.minecraft.world.level.biome.BiomeManager;
import net.minecraft.world.level.chunk.storage.*;
import net.minecraft.world.level.dimension.*;
import net.minecraft.world.level.gamerules.GameRules;
import net.minecraft.world.level.levelgen.*;
import net.minecraft.world.level.storage.*;
import org.bukkit.*;
import org.bukkit.craftbukkit.CraftServer;

/**
 * Opens a flat world beside the main one, with the height it was made with.
 * The city makes "the overworld" begin at y 0, and that holds for every world of the server. An ordinary one begins at -64: opened as the city is, it would lose all that lies below, and be saved without it.
 */
final class Ground {
  private static final ResourceKey<DimensionType> PLAIN = ResourceKey.create(Registries.DIMENSION_TYPE, Identifier.parse("city:plain"));

  static World open(String name) throws java.io.IOException {
    var server = ((CraftServer) Bukkit.getServer()).getServer(); Holder<DimensionType> plain = server.registryAccess().lookupOrThrow(Registries.DIMENSION_TYPE).get(PLAIN).orElse(null); Integer low = lowest(Bukkit.getWorldContainer().toPath().resolve(name));
    if (plain == null || low != null && low != plain.value().minY()) return new WorldCreator(name).type(WorldType.FLAT).generateStructures(false).createWorld(); // no city here, or a world that was made as the city is
    World w = Bukkit.getWorld(name); return w != null ? w : open((DedicatedServer) server, name, plain);
  }
  /** the y at which the land that is there begins, or null if there is none yet */
  private static Integer lowest(Path world) throws java.io.IOException {
    Path dir = world.resolve("region"); if (!Files.isDirectory(dir)) return null; List<Path> all; try (var s = Files.list(dir)) { all = s.filter(f -> f.getFileName().toString().matches("r\\.-?\\d+\\.-?\\d+\\.mca")).toList(); }
    for (Path f : all) if (Files.size(f) > 8192) { String[] n = f.getFileName().toString().split("\\."); int rx = Integer.parseInt(n[1]) * 32, rz = Integer.parseInt(n[2]) * 32;
      try (RegionFile r = new RegionFile(new RegionStorageInfo(world.getFileName().toString(), Level.OVERWORLD, "chunk"), f, dir, false)) {
        for (int i = 0; i < 1024; i++) { ChunkPos c = new ChunkPos(rx + i % 32, rz + i / 32); if (!r.hasChunk(c)) continue;
          try (DataInputStream in = r.getChunkDataInputStream(c)) { if (in == null) continue; Optional<Integer> y = NbtIo.read(in).getInt("yPos"); if (y.isPresent()) return y.get() * 16; } } } }
    return null;
  }
  /** what the server does for a new WorldCreator, but for the height. The world's own file keeps saying "the overworld", so that it can still be the main world another day */
  private static World open(DedicatedServer server, String name, Holder<DimensionType> height) throws java.io.IOException {
    LevelStorageSource.LevelStorageAccess at; try { at = LevelStorageSource.createDefault(Bukkit.getWorldContainer().toPath()).validateAndCreateAccess(name, LevelStem.OVERWORLD); } catch (net.minecraft.world.level.validation.ContentValidationException e) { throw new java.io.IOException(e); }
    var context = server.worldLoaderContext; var stems = context.datapackDimensions().lookupOrThrow(Registries.LEVEL_STEM); PrimaryLevelData data; var saved = PaperWorldLoader.getLevelData(at);
    if (saved.fatalError()) { at.close(); throw new java.io.IOException("the world " + name + " cannot be read"); }
    if (saved.dataTag() != null) { var l = LevelStorageSource.getLevelDataAndDimensions(saved.dataTag(), context.dataConfiguration(), stems, context.datapackWorldgen()); data = (PrimaryLevelData) l.worldData(); stems = l.dimensions().dimensionsRegistryAccess().lookupOrThrow(Registries.LEVEL_STEM); }
    else {
      var made = new DedicatedServerProperties.WorldDimensionData(new JsonObject(), "flat").create(context.datapackWorldgen()).bake(stems);
      data = new PrimaryLevelData(new LevelSettings(name, GameType.CREATIVE, false, Difficulty.NORMAL, false, new GameRules(context.dataConfiguration().enabledFeatures()), context.dataConfiguration()), new WorldOptions(new Random().nextLong(), false, false), made.specialWorldProperty(), made.lifecycle().add(Lifecycle.stable()));
      stems = made.dimensionsRegistryAccess().lookupOrThrow(Registries.LEVEL_STEM);
    }
    data.customDimensions = stems; data.checkName(name); data.setModdedInfo(server.getServerModName(), server.getModdedStatus().shouldReportAsModified());
    LevelStem stem = new LevelStem(height, stems.getValue(LevelStem.OVERWORLD).generator()); ResourceKey<Level> key = ResourceKey.create(Registries.DIMENSION, Identifier.withDefaultNamespace(name.toLowerCase(Locale.ROOT)));
    ServerLevel w = new ServerLevel(server, server.executor, at, data, key, stem, data.isDebugWorld(), BiomeManager.obfuscateSeed(data.worldGenOptions().seed()), List.of(new PhantomSpawner(), new PatrolSpawner(), new CatSpawner(), new VillageSiege(), new net.minecraft.world.entity.npc.wanderingtrader.WanderingTraderSpawner(data)), true, server.overworld().getRandomSequences(), World.Environment.NORMAL, null, null);
    server.addLevel(w); server.initWorld(w, data, data.worldGenOptions()); w.setSpawnSettings(true); server.prepareLevel(w); return w.getWorld();
  }
}
