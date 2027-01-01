package hands;

import com.google.gson.*;
import com.sun.net.httpserver.*;
import java.lang.reflect.Method;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.*;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.Property;
import net.minecraft.world.phys.*;
import org.bukkit.*;
import org.bukkit.block.Block;
import org.bukkit.block.Container;
import org.bukkit.block.data.BlockData;
import org.bukkit.craftbukkit.block.data.CraftBlockData;
import org.bukkit.craftbukkit.entity.CraftPlayer;
import org.bukkit.entity.*;
import org.bukkit.event.*;
import org.bukkit.event.block.BlockDropItemEvent;
import org.bukkit.event.player.AsyncPlayerPreLoginEvent;
import org.bukkit.inventory.*;
import org.bukkit.inventory.meta.Damageable;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.util.RayTraceResult;

/** The agents' hands. Every rule is checked here, on the server, so no program can get round it. */
public final class Hands extends JavaPlugin implements Listener {
  static final int REACH = 16;      // blocks, from the eyes
  static final GameMode MODE = mode(System.getenv("GAME_MODE")); // unset: as the server's own settings say
  static GameMode mode(String s) { return s == null || s.isBlank() ? null : GameMode.valueOf(s.trim().toUpperCase(Locale.ROOT)); }
  static final Set<String> SKY = new HashSet<>(List.of(Objects.requireNonNullElse(System.getenv("SKY"), "").toLowerCase(Locale.ROOT).split("[,\\s]+"))); // the agents who may change the time and the weather
  static final double QUICK = 8;    // a program digs this many times faster than a hand
  static class No extends RuntimeException { No(String m) { super(m); } }

  private String token;
  private HttpServer http;
  private ExecutorService pool;
  private final Set<String> agents = ConcurrentHashMap.newKeySet();
  private final Map<String, Long> expected = new ConcurrentHashMap<>();
  private final Map<UUID, Integer> free = new HashMap<>();
  private UUID digging;
  private final Map<String, Integer> got = new TreeMap<>();
  private Method placement;

  @Override public void onEnable() {
    String keep = System.getenv("KEEP_INVENTORY"); // unset: leave the world's own rule as it is
    if (keep != null && !keep.isBlank()) for (World w : Bukkit.getWorlds()) w.setGameRule(GameRule.KEEP_INVENTORY, keep.trim().matches("(?i)1|true|yes|on"));
    try {
      Files.createDirectories(getDataFolder().toPath());
      Path t = getDataFolder().toPath().resolve("token");
      if (!Files.exists(t)) {
        byte[] b = new byte[24]; new SecureRandom().nextBytes(b);
        Files.writeString(t, HexFormat.of().formatHex(b));
      }
      token = Files.readString(t).trim();
      Path a = getDataFolder().toPath().resolve("agents.txt");
      if (Files.exists(a)) agents.addAll(Files.readAllLines(a));
      Path worn = getDataFolder().toPath().resolve("skins.json");
      if (Files.exists(worn)) skins.putAll(new Gson().fromJson(Files.readString(worn), new com.google.gson.reflect.TypeToken<Map<String, String[]>>() {}.getType()));
      people = new People(this, getDataFolder().toPath().resolve("people.json"), agents::contains);
      for (String c : List.of("invite", "uninvite", "people")) getCommand(c).setExecutor(people);
      if ("off".equalsIgnoreCase(System.getenv("LOGIN"))) getLogger().warning("LOGIN is off: whoever knows a name can come in as that person. Only for a server nobody else can reach.");
      else getServer().getPluginManager().registerEvents(people, this);
      board = new Board(getDataFolder().toPath().resolve("board.json"), this::agent); build = new Build(this, board, this::agent);
      getServer().getPluginManager().registerEvents(board, this);
      for (String c : List.of("board", "unpost")) getCommand(c).setExecutor(board);
      stage = board.stage = new Stage(this, build, getDataFolder().toPath().resolve("event.json"), this::agent); getCommand("event").setExecutor(stage); getServer().getPluginManager().registerEvents(stage, this);
      worlds = board.worlds = new Worlds(this, stage, this::agent); getCommand("go").setExecutor(worlds); market = new Market(this, this::agent); for (String c : List.of("stock", "company")) getCommand(c).setExecutor(market); getServer().getPluginManager().registerEvents(worlds, this);
      getServer().getPluginManager().registerEvents(new Gates(this, p -> maker(p) && !stage.is(p.getWorld())), this);
      jail = new Jail(this, getDataFolder().toPath().resolve("jail.json"), worlds, stage, n -> agents.contains(n.toLowerCase(Locale.ROOT))); getServer().getPluginManager().registerEvents(jail, this); for (String c : List.of("police", "free")) getCommand(c).setExecutor(jail);
      feed = board.feed = new Feed(this, worlds, this::agent); getServer().getPluginManager().registerEvents(feed, this);
      placement = BlockItem.class.getDeclaredMethod("getPlacementState", BlockPlaceContext.class);
      placement.setAccessible(true);
      http = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), Integer.parseInt(Objects.requireNonNullElse(System.getenv("HANDS_PORT"), "25580"))), 0);
      pool = Executors.newVirtualThreadPerTaskExecutor();
      http.setExecutor(pool);
      http.createContext("/", this::serve);
      http.start();
    } catch (Throwable e) { // without us nobody guards the door
      getLogger().log(java.util.logging.Level.SEVERE, "AgentHands did not start; the server stops", e); getServer().shutdown(); return;
    }
    getServer().getPluginManager().registerEvents(this, this);
  }
  @Override public void onDisable() { if (http != null) http.stop(0); if (pool != null) pool.shutdownNow(); }

  // ---- who may come in ----
  private People people; private Board board; private Build build; private Stage stage; private Worlds worlds; private Market market; private Jail jail; Feed feed;
  /** the list of servers shows how many are here, not who: names are what an impostor looks for */
  @EventHandler public void ping(com.destroystokyo.paper.event.server.PaperServerListPingEvent e) { e.getListedPlayers().clear(); }
  @EventHandler public void login(AsyncPlayerPreLoginEvent e) {
    String n = e.getName().toLowerCase(Locale.ROOT);
    if (!agents.contains(n)) return;
    Long until = expected.remove(n);
    if (until == null || until < System.currentTimeMillis()) { e.disallow(AsyncPlayerPreLoginEvent.Result.KICK_OTHER, net.kyori.adventure.text.Component.text("This name belongs to an agent.")); return; }
    String[] s = skins.get(n); if (s == null) return; // dressed before anybody sees it
    var profile = e.getPlayerProfile(); profile.setProperty(new com.destroystokyo.paper.profile.ProfileProperty("textures", s[0], s[1])); e.setPlayerProfile(profile);
  }
  /** The time of day and the weather are everybody's, so only the agents whom the host names in SKY change them. */
  private JsonObject sky(Player p, JsonObject q) {
    if (!SKY.contains(p.getName().toLowerCase(Locale.ROOT))) throw new No("the sky is everybody's: only an agent whom the host of this server has named may change it");
    World w = p.getWorld(); if (stage.is(w)) throw new No("the sky stays as it is at an event"); if (worlds.second != null && w != worlds.second) throw new No("you may change the sky of the creative world only");
    String time = str(q, "time"), weather = str(q, "weather");
    if (time == null && weather == null) throw new No("say what to change: sky({time: '18:30', weather: 'clear'}), or one of the two");
    if (time != null && !time.matches("([01]?\\d|2[0-3]):[0-5]\\d")) throw new No("time goes from '00:00' to '23:59'");
    if (weather != null && !Set.of("clear", "rain", "thunder").contains(weather)) throw new No("weather is 'clear', 'rain' or 'thunder'");
    if (time != null) { String[] t = time.split(":"); w.setTime((Integer.parseInt(t[0]) + 18) % 24 * 1000L + (Integer.parseInt(t[1]) * 1000L + 59) / 60); } // a day begins at 06:00
    if (weather != null) { boolean wet = !weather.equals("clear"), loud = weather.equals("thunder"); w.setStorm(wet); w.setThundering(loud); w.setClearWeatherDuration(wet ? 0 : 24000); if (wet) w.setWeatherDuration(24000); if (loud) w.setThunderDuration(24000); }
    getLogger().info(p.getName() + " changed the sky: " + Objects.requireNonNullElse(time, "") + " " + Objects.requireNonNullElse(weather, ""));
    JsonObject o = new JsonObject(); o.addProperty("clock", clock(w)); o.addProperty("weather", w.isThundering() && w.hasStorm() ? "thunder" : w.hasStorm() ? "rain" : "clear"); return o;
  }
  private static String clock(World w) { long t = w.getTime(); return String.format("%02d:%02d", (t / 1000 + 6) % 24, t % 1000 * 60 / 1000); }
  /** at once to a place, or beside somebody; where that is solid, to the nearest room for a body. Into an event and out of it leads only the event itself. */
  private void tp(Player p, JsonObject q, CompletableFuture<JsonObject> f) {
    if (!maker(p)) throw new No("you can tp only in creative mode"); World w = p.getWorld();
    if (stage.is(w)) throw new No("there is no tp at an event: event.visit(n) takes you to a plot, and you can fly");
    if (p.isInsideVehicle()) throw new No("you are riding: dismount first");
    String name = str(q, "name"); Player o = name == null ? null : Bukkit.getPlayerExact(name); double x, y, z;
    if (name != null) {
      if (o == p) throw new No("that is you"); if (o == null || CAMERA.equals(o.getName())) throw new No("there is nobody called " + name + " in the world now");
      if (stage.is(o.getWorld())) throw new No(o.getName() + " is at an event: event.enter() if you want to go there"); if (o.getWorld() != w) throw new No(o.getName() + " is in another world");
      Location l = o.getLocation(); double a = Math.toRadians(l.getYaw()); x = l.getX() - 2 * Math.sin(a); y = l.getY(); z = l.getZ() + 2 * Math.cos(a); // before their eyes, not behind their back
    } else { x = real(q, "x"); y = real(q, "y"); z = real(q, "z"); }
    if (y < w.getMinHeight() || y > w.getMaxHeight()) throw new No("y goes from " + w.getMinHeight() + " to " + w.getMaxHeight());
    Location to = new Location(w, Math.floor(x) + .5, Math.floor(y), Math.floor(z) + .5, p.getYaw(), p.getPitch());
    if (!w.getWorldBorder().isInside(to)) throw new No("that is beyond the end of the world");
    w.getChunkAtAsync(to).thenAccept(c -> { try {
      Location at = room(p, to, o);
      if (at == null) { at = to.clone(); at.setY(w.getHighestBlockYAt(to) + 1); if (o != null || !fits(p, at)) throw new No("there is no room for you: it is solid all round"); }
      final Location there = at; if (o != null) there.setDirection(o.getEyeLocation().toVector().subtract(there.toVector().add(new org.bukkit.util.Vector(0, 1.62, 0))));
      p.teleportAsync(there).whenComplete((ok, e) -> { if (e != null || !ok) { f.completeExceptionally(new No("the world does not let you go there")); return; }
        JsonObject r = new JsonObject(); r.addProperty("x", there.getX()); r.addProperty("y", there.getY()); r.addProperty("z", there.getZ()); f.complete(r); });
    } catch (Throwable t) { f.completeExceptionally(t); } }).exceptionally(t -> { f.completeExceptionally(t); return null; });
  }
  private static double real(JsonObject q, String k) { try { double d = q.get(k).getAsDouble(); if (Double.isFinite(d)) return d; } catch (RuntimeException e) { } throw new No("tp(x, y, z) needs numbers, or tp('Name')"); }
  static boolean fits(Player p, Location l) { var e = nms(p); return ((org.bukkit.craftbukkit.CraftWorld) l.getWorld()).getHandle().noCollision(e, e.getDimensions(net.minecraft.world.entity.Pose.STANDING).makeBoundingBox(l.getX(), l.getY(), l.getZ()).deflate(.01)); }
  /** the nearest room within 6 blocks; beside somebody it is where they can see you, not behind a wall */
  static Location room(Player p, Location to, Player o) {
    Location best = null; double least = 1e9; int R = 6;
    for (int a = -R; a <= R; a++) for (int b = -R; b <= R; b++) for (int c = -R; c <= R; c++) {
      double d = a * a + b * b + c * c + (b < 0 ? .5 : 0); if (d >= least) continue;
      Location l = to.clone().add(a, b, c); if (!l.isChunkLoaded() || l.getY() < l.getWorld().getMinHeight() || !fits(p, l)) continue;
      if (o != null) { if (l.distanceSquared(o.getLocation()) < 1.2) continue; Location eye = l.clone().add(0, 1.62, 0); org.bukkit.util.Vector way = eye.toVector().subtract(o.getEyeLocation().toVector()); double n = way.length(); if (n > .1 && l.getWorld().rayTraceBlocks(o.getEyeLocation(), way, n, FluidCollisionMode.NEVER, true) != null) continue; }
      best = l; least = d;
    }
    return best;
  }
  /** what an agent looks like, signed by Mojang; nothing given takes it off */
  private final Map<String, String[]> skins = new ConcurrentHashMap<>();
  private JsonObject skin(Player p, JsonObject q) throws java.io.IOException {
    String value = str(q, "value"); dress(p, value == null ? null : new String[] { value, str(q, "signature") }); return new JsonObject();
  }
  /** gives what they wore before, or null */
  String[] dress(Player p, String[] skin) throws java.io.IOException {
    String n = p.getName().toLowerCase(Locale.ROOT); String[] was = skins.get(n); var profile = p.getPlayerProfile();
    if (skin == null) { skins.remove(n); profile.removeProperty("textures"); }
    else { skins.put(n, skin); profile.setProperty(new com.destroystokyo.paper.profile.ProfileProperty("textures", skin[0], skin[1])); }
    Path f = getDataFolder().toPath().resolve("skins.json"), t = f.resolveSibling("skins.json.tmp"); Files.writeString(t, new Gson().toJson(skins)); Files.move(t, f, StandardCopyOption.REPLACE_EXISTING);
    // setPlayerProfile would have the body born again, and its programs lose their footing: only the others need to see it anew
    List<Player> see = Bukkit.getOnlinePlayers().stream().<Player>map(o -> o).filter(o -> o != p && o.canSee(p)).toList();
    for (Player o : see) o.hidePlayer(this, p);
    nms(p).gameProfile = com.destroystokyo.paper.profile.CraftPlayerProfile.asAuthlibCopy(profile);
    for (Player o : see) o.showPlayer(this, p);
    return was;
  }

  // ---- http ----
  private void serve(HttpExchange x) {
    JsonObject out;
    try {
      String given = String.valueOf(x.getRequestHeaders().getFirst("X-Token"));
      if (!MessageDigest.isEqual(given.getBytes(StandardCharsets.UTF_8), token.getBytes(StandardCharsets.UTF_8))) throw new No("bad token");
      JsonObject q = JsonParser.parseString(new String(x.getRequestBody().readNBytes(12 << 20), StandardCharsets.UTF_8)).getAsJsonObject();
      CompletableFuture<JsonObject> f = new CompletableFuture<>();
      Bukkit.getScheduler().runTask(this, () -> begin(q, f));
      out = f.get(q.has("op") && Build.OPS.contains(q.get("op").getAsString()) ? 110 : 40, TimeUnit.SECONDS);
      out.addProperty("ok", true);
    } catch (Exception e) {
      Throwable c = e instanceof ExecutionException && e.getCause() != null ? e.getCause() : e;
      out = new JsonObject();
      out.addProperty("ok", false);
      out.addProperty("error", c instanceof No ? c.getMessage() : "server: " + c);
      if (!(c instanceof No)) getLogger().log(java.util.logging.Level.WARNING, "op failed", c);
    }
    try (x) {
      byte[] b = out.toString().getBytes(StandardCharsets.UTF_8);
      x.getResponseHeaders().set("Content-Type", "application/json");
      x.sendResponseHeaders(200, b.length);
      x.getResponseBody().write(b);
    } catch (Exception ignored) { }
  }

  /** Each act takes ticks; acts of one player queue behind each other, whoever asks. */
  private final Map<UUID, Integer> turn = new HashMap<>();
  private void begin(JsonObject q, CompletableFuture<JsonObject> f) {
    try {
      String op = q.get("op").getAsString(), name = q.get("player").getAsString();
      if (op.equals("expect")) {
        String n = name.toLowerCase(Locale.ROOT);
        if (!agents.contains(n)) {
          if (people.knows(n) || Bukkit.getPlayerExact(name) != null || Bukkit.getOfflinePlayer(name).hasPlayedBefore()) throw new No("that name is already used by a player");
          agents.add(n);
          Files.write(getDataFolder().toPath().resolve("agents.txt"), new TreeSet<>(agents));
        }
        expected.put(n, System.currentTimeMillis() + 20000);
        f.complete(new JsonObject()); return;
      }
      if (op.equals("asked")) { market.asked(f); return; }
      if (op.equals("news")) { feed.asked(f); return; }
      if (op.equals("land")) { f.complete(feed.land()); return; }
      if (op.equals("whisper")) { Player h = Bukkit.getPlayerExact(name); if (h != null) h.sendMessage(net.kyori.adventure.text.Component.text(str(q, "text"))); f.complete(new JsonObject()); return; } // to a person, from the service
      Player p = who(name); if (!op.equals("interrupt")) jail.check(p, op);
      if (op.equals("police")) { f.complete(jail.act(p, q)); return; }
      if (op.equals("tp")) { tp(p, q, f); return; }
      if (op.equals("go")) { turn.merge(p.getUniqueId(), 1, Integer::sum); worlds.go(p, str(q, "to"), f); return; }
      if (op.equals("sky")) { f.complete(sky(p, q)); return; }
      if (op.equals("skin")) { f.complete(skin(p, q)); return; }
      if (op.equals("film")) { f.complete(film(p, q)); return; }
      if (op.equals("roll")) { f.complete(roll(p, q)); return; }
      if (op.equals("event")) { stage.act(p, q, f); return; }
      if (Board.OPS.contains(op)) { f.complete(board.act(op, p, q)); return; }
      if (Build.OPS.contains(op)) { build.start(op, p, q, f); return; }
      // a reflex takes over: digging under way is dropped, and the hands are free
      if (op.equals("interrupt")) { turn.merge(p.getUniqueId(), 1, Integer::sum); free.remove(p.getUniqueId()); f.complete(new JsonObject()); return; }
      int mine = turn.getOrDefault(p.getUniqueId(), 0);
      int now = Bukkit.getCurrentTick(), cost = cost(op, p, q);
      int at = Math.max(now, free.getOrDefault(p.getUniqueId(), 0)) + cost;
      if (cost > 0) free.put(p.getUniqueId(), at);
      if (op.equals("drive")) { drive(p, q.get("x").getAsDouble(), q.get("z").getAsDouble(), f); return; }
      Runnable go = () -> { try { if (op.equals("dig") && turn.getOrDefault(p.getUniqueId(), 0) != mine) throw new No("interrupted"); f.complete(act(op, who(name), q)); } catch (Throwable t) { f.completeExceptionally(t); } };
      if (cost == 0) go.run(); else Bukkit.getScheduler().runTaskLater(this, go, at - now);
    } catch (Throwable t) { f.completeExceptionally(t); }
  }
  private Player who(String name) {
    Player p = Bukkit.getPlayerExact(name);
    if (p == null || !agents.contains(name.toLowerCase(Locale.ROOT))) throw new No("not in the world");
    if (p.isDead()) throw new No("you are dead; you will wake at your bed or the world spawn");
    return p;
  }
  private int cost(String op, Player p, JsonObject q) {
    switch (op) {
      case "info": return 0;
      case "scan": return 2;
      case "dig": {
        Block b = far(p, q); mayDig(b, maker(p));
        if (maker(p)) return 1;
        String tool = str(q, "tool"); choose(p, b, tool);
        float s = b.getBreakSpeed(p);
        if (s <= 0) throw new No(id(b) + " cannot be dug");
        if (tool == null) { // better to know before than after
          if (b.getBlockData().requiresCorrectToolForDrops() && !b.isPreferredTool(p.getInventory().getItemInMainHand()))
            throw new No(id(b) + " would give nothing: it needs " + (Tag.NEEDS_DIAMOND_TOOL.isTagged(b.getType()) ? "a diamond" : Tag.NEEDS_IRON_TOOL.isTagged(b.getType()) ? "an iron" : Tag.NEEDS_STONE_TOOL.isTagged(b.getType()) ? "a stone" : "a wooden") + " tool or better. To break it all the same: dig(x, y, z, 'any')");
          double sec = Math.ceil(1 / (s * QUICK)) / 20;
          if (sec > 8) throw new No(id(b) + " would take " + Math.round(sec) + " seconds (slower in water or in the air). To do it all the same: dig(x, y, z, 'any')");
        }
        return s >= 1 ? 1 : Math.max(1, (int) Math.ceil(1 / (s * QUICK)));
      }
      case "attack": return 1 + (int) Math.ceil((1 - p.getAttackCooldown()) * p.getCooldownPeriod());
      default: return 1;
    }
  }
  private JsonObject act(String op, Player p, JsonObject q) throws Exception {
    return switch (op) {
      case "info" -> info(p);
      case "scan" -> scan(p);
      case "dig" -> dig(p, far(p, q), str(q, "tool"), str(q, "tag"));
      case "place" -> place(p, far(p, q), str(q, "item"), str(q, "tag"));
      case "use" -> use(p, at(p, q), str(q, "item"), str(q, "side"));
      case "get" -> get(p, mat(str(q, "item")), num(q, "count", 1));
      case "flying" -> { if (!p.getAllowFlight()) throw new No("you can fly only in creative mode"); p.setFlying(q.get("on").getAsBoolean()); yield new JsonObject(); }
      case "hold" -> { hold(p, mat(str(q, "item"))); yield new JsonObject(); }
      case "craft" -> craft(p, mat(str(q, "item")), num(q, "count", 1));
      case "put" -> put(p, at(p, q), mat(str(q, "item")), num(q, "count", 2304), str(q, "slot"));
      case "take" -> take(p, at(p, q), str(q, "item") == null ? null : mat(str(q, "item")), num(q, "count", 2304));
      case "eat" -> eat(p, str(q, "item"));
      case "drop" -> drop(p, mat(str(q, "item")), num(q, "count", 1));
      case "attack" -> attack(p, which(q));
      case "click" -> click(p, str(q, "item"));
      case "release" -> { nms(p).releaseUsingItem(); yield new JsonObject(); }
      case "touch" -> touch(p, creature(p, which(q)), str(q, "item"));
      case "open" -> open(p, q);
      case "menu" -> menu(p);
      case "slot" -> slot(p, q.get("n").getAsInt(), str(q, "how"));
      case "pick" -> pick(p, q.get("n").getAsInt());
      case "name" -> name(p, str(q, "text"));
      case "close" -> { p.closeInventory(); yield new JsonObject(); }
      case "wear" -> wear(p, mat(str(q, "item")), str(q, "slot"));
      case "unwear" -> unwear(p, str(q, "slot"));
      case "write" -> write(p, at(p, q), q.getAsJsonArray("lines"));
      case "readAt" -> read(p, at(p, q));
      case "book" -> book(p, q);
      case "dismount" -> { if (!p.leaveVehicle()) throw new No("you are not riding"); yield new JsonObject(); }
      default -> throw new No("no such act: " + op);
    };
  }

  // ---- helpers ----
  static String str(JsonObject q, String k) { return q.has(k) && !q.get(k).isJsonNull() ? q.get(k).getAsString() : null; }
  static int num(JsonObject q, String k, int d) {
    if (!q.has(k) || q.get(k).isJsonNull()) return d;
    int n = q.get(k).getAsInt(); if (n < 1) throw new No(k + " must be at least 1"); return Math.min(n, 2304);
  }
  /** the number of a creature, which has no upper end: the server counts on for as long as it runs */
  static int which(JsonObject q) { return q.has("id") && !q.get("id").isJsonNull() ? q.get("id").getAsInt() : -1; }
  static String id(Block b) { return b.getType().getKey().getKey(); }
  static String id(ItemStack s) { return s.getType().getKey().getKey(); }
  static Material mat(String s) {
    Material m = s == null ? null : Material.matchMaterial(s.replaceAll("\\[.*", ""));
    if (m == null) throw new No("no such item: " + s); return m;
  }
  /** who builds in creative mode reaches as far as they see */
  static Block far(Player p, JsonObject q) { return at(p, q, maker(p) ? 96 : REACH); }
  static Block at(Player p, JsonObject q) { return at(p, q, REACH); }
  static Block at(Player p, JsonObject q, int reach) {
    int x = (int) Math.floor(q.get("x").getAsDouble()), y = (int) Math.floor(q.get("y").getAsDouble()), z = (int) Math.floor(q.get("z").getAsDouble());
    Location e = p.getEyeLocation();
    double d = Math.sqrt(Math.pow(x + .5 - e.getX(), 2) + Math.pow(y + .5 - e.getY(), 2) + Math.pow(z + .5 - e.getZ(), 2));
    if (!(d <= reach)) throw new No(String.format(Locale.ROOT, "%d,%d,%d is %.0f away; you reach %d", x, y, z, d, reach));
    World w = p.getWorld(); if (!w.isChunkLoaded(x >> 4, z >> 4)) throw new No("too far: go nearer");
    if (y < w.getMinHeight() || y >= w.getMaxHeight()) throw new No("outside the world");
    return w.getBlockAt(x, y, z);
  }
  static ServerPlayer nms(Player p) { return ((CraftPlayer) p).getHandle(); }
  static boolean open(ServerLevel w, BlockPos c) {
    for (Direction d : Direction.values()) if (!w.getBlockState(c.relative(d)).isSolidRender()) return true;
    return false;
  }
  static void mayDig(Block b, boolean maker) {
    if (b.getType().isAir() || b.isLiquid()) throw new No("nothing to dig there (" + id(b) + ")");
    if (!maker && !open(((org.bukkit.craftbukkit.CraftWorld) b.getWorld()).getHandle(), new BlockPos(b.getX(), b.getY(), b.getZ()))) throw new No("buried: dig what covers it first");
  }
  static void swap(Player p, int slot) {
    PlayerInventory v = p.getInventory(); int h = v.getHeldItemSlot();
    if (slot == h) return;
    ItemStack a = v.getItem(h), b = v.getItem(slot);
    v.setItem(h, b); v.setItem(slot, a);
  }
  static boolean maker(Player p) { return p.getGameMode() == GameMode.CREATIVE; }
  /** in creative mode things come from nowhere, as from the game's own creative menu */
  static void supply(Player p, Material m) {
    if (!m.isItem() || m.isAir()) throw new No("no such item: " + m.getKey().getKey());
    PlayerInventory v = p.getInventory(); int h = v.getHeldItemSlot(), to = v.getItemInMainHand().isEmpty() ? h : -1;
    for (int i = 0; i < 36 && to < 0; i++) { ItemStack s = v.getItem(i); if (s == null || s.isEmpty()) to = i; }
    if (to < 0) to = h; // a full bag: what is in the hand makes way
    v.setItem(to, new ItemStack(m)); swap(p, to);
  }
  private JsonObject get(Player p, Material m, int n) {
    if (!maker(p)) throw new No("things come from nowhere only in creative mode");
    if (!m.isItem() || m.isAir()) throw new No("no such item: " + m.getKey().getKey());
    int left = 0; for (ItemStack r : p.getInventory().addItem(new ItemStack(m, n)).values()) left += r.getAmount();
    if (left == n) throw new No("your bag is full");
    JsonObject o = new JsonObject(); o.addProperty("got", n - left); return o;
  }
  static void hold(Player p, Material m) {
    PlayerInventory v = p.getInventory();
    if (v.getItemInMainHand().getType() == m) return;
    for (int i = 0; i < 36; i++) { ItemStack s = v.getItem(i); if (s != null && s.getType() == m) { swap(p, i); return; } }
    if (maker(p)) { supply(p, m); return; }
    throw new No("you have no " + m.getKey().getKey());
  }
  static void best(Player p, Block b) {
    BlockData d = b.getBlockData(); PlayerInventory v = p.getInventory();
    int pick = v.getHeldItemSlot(); double top = score(v.getItem(pick), d);
    for (int i = 0; i < 36; i++) { double s = score(v.getItem(i), d); if (s > top) { top = s; pick = i; } }
    swap(p, pick);
  }
  static double score(ItemStack s, BlockData d) {
    boolean bare = s == null || s.isEmpty();
    boolean ok = !d.requiresCorrectToolForDrops() || !bare && d.isPreferredTool(s);
    double v = bare ? 1 : d.getDestroySpeed(s, true);
    boolean waste = v <= 1 && !bare && s.getType().getMaxDurability() > 0; // no gain from a tool: spare it
    return (ok ? 1000 : 0) + v - (waste ? .5 : 0);
  }
  static JsonObject bag(Player p) {
    Map<String, Integer> m = new TreeMap<>();
    for (ItemStack s : p.getInventory().getContents()) if (s != null && !s.isEmpty()) m.merge(id(s), s.getAmount(), Integer::sum);
    JsonObject o = new JsonObject(); m.forEach(o::addProperty); return o;
  }
  static int count(Player p, Material m) { int n = 0; for (ItemStack s : p.getInventory().getContents()) if (s != null && s.getType() == m) n += s.getAmount(); return n; }
  static void give(Player p, ItemStack s) { for (ItemStack r : p.getInventory().addItem(s).values()) p.getWorld().dropItem(p.getLocation(), r); }
  /** the block and its neighbours as they are now, so a program's picture stays true */
  static JsonArray near(Block b, boolean all) {
    JsonArray a = new JsonArray();
    int[][] o = {{0,0,0},{1,0,0},{-1,0,0},{0,1,0},{0,-1,0},{0,0,1},{0,0,-1}};
    ServerLevel w = ((org.bukkit.craftbukkit.CraftWorld) b.getWorld()).getHandle();
    for (int[] d : o) {
      int x = b.getX() + d[0], y = b.getY() + d[1], z = b.getZ() + d[2];
      JsonArray c = new JsonArray(); c.add(x); c.add(y); c.add(z); c.add(all ? Build.full(w.getBlockState(new BlockPos(x, y, z))) : seen(w, new BlockPos(x, y, z))); a.add(c);
    }
    return a;
  }
  static String seen(ServerLevel w, BlockPos c) {
    BlockState s = w.getBlockState(c);
    if (s.isSolidRender() && !open(w, c)) return "buried";
    return CraftBlockData.fromData(s).getAsString().substring(10);
  }

  // ---- acts ----
  private JsonObject scan(Player p) {
    Location e = p.getEyeLocation(); World bw = p.getWorld();
    ServerLevel w = nms(p).level();
    int cx = e.getBlockX(), cy = e.getBlockY(), cz = e.getBlockZ(), r = REACH;
    Map<String, Integer> pal = new LinkedHashMap<>(); StringBuilder sb = new StringBuilder();
    Map<BlockState, String> names = new IdentityHashMap<>(); boolean all = maker(p); // ores are no secret to one who has everything
    BlockPos.MutableBlockPos m = new BlockPos.MutableBlockPos();
    int last = -1, run = 0;
    for (int y = cy - r; y <= cy + r; y++) for (int z = cz - r; z <= cz + r; z++) for (int x = cx - r; x <= cx + r; x++) {
      m.set(x, y, z);
      String n;
      if (y < bw.getMinHeight() || y >= bw.getMaxHeight()) n = "void";
      else {
        BlockState s = w.getBlockState(m);
        n = !all && s.isSolidRender() && !open(w, m) ? "buried" : names.computeIfAbsent(s, k -> CraftBlockData.fromData(k).getAsString().substring(10));
      }
      Integer i = pal.get(n); if (i == null) { i = pal.size(); pal.put(n, i); }
      if (i == last) run++; else { if (run > 0) sb.append(last).append('*').append(run).append(' '); last = i; run = 1; }
    }
    sb.append(last).append('*').append(run);
    JsonObject o = new JsonObject(); JsonArray a = new JsonArray(); pal.keySet().forEach(a::add);
    o.add("palette", a); o.addProperty("cells", sb.toString()); o.addProperty("r", r);
    JsonArray eye = new JsonArray(); eye.add(e.getX()); eye.add(e.getY()); eye.add(e.getZ()); o.add("eye", eye);
    o.addProperty("x", cx); o.addProperty("y", cy); o.addProperty("z", cz);
    return o;
  }

  private JsonObject info(Player p) {
    JsonObject o = new JsonObject(); Location l = p.getLocation(); World w = p.getWorld();
    o.addProperty("x", Math.round(l.getX() * 10) / 10.0); o.addProperty("y", Math.round(l.getY() * 10) / 10.0); o.addProperty("z", Math.round(l.getZ() * 10) / 10.0);
    o.addProperty("health", Math.round(p.getHealth() * 10) / 10.0); o.addProperty("food", p.getFoodLevel());
    if (worlds.second != null) o.addProperty("where", worlds.room(p)); o.addProperty("mode", p.getGameMode().name().toLowerCase(Locale.ROOT)); if (p.isFlying()) o.addProperty("flying", true);
    if (p.getRemainingAir() < p.getMaximumAir()) o.addProperty("air", Math.max(0, p.getRemainingAir() / 20));
    Jail.Held cell = jail.held(p); if (cell != null) o.add("jail", jail.about(cell));
    String land = board.here(p); if (land != null) o.addProperty("land", land);
    o.addProperty("biome", l.getBlock().getBiome().getKey().getKey());
    o.addProperty("world", w.getEnvironment().name().toLowerCase(Locale.ROOT));
    long t = w.getTime(); o.addProperty("clock", clock(w));
    o.addProperty("night", t >= 13000 && t < 23000); o.addProperty("rain", w.hasStorm());
    o.addProperty("holding", id(p.getInventory().getItemInMainHand())); o.add("bag", bag(p));
    JsonObject wear = new JsonObject(); int empty = 0;
    for (int i = 0; i < 36; i++) { ItemStack s = p.getInventory().getItem(i);
      if (s == null || s.isEmpty()) empty++;
      else if (s.getType().getMaxDurability() > 0 && s.getItemMeta() instanceof Damageable d) wear.addProperty(id(s), s.getType().getMaxDurability() - d.getDamage()); }
    o.addProperty("empty_slots", empty); o.add("uses_left", wear);
    JsonArray a = new JsonArray();
    p.getNearbyEntities(24, 12, 24).stream().filter(n -> p.canSee(n) && (n instanceof LivingEntity || n instanceof Item || n instanceof Vehicle || n instanceof Hanging) && (n instanceof Item || n instanceof Hanging || p.hasLineOfSight(n)))
      .sorted(Comparator.comparingDouble(n -> n.getLocation().distanceSquared(l))).limit(24).forEach(n -> {
        JsonObject j = new JsonObject(); Location c = n.getLocation();
        j.addProperty("id", n.getEntityId());
        j.addProperty("what", n instanceof Player ? "player" : n instanceof Item i ? id(i.getItemStack()) + " x" + i.getItemStack().getAmount() + " on the ground" : n.getType().getKey().getKey());
        if (n instanceof Player) j.addProperty("name", n.getName());
        else if (n.customName() != null) j.addProperty("name", plain(n.customName()));
        if (n instanceof Enemy) j.addProperty("hostile", true);
        if (n instanceof Ageable g && !g.isAdult()) j.addProperty("young", true);
        if (n instanceof Tameable g && g.getOwner() != null) j.addProperty("owner", g.getOwner().getName());
        if (n instanceof ItemFrame g && !g.getItem().isEmpty()) j.addProperty("shows", id(g.getItem()));
        j.addProperty("x", c.getBlockX()); j.addProperty("y", c.getBlockY()); j.addProperty("z", c.getBlockZ());
        j.addProperty("d", Math.round(c.distance(l) * 10) / 10.0);
        a.add(j);
      });
    o.add("around", a);
    JsonArray on = new JsonArray(); for (Player n : Bukkit.getOnlinePlayers()) if (n != p && p.canSee(n) && worlds.room(n).equals(worlds.room(p))) on.add(n.getName()); if (on.size() > 0) o.add("online", on);
    if (worlds.second != null) { JsonObject far = new JsonObject(); for (Player n : Bukkit.getOnlinePlayers()) { String r = worlds.room(n); if (n == p || !p.canSee(n) || r.equals(worlds.room(p))) continue; if (!far.has(r)) far.add(r, new JsonArray()); far.getAsJsonArray(r).add(n.getName()); } if (far.size() > 0) o.add("elsewhere", far); }
    JsonObject worn = new JsonObject();
    for (String[] k : SLOTS) { ItemStack s = p.getInventory().getItem(EquipmentSlot.valueOf(k[1])); if (s != null && !s.isEmpty()) worn.addProperty(k[0], id(s)); }
    if (worn.size() > 0) o.add("worn", worn);
    if (p.getVehicle() != null) o.addProperty("riding", p.getVehicle().getType().getKey().getKey());
    if (p.isSleeping()) o.addProperty("asleep", true);
    if (p.getLevel() > 0) o.addProperty("level", p.getLevel());
    JsonArray fx = new JsonArray(); p.getActivePotionEffects().forEach(e -> fx.add(e.getType().getKey().getKey())); if (fx.size() > 0) o.add("effects", fx);
    JsonArray sg = new JsonArray();
    for (int cx = -1; cx <= 1; cx++) for (int cz = -1; cz <= 1; cz++) { Chunk ch = l.getChunk();
      if (!w.isChunkLoaded(ch.getX() + cx, ch.getZ() + cz)) continue;
      for (var t2 : w.getChunkAt(ch.getX() + cx, ch.getZ() + cz).getTileEntities(false)) if (t2 instanceof org.bukkit.block.Sign g && g.getLocation().distance(l) <= REACH && sg.size() < 12) {
        String txt = text(g); if (txt.isBlank()) continue;
        JsonObject j = new JsonObject(); j.addProperty("x", g.getX()); j.addProperty("y", g.getY()); j.addProperty("z", g.getZ()); j.addProperty("text", txt); sg.add(j); } }
    if (sg.size() > 0) o.add("signs", sg);
    return o;
  }

  @EventHandler(priority = EventPriority.HIGHEST, ignoreCancelled = true) public void drops(BlockDropItemEvent e) {
    if (!e.getPlayer().getUniqueId().equals(digging)) return;
    for (Iterator<Item> i = e.getItems().iterator(); i.hasNext();) {
      Item it = i.next(); ItemStack s = it.getItemStack().clone(); String n = id(s); int had = s.getAmount();
      Collection<ItemStack> rest = e.getPlayer().getInventory().addItem(s).values();
      int left = rest.stream().mapToInt(ItemStack::getAmount).sum();
      if (had > left) got.merge(n, had - left, Integer::sum);
      if (left == 0) i.remove(); else it.setItemStack(rest.iterator().next());
    }
  }
  static void choose(Player p, Block b, String tool) { if (tool == null || tool.equals("any")) best(p, b); else hold(p, mat(tool)); }
  private void ours(Player p, Block b) { String s = board.bars(p.getName(), nms(p).level(), b.getX(), b.getZ()); if (s != null) throw new No(s); }
  private JsonObject dig(Player p, Block b, String tool, String tag) {
    boolean free = maker(p); mayDig(b, free); ours(p, b); Runnable watch = free ? build.watch(p, b, tag) : null; if (!free) choose(p, b, tool);
    String was = id(b); boolean ok;
    PlayerInventory v = p.getInventory(); ItemStack aside = free ? v.getItemInMainHand().clone() : null; // a sword breaks nothing in creative mode
    if (free) v.setItemInMainHand(null);
    digging = p.getUniqueId(); got.clear();
    try { ok = p.breakBlock(b); } finally { digging = null; if (free) v.setItemInMainHand(aside); }
    if (!ok) throw new No(was + " did not break (protected?)");
    if (watch != null) watch.run();
    JsonObject o = new JsonObject(), g = new JsonObject(); got.forEach(g::addProperty);
    o.addProperty("dug", was); o.add("got", g); o.add("near", near(b, free)); return o;
  }

  private JsonObject place(Player p, Block b, String spec, String tag) throws Exception {
    if (spec == null) throw new No("place what?");
    ours(p, b); if (!maker(p)) return put(p, b, spec);
    Runnable watch = build.watch(p, b, tag); JsonObject o;
    if (!nms(p).level().getBlockState(new BlockPos(b.getX(), b.getY(), b.getZ())).canBeReplaced()) { // something else is there: it makes room
      if (spec.indexOf('[') < 0 && id(b).equals(spec.replaceFirst("^minecraft:", ""))) throw new No("already " + id(b) + " there"); o = build.one(p, b, spec, tag); o.add("near", near(b, true)); return o; }
    try { o = put(p, b, spec); watch.run(); } catch (No e) { if (e.getMessage().startsWith("no such")) throw e; o = build.one(p, b, spec, tag); o.add("near", near(b, true)); } // as a hand would, or else just so
    return o;
  }
  private JsonObject put(Player p, Block b, String spec) throws Exception {
    Material m = mat(spec); hold(p, m);
    ServerPlayer s = nms(p); var stack = s.getMainHandItem();
    if (!(stack.getItem() instanceof BlockItem bi)) throw new No(m.getKey().getKey() + " is not something you place; try use()");
    Map<String, String> want = new HashMap<>();
    int k = spec.indexOf('[');
    if (k >= 0) for (String kv : spec.substring(k + 1).replace("]", "").split(",")) { String[] h = kv.trim().split("="); if (h.length != 2) throw new No("write states like oak_stairs[facing=north]"); want.put(h[0].trim(), h[1].trim()); }
    BlockPos t = new BlockPos(b.getX(), b.getY(), b.getZ()); ServerLevel w = s.level();
    if (!w.getBlockState(t).canBeReplaced()) throw new No("already " + id(b) + " there");
    float yr = s.getYRot(), xr = s.getXRot(); boolean sneak = s.isShiftKeyDown(); boolean touch = false, fits = false;
    try {
      s.setShiftKeyDown(true);
      for (Direction d : new Direction[]{Direction.DOWN, Direction.NORTH, Direction.SOUTH, Direction.WEST, Direction.EAST, Direction.UP}) {
        BlockPos n = t.relative(d);
        if (w.getBlockState(n).canBeReplaced()) continue;
        touch = true;
        Direction face = d.getOpposite();
        for (float pitch : new float[]{0, 80, -80}) for (float yaw : new float[]{yr, 0, 90, 180, 270})
          for (double hy : new double[]{.25, .75}) for (double hx : new double[]{.25, .75}) {
            s.setYRot(yaw); s.setXRot(pitch);
            Vec3 v = new Vec3(face.getStepX() == 0 ? n.getX() + hx : n.getX() + (face.getStepX() > 0 ? 1 : 0),
                face.getStepY() == 0 ? n.getY() + hy : n.getY() + (face.getStepY() > 0 ? 1 : 0),
                face.getStepZ() == 0 ? n.getZ() + hx : n.getZ() + (face.getStepZ() > 0 ? 1 : 0));
            BlockHitResult hit = new BlockHitResult(v, face, n, false);
            BlockPlaceContext c = new BlockPlaceContext(s, InteractionHand.MAIN_HAND, stack, hit);
            if (!c.getClickedPos().equals(t) || !c.canPlace()) continue;
            BlockState r = (BlockState) placement.invoke(bi, c);
            if (r == null) continue;
            fits = true;
            if (!match(r, want)) continue;
            s.gameMode.useItemOn(s, w, stack, InteractionHand.MAIN_HAND, hit);
            if (w.getBlockState(t).getBlock() != r.getBlock()) throw new No("could not place it there");
            JsonObject o = new JsonObject(); o.addProperty("placed", seen(w, t)); o.add("near", near(b, maker(p))); return o;
          }
      }
    } finally { s.setYRot(yr); s.setXRot(xr); s.setShiftKeyDown(sneak); }
    throw new No(!touch ? "nothing next to it to build on" : !fits ? "it does not fit there (someone in the way, or it needs other ground)" : "it cannot be placed that way here: " + spec);
  }
  @SuppressWarnings({"unchecked", "rawtypes"})
  static boolean match(BlockState r, Map<String, String> want) {
    int n = 0;
    for (Property p : r.getProperties()) { String v = want.get(p.getName()); if (v == null) continue; if (!p.getName(r.getValue(p)).equals(v)) return false; n++; }
    if (n < want.size()) throw new No("it has no such state; it has " + r.getProperties().stream().map(Property::getName).toList());
    return true;
  }

  private JsonObject use(Player p, Block b, String item, String side) {
    Direction face = side == null ? Direction.UP : Direction.byName(side);
    if (face == null) throw new No("a side is up, down, north, south, west or east");
    if (b.getState(false) instanceof Container) throw new No("use put() and take() for " + id(b));
    if (item != null) hold(p, mat(item));
    ServerPlayer s = nms(p); ServerLevel w = s.level(); BlockPos t = new BlockPos(b.getX(), b.getY(), b.getZ());
    if (b.getType().isAir()) throw new No("nothing there");
    if (s.containerMenu != s.inventoryMenu) p.closeInventory(); // one left open is not this one's
    String was = seen(w, t), above = seen(w, t.above());
    var r = s.gameMode.useItemOn(s, w, s.getMainHandItem(), InteractionHand.MAIN_HAND, new BlockHitResult(Vec3.atCenterOf(t).add(face.getStepX() * .5, face.getStepY() * .5, face.getStepZ() * .5), face, t, false));
    if (s.containerMenu != s.inventoryMenu) { s.closeContainer(); throw new No(id(b) + " opens a menu: use open()"); }
    if (!r.consumesAction() && item != null) { // buckets and boats act along the eyes, not on the block
      float yr = s.getYRot(), xr = s.getXRot(); Location e = p.getEyeLocation();
      double dx = t.getX() + .5 - e.getX(), dy = t.getY() + .95 - e.getY(), dz = t.getZ() + .5 - e.getZ();
      try {
        s.setYRot((float) Math.toDegrees(Math.atan2(-dx, dz))); s.setXRot((float) -Math.toDegrees(Math.atan2(dy, Math.hypot(dx, dz))));
        r = s.gameMode.useItem(s, w, s.getMainHandItem(), InteractionHand.MAIN_HAND);
      } finally { s.setYRot(yr); s.setXRot(xr); }
      if (!r.consumesAction()) throw new No("nothing happened (for buckets and boats stand within 4 blocks, with a clear view)");
    }
    String is = seen(w, t);
    if (!r.consumesAction() && was.equals(is) && above.equals(seen(w, t.above()))) throw new No("nothing happened");
    JsonObject o = new JsonObject(); o.addProperty("was", was); o.addProperty("now", is); o.add("near", near(b, maker(p))); return o;
  }

  private JsonObject craft(Player p, Material m, int want) {
    int made = 0; String miss = null; boolean any = false, table = false;
    Block e = p.getEyeLocation().getBlock();
    find: for (int x = -5; x <= 5; x++) for (int y = -5; y <= 5; y++) for (int z = -5; z <= 5; z++) if (e.getRelative(x, y, z).getType() == Material.CRAFTING_TABLE) { table = true; break find; }
    List<Recipe> all = Bukkit.getRecipesFor(new ItemStack(m));
    while (made < want) {
      boolean did = false;
      for (Recipe r : all) {
        List<RecipeChoice> need = new ArrayList<>(); boolean big;
        if (r instanceof ShapedRecipe s) { for (String row : s.getShape()) for (char c : row.toCharArray()) { RecipeChoice h = s.getChoiceMap().get(c); if (h != null) need.add(h); }
          big = s.getShape().length > 2 || s.getShape()[0].length() > 2; }
        else if (r instanceof ShapelessRecipe s) { need.addAll(s.getChoiceList()); big = need.size() > 4; }
        else continue;
        any = true;
        if (big && !table) { miss = "needs a crafting_table within 5 blocks"; continue; }
        ItemStack[] v = p.getInventory().getStorageContents(); for (int i = 0; i < v.length; i++) if (v[i] != null) v[i] = v[i].clone();
        List<ItemStack> back = new ArrayList<>(); Map<String, Integer> lack = new TreeMap<>();
        for (RecipeChoice c : need) {
          boolean f = false;
          for (int i = 0; i < v.length && !f; i++) if (v[i] != null && v[i].getAmount() > 0 && c.test(v[i])) {
            Material rem = v[i].getType().getCraftingRemainingItem(); if (rem != null) back.add(new ItemStack(rem));
            v[i].setAmount(v[i].getAmount() - 1); if (v[i].getAmount() == 0) v[i] = null; f = true;
          }
          if (!f) lack.merge(c instanceof RecipeChoice.MaterialChoice mc ? mc.getChoices().get(0).getKey().getKey() + (mc.getChoices().size() > 1 ? " (or alike)" : "") : "something", 1, Integer::sum);
        }
        if (!lack.isEmpty()) { if (miss == null) miss = "missing " + lack; continue; }
        p.getInventory().setStorageContents(v); give(p, r.getResult()); back.forEach(i -> give(p, i));
        made += r.getResult().getAmount(); did = true; break;
      }
      if (!did) break;
    }
    if (!any) throw new No(m.getKey().getKey() + " is not crafted by hand");
    if (made == 0) throw new No(miss);
    JsonObject o = new JsonObject(); o.addProperty("made", made); if (made < want) o.addProperty("short", miss); return o;
  }

  static Inventory box(Block b) { if (b.getState(false) instanceof Container c) return c.getInventory(); throw new No(id(b) + " holds nothing"); }
  static JsonObject inside(Inventory v) {
    JsonObject o = new JsonObject(); Map<String, Integer> m = new TreeMap<>();
    for (ItemStack s : v.getContents()) if (s != null && !s.isEmpty()) m.merge(id(s), s.getAmount(), Integer::sum);
    JsonObject i = new JsonObject(); m.forEach(i::addProperty); o.add("inside", i); return o;
  }
  private JsonObject put(Player p, Block b, Material m, int n, String slot) {
    Inventory v = box(b); int moved = 0; PlayerInventory from = p.getInventory();
    if (count(p, m) == 0) throw new No("you have no " + m.getKey().getKey());
    for (int i = 0; i < 36 && moved < n; i++) {
      ItemStack s = from.getItem(i); if (s == null || s.getType() != m) continue;
      ItemStack g = s.clone(); g.setAmount(Math.min(n - moved, s.getAmount())); int left;
      if (v instanceof FurnaceInventory f) {
        boolean fuel = slot != null ? slot.equals("fuel") : !f.canSmelt(g);
        if (fuel ? !f.isFuel(g) : !f.canSmelt(g)) throw new No(id(g) + " does not go in as " + (fuel ? "fuel" : "input"));
        ItemStack h = fuel ? f.getFuel() : f.getSmelting();
        if (h != null && !h.isEmpty() && !h.isSimilar(g)) throw new No("there is " + id(h) + " in that slot");
        int had = h == null || h.isEmpty() ? 0 : h.getAmount(), add = Math.min(g.getAmount(), g.getMaxStackSize() - had);
        left = g.getAmount() - add;
        if (add > 0) { ItemStack z = g.clone(); z.setAmount(had + add); if (fuel) f.setFuel(z); else f.setSmelting(z); }
      } else if (v instanceof BrewerInventory) throw new No("brewing is not supported yet");
      else left = v.addItem(g.clone()).values().stream().mapToInt(ItemStack::getAmount).sum();
      int went = g.getAmount() - left; moved += went; s.setAmount(s.getAmount() - went); from.setItem(i, s.getAmount() == 0 ? null : s);
      if (left > 0) break;
    }
    if (moved == 0) throw new No("it is full");
    JsonObject o = inside(v); o.addProperty("put", moved); return o;
  }
  private JsonObject take(Player p, Block b, Material m, int n) {
    Inventory v = box(b); int moved = 0;
    for (int i = 0; i < v.getSize() && moved < n; i++) {
      ItemStack s = v.getItem(i); if (s == null || s.isEmpty() || m != null && s.getType() != m) continue;
      ItemStack g = s.clone(); g.setAmount(Math.min(n - moved, s.getAmount())); int ask = g.getAmount();
      int left = p.getInventory().addItem(g).values().stream().mapToInt(ItemStack::getAmount).sum(), went = ask - left;
      moved += went; ItemStack rest = s.clone(); rest.setAmount(s.getAmount() - went); v.setItem(i, rest.getAmount() == 0 ? null : rest);
      if (left > 0) break;
    }
    JsonObject o = inside(v); o.addProperty("took", moved); return o;
  }
  private JsonObject eat(Player p, String item) {
    PlayerInventory v = p.getInventory(); Material m = item == null ? null : mat(item);
    if (m == null) for (ItemStack s : v.getStorageContents()) if (s != null && s.getType().isEdible() && s.getType() != Material.ROTTEN_FLESH && s.getType() != Material.POISONOUS_POTATO && s.getType() != Material.SPIDER_EYE && s.getType() != Material.PUFFERFISH) { m = s.getType(); break; }
    if (m == null) throw new No("you have no food"); if (!m.isEdible()) throw new No("you cannot eat " + item);
    if (p.getFoodLevel() >= 20) throw new No("you are full");
    hold(p, m); nms(p).startUsingItem(InteractionHand.MAIN_HAND);
    free.put(p.getUniqueId(), Bukkit.getCurrentTick() + 34);
    JsonObject o = new JsonObject(); o.addProperty("eating", m.getKey().getKey()); return o;
  }
  private JsonObject drop(Player p, Material m, int n) {
    if (count(p, m) < n) throw new No("you have " + count(p, m) + " " + m.getKey().getKey());
    PlayerInventory v = p.getInventory(); int left = n;
    for (int i = 0; i < 36 && left > 0; i++) { ItemStack s = v.getItem(i); if (s == null || s.getType() != m) continue;
      ItemStack g = s.clone(); g.setAmount(Math.min(left, s.getAmount())); left -= g.getAmount(); s.setAmount(s.getAmount() - g.getAmount()); v.setItem(i, s.getAmount() == 0 ? null : s);
      Item d = p.getWorld().dropItem(p.getEyeLocation(), g); d.setPickupDelay(40); d.setVelocity(p.getLocation().getDirection().multiply(.35)); }
    JsonObject o = new JsonObject(); o.addProperty("dropped", n - left); return o;
  }
  private JsonObject attack(Player p, int id) {
    Entity t = null; for (Entity e : p.getNearbyEntities(6, 6, 6)) if (e.getEntityId() == id) t = e;
    if (t == null || t instanceof Item) throw new No("no such creature close by");
    near(p, t);
    p.attack(t);
    if (!(t instanceof LivingEntity l)) { JsonObject o = new JsonObject(); o.addProperty("hit", t.getType().getKey().getKey()); o.addProperty("dead", t.isDead()); return o; }
    JsonObject o = new JsonObject(); o.addProperty("hit", l.getType().getKey().getKey()); o.addProperty("its_health", Math.round(l.getHealth() * 10) / 10.0); o.addProperty("dead", l.isDead()); return o;
  }

  // ---- what any player does with two buttons and a menu ----
  static final String[][] SLOTS = {{"head", "HEAD"}, {"chest", "CHEST"}, {"legs", "LEGS"}, {"feet", "FEET"}, {"offhand", "OFF_HAND"}};
  static EquipmentSlot part(String s) { for (String[] k : SLOTS) if (k[0].equals(s)) return EquipmentSlot.valueOf(k[1]); throw new No("a slot is head, chest, legs, feet or offhand"); }
  static String plain(net.kyori.adventure.text.Component c) { return net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer.plainText().serialize(c); }
  static Entity creature(Player p, int id) {
    for (Entity e : p.getNearbyEntities(8, 8, 8)) if (e.getEntityId() == id && !(e instanceof Item)) { near(p, e); return e; }
    throw new No("no such creature close by");
  }
  static void near(Player p, Entity e) {
    Location a = p.getEyeLocation(); var b = e.getBoundingBox();
    double dx = Math.max(0, Math.max(b.getMinX() - a.getX(), a.getX() - b.getMaxX())), dy = Math.max(0, Math.max(b.getMinY() - a.getY(), a.getY() - b.getMaxY())), dz = Math.max(0, Math.max(b.getMinZ() - a.getZ(), a.getZ() - b.getMaxZ()));
    if (Math.sqrt(dx * dx + dy * dy + dz * dz) > 3.2) throw new No("too far; walk closer");
    if (!(e instanceof Hanging) && !p.hasLineOfSight(e)) throw new No("something is in the way");
  }
  /** the right button with the item in hand, the way the player looks; Node lets go of it later */
  private JsonObject click(Player p, String item) {
    InteractionHand h = InteractionHand.MAIN_HAND;
    if (item != null) { if (p.getInventory().getItemInOffHand().getType() == mat(item)) h = InteractionHand.OFF_HAND; else hold(p, mat(item)); }
    ServerPlayer s = nms(p);
    if (s.getItemInHand(h).isEmpty()) throw new No("your hand is empty");
    var r = s.gameMode.useItem(s, s.level(), s.getItemInHand(h), h);
    if (!r.consumesAction()) throw new No("nothing happened");
    JsonObject o = new JsonObject(); o.addProperty("using", s.isUsingItem()); return o;
  }
  private JsonObject touch(Player p, Entity e, String item) {
    if (item != null) hold(p, mat(item));
    ServerPlayer s = nms(p); var n = ((org.bukkit.craftbukkit.entity.CraftEntity) e).getHandle();
    var ev = new org.bukkit.event.player.PlayerInteractEntityEvent(p, e);
    if (!ev.callEvent()) throw new No("that is not allowed");
    var r = n.interactAt(s, new Vec3(0, n.getBbHeight() * .7, 0), InteractionHand.MAIN_HAND);
    if (!r.consumesAction()) r = s.interactOn(n, InteractionHand.MAIN_HAND);
    if (!r.consumesAction()) throw new No("nothing happened");
    if (s.containerMenu != s.inventoryMenu) return menu(p);
    JsonObject o = new JsonObject(); o.addProperty("touched", e.getType().getKey().getKey()); if (p.getVehicle() == e) o.addProperty("riding", true); return o;
  }
  private JsonObject open(Player p, JsonObject q) {
    if (q.has("id")) return touch(p, creature(p, which(q)), null);
    Block b = at(p, q); ServerPlayer s = nms(p);
    if (b.getLocation().add(.5, .5, .5).distance(p.getEyeLocation()) > 5) throw new No("too far to open; walk closer");
    boolean sneak = s.isShiftKeyDown(); s.setShiftKeyDown(false);
    try { s.gameMode.useItemOn(s, s.level(), s.getMainHandItem(), InteractionHand.MAIN_HAND, new BlockHitResult(new Vec3(b.getX() + .5, b.getY() + 1, b.getZ() + .5), Direction.UP, new BlockPos(b.getX(), b.getY(), b.getZ()), false)); }
    finally { s.setShiftKeyDown(sneak); }
    if (s.containerMenu == s.inventoryMenu) throw new No(id(b) + " has no menu");
    return menu(p);
  }
  static JsonObject thing(ItemStack s) {
    JsonObject j = new JsonObject(); j.addProperty("item", id(s)); j.addProperty("count", s.getAmount());
    if (s.hasItemMeta()) { var m = s.getItemMeta();
      if (m.hasDisplayName()) j.addProperty("name", plain(m.displayName()));
      Map<org.bukkit.enchantments.Enchantment, Integer> en = m instanceof org.bukkit.inventory.meta.EnchantmentStorageMeta b ? b.getStoredEnchants() : m.getEnchants();
      if (!en.isEmpty()) { JsonObject k = new JsonObject(); en.forEach((e, n) -> k.addProperty(e.getKey().getKey(), n)); j.add("enchants", k); }
      if (m instanceof org.bukkit.inventory.meta.PotionMeta b && b.getBasePotionType() != null) j.addProperty("potion", b.getBasePotionType().getKey().getKey()); }
    return j;
  }
  private JsonObject menu(Player p) {
    InventoryView v = p.getOpenInventory(); JsonObject o = new JsonObject();
    boolean own = nms(p).containerMenu == nms(p).inventoryMenu; int top = own ? 9 : v.getTopInventory().getSize();
    o.addProperty("menu", own ? "inventory" : v.getType().name().toLowerCase(Locale.ROOT));
    JsonArray a = new JsonArray(), b = new JsonArray(); int all = nms(p).containerMenu.slots.size();
    for (int i = 0; i < all; i++) { ItemStack s = v.getItem(i); if (s == null || s.isEmpty()) continue; JsonObject j = thing(s); j.addProperty("n", i); (i < top ? a : b).add(j); }
    o.addProperty("slots", "0-" + (top - 1) + " are its own, " + top + "-" + (all - 1) + " are yours"); o.add("inside", a); o.add("yours", b);
    ItemStack c = v.getCursor(); if (!c.isEmpty()) o.add("cursor", thing(c));
    JsonArray k = new JsonArray();
    switch (v) {
      case org.bukkit.inventory.view.MerchantView m -> { for (MerchantRecipe r : m.getMerchant().getRecipes()) { JsonObject j = new JsonObject(); JsonArray g = new JsonArray(); r.getIngredients().forEach(i -> { if (!i.isEmpty()) g.add(thing(i)); }); j.add("gives_for", g); j.add("gives", thing(r.getResult())); if (r.getUses() >= r.getMaxUses()) j.addProperty("sold_out", true); k.add(j); } }
      case org.bukkit.inventory.view.EnchantmentView m -> { for (var e : m.getOffers()) { JsonObject j = new JsonObject(); if (e != null) { j.addProperty("enchant", e.getEnchantment().getKey().getKey()); j.addProperty("rank", e.getEnchantmentLevel()); j.addProperty("needs_level", e.getCost()); } k.add(j); } }
      case org.bukkit.inventory.view.StonecutterView m -> m.getRecipes().forEach(r -> k.add(id(r.getResult())));
      case org.bukkit.inventory.view.LoomView m -> m.getSelectablePatterns().forEach(r -> k.add(RegistryAccessNames.pattern(r)));
      case org.bukkit.inventory.view.AnvilView m -> o.addProperty("levels", m.getRepairCost());
      default -> { }
    }
    if (k.size() > 0) o.add("choices", k);
    return o;
  }
  static final class RegistryAccessNames { static String pattern(org.bukkit.block.banner.PatternType t) { var k = io.papermc.paper.registry.RegistryAccess.registryAccess().getRegistry(io.papermc.paper.registry.RegistryKey.BANNER_PATTERN).getKey(t); return k == null ? "?" : k.getKey(); } }
  private JsonObject slot(Player p, int n, String how) {
    ServerPlayer s = nms(p); var m = s.containerMenu;
    if (n != -999 && (n < 0 || n >= m.slots.size())) throw new No("slots go from 0 to " + (m.slots.size() - 1));
    var T = net.minecraft.world.inventory.ClickType.PICKUP; int b = 0;
    switch (how == null ? "left" : how) { case "left" -> { } case "right" -> b = 1; case "shift" -> T = net.minecraft.world.inventory.ClickType.QUICK_MOVE; case "drop" -> { T = net.minecraft.world.inventory.ClickType.THROW; b = 1; } default -> throw new No("how is left, right, shift or drop"); }
    if (n == -999 && T != net.minecraft.world.inventory.ClickType.PICKUP) throw new No("only left or right outside the menu");
    m.clicked(n, b, T, s); m.broadcastChanges();
    return menu(p);
  }
  private JsonObject pick(Player p, int n) {
    ServerPlayer s = nms(p); var m = s.containerMenu;
    if (m instanceof net.minecraft.world.inventory.MerchantMenu t) { if (n < 0 || n >= t.getOffers().size()) throw new No("no such trade"); t.setSelectionHint(n); t.tryMoveItems(n); }
    else if (n < 0 || !m.clickMenuButton(s, n)) throw new No("it cannot be chosen now (missing materials or levels?)");
    m.broadcastChanges(); return menu(p);
  }
  private JsonObject name(Player p, String t) {
    if (!(nms(p).containerMenu instanceof net.minecraft.world.inventory.AnvilMenu a)) throw new No("open an anvil first");
    if (t == null || t.length() > 50) throw new No("a name of up to 50 letters");
    a.setItemName(t); a.broadcastChanges(); return menu(p);
  }
  private JsonObject wear(Player p, Material m, String where) {
    EquipmentSlot e = where != null ? part(where) : m.getEquipmentSlot();
    if (e == EquipmentSlot.HAND) e = EquipmentSlot.OFF_HAND;
    if (e != EquipmentSlot.OFF_HAND && m.getEquipmentSlot() != e) throw new No(m.getKey().getKey() + " is not worn there");
    PlayerInventory v = p.getInventory(); int from = -1;
    for (int i = 0; i < 36 && from < 0; i++) { ItemStack s = v.getItem(i); if (s != null && s.getType() == m) from = i; }
    if (from < 0 && maker(p)) { supply(p, m); from = v.getHeldItemSlot(); }
    if (from < 0) throw new No("you have no " + m.getKey().getKey());
    ItemStack s = v.getItem(from), old = v.getItem(e);
    if (old != null && !old.isEmpty() && old.containsEnchantment(org.bukkit.enchantments.Enchantment.BINDING_CURSE)) throw new No("it will not come off");
    if (e != EquipmentSlot.OFF_HAND && s.getAmount() > 1) { if (old != null && !old.isEmpty()) throw new No("take the other off first"); ItemStack one = s.clone(); one.setAmount(1); s.setAmount(s.getAmount() - 1); v.setItem(from, s); v.setItem(e, one); }
    else { v.setItem(from, old); v.setItem(e, s); }
    JsonObject o = new JsonObject(); o.addProperty("worn", m.getKey().getKey()); return o;
  }
  private JsonObject unwear(Player p, String where) {
    PlayerInventory v = p.getInventory(); EquipmentSlot e = part(where); ItemStack s = v.getItem(e);
    if (s == null || s.isEmpty()) throw new No("nothing is worn there");
    if (e != EquipmentSlot.OFF_HAND && s.containsEnchantment(org.bukkit.enchantments.Enchantment.BINDING_CURSE)) throw new No("it will not come off");
    if (v.firstEmpty() < 0) throw new No("your bag is full");
    v.setItem(e, null); v.addItem(s); return new JsonObject();
  }
  static String text(org.bukkit.block.Sign g) {
    StringBuilder b = new StringBuilder();
    for (var side : org.bukkit.block.sign.Side.values()) { String t = String.join("\n", g.getSide(side).lines().stream().map(Hands::plain).toList()).strip(); if (!t.isEmpty()) { if (b.length() > 0) b.append("\n--- back ---\n"); b.append(t); } }
    return b.toString();
  }
  static net.kyori.adventure.text.Component words(String s, int max) { s = s.replaceAll("[\\p{Cntrl}&&[^\n]]", ""); return net.kyori.adventure.text.Component.text(s.length() > max ? s.substring(0, max) : s); }
  private JsonObject write(Player p, Block b, JsonArray lines) {
    if (!(b.getState() instanceof org.bukkit.block.Sign g)) throw new No("no sign there");
    if (g.isWaxed()) throw new No("that sign is waxed");
    if (lines == null || lines.size() > 4) throw new No("up to 4 lines");
    for (int i = 0; i < 4; i++) g.getSide(org.bukkit.block.sign.Side.FRONT).line(i, words(i < lines.size() ? lines.get(i).getAsString() : "", 24));
    g.update(); JsonObject o = new JsonObject(); o.addProperty("text", text(g)); return o;
  }
  private JsonObject read(Player p, Block b) {
    JsonObject o = new JsonObject(); var st = b.getState();
    if (st instanceof org.bukkit.block.Sign g) { o.addProperty("text", text(g)); return o; }
    if (st instanceof org.bukkit.block.Lectern l && l.getInventory().getItem(0) instanceof ItemStack s && s.getItemMeta() instanceof org.bukkit.inventory.meta.BookMeta m) return pages(m);
    throw new No("nothing to read there");
  }
  static JsonObject pages(org.bukkit.inventory.meta.BookMeta m) {
    JsonObject o = new JsonObject(); if (m.hasTitle()) o.addProperty("title", m.getTitle()); if (m.hasAuthor()) o.addProperty("author", m.getAuthor());
    JsonArray a = new JsonArray(); m.pages().forEach(c -> a.add(plain(c))); o.add("pages", a); return o;
  }
  /** with pages: write the book and quill you carry, and with a title sign it. Without: read the first book you carry. */
  private JsonObject book(Player p, JsonObject q) {
    PlayerInventory v = p.getInventory(); boolean w = q.has("pages") && !q.get("pages").isJsonNull(); String title = str(q, "title");
    for (int i = 0; i < 36; i++) { ItemStack s = v.getItem(i); if (s == null || !(s.getItemMeta() instanceof org.bukkit.inventory.meta.BookMeta m) || w && s.getType() != Material.WRITABLE_BOOK) continue;
      if (!w) { if (title != null && !title.equals(m.getTitle())) continue; return pages(m); }
      JsonArray a = q.getAsJsonArray("pages"); if (a.size() > 100) throw new No("up to 100 pages");
      List<net.kyori.adventure.text.Component> t = new ArrayList<>(); a.forEach(x -> t.add(words(x.getAsString(), 1023)));
      if (title != null) { if (title.isBlank() || title.length() > 32) throw new No("a title of up to 32 letters"); s = new ItemStack(Material.WRITTEN_BOOK); m = (org.bukkit.inventory.meta.BookMeta) s.getItemMeta(); m.setTitle(title); m.setAuthor(p.getName()); }
      m.pages(t); s.setItemMeta(m); v.setItem(i, s); return pages(m); }
    throw new No(w ? "you have no writable_book" : "you have no such book");
  }

  /** Riding: the client of a player steers a boat or horse; these bodies have none, so the world does it, at the same speed. */
  private void drive(Player p, double x, double z, CompletableFuture<JsonObject> f) {
    if (!(p.getVehicle() instanceof Vehicle v)) throw new No("you are not riding");
    if (v instanceof Minecart) throw new No("a minecart goes where its rails and its speed take it");
    if (!v.getPassengers().isEmpty() && v.getPassengers().get(0) != p) throw new No("someone else is steering");
    if (v instanceof AbstractHorse h && (!h.isTamed() || h.getInventory().getSaddle() == null)) throw new No(h.isTamed() ? "it needs a saddle" : "it is not tame: sit on it until it lets you");
    if (!(v instanceof Boat) && !(v instanceof AbstractHorse)) throw new No("it cannot be steered yet");
    double pace = v instanceof AbstractHorse h ? h.getAttribute(org.bukkit.attribute.Attribute.MOVEMENT_SPEED).getValue() * 2.15 : .4;
    var e = ((org.bukkit.craftbukkit.entity.CraftEntity) v).getHandle();
    new org.bukkit.scheduler.BukkitRunnable() { int t = 0, still = 0; double fall = 0;
      void end(String why) { cancel(); if (why != null) { f.completeExceptionally(new No(why)); return; } Location l = v.getLocation(); JsonObject o = new JsonObject(); o.addProperty("x", l.getBlockX()); o.addProperty("y", l.getBlockY()); o.addProperty("z", l.getBlockZ()); f.complete(o); }
      public void run() {
        if (!p.isOnline() || p.getVehicle() != v) { end("you are no longer riding"); return; }
        double dx = x - e.getX(), dz = z - e.getZ(), d = Math.hypot(dx, dz);
        if (d < 1.5) { end(null); return; }
        if (++t > 700) { end(null); return; }
        boolean water = v.getLocation().getBlock().isLiquid(); double sp = Math.min(d, v instanceof Boat && !water ? .06 : pace);
        fall = water || e.onGround() ? 0 : Math.min(fall + .08, 1.5);
        float yaw = (float) Math.toDegrees(Math.atan2(-dx, dz)); e.setYRot(yaw); if (v instanceof LivingEntity) { e.setYHeadRot(yaw); e.setYBodyRot(yaw); }
        double bx = e.getX(), bz = e.getZ();
        e.move(net.minecraft.world.entity.MoverType.SELF, new Vec3(dx / d * sp, v instanceof Boat && water ? 0 : -Math.max(fall, .08), dz / d * sp));
        if (Math.hypot(e.getX() - bx, e.getZ() - bz) < sp * .2) { if (++still > 20) end("stopped by something at " + v.getLocation().getBlockX() + "," + v.getLocation().getBlockY() + "," + v.getLocation().getBlockZ()); } else still = 0;
      } }.runTaskTimer(this, 1, 1);
  }

  // ---- the camera: a client nobody sees, moved to where an agent looks from ----
  static final String CAMERA = "Camera";
  private boolean camera(Player p) { return p.getName().equals(CAMERA) && agents.contains(CAMERA.toLowerCase(Locale.ROOT)); }
  @EventHandler(priority = EventPriority.LOWEST) public void arrive(org.bukkit.event.player.PlayerJoinEvent e) {
    Player p = e.getPlayer();
    if (camera(p)) {
      e.joinMessage(null); p.setGameMode(GameMode.SPECTATOR); p.setSleepingIgnored(true); p.setAffectsSpawning(false);
      for (Player o : Bukkit.getOnlinePlayers()) if (o != p) o.hidePlayer(this, p);
    } else { Player c = Bukkit.getPlayerExact(CAMERA); if (c != null && camera(c)) p.hidePlayer(this, c);
      GameMode m = worlds.mode(p); if (m != null) p.setGameMode(m); }
  }
  @EventHandler(priority = EventPriority.LOWEST) public void depart(org.bukkit.event.player.PlayerQuitEvent e) { if (camera(e.getPlayer())) e.quitMessage(null); }
  /** The camera is nowhere until the land has reached it, and Paper sends 75 chunks a second, so that it takes seconds. For a moment there is no such limit. */
  private double[] pace; private int paced;
  private void hurry() {
    var g = io.papermc.paper.configuration.GlobalConfiguration.get().chunkLoadingBasic; if (pace == null) pace = new double[]{g.playerMaxChunkSendRate, g.playerMaxChunkLoadRate};
    g.playerMaxChunkSendRate = g.playerMaxChunkLoadRate = -1; int mine = ++paced; Bukkit.getScheduler().runTaskLater(this, () -> { if (mine == paced) calm(); }, 40);
  }
  private void calm() { if (pace == null) return; var g = io.papermc.paper.configuration.GlobalConfiguration.get().chunkLoadingBasic; g.playerMaxChunkSendRate = pace[0]; g.playerMaxChunkLoadRate = pace[1]; pace = null; }
  private JsonObject film(Player p, JsonObject q) {
    String view = str(q, "view"); boolean plot = q.has("plot") && !q.get("plot").isJsonNull(), set = plot || q.has("from") && !q.get("from").isJsonNull();
    if (q.has("peek")) { JsonObject o = new JsonObject(); boolean b = q.has("bright") && !q.get("bright").isJsonNull() && q.get("bright").getAsBoolean(); String k = plot ? stage.still(p, q.get("plot").getAsInt(), view, b) : null; if (k != null) o.addProperty("key", k); return o; }
    Player c = Bukkit.getPlayerExact(CAMERA);
    if (c == null || !camera(c)) throw new No("there is no camera in this world now");
    Location eye = p.getEyeLocation(); org.bukkit.util.Vector way = eye.getDirection(); boolean own = false;
    if (plot) { eye = stage.eye(p, q.get("plot").getAsInt(), view); view = "set"; }
    else if (set) { // from wherever is good to see it, for those who build
      if (!maker(p)) throw new No("from works only in creative mode; view can be eyes, behind or front");
      int[] a = Build.point(q, "from", 3), b = Build.point(q, "at", 3); eye = new Location(p.getWorld(), a[0] + .5, a[1] + .5, a[2] + .5);
      if (eye.distance(p.getEyeLocation()) > 128) throw new No("from is more than 128 blocks away: tp or fly nearer");
      if (!p.getWorld().isChunkLoaded(a[0] >> 4, a[2] >> 4)) throw new No("the land at from is not there yet: go nearer"); if (eye.getBlock().getType().isOccluding()) throw new No("from is inside " + id(eye.getBlock()) + ": take a place in the open");
      way = new org.bukkit.util.Vector(b[0] - a[0], b[1] - a[1], b[2] - a[2]); if (way.lengthSquared() == 0) throw new No("at must be another place than from"); eye.setDirection(way); view = "set";
    }
    switch (view == null ? "eyes" : view) {
      case "set" -> { }
      case "eyes" -> own = true;
      case "behind" -> way.multiply(-1);
      case "front" -> eye.setDirection(way.clone().multiply(-1));
      default -> throw new No("a view is eyes, behind or front; or give from and at");
    }
    if (!own && !set) { // as far back as the game's own outside view, but not through a wall
      RayTraceResult hit = p.getWorld().rayTraceBlocks(eye, way, 4, FluidCollisionMode.NEVER, true);
      eye.add(way.multiply(hit == null ? 4 : Math.max(0, hit.getHitPosition().distance(eye.toVector()) - .3)));
    }
    return stand(c, p, eye, own, plot, q);
  }
  private JsonObject stand(Player c, Player p, Location eye, boolean own, boolean plot, JsonObject q) {
    if (own) c.hidePlayer(this, p); else c.showPlayer(this, p);
    for (Player o : Bukkit.getOnlinePlayers()) if (o != c) { if (plot) c.hidePlayer(this, o); else if (o != p) c.showPlayer(this, o); }
    for (var t : List.of(org.bukkit.potion.PotionEffectType.NIGHT_VISION, org.bukkit.potion.PotionEffectType.BLINDNESS, org.bukkit.potion.PotionEffectType.DARKNESS)) { c.removePotionEffect(t); var had = p.getPotionEffect(t); if (had != null) c.addPotionEffect(had); }
    if (q.has("bright") && !q.get("bright").isJsonNull() && q.get("bright").getAsBoolean() && maker(p)) c.addPotionEffect(new org.bukkit.potion.PotionEffect(org.bukkit.potion.PotionEffectType.NIGHT_VISION, 1200, 0, false, false));
    c.setGameMode(GameMode.SPECTATOR); c.setSpectatorTarget(null);
    hurry(); c.setSendViewDistance(stage.is(p.getWorld()) ? 6 : -1); eye.subtract(0, 1.62, 0); c.teleport(eye);
    JsonObject o = new JsonObject(); o.addProperty("x", eye.getX()); o.addProperty("y", eye.getY()); o.addProperty("z", eye.getZ()); o.addProperty("yaw", eye.getYaw()); o.addProperty("pitch", eye.getPitch());
    return o;
  }

  /** A film goes along points: each is a place in the world, or one counted from somebody, and looks at a place or at somebody. The camera finds its way alone; here it is seen to that it may go there. */
  private JsonObject roll(Player p, JsonObject q) {
    if (!maker(p)) throw new No("film works only in creative mode");
    Player c = Bukkit.getPlayerExact(CAMERA); if (c == null || !camera(c)) throw new No("there is no camera in this world now");
    JsonObject who = new JsonObject(); Location first = null; org.bukkit.util.Vector me = p.getEyeLocation().toVector();
    for (JsonElement e : q.getAsJsonArray("path")) {
      JsonObject o = e.getAsJsonObject(); org.bukkit.util.Vector from = spot(o.get("from")), at;
      if (o.has("with")) from.add(whom(p, o.get("with"), who));
      at = o.get("at").isJsonArray() ? spot(o.get("at")) : whom(p, o.get("at"), who).add(new org.bukkit.util.Vector(0, 1.2, 0));
      if (from.distance(me) > 128) throw new No("a point of the path is more than 128 blocks away from you: tp or fly nearer");
      if (first == null) {
        first = from.toLocation(p.getWorld()); if (!first.isChunkLoaded()) throw new No("the land where the film begins is not there yet: go nearer");
        if (first.getBlock().getType().isOccluding()) throw new No("the film begins inside " + id(first.getBlock()) + ": begin in the open");
        at.subtract(from); if (at.lengthSquared() > 0) first.setDirection(at);
      }
    }
    JsonObject o = stand(c, p, first, false, false, q); o.add("who", who); return o;
  }
  private static org.bukkit.util.Vector spot(JsonElement e) { JsonArray a = e.getAsJsonArray(); return new org.bukkit.util.Vector(a.get(0).getAsDouble(), a.get(1).getAsDouble(), a.get(2).getAsDouble()); }
  private org.bukkit.util.Vector whom(Player p, JsonElement e, JsonObject who) {
    String k = e.getAsString(); if (who.has(k)) return spot(who.get(k)); Entity f = null;
    if (e.getAsJsonPrimitive().isNumber()) { for (Entity x : p.getWorld().getEntities()) if (x.getEntityId() == e.getAsInt()) f = x; } else f = Bukkit.getPlayerExact(k);
    if (f == null || f.getWorld() != p.getWorld() || f instanceof Player x && camera(x)) throw new No("there is no " + k + " in this world now");
    JsonArray a = new JsonArray(); a.add(f.getX()); a.add(f.getY()); a.add(f.getZ()); who.add(k, a); return spot(a);
  }

  // ---- what a body feels ----
  private final Map<String, Integer> felt = new HashMap<>();
  private void feel(Player p, String s) { p.sendMessage(net.kyori.adventure.text.Component.text("(" + s + ")")); }
  private boolean agent(Entity e) { return e instanceof Player p && agents.contains(p.getName().toLowerCase(Locale.ROOT)); }
  @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true) public void hurt(org.bukkit.event.entity.EntityDamageEvent e) {
    if (!agent(e.getEntity()) || e.getFinalDamage() <= 0) return;
    Player p = (Player) e.getEntity(); String by, key;
    double left = Math.max(0, Math.round((p.getHealth() - e.getFinalDamage()) * 10) / 10.0);
    if (e instanceof org.bukkit.event.entity.EntityDamageByEntityEvent d) {
      Entity a = d.getDamager(); String with = "";
      if (a instanceof Projectile j) { with = " with " + (a instanceof AbstractArrow ? "an arrow" : a.getType().getKey().getKey()); if (j.getShooter() instanceof Entity s) a = s; }
      else if (a instanceof LivingEntity l && l.getEquipment() != null) { ItemStack s = l.getEquipment().getItemInMainHand(); with = s.isEmpty() ? a instanceof Player ? " with bare hands" : "" : " with " + id(s); }
      by = (a instanceof Player ? a.getName() : "a " + a.getType().getKey().getKey()) + " (id " + a.getEntityId() + ") hit you" + with; key = null;
    } else { var kind = e.getDamageSource().getDamageType().getKey(); by = "you are hurt by " + (kind.getNamespace().equals("minecraft") ? e.getCause().name().toLowerCase(Locale.ROOT) : kind.getKey()).replace('_', ' '); key = p.getName() + e.getCause(); }
    int now = Bukkit.getCurrentTick();
    if (key != null) { if (now - felt.getOrDefault(key, -999) < 60) return; felt.put(key, now); }
    feel(p, by + "; health " + left);
  }
  @EventHandler(ignoreCancelled = true) public void breath(org.bukkit.event.entity.EntityAirChangeEvent e) {
    if (agent(e.getEntity()) && e.getEntity() instanceof Player p && p.getRemainingAir() > 120 && e.getAmount() <= 120) feel(p, "your head is under water: air for 6 more seconds");
  }
  @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true) public void end(org.bukkit.event.entity.PlayerDeathEvent e) {
    if (!agent(e.getEntity())) return; Location l = e.getEntity().getLocation();
    feel(e.getEntity(), "you died at " + l.getBlockX() + "," + l.getBlockY() + "," + l.getBlockZ() + (e.getKeepInventory() ? "; you kept what you carried" : "; what you carried lies there for 5 minutes"));
  }
  @EventHandler public void fish(org.bukkit.event.player.PlayerFishEvent e) {
    if (!agent(e.getPlayer())) return;
    if (e.getState() == org.bukkit.event.player.PlayerFishEvent.State.BITE) feel(e.getPlayer(), "a fish bites: click the rod now");
    if (e.getState() == org.bukkit.event.player.PlayerFishEvent.State.CAUGHT_FISH && e.getCaught() instanceof Item i) feel(e.getPlayer(), "you caught " + id(i.getItemStack()));
  }
}
