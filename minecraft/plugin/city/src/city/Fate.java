package city;

import java.util.*;
import java.util.function.*;
import net.kyori.adventure.text.Component;
import org.bukkit.*;
import org.bukkit.block.*;
import org.bukkit.block.data.*;
import org.bukkit.damage.*;
import org.bukkit.entity.*;
import org.bukkit.inventory.*;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.scheduler.BukkitRunnable;
import org.bukkit.util.RayTraceResult;
import org.bukkit.util.Transformation;
import org.bukkit.util.Vector;
import org.joml.Quaternionf;
import org.joml.Vector3f;

/**
 * What the sky does to the city: a rain that burns, a cold that needs a fire, and every so often a crate. Bombs fall only when the host calls them: what they break is what people have built.
 * It never says what helps. People and agents get the same few words about what can be seen and heard (the plane calls out what it drops, and where), and the rest is the game's own:
 * how far a blast goes through earth, wood or stone, what a roof keeps off, what freezes.
 */
final class Fate {
  static final int EVERY = Math.max(0, Integer.parseInt(Objects.requireNonNullElse(System.getenv("DISASTERS"), "90"))); // minutes from one to the next, about; 0 is never
  static final int DROPS = Math.max(0, Integer.parseInt(Objects.requireNonNullElse(System.getenv("DROPS"), "30"))); // the same for the crates, which have a clock of their own
  static final boolean ON = EVERY > 0;
  static final int DAY = 24000, CALM = 3 * DAY, WARN = 60 * 20; // the first days are quiet; a minute between the sign and the thing
  private static final Particle.DustOptions SOUR = new Particle.DustOptions(Color.fromRGB(170, 190, 90), .6f);
  private static final Set<Material> FIRES = EnumSet.of(Material.FIRE, Material.SOUL_FIRE, Material.LAVA, Material.CAMPFIRE, Material.SOUL_CAMPFIRE, Material.FURNACE, Material.SMOKER, Material.BLAST_FURNACE);
  private final City city; private final World w; private final Random d = new Random(); private final NamespacedKey key, crates;
  private final Map<Block, BlockData> white = new LinkedHashMap<>(); // what lay under the snow and the ice
  private final List<Entity> props = new ArrayList<>();
  /** one thing that goes on; several kinds may at once, but each only once */
  private static final class Spell { int before, left; }
  private final Map<String, Spell> on = new LinkedHashMap<>(); private String last;

  Fate(City city, World w) { this.city = city; this.w = w; key = new NamespacedKey(city, "quiet"); crates = new NamespacedKey(city, "drop");
    if (ON && System.getenv("DISASTERS") != null) set(key, Math.min(left(key), EVERY * 1600)); if (DROPS > 0 && System.getenv("DROPS") != null) set(crates, Math.min(left(crates), DROPS * 1600));
    new BukkitRunnable() { @Override public void run() { beat(); } }.runTaskTimer(city, 20, 10); }

  /** who lives here: not those who only look on */
  private List<Player> folk() { return w.getPlayers().stream().filter(p -> !p.isDead() && (p.getGameMode() == GameMode.SURVIVAL || p.getGameMode() == GameMode.ADVENTURE)).toList(); }
  /** ticks of play until the next one; kept with the world */
  private int left(NamespacedKey k) { return w.getPersistentDataContainer().getOrDefault(k, PersistentDataType.INTEGER, k == key ? CALM : DROPS * 1200); }
  private void set(NamespacedKey k, int t) { w.getPersistentDataContainer().set(k, PersistentDataType.INTEGER, t); }
  private boolean due(NamespacedKey k, int every) { int t = left(k) - 10; set(k, t > 0 ? t : (int) (every * 1200 * (2 + d.nextDouble() * 2) / 3)); return t <= 0; }
  private void tell(Function<Player, String> what) { for (Player p : w.getPlayers()) { String s = what.apply(p); if (s != null) p.sendMessage(Component.text("(" + s + ")")); } }
  /** and once for whoever keeps a record of what a whole world is told */
  private void note(String zh) { Set<org.bukkit.command.CommandSender> all = new HashSet<>(w.getPlayers()); if (!all.isEmpty()) new org.bukkit.event.server.BroadcastMessageEvent(false, Component.text(zh), all).callEvent(); }
  private void sound(Sound s, float volume, float pitch) { for (Player p : w.getPlayers()) p.playSound(p.getLocation(), s, SoundCategory.WEATHER, volume, pitch); }
  /** is there nothing over this head? */
  private static boolean open(LivingEntity p) { Location l = p.getEyeLocation(); return l.getWorld().getHighestBlockYAt(l.getBlockX(), l.getBlockZ(), HeightMap.MOTION_BLOCKING) < l.getY(); }
  private static String where(Location from, Location to) {
    double x = to.getX() - from.getX(), z = to.getZ() - from.getZ(); String[] n = {"south", "south-west", "west", "north-west", "north", "north-east", "east", "south-east"};
    return "about " + Math.max(5, Math.round(Math.hypot(x, z) / 5) * 5) + " blocks to the " + n[(int) Math.floorMod(Math.round(Math.atan2(-x, z) / (Math.PI / 4)), 8L)];
  }

  /** rain and cold stay from ten minutes to half an hour */
  private int spell() { return (600 + d.nextInt(1201)) * 20; }

  /** every half second */
  private void beat() {
    List<Player> all = folk(); if (!on.containsKey("cold")) thaw(12);
    if (!all.isEmpty()) { // the days count only while somebody lives them, and go on counting whatever is going on
      if (ON && due(key, EVERY)) {
        List<String> kinds = new ArrayList<>(List.of("rain", "cold")); kinds.removeIf(k -> k.equals(last) || on.containsKey(k));
        if (!kinds.isEmpty()) start(kinds.get(d.nextInt(kinds.size())), false);
      }
      if (DROPS > 0 && due(crates, DROPS)) start("drop", false);
    }
    if (on.containsKey("bomb") != w.hasMetadata("danger")) if (on.containsKey("bomb")) w.setMetadata("danger", new org.bukkit.metadata.FixedMetadataValue(city, true)); else w.removeMetadata("danger", city); // nobody slips out into another world meanwhile
    for (String k : List.copyOf(on.keySet())) {
      Spell s = on.get(k); if (s == null) continue;
      if (s.before > 0) {
        s.before -= 10; if (k.equals("bomb") && s.before % 80 < 10) { sound(Sound.BLOCK_NOTE_BLOCK_DIDGERIDOO, 1, s.before % 160 < 80 ? 1.6f : 1.1f); sound(Sound.ITEM_GOAT_HORN_SOUND_6, .7f, .8f); }
        if (s.before <= 0) begin(k, s); continue;
      }
      s.left -= 10; if (k.equals("rain")) rain(all, s.left); else if (k.equals("cold")) cold(all, s.left);
      if (s.left <= 0) end(k);
    }
  }

  static final List<String> KINDS = List.of("bomb", "rain", "cold", "drop");
  /** the sign; the thing itself comes a minute later, or `soon` */
  boolean start(String kind, boolean soon) {
    if (on.containsKey(kind) || folk().isEmpty()) return false;
    Spell s = new Spell(); s.before = soon ? 10 : WARN; if (!kind.equals("drop")) last = kind; on.put(kind, s);
    switch (kind) {
      case "bomb" -> tell(p -> "a siren wails over the city");
      case "rain" -> { sound(Sound.ENTITY_LIGHTNING_BOLT_THUNDER, .6f, .6f); tell(p -> open(p) ? "the clouds draw together and turn a sick yellow; the wind smells of acid" : "far thunder; the air smells of acid"); }
      case "cold" -> { sound(Sound.ITEM_ELYTRA_FLYING, .25f, .6f); tell(p -> open(p) ? "a bitter wind comes up; the puddles are getting a skin of ice" : "it is getting much colder"); }
      default -> { s.before = 0; begin(kind, s); }
    }
    city.getLogger().info("fate: " + kind); return true;
  }
  private void begin(String kind, Spell s) {
    switch (kind) {
      case "bomb" -> { note("空襲開始了"); raid(s); }
      case "rain" -> { s.left = spell(); w.setStorm(true); w.setWeatherDuration(s.left + 200); tell(p -> open(p) ? "it rains, and the drops burn" : "it rains outside, and it hisses where it falls"); note("下起毒雨了"); }
      case "cold" -> { s.left = spell(); if (!on.containsKey("rain")) { w.setStorm(false); w.setClearWeatherDuration(s.left + 200); } tell(p -> "a great cold has come over the city"); note("寒潮來了"); }
      case "drop" -> plane(s);
    }
  }
  private void end(String kind) {
    if (on.remove(kind) == null) return;
    switch (kind) {
      case "bomb" -> { tell(p -> "the sirens fall silent"); note("空襲結束了"); }
      case "rain" -> { w.setStorm(false); w.setClearWeatherDuration(DAY / 2); tell(p -> "the rain stops"); note("毒雨停了"); }
      case "cold" -> { tell(p -> "the cold lets go"); note("寒潮過去了"); }
      default -> { }
    }
  }
  /** at once, and as if nothing had been */
  void stop() { List.copyOf(on.keySet()).forEach(this::end); props.forEach(Entity::remove); props.clear(); }
  void close() { stop(); thaw(Integer.MAX_VALUE); }
  boolean stop(String kind) { boolean was = on.containsKey(kind); end(kind); return was; }
  String state() {
    StringJoiner now = new StringJoiner(", "); on.forEach((k, s) -> now.add(k + (s.before > 0 ? " in " + s.before / 20 + " s" : " for " + Math.max(0, s.left / 20) + " s more")));
    return (on.isEmpty() ? "nothing now" : now) + "; " + (ON ? "the next in " + left(key) / 1200 + " minutes of play" : "none comes by itself") + "; " + (DROPS > 0 ? "a crate in " + left(crates) / 1200 : "no crates by themselves");
  }

  // ---- bombs ----
  private void raid(Spell s) {
    int n = Math.min(14, 5 + 2 * folk().size()); s.left = 40 + n * 80; int[] fell = {0}; Set<UUID> heard = new HashSet<>();
    new BukkitRunnable() { @Override public void run() {
      if (on.get("bomb") != s || fell[0]++ >= n) { cancel(); return; }
      List<Player> all = folk(); if (all.isEmpty()) return;
      Player one = all.get(d.nextInt(all.size())); Location at = one.getLocation(); double a = d.nextDouble() * Math.PI * 2, far = open(one) ? 10 + d.nextDouble() * 32 : d.nextDouble() * 36; // never straight at one in the open; what one has built may be hit
      at.add(Math.cos(a) * far, 0, Math.sin(a) * far); missile(at, fell[0] % 5 == 0 ? 12 : 8, heard);
    } }.runTaskTimer(city, 20, 70);
  }
  private void missile(Location aim, float power, Set<UUID> heard) {
    if (!aim.isChunkLoaded()) return;
    double a = d.nextDouble() * Math.PI * 2; Location at = aim.clone(); at.setY(w.getHighestBlockYAt(aim) + 1); Vector way = new Vector(Math.cos(a) * 45, -130, Math.sin(a) * 45).normalize(); at.subtract(way.clone().multiply(140));
    if (!at.isChunkLoaded()) return;
    Quaternionf turn = new Quaternionf().rotationTo(new Vector3f(0, -1, 0), way.toVector3f()); float size = power > 10 ? 1.5f : 1;
    List<BlockDisplay> body = List.of(part(at, Material.GRAY_CONCRETE, turn, .9f * size, 4 * size, 0), part(at, Material.RED_CONCRETE, turn, .7f * size, 1 * size, -1 * size), part(at, Material.IRON_BLOCK, turn, 1.7f * size, .5f * size, 3.6f * size));
    new BukkitRunnable() { int t = 0; @Override public void run() {
      if (t++ > 120 || !on.containsKey("bomb") || !at.isChunkLoaded()) { gone(); return; }
      RayTraceResult hit = w.rayTraceBlocks(at, way, 3.2, FluidCollisionMode.ALWAYS, true);
      if (hit != null) { gone(); blast(hit.getHitPosition().toLocation(w).subtract(way), power, heard); return; }
      at.add(way.clone().multiply(3)); for (BlockDisplay b : body) b.teleport(at);
      w.spawnParticle(Particle.CAMPFIRE_COSY_SMOKE, at.clone().subtract(way.clone().multiply(4)), 5, .2, .2, .2, .01, null, true); w.spawnParticle(Particle.FLAME, at.clone().subtract(way.clone().multiply(4)), 4, .15, .15, .15, .02, null, true);
      if (t % 6 == 1) w.playSound(at, Sound.ENTITY_FIREWORK_ROCKET_LAUNCH, SoundCategory.WEATHER, 8, .5f);
    }
      void gone() { cancel(); body.forEach(Entity::remove); props.removeAll(body); }
    }.runTaskTimer(city, 1, 1);
  }
  private BlockDisplay part(Location at, Material m, Quaternionf turn, float wide, float high, float up) {
    Vector3f off = turn.transform(new Vector3f(-wide / 2, up, -wide / 2));
    BlockDisplay b = w.spawn(at, BlockDisplay.class, e -> { e.setPersistent(false); e.setBlock(m.createBlockData()); e.setTeleportDuration(2); e.setViewRange(6); e.setTransformation(new Transformation(off, turn, new Vector3f(wide, high, wide), new Quaternionf())); });
    props.add(b); return b;
  }
  private void blast(Location at, float power, Set<UUID> heard) {
    w.createExplosion(at, power, d.nextInt(3) == 0, true);
    w.spawnParticle(Particle.EXPLOSION_EMITTER, at, 4, 2, 1, 2, 0, null, true); w.spawnParticle(Particle.CAMPFIRE_SIGNAL_SMOKE, at, 40, 2, 1.5, 2, .03, null, true);
    for (Player p : w.getPlayers()) if (p.getLocation().distance(at) < 160) p.playSound(at, Sound.ENTITY_GENERIC_EXPLODE, SoundCategory.WEATHER, 10, .6f);
    for (Player p : folk()) if (p.getLocation().distance(at) < 160 && heard.add(p.getUniqueId())) p.sendMessage(Component.text("(something falls out of the sky and bursts, " + where(p.getLocation(), at) + ")"));
  }

  // ---- the rain ----
  private void rain(List<Player> all, int left) {
    if (!w.hasStorm()) { w.setStorm(true); w.setWeatherDuration(left + 200); } // who sleeps does not end it
    for (Player p : all) {
      if (d.nextInt(3) == 0 || open(p)) w.spawnParticle(Particle.DUST, p.getLocation().add(0, 5, 0), 110, 10, 4, 10, 0, SOUR, true);
      if (left % 80 != 0 || !open(p) || p.isUnderWater()) continue;
      ItemStack hat = p.getInventory().getHelmet();
      if (hat != null && hat.getType().getMaxDurability() > 0) { p.getInventory().setHelmet(p.damageItemStack(hat, 3)); continue; } // it eats the helmet first
      w.playSound(p.getLocation(), Sound.BLOCK_FIRE_EXTINGUISH, .3f, 1.6f); p.damage(1, source("acid_rain"));
    }
    if (left % 40 == 0) for (Mob m : beasts()) { if (!open(m)) continue; shelter(m); if (left % 240 == 0) m.damage(1, source("acid_rain")); } // hide and feathers last three times as long as skin
  }
  // ---- what lives here besides people ----
  /** beasts and monsters alike; the rain and the cold ask no names */
  private List<Mob> beasts() { return w.getEntitiesByClass(Mob.class).stream().filter(m -> m.isTicking() && !m.isDead() && !m.isInWater()).toList(); }
  /** into the dry, if it knows of a place near by and has nobody to hunt */
  private void shelter(Mob m) {
    if (m.getTarget() != null || m.isInsideVehicle()) return; var way = m.getPathfinder(); var path = way.getCurrentPath();
    if (path != null && path.getFinalPoint() != null && roofed(path.getFinalPoint().getBlock())) return;
    Block b = m.getLocation().getBlock(), best = null; double near = 1e9;
    for (int i = 0; i < 24; i++) {
      Block c = b.getRelative(d.nextInt(33) - 16, d.nextInt(5) - 2, d.nextInt(33) - 16); double far = c.getLocation().distanceSquared(b.getLocation());
      if (far < near && w.isChunkLoaded(c.getX() >> 4, c.getZ() >> 4) && c.isPassable() && !c.isLiquid() && c.getRelative(0, -1, 0).isSolid() && roofed(c)) { best = c; near = far; }
    }
    if (best != null) way.moveTo(best.getLocation().add(.5, 0, .5), 1.25);
  }
  private boolean roofed(Block b) { return w.getHighestBlockYAt(b.getX(), b.getZ(), HeightMap.MOTION_BLOCKING) > b.getY(); }
  private static DamageSource source(String kind) {
    DamageType t = io.papermc.paper.registry.RegistryAccess.registryAccess().getRegistry(io.papermc.paper.registry.RegistryKey.DAMAGE_TYPE).get(new NamespacedKey("city", kind));
    return DamageSource.builder(t == null ? DamageType.GENERIC : t).build();
  }

  // ---- the cold ----
  private void cold(List<Player> all, int left) {
    for (Player p : all) {
      boolean out = open(p); Location l = p.getLocation();
      if (out) w.spawnParticle(Particle.SNOWFLAKE, l.clone().add(0, 5, 0), 60, 10, 4, 10, .02, null, true);
      for (int i = 0; i < 10; i++) whiten(l.getBlockX() + (int) (d.nextGaussian() * 18), l.getBlockZ() + (int) (d.nextGaussian() * 18));
      int most = p.getMaxFreezeTicks(), t = p.getFreezeTicks(); // the game takes 2 away each tick, and does harm at the most
      if (warm(p, out ? 2 : 5)) { p.setFreezeTicks(Math.max(0, t - 10)); continue; }
      boolean deep = l.getBlock().getLightFromSky() == 0; int more = out ? 2 : !deep ? 1 : left % 20 == 0 ? 1 : 0, rare = out ? 3 : !deep ? 6 : 12; // about 35 seconds in the open, more than two minutes deep inside
      t += 20 + more; if (t >= most - 1) t = left / 40 % rare == 0 ? most + 21 : most - 1; p.setFreezeTicks(t); // then harm every 6 seconds in the open, every 12 under a roof, every 24 deep inside
    }
    for (Mob m : beasts()) { // they have a coat: it takes as long to freeze, but then harms every 30 seconds, and under a roof they only shiver
      boolean out = open(m); int most = m.getMaxFreezeTicks(), t = m.getFreezeTicks(); if (out && left % 40 == 0) shelter(m);
      if (!out || warm(m, 2)) { m.setFreezeTicks(out ? Math.max(0, t - 10) : Math.min(most - 20, t + 21)); continue; }
      t += 22; m.setFreezeTicks(t < most - 1 ? t : left / 40 % 15 == 0 ? most + 21 : most - 1);
    }
  }
  /** a fire near enough to feel, with no more than one block of stone between */
  private static boolean warm(LivingEntity p, int far) {
    Location e = p.getEyeLocation(); Block b = e.getBlock();
    for (int x = -far; x <= far; x++) for (int y = -3; y <= 2; y++) for (int z = -far; z <= far; z++) {
      Block f = b.getRelative(x, y, z); if (!FIRES.contains(f.getType()) || f.getBlockData() instanceof Lightable s && !s.isLit()) continue;
      Vector to = f.getLocation().add(.5, .5, .5).toVector().subtract(e.toVector()); RayTraceResult r = p.getWorld().rayTraceBlocks(e, to, to.length(), FluidCollisionMode.ALWAYS, true);
      if (r == null || f.equals(r.getHitBlock()) || near(f, e, to)) return true;
    }
    return false;
  }
  /** a hearth is often set in stone: what is one block thick lets the heat of a fire through, also at a slant; a wall of two or water does not */
  private static boolean near(Block fire, Location e, Vector to) {
    double far = to.length(), stone = 0; Location at = e.clone(); Vector step = to.clone().multiply(.1 / far);
    for (double d = 0; d < far; d += .1, at.add(step)) {
      Block b = at.getBlock(); if (b.equals(fire)) return true; if (b.isLiquid() || !b.isPassable() && (stone += .1) > 1.75) return false;
    }
    return true;
  }
  private void whiten(int x, int z) {
    if (!w.isChunkLoaded(x >> 4, z >> 4) || white.size() > 6000) return;
    Block b = w.getHighestBlockAt(x, z, HeightMap.MOTION_BLOCKING), up = b.getRelative(0, 1, 0); if (up.getLightFromBlocks() > 9) return;
    if (b.getType() == Material.WATER && b.getBlockData() instanceof Levelled v && v.getLevel() == 0) { white.putIfAbsent(b, b.getBlockData()); b.setType(Material.ICE, false); }
    else if (up.isEmpty() && b.getType().isOccluding()) { white.putIfAbsent(up, up.getBlockData()); up.setType(Material.SNOW, false); }
  }
  /** what is still white of it becomes again what it was */
  private void thaw(int most) {
    if (white.isEmpty()) return; Iterator<Map.Entry<Block, BlockData>> i = white.entrySet().iterator();
    for (int n = 0; n < most && i.hasNext(); n++) { var e = i.next(); i.remove(); Material m = e.getKey().getType(); if (m == Material.SNOW || m == Material.ICE) e.getKey().setBlockData(e.getValue(), true); }
  }

  // ---- the crate ----
  private void plane(Spell s) {
    s.left = 90 * 20; seek(s, 12, null);
  }
  /** a place some streets away from somebody and close to nobody; it may be where no one has been yet, so the land is fetched first */
  private void seek(Spell s, int tries, Location best) {
    List<Player> all = folk(); if (on.get("drop") != s) return;
    if (tries == 0 && best != null) { best.getChunk().addPluginChunkTicket(city); fly(s, best); return; } if (all.isEmpty() || tries == 0) { end("drop"); return; }
    Player one = all.get(d.nextInt(all.size())); double a = d.nextDouble() * Math.PI * 2, far = 170 + d.nextDouble() * 60; Location mid = one.getLocation().add(Math.cos(a) * far, 0, Math.sin(a) * far);
    if (all.stream().anyMatch(p -> Math.hypot(p.getLocation().getX() - mid.getX(), p.getLocation().getZ() - mid.getZ()) < 80)) { seek(s, tries - 1, best); return; }
    int x = mid.getBlockX() >> 4, z = mid.getBlockZ() >> 4; List<java.util.concurrent.CompletableFuture<Chunk>> land = new ArrayList<>();
    for (int i = -1; i <= 1; i++) for (int j = -1; j <= 1; j++) land.add(w.getChunkAtAsync(x + i, z + j));
    java.util.concurrent.CompletableFuture.allOf(land.toArray(java.util.concurrent.CompletableFuture[]::new)).thenRun(() -> {
      if (on.get("drop") != s) return; Location to = best; double level = w.getSpawnLocation().getY();
      for (int i = 0; i < 80; i++) { // down in the streets, not on the roof of a tower
        Location c = mid.clone().add(d.nextInt(31) - 15, 0, d.nextInt(31) - 15); if (!c.isChunkLoaded()) continue;
        Block b = w.getHighestBlockAt(c, HeightMap.MOTION_BLOCKING); if (!b.getType().isOccluding() || !b.getRelative(0, 1, 0).isEmpty()) continue;
        if (to == null || Math.abs(b.getY() - level) < Math.abs(to.getY() - level)) to = b.getLocation().add(.5, 1, .5);
      }
      if (to != null && Math.abs(to.getY() - level) < 7) seek(s, 0, to); else seek(s, tries - 1, to);
    });
  }
  private void fly(Spell s, Location land) {
    Location high = land.clone().add(0, 75, 0); double a = d.nextDouble() * Math.PI * 2; Vector way = new Vector(Math.cos(a), 0, Math.sin(a));
    Quaternionf turn = new Quaternionf().rotationTo(new Vector3f(0, -1, 0), way.toVector3f()); Location at = high.clone().add(0, 12, 0).subtract(way.clone().multiply(90));
    city.getLogger().info("the crate comes down at " + land.getBlockX() + ", " + land.getBlockY() + ", " + land.getBlockZ());
    w.getChunkAtAsync(at).thenRun(() -> {
    List<BlockDisplay> ship = List.of(part(at, Material.LIGHT_GRAY_CONCRETE, turn, 2.4f, 14, -7), wing(at, way, 20, 3, 0), wing(at, way, 8, 2, -6));
    List<ItemStack> load = load(land); String what = list(load);
    tell(p -> "a plane with a loudspeaker: supplies are coming down " + where(p.getLocation(), land) + ". In the crate: " + what);
    new BukkitRunnable() { int t = 0; @Override public void run() {
      if (t++ > 90 || on.get("drop") != s) { if (t <= 45) land.getChunk().removePluginChunkTicket(city); cancel(); ship.forEach(Entity::remove); props.removeAll(ship); return; }
      at.add(way.clone().multiply(2)); if (at.isChunkLoaded()) for (BlockDisplay b : ship) b.teleport(at); if (t % 8 == 1) w.playSound(at, Sound.ENTITY_MINECART_RIDING, SoundCategory.WEATHER, 8, .5f);
      if (t == 45) crate(high, land, load, s);
    } }.runTaskTimer(city, 1, 1);
    });
  }
  private BlockDisplay wing(Location at, Vector way, float span, float deep, float back) {
    Quaternionf turn = new Quaternionf().rotationY((float) Math.atan2(way.getX(), way.getZ())); BlockDisplay b = part(at, Material.GRAY_CONCRETE, turn, 1, 1, 0);
    b.setTransformation(new Transformation(turn.transform(new Vector3f(-span / 2, 0, back - deep / 2)), turn, new Vector3f(span, .4f, deep), new Quaternionf())); return b;
  }
  /** what is in it, drawn before it falls, so that the plane can say so */
  private List<ItemStack> load(Location at) {
    var t = Bukkit.getLootTable(new NamespacedKey("city", "drop")); if (t == null) return List.of(); List<ItemStack> all = new ArrayList<>();
    for (ItemStack i : t.populateLoot(d, new org.bukkit.loot.LootContext.Builder(at).build())) { ItemStack same = all.stream().filter(o -> o.isSimilar(i) && o.getAmount() + i.getAmount() <= o.getMaxStackSize()).findFirst().orElse(null); if (same == null) all.add(i.clone()); else same.add(i.getAmount()); }
    return all;
  }
  private static String list(List<ItemStack> load) {
    Map<String, Integer> n = new LinkedHashMap<>(); for (ItemStack i : load) n.merge(i.getType().getKey().getKey().replace('_', ' '), i.getAmount(), Integer::sum);
    StringJoiner s = new StringJoiner(", "); for (var e : n.entrySet()) { if (s.length() > 170) { s.add("and more"); break; } s.add(e.getValue() + " " + e.getKey()); } return s.toString(); // an agent hears 300 letters
  }
  private void crate(Location high, Location land, List<ItemStack> load, Spell s) {
    Quaternionf no = new Quaternionf(); Location at = high.clone();
    List<BlockDisplay> body = List.of(part(at, Material.BARREL, no, 1, 1, 0), part(at, Material.WHITE_WOOL, no, 4.4f, .5f, 4.2f), part(at, Material.RED_WOOL, no, 2.6f, .5f, 4.7f), part(at, Material.OAK_FENCE, no, .5f, 3.4f, 1));
    new BukkitRunnable() { @Override public void run() {
      if (on.get("drop") != s) { off(); return; }
      if (at.getY() - land.getY() > .3) { at.subtract(0, Math.min(.22, at.getY() - land.getY()), 0); for (BlockDisplay b : body) b.teleport(at); return; }
      off(); Block b = land.getBlock(); if (!b.isEmpty() && !b.isReplaceable()) b = w.getHighestBlockAt(land, HeightMap.MOTION_BLOCKING).getRelative(0, 1, 0);
      b.setType(Material.BARREL); if (b.getState() instanceof Barrel box) box.getInventory().addItem(load.toArray(ItemStack[]::new));
      w.playSound(b.getLocation(), Sound.BLOCK_WOOD_FALL, SoundCategory.WEATHER, 4, .6f); smoke(b);
      Location l = b.getLocation(); tell(p -> "the crate has come down at " + l.getBlockX() + ", " + l.getBlockY() + ", " + l.getBlockZ() + ", " + where(p.getLocation(), l) + "; smoke rises from it");
    }
      void off() { cancel(); body.forEach(Entity::remove); props.removeAll(body); land.getChunk().removePluginChunkTicket(city); }
    }.runTaskTimer(city, 1, 1);
  }
  /** until somebody has taken something out, or for twenty minutes */
  private static int count(Block b) { return b.getState() instanceof Barrel x ? Arrays.stream(x.getInventory().getContents()).filter(Objects::nonNull).mapToInt(ItemStack::getAmount).sum() : 0; }
  private void smoke(Block b) {
    int full = count(b);
    new BukkitRunnable() { int t = 0; @Override public void run() {
      if (t++ > 2400 || b.getWorld().isChunkLoaded(b.getX() >> 4, b.getZ() >> 4) && count(b) < full) { cancel(); return; }
      if (b.getWorld().isChunkLoaded(b.getX() >> 4, b.getZ() >> 4)) w.spawnParticle(Particle.CAMPFIRE_SIGNAL_SMOKE, b.getLocation().add(.5, 1.2, .5), 0, 0, .09, 0, 1, null, true);
    } }.runTaskTimer(city, 1, 10);
  }
}
