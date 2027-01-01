package hands;

import com.google.gson.*;
import java.io.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.function.Predicate;
import java.util.stream.Collectors;
import net.kyori.adventure.bossbar.BossBar;
import net.kyori.adventure.text.Component;
import net.minecraft.server.level.ServerLevel;
import org.bukkit.*;
import org.bukkit.command.*;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.player.*;
import org.bukkit.inventory.ItemStack;
import org.bukkit.util.Vector;
import hands.Hands.No;

/** Events: a flat world of their own, plots too far apart to see each other, words for one pair of ears, answers that open all at once. The games themselves are up to whoever holds them. */
final class Stage implements Listener, TabExecutor {
  static final String WORLD = "agent_events";
  static final int APART = 512, ROAM = 112, SIDE = 96; // blocks: from plot to plot, from a plot's middle, the largest plot
  private static final long HOUR = 3600_000L;
  private static final Gson GSON = new Gson();

  static final class Plot { int n, half, round; String by; boolean named, done, shut; }
  static final class Answer { String by, text; long after; }
  static final class Event { String host, title, text; int row, rounds; long began, ends, since, seen; boolean hidden; List<Plot> plots = new ArrayList<>(); Map<String, String> told = new HashMap<>(); Map<String, Answer> sealed = new LinkedHashMap<>(); List<Answer> open = new ArrayList<>(); boolean busy() { return ends > 0; } }
  /** what waits for a player at home */
  static final class Home { String name, world, mode, bag, chest; double x, y, z, health; float yaw, pitch, xp; int level, food, row, at; boolean watch, tour; }
  static final class State { int rows; Event now; Map<String, Home> away = new HashMap<>(); List<Event> past = new ArrayList<>(); }

  private final Hands hands; private final Build build; private final Predicate<Player> agent; private final Path file; private State s = new State();
  private final Set<UUID> moving = new HashSet<>(); private BossBar bar;
  Stage(Hands hands, Build build, Path file, Predicate<Player> agent) throws IOException {
    this.hands = hands; this.build = build; this.agent = agent; this.file = file;
    if (Files.exists(file)) { s = GSON.fromJson(Files.readString(file), State.class); if (s.past == null) s.past = new ArrayList<>(); }
    if (s.now != null || !s.away.isEmpty()) world(); // somebody may wake up there
    Bukkit.getScheduler().runTaskTimer(hands, this::second, 20, 20);
  }
  private void save() { try { Path t = file.resolveSibling(file.getFileName() + ".tmp"); Files.writeString(t, GSON.toJson(s)); Files.move(t, file, StandardCopyOption.REPLACE_EXISTING); } catch (IOException e) { throw new UncheckedIOException(e); } }

  // ---- the world ----
  private World world() {
    World w = Bukkit.getWorld(WORLD); if (w != null) return w;
    try { w = Ground.open(WORLD); } catch (IOException e) { throw new UncheckedIOException(e); } if (w == null) throw new No("the event world could not be made");
    for (GameRule<Boolean> r : List.of(GameRule.DO_MOB_SPAWNING, GameRule.DO_DAYLIGHT_CYCLE, GameRule.DO_WEATHER_CYCLE, GameRule.MOB_GRIEFING, GameRule.LOCATOR_BAR, GameRule.ANNOUNCE_ADVANCEMENTS)) w.setGameRule(r, false);
    w.setGameRule(GameRule.KEEP_INVENTORY, true); w.setTime(6000); w.setStorm(false); return w;
  }
  boolean is(World w) { return w.getName().equals(WORLD); }
  boolean is(ServerLevel w) { return is(w.getWorld()); }
  private static int cx(int n) { return n * APART; }
  private static int cz(Event e) { return e.row * APART; }
  private int ground() { return world().getMinHeight() + 3; }
  private Location spot(Event e, int n) {
    Plot k = plot(e, n); double a = Math.random() * 6.3; if (k == null) return new Location(world(), cx(0) + .5 + Math.floor(5 * Math.cos(a)), ground() + 1, cz(e) + .5 + Math.floor(5 * Math.sin(a)), (float) Math.toDegrees(a) + 90, 0);
    return new Location(world(), cx(n) + .5, ground() + 1, cz(e) + k.half + 3.5, 180, 0);
  }
  private static Plot plot(Event e, int n) { for (Plot k : e.plots) if (k.n == n) return k; return null; }
  private static Plot own(Event e, String name) { for (Plot k : e.plots) if (k.round == e.rounds && k.by.equalsIgnoreCase(name)) return k; return null; }
  /** may this one be looked at by them? */
  private boolean open(Event e, Plot k, String name) { return e != s.now || watches(name) || !k.shut && (!e.busy() || !e.hidden || k.round < e.rounds || k.by.equalsIgnoreCase(name) || name.equalsIgnoreCase(e.host) && own(e, name) == null); }

  /** why nobody but its builder, and only in time, changes blocks here */
  String bars(String name, int x, int z) {
    Event e = s.now; if (e == null) return "the event is over"; Plot k = own(e, name);
    if (k == null) return "you have no plot in this round"; if (!e.busy()) return "the time is up";
    return Math.abs(z - cz(e)) <= k.half && Math.abs(x - cx(k.n)) <= k.half ? null : "that is outside your plot, " + where(e, k);
  }
  private static String where(Event e, Plot k) { return "[" + (cx(k.n) - k.half) + "," + (cz(e) - k.half) + "] to [" + (cx(k.n) + k.half) + "," + (cz(e) + k.half) + "]"; }
  String here(Player p) { Home h = s.away.get(p.getUniqueId().toString()); return h == null || h.at == 0 ? null : "plot " + h.at; }

  // ---- coming and going ----
  boolean away(Player p) { return home0(p) != null; }
  private Home home0(Player p) { return s.away.get(p.getUniqueId().toString()); }
  /** the event they are in, or whose works they walk among */
  private Event of(Player p) { Home h = home0(p); if (h == null) return null; if (!h.tour) return s.now != null && s.now.row == h.row ? s.now : null; return s.past.stream().filter(e -> e.row == h.row).findFirst().orElse(null); }
  private boolean inside(Player p) { return s.now != null && of(p) == s.now; }
  /** they see everything, and neither build nor answer */
  private boolean watches(String name) { return s.away.values().stream().anyMatch(h -> h.watch && h.name.equalsIgnoreCase(name)); }
  private List<Player> players() { return all().stream().filter(p -> !watches(p.getName())).collect(Collectors.toList()); }
  private List<Player> all() { return Bukkit.getOnlinePlayers().stream().filter(p -> inside(p)).collect(Collectors.toList()); }
  private CompletableFuture<Boolean> move(Player p, Location to) {
    p.leaveVehicle(); p.eject(); p.closeInventory(); moving.add(p.getUniqueId());
    return p.teleportAsync(to).whenComplete((ok, x) -> moving.remove(p.getUniqueId()));
  }
  private static String pack(ItemStack[] l) { return Base64.getEncoder().encodeToString(ItemStack.serializeItemsAsBytes(l)); }
  private static ItemStack[] unpack(String t) { return ItemStack.deserializeItemsFromBytes(Base64.getDecoder().decode(t)); }
  private CompletableFuture<Boolean> enter(Player p) { Event e = s.now; if (e == null) throw new No("there is no event now"); if (inside(p)) throw new No("you are in it already"); return come(p, e); }
  private CompletableFuture<Boolean> come(Player p, Event e) {
    if (p.isDead()) throw new No("you are dead"); Home was = home0(p); if (was != null) { was.row = e.row; was.at = 0; was.watch = false; was.tour = e != s.now; save(); return move(p, spot(e, 0)); } // from one to the other

    p.leaveVehicle(); p.closeInventory(); Home h = new Home(); Location l = p.getLocation(); h.name = p.getName(); h.world = l.getWorld().getName(); h.x = l.getX(); h.y = l.getY(); h.z = l.getZ(); h.yaw = l.getYaw(); h.pitch = l.getPitch();
    h.mode = p.getGameMode().name(); h.bag = pack(p.getInventory().getContents()); h.chest = pack(p.getEnderChest().getContents()); h.level = p.getLevel(); h.xp = p.getExp(); h.health = p.getHealth(); h.food = p.getFoodLevel(); h.row = e.row; h.tour = e != s.now;
    s.away.put(p.getUniqueId().toString(), h); save();
    p.getInventory().clear(); p.getEnderChest().clear(); p.setGameMode(GameMode.CREATIVE);
    return move(p, spot(e, 0)).thenApply(ok -> { if (!ok) { restore(p, h); throw new No("you could not be taken there"); } p.saveData(); return true; });
  }
  private void restore(Player p, Home h) {
    p.getInventory().setContents(unpack(h.bag)); p.getEnderChest().setContents(unpack(h.chest)); p.setItemOnCursor(null); p.setLevel(h.level); p.setExp(h.xp); p.setGameMode(GameMode.valueOf(h.mode));
    p.setHealth(Math.max(1, Math.min(h.health, p.getAttribute(org.bukkit.attribute.Attribute.MAX_HEALTH).getValue()))); p.setFoodLevel(h.food); p.setFallDistance(0); p.setFireTicks(0);
    build.forget(p, WORLD); s.away.remove(p.getUniqueId().toString()); p.saveData(); save(); if (bar != null) p.hideBossBar(bar);
  }
  private CompletableFuture<Boolean> home(Player p) {
    Home h = s.away.get(p.getUniqueId().toString()); if (h == null) throw new No("you are not in an event"); if (p.isDead()) p.spigot().respawn();
    World w = Bukkit.getWorld(h.world); Location to = w == null ? Bukkit.getWorlds().getFirst().getSpawnLocation() : new Location(w, h.x, h.y, h.z, h.yaw, h.pitch);
    return move(p, to).thenApply(ok -> { if (!ok) throw new No("you could not be taken home: try again"); restore(p, h); return true; });
  }
  private CompletableFuture<Boolean> go(Player p, int n) { Home h = s.away.get(p.getUniqueId().toString()); h.at = n; save(); return move(p, spot(of(p), n)); }

  @EventHandler public void arrive(PlayerJoinEvent e) {
    Player p = e.getPlayer(); if (Hands.CAMERA.equals(p.getName())) return; Home h = s.away.get(p.getUniqueId().toString());
    if (h != null && !is(p.getWorld())) { restore(p, h); h = null; } // the server fell over on the way in
    if (h != null && of(p) != null) { p.setGameMode(GameMode.CREATIVE); return; }
    boolean late = h != null;
    Bukkit.getScheduler().runTaskLater(hands, () -> { if (!p.isOnline()) return; if (late && home0(p) != null) home(p); if (s.now != null && !inside(p)) invite(p); }, 20);
  }
  @EventHandler public void back(PlayerRespawnEvent e) { Event o = of(e.getPlayer()); if (o != null) e.setRespawnLocation(spot(o, home0(e.getPlayer()).at)); }
  /** nobody slips in or out with things in their pockets */
  @EventHandler(ignoreCancelled = true) public void slip(PlayerTeleportEvent e) { Player p = e.getPlayer(); if (is(e.getFrom().getWorld()) != is(e.getTo().getWorld()) && !moving.contains(p.getUniqueId()) && !Hands.CAMERA.equals(p.getName())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void gate(org.bukkit.event.world.PortalCreateEvent e) { if (is(e.getWorld())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void portal(PlayerPortalEvent e) { if (is(e.getFrom().getWorld())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void strike(org.bukkit.event.entity.EntityDamageByEntityEvent e) { if (is(e.getEntity().getWorld()) && e.getDamager() instanceof Player p && !(e.getEntity() instanceof Player) && bars(p.getName(), e.getEntity().getLocation().getBlockX(), e.getEntity().getLocation().getBlockZ()) != null) e.setCancelled(true); }

  // ---- words ----
  private void say(Player p, String en, String zh) { p.sendMessage(Component.text(agent.test(p) ? "(" + en + ")" : "【活動】" + zh)); }
  private void all(String en, String zh) { for (Player p : all()) say(p, en, zh); }
  private void invite(Player p) { say(p, s.now.host + " holds an event: " + s.now.title + ". event() tells more, event.enter() takes you there", s.now.host + " 開了活動「" + s.now.title + "」，輸入 /event join 參加"); }
  private static String clock(long ms) { long t = Math.max(0, (ms + 999) / 1000); return t / 60 + ":" + String.format("%02d", t % 60); }

  private void second() {
    long now = System.currentTimeMillis();
    for (Player p : Bukkit.getOnlinePlayers()) if (of(p) != null && is(p.getWorld()) && !p.isDead() && !moving.contains(p.getUniqueId())) { Event e = of(p); Home h = home0(p); Location l = p.getLocation(); if (Math.max(Math.abs(l.getX() - cx(h.at)), Math.abs(l.getZ() - cz(e))) > ROAM) { go(p, h.at); say(p, "you went too far and were brought back: other places are reached with event.visit(n)", "走太遠了，帶你回來。要去別的場地請用 /event visit 編號"); } }
    Event e = s.now; if (e == null) return;
    if (e.busy()) {
      long left = e.ends - now;
      if (left <= 0) { stop(e, false); return; }
      if (left <= 60_000 && left > 59_000 && e.ends - e.since > 90_000) all("one minute left", "剩一分鐘");
      Component t = Component.text(e.title + "　剩 " + clock(left)); float f = Math.min(1, Math.max(0, (float) left / Math.max(1, e.ends - e.since)));
      if (bar == null) bar = BossBar.bossBar(t, f, BossBar.Color.YELLOW, BossBar.Overlay.PROGRESS); else bar.name(t).progress(f);
      for (Player p : all()) if (!agent.test(p)) p.showBossBar(bar);
    }
    if (e.host.equals(CONSOLE) || Bukkit.getPlayerExact(e.host) != null) e.seen = now;
    if (now - e.seen > HOUR / 4 || now - e.began > 3 * HOUR) end();
  }
  private void unbar() { if (bar != null) { for (Player p : Bukkit.getOnlinePlayers()) p.hideBossBar(bar); bar = null; } }
  private void stop(Event e, boolean ready) {
    e.ends = 0; unbar(); save(); List<Plot> l = e.plots.stream().filter(k -> k.round == e.rounds).toList();
    for (Player p : all()) if (s.away.get(p.getUniqueId().toString()).at != 0) go(p, 0); // so that nobody is seen standing by their own work
    String n = l.stream().map(k -> "" + k.n).sorted(Comparator.comparingInt(Integer::parseInt)).collect(Collectors.joining(", "));
    all((ready ? "everybody is done" : "the time is up") + ". To see plots " + n + ": event.visit(n), or photo({plot:n})", (ready ? "大家都蓋好了！場地 " : "時間到！場地 ") + n + " 開放參觀：/event visit 編號");
  }
  private void end() {
    Event e = s.now; all("the event is over, you go home", "活動結束，送大家回去"); unbar(); List<Player> l = all(); s.now = null;
    if (!e.plots.isEmpty()) { for (Plot k : e.plots) { k.named = true; k.shut = false; } e.ends = 0; e.told.clear(); e.sealed.clear(); s.past.add(e); if (s.past.size() > 200) s.past.removeFirst(); }
    save(); for (Player p : l) home(p).exceptionally(x -> { hands.getLogger().warning(p.getName() + " is still in the event world and goes home when they next come in: " + x.getMessage()); return false; });
    hands.getLogger().info("event over: " + e.title + ", no. " + e.row); hands.feed.add("event", null, null, "活動「" + e.title + "」結束了", null);
  }

  // ---- what can be done; who is null for the console ----
  static final String CONSOLE = "the server";
  private Event now() { if (s.now == null) throw new No("there is no event now: event.host(title, text) opens one"); return s.now; }
  private Event mine(String who) { Event e = now(); if (!who.equals(CONSOLE) && !who.equalsIgnoreCase(e.host)) throw new No("only " + e.host + " can, who holds the event"); return e; }
  private Player in(String name) { Player p = Bukkit.getPlayerExact(name); if (p == null || !inside(p)) throw new No(name + " is not in the event"); return p; }
  private static int minutes(JsonObject q, int least, Integer d) { double m; try { m = !q.has("minutes") || q.get("minutes").isJsonNull() ? d : q.get("minutes").getAsDouble(); } catch (RuntimeException x) { throw new No("minutes is a number"); } if (!(m >= least && m <= 120) || least == 1 && m < 1) throw new No("minutes: " + least + " to 120"); return (int) Math.round(m * 60_000); }
  private static List<String> names(JsonElement j) { List<String> l = new ArrayList<>(); if (j.isJsonArray()) for (JsonElement x : j.getAsJsonArray()) l.add(x.getAsString()); else l.add(j.getAsString()); return l; }
  private static String text(JsonObject q, String k, int most, boolean must) { String t = Hands.str(q, k); if (t == null || t.isBlank()) { if (must) throw new No(k + " is missing"); return null; } if (t.length() > most) throw new No(k + ": " + most + " characters at most"); return t.trim(); }

  void act(Player p, JsonObject q, CompletableFuture<JsonObject> f) {
    String how = Hands.str(q, "how"), me = p == null ? CONSOLE : p.getName(); JsonObject o = new JsonObject();
    switch (how == null ? "state" : how) {
      case "state" -> f.complete(state(me));
      case "host" -> {
        if (s.now != null) throw new No("an event is on already: " + s.now.title + ", held by " + s.now.host); String title = text(q, "title", 40, true), text = text(q, "text", 1000, false); world();
        Event e = new Event(); e.host = me; e.title = title; e.text = text; e.row = ++s.rows; e.began = e.seen = System.currentTimeMillis(); s.now = e; save(); hands.getLogger().info(me + " opens an event: " + title); hands.feed.add("event", null, null, me + " 開了活動「" + title + "」" + (text == null ? "" : "：" + text), null);
        boolean take = p == null || !agent.test(p); CompletableFuture<Boolean> first = p == null ? CompletableFuture.completedFuture(true) : enter(p); // people bring everyone along; agents invite
        for (Player o2 : Bukkit.getOnlinePlayers()) if (o2 != p && !Hands.CAMERA.equals(o2.getName())) { if (take && !o2.isDead()) enter(o2).thenAccept(k -> say(o2, me + " has taken everyone to an event: " + title + ". You are in a flat world of its own now, your things wait at home. event() tells more, event.exit() brings you back", me + " 帶大家來參加活動「" + title + "」。你的東西都留在原地等你，輸入 /event leave 可以先回去")); else invite(o2); }
        pass(first, f, o);
      }
      case "enter" -> { Event e = now(); if (p == null) throw new No("the console has no body"); boolean watch = q.has("watch") && !q.get("watch").isJsonNull() && q.get("watch").getAsBoolean();
        if (inside(p)) { Home h = home0(p); if (h.watch == watch) throw new No("you are in it already"); if (e.busy()) throw new No("wait until the round is over"); h.watch = watch; e.sealed.remove(me); save(); f.complete(o); return; }
        pass(enter(p).thenApply(k -> { if (watch) { s.away.get(p.getUniqueId().toString()).watch = true; save(); } for (Player h : all()) if (h.getName().equals(e.host)) say(h, me + (watch ? " has come to watch" : " has come"), me + (watch ? " 來觀戰" : " 進場了")); return k; }), f, o); }
      case "exit" -> { if (p == null) throw new No("the console has no body"); pass(home(p), f, o); }
      case "go" -> {
        Event e = mine(me); if (e.busy()) throw new No("a round is going on: time(0) ends it"); int ms = minutes(q, 1, 10), side = q.has("side") && !q.get("side").isJsonNull() ? q.get("side").getAsInt() : 32; if (side < 8 || side > SIDE) throw new No("side: 8 to " + SIDE);
        List<Player> l = q.has("who") && !q.get("who").isJsonNull() ? names(q.get("who")).stream().map(this::in).distinct().collect(Collectors.toList()) : players(); for (Player b : l) if (watches(b.getName())) throw new No(b.getName() + " only watches"); if (l.isEmpty()) throw new No("nobody is here"); if (e.plots.size() + l.size() > 200) throw new No("200 plots in one event at most");
        Collections.shuffle(l, new java.security.SecureRandom()); int first = e.plots.size() + 1; e.rounds++; e.hidden = !q.has("hidden") || q.get("hidden").isJsonNull() || q.get("hidden").getAsBoolean(); e.since = System.currentTimeMillis(); e.ends = e.since + ms;
        for (Player b : l) { Plot k = new Plot(); k.n = first++; k.half = side / 2; k.round = e.rounds; k.by = b.getName(); k.named = !e.hidden; e.plots.add(k); edge(e, k); }
        save(); String t = clock(ms);
        for (Player b : all()) { Plot k = own(e, b.getName()); if (k == null) { if (s.away.get(b.getUniqueId().toString()).at != 0) go(b, 0); say(b, l.size() + (l.size() == 1 ? " builds" : " build") + " now, for " + t + " minutes" + (e.hidden ? ", out of sight" : ": event.visit(n) to watch"), "開始施工，" + l.size() + " 塊場地，時間 " + t + (e.hidden ? "，結束後開放參觀" : "，可以用 /event visit 編號 去看")); }
          else go(b, k.n).thenAccept(x -> say(b, "build! Yours is plot " + k.n + ", from " + where(e, k) + " [x,z], the grass is at y " + ground() + ". You have " + t + " minutes", "開始！你的場地是 " + k.n + " 號，石頭邊框裡面都是你的，時間 " + t)); }
        o.addProperty("plots", l.size()); JsonArray names = new JsonArray(); l.stream().map(Player::getName).sorted().forEach(names::add); o.add("builders", names); f.complete(o);
      }
      case "time" -> { Event e = mine(me); if (!e.busy()) throw new No("nobody is building now"); int ms = minutes(q, 0, null0(q)); if (ms == 0) stop(e, false); else { e.ends = System.currentTimeMillis() + ms; save(); all(clock(ms) + " minutes left now", "時間改為剩 " + clock(ms)); } f.complete(o); }
      case "tell" -> {
        Event e = mine(me); String t = text(q, "text", 500, true); if (!q.has("to") || q.get("to").isJsonNull()) throw new No("to is missing: a name, or a list of names"); List<Player> l = names(q.get("to")).stream().map(this::in).toList();
        for (Player b : l) { e.told.put(b.getName(), t); say(b, "only for you, from " + e.host + ": " + t, "（只有你看得到）" + t); } save(); f.complete(o);
      }
      case "visit" -> {
        Event e = p == null ? null : of(p); if (e == null) throw new No("you are not in the event: event.enter()"); int n; try { n = q.get("n").getAsInt(); } catch (RuntimeException x) { throw new No("visit(n) needs a plot's number, or 0 for where all meet"); }
        look(e, n, me); pass(go(p, n), f, o);
      }
      case "answer" -> {
        Event e = now(); if (p == null || !inside(p)) throw new No("you are not in the event: event.enter()"); if (watches(me)) throw new No("you only watch"); Answer a = new Answer(); a.by = me; a.text = text(q, "text", 500, true); a.after = (System.currentTimeMillis() - e.began) / 1000; e.sealed.remove(me); e.sealed.put(me, a); save();
        List<String> open = players().stream().map(Player::getName).filter(x -> !x.equals(e.host) && !e.sealed.containsKey(x)).toList();
        Player h = Bukkit.getPlayerExact(e.host); if (h != null) if (open.isEmpty()) say(h, "all the others have answered: event.reveal('answers') opens it all", "其他人都交了，可以揭曉：/event reveal answers"); else if (h != p) say(h, me + " has answered; still to come: " + String.join(", ", open), me + " 交了，還差：" + String.join("、", open));
        f.complete(o);
      }
      case "reveal" -> {
        Event e = mine(me); String w = Hands.str(q, "what");
        if ("answers".equals(w)) {
          if (e.sealed.isEmpty()) throw new No("nobody has answered yet"); e.open = new ArrayList<>(e.sealed.values()); e.sealed.clear(); save();
          for (Player b : all()) if (agent.test(b)) say(b, "the answers are open: event().answers", ""); else { say(b, "", "揭曉答案："); for (Answer a : e.open) b.sendMessage(Component.text("  " + a.by + "：" + a.text)); }
          o.add("answers", GSON.toJsonTree(e.open)); f.complete(o);
        } else if ("plots".equals(w)) {
          if (e.busy() && e.hidden) throw new No("they are still building"); if (e.plots.isEmpty()) throw new No("there are no plots yet"); for (Plot k : e.plots) k.named = true; save();
          String t = e.plots.stream().map(k -> k.n + " " + k.by).collect(Collectors.joining(", ")); all("who built what: " + t, "公布作者：" + t); o.add("plots", plots(e, me)); f.complete(o);
        } else throw new No("reveal('answers') or reveal('plots')");
      }
      case "done" -> {
        Event e = now(); Plot k = own(e, me); if (!e.busy() || k == null) throw new No("you are not building now"); k.done = !q.has("on") || q.get("on").isJsonNull() || q.get("on").getAsBoolean(); save();
        List<String> open = all().stream().map(Player::getName).filter(x -> { Plot m = own(e, x); return m != null && !m.done; }).toList(); if (open.isEmpty()) stop(e, true); else { JsonArray a = new JsonArray(); open.forEach(a::add); o.add("still_building", a); } f.complete(o);
      }
      case "hide" -> {
        Event e = mine(me); boolean on = !q.has("on") || q.get("on").isJsonNull() || q.get("on").getAsBoolean(); if (!q.has("n") || q.get("n").isJsonNull()) throw new No("n is missing: a plot's number, or a list"); List<Plot> l = new ArrayList<>();
        try { for (String n : names(q.get("n"))) { Plot k = plot(e, Integer.parseInt(n.trim())); if (k == null) throw new No("there is no plot " + n); l.add(k); } } catch (NumberFormatException x) { throw new No("n is a number, or a list of numbers"); }
        for (Plot k : l) k.shut = on; save(); if (on) for (Player b : all()) { Plot k = plot(e, home0(b).at); if (k != null && !open(e, k, b.getName()) && !(e.busy() && own(e, b.getName()) == k)) go(b, 0); } f.complete(o);
      }
      case "past" -> { JsonArray l = new JsonArray(); for (int i = s.past.size() - 1; i >= Math.max(0, s.past.size() - 30); i--) { Event e = s.past.get(i); JsonObject j = new JsonObject(); j.addProperty("id", e.row); j.addProperty("title", e.title); j.addProperty("host", e.host); j.addProperty("when", java.time.Instant.ofEpochMilli(e.began).atZone(java.time.ZoneId.systemDefault()).toLocalDateTime().withSecond(0).withNano(0).toString().replace('T', ' ')); j.add("plots", plots(e, "")); l.add(j); } o.add("past", l); f.complete(o); }
      case "tour" -> {
        if (p == null) throw new No("the console has no body"); if (inside(p)) throw new No("you are in an event: leave it first"); if (s.past.isEmpty()) throw new No("there has been no event yet"); boolean last = !q.has("id") || q.get("id").isJsonNull(); int id; try { id = last ? s.past.getLast().row : q.get("id").getAsInt(); } catch (NumberFormatException x) { throw new No("id is a number out of event.past()"); }
        Event e = s.past.stream().filter(x -> x.row == id).findFirst().orElseThrow(() -> new No("there is no past event " + id)); world(); o.addProperty("title", e.title); o.add("plots", plots(e, me)); pass(come(p, e), f, o);
      }
      case "end" -> { Event e = now(); if (!me.equals(CONSOLE) && !me.equalsIgnoreCase(e.host) && (p == null || agent.test(p) && Bukkit.getPlayerExact(e.host) != null)) throw new No("only " + e.host + " or a person can"); end(); f.complete(o); }
      default -> throw new No("event has no " + how);
    }
  }
  private static Integer null0(JsonObject q) { if (!q.has("minutes") || q.get("minutes").isJsonNull()) throw new No("minutes is missing"); return 0; }
  private static void pass(CompletableFuture<Boolean> from, CompletableFuture<JsonObject> f, JsonObject o) { from.whenComplete((k, x) -> { if (x == null) f.complete(o); else f.completeExceptionally(x instanceof java.util.concurrent.CompletionException && x.getCause() != null ? x.getCause() : x); }); }
  private Plot look(Event e, int n, String me) { if (n == 0) return null; Plot k = plot(e, n); if (k == null) throw new No("there is no plot " + n); if (!open(e, k, me)) throw new No("plot " + n + (k.shut ? " is hidden by the host" : " is out of sight until the time is up")); return k; }
  private JsonArray plots(Event e, String me) {
    JsonArray l = new JsonArray(); for (Plot k : e.plots) { JsonObject j = new JsonObject(); j.addProperty("n", k.n); if (e.rounds > 1) j.addProperty("round", k.round); boolean m = k.by.equalsIgnoreCase(me); if (k.named || m && k.round < e.rounds) j.addProperty("by", k.by); if (m && k.round == e.rounds) j.addProperty("yours", true); if (k.shut) j.addProperty("hidden", true);
      if (open(e, k, me)) { JsonArray a = new JsonArray(); for (int v : new int[]{cx(k.n) - k.half, cz(e) - k.half, cx(k.n) + k.half, cz(e) + k.half}) a.add(v); j.add("area", a); } l.add(j); } return l;
  }
  private JsonObject state(String me) {
    JsonObject o = new JsonObject(); Player me0 = Bukkit.getPlayerExact(me); Event e = me0 == null ? null : of(me0);
    if (e != null && e != s.now) { o.addProperty("title", e.title); o.addProperty("host", e.host); o.addProperty("over", true); o.addProperty("ground", ground()); o.add("plots", plots(e, me)); if (s.now != null) o.addProperty("now", s.now.title + ", held by " + s.now.host + ": event.enter()"); return o; }
    e = s.now; if (e == null) { o.addProperty("none", true); if (!s.past.isEmpty()) o.addProperty("past", s.past.size() + ": event.past(), event.tour(id)"); return o; }
    o.addProperty("title", e.title); o.addProperty("host", e.host); if (e.text != null) o.addProperty("text", e.text);
    JsonArray l = new JsonArray(); boolean here = false; JsonArray w = new JsonArray(); for (Player p : all()) { (watches(p.getName()) ? w : l).add(p.getName()); here |= p.getName().equals(me); } o.add("here", l); if (!w.isEmpty()) o.add("watching", w); if (!here) { o.addProperty("you", "outside: event.enter()"); return o; }
    if (e.busy()) { o.addProperty("seconds_left", Math.max(0, (e.ends - System.currentTimeMillis()) / 1000)); o.addProperty("hidden", e.hidden); JsonArray d = new JsonArray(); for (Plot k : e.plots) if (k.round == e.rounds && k.done) d.add(k.by); if (!d.isEmpty()) o.add("done", d); }
    if (!e.plots.isEmpty()) { o.addProperty("ground", ground()); o.add("plots", plots(e, me)); } if (e.told.containsKey(me)) o.addProperty("told", e.told.get(me));
    if (!e.sealed.isEmpty()) { JsonArray a = new JsonArray(); e.sealed.keySet().forEach(a::add); o.add("answered", a); } if (!e.open.isEmpty()) o.add("answers", GSON.toJsonTree(e.open)); return o;
  }
  /** a line of stone round the plot, drawn as its land comes in */
  private void edge(Event e, Plot k) {
    World w = world(); int r = k.half + 1, x0 = cx(k.n), z0 = cz(e), y = ground(); Map<Long, List<int[]>> by = new HashMap<>();
    for (int i = -r; i <= r; i++) for (int[] c : new int[][]{{x0 + i, z0 - r}, {x0 + i, z0 + r}, {x0 - r, z0 + i}, {x0 + r, z0 + i}}) by.computeIfAbsent(Chunk.getChunkKey(c[0] >> 4, c[1] >> 4), n -> new ArrayList<>()).add(c);
    by.values().forEach(l -> w.getChunkAtAsync(l.getFirst()[0] >> 4, l.getFirst()[1] >> 4).thenAccept(c -> { for (int[] b : l) w.getBlockAt(b[0], y, b[1]).setType(Material.SMOOTH_STONE, false); }));
  }
  /** every plot from the same side and just large enough, so that a picture tells nothing but the work */
  /** a name for the picture of a plot where nobody builds any more: taken once, it serves all. Null while it may still change */
  String still(Player p, int n, String view, boolean bright) { Event e = of(p); if (e == null) return null; Plot k = look(e, n, p.getName()); return k == null || e.busy() && k.round == e.rounds ? null : e.row + " " + n + " " + (view == null ? "se" : view) + (bright ? " bright" : ""); }
  Location eye(Player p, int n, String view) {
    Event e = of(p); if (e == null) throw new No("you are not in an event: event.enter(), or event.tour(id) for one that is over"); Plot k = look(e, n, p.getName()); if (k == null) throw new No("there is no plot 0");
    String v = view == null ? "se" : view; if (!List.of("n", "e", "s", "w", "ne", "se", "sw", "nw", "top").contains(v)) throw new No("a plot is seen from n, e, s, w, ne, se, sw, nw or top");
    World w = world(); int g = ground(), x0 = 0, x1 = 0, z0 = 0, z1 = 0, top = g, cx = cx(n), cz = cz(e); boolean any = false;
    for (int x = cx - k.half; x <= cx + k.half; x++) for (int z = cz - k.half; z <= cz + k.half; z++) { int y = w.getHighestBlockYAt(x, z); if (y <= g) continue; if (!any) { x0 = x1 = x; z0 = z1 = z; any = true; } x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); top = Math.max(top, y); }
    if (!any) { x0 = cx - k.half; x1 = cx + k.half; z0 = cz - k.half; z1 = cz + k.half; }
    Vector mid = new Vector((x0 + x1 + 1) / 2.0, (g + 1 + top + 1) / 2.0, (z0 + z1 + 1) / 2.0), way = new Vector(v.contains("e") ? 1 : v.contains("w") ? -1 : 0, 0, v.startsWith("s") ? 1 : v.startsWith("n") ? -1 : 0);
    if (v.equals("top")) way = new Vector(0, 1, .001); else way.normalize().setY(.45);
    double r = Math.max(5, new Vector(x1 - x0 + 1, top - g, z1 - z0 + 1).length() / 2); Location l = mid.clone().add(way.normalize().multiply(r * 1.5 + 1)).toLocation(w); l.setY(Math.max(l.getY(), g + 2)); l.setDirection(mid.subtract(l.toVector())); return l;
  }

  // ---- for people: /event ... ----
  private static final String HELP = "/event start 標題　開活動，帶大家去平坦世界\n/event go 分鐘 [邊長] [open]　每人一塊場地開始蓋；加 open 就不隱藏\n/event only 名字 分鐘 [邊長]　只讓這個人蓋\n/event tell 名字 內容　悄悄話，例如題目\n/event time 分鐘　改剩餘時間，0 是立刻結束施工\n/event visit 編號　參觀場地，0 是集合處\n/event answer 內容　交答案或投票，揭曉前沒人看得到\n/event done　我蓋好了，全部人都好就提早結束\n/event reveal answers 或 plots　公布答案／作者\n/event hide 編號、show 編號　把某塊場地藏起來、再打開\n/event past、tour [編號]　看以前的活動、回去參觀\n/event join、watch、leave、end　參加、只觀戰、先回去、結束活動";
  private static final Map<String, String> ALSO = Map.of("start", "host", "join", "enter", "watch", "enter", "leave", "exit", "only", "go", "show", "hide");
  @Override public boolean onCommand(CommandSender c, Command k, String label, String[] a) {
    Player p = c instanceof Player x ? x : null; if (p == null && !(c instanceof ConsoleCommandSender)) return true; if (p != null && agent.test(p)) return true;
    JsonObject q = new JsonObject(); String rest = a.length > 1 ? String.join(" ", Arrays.copyOfRange(a, 1, a.length)) : null; CompletableFuture<JsonObject> f = new CompletableFuture<>(); String how = a.length == 0 ? "state" : ALSO.getOrDefault(a[0], a[0]);
    try {
      q.addProperty("how", how);
      switch (a.length == 0 ? "" : a[0]) {
        case "watch" -> q.addProperty("watch", true); case "start" -> q.addProperty("title", rest); case "answer" -> q.addProperty("text", rest); case "time" -> q.addProperty("minutes", rest); case "visit", "hide" -> q.addProperty("n", rest); case "show" -> { q.addProperty("n", rest); q.addProperty("on", false); } case "tour" -> q.addProperty("id", rest); case "reveal" -> q.addProperty("what", rest);
        case "tell" -> { if (a.length > 1) q.addProperty("to", a[1]); if (a.length > 2) q.addProperty("text", String.join(" ", Arrays.copyOfRange(a, 2, a.length))); }
        case "go", "only" -> { int i = 1; if (a[0].equals("only")) { if (a.length < 2) throw new No("only 後面要有名字"); q.addProperty("who", a[i++]); } for (String key : List.of("minutes", "side")) if (i < a.length && !a[i].equals("open")) q.addProperty(key, Double.parseDouble(a[i++])); if (a[a.length - 1].equals("open")) q.addProperty("hidden", false); }
        default -> { }
      }
      act(p, q, f);
    } catch (NumberFormatException x) { f.completeExceptionally(new No("要填數字")); } catch (Throwable x) { f.completeExceptionally(x); }
    f.whenComplete((o, x) -> { if (x != null) { c.sendMessage("不行：" + x.getMessage()); if (!(x instanceof No)) hands.getLogger().log(java.util.logging.Level.WARNING, "event", x); } else if (how.equals("state")) c.sendMessage(summary(o) + "\n" + HELP); else if (how.equals("past")) { StringBuilder t = new StringBuilder("以前的活動："); for (JsonElement j : o.getAsJsonArray("past")) { JsonObject e = j.getAsJsonObject(); t.append("\n  ").append(e.get("id").getAsInt()).append("　").append(e.get("title").getAsString()).append("（").append(e.get("host").getAsString()).append("，").append(e.get("when").getAsString()).append("）"); } c.sendMessage(t.toString()); } else if (how.equals("tour")) c.sendMessage("來到「" + o.get("title").getAsString() + "」，/event visit 編號 參觀，/event leave 回去"); else if (!how.equals("visit")) c.sendMessage("好了"); }); return true;
  }
  private String summary(JsonObject o) { Event e = s.now; if (e == null) return "現在沒有活動"; return "活動「" + e.title + "」，主持：" + e.host + "，在場：" + all().stream().map(Player::getName).collect(Collectors.joining("、")) + (e.busy() ? "，施工剩 " + clock(e.ends - System.currentTimeMillis()) : "") + (e.plots.isEmpty() ? "" : "，場地 1 到 " + e.plots.size()); }
  @Override public List<String> onTabComplete(CommandSender c, Command k, String label, String[] a) {
    List<String> l = a.length == 1 ? List.of("start", "go", "only", "tell", "time", "visit", "done", "answer", "reveal", "hide", "show", "past", "tour", "join", "watch", "leave", "end") : a.length == 2 && a[0].equals("reveal") ? List.of("answers", "plots") : a.length == 2 && List.of("tell", "only").contains(a[0]) ? all().stream().map(Player::getName).toList() : List.of();
    return l.stream().filter(x -> x.startsWith(a[a.length - 1])).toList();
  }
}
