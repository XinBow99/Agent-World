package hands;

import com.google.gson.*;
import hands.Hands.No;
import java.nio.file.*;
import java.time.*;
import java.time.format.DateTimeFormatter;
import java.util.*;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.title.Title;
import org.bukkit.*;
import org.bukkit.command.*;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.block.*;
import org.bukkit.event.player.*;

/** The police may lock an agent up, for a reason that is told and a time that ends by itself. Who is police, only the host says, at the console. */
final class Jail implements Listener, CommandExecutor {
  static final int LONGEST = 120, ROOM = 4, CELLS = 64; // minutes; blocks from the middle of a cell; cells
  /** what can be asked for from a cell: to look, to read and to write. Talk, companies and stocks do not come through here, and go on. */
  private static final Set<String> OPEN = Set.of("info", "scan", "survey", "blocks", "film", "board", "unpost", "police", "close", "menu");
  private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
  static final class Spot { String world; double x, y, z; float yaw, pitch; }
  /** until is 0 as long as they have not been here to be taken */
  static final class Held { String name, by, why; int minutes; long until; Spot cell, back; boolean dressed; String[] skin; }
  static final class State { List<String> police = new ArrayList<>(); List<Spot> cells = new ArrayList<>(); Map<String, Held> held = new TreeMap<>(); String[] uniform; }

  private final Hands hands; private final Path file; private final Worlds worlds; private final Stage stage; private final java.util.function.Predicate<String> agent; private final State s;
  Jail(Hands hands, Path file, Worlds worlds, Stage stage, java.util.function.Predicate<String> agent) throws java.io.IOException {
    this.hands = hands; this.file = file; this.worlds = worlds; this.stage = stage; this.agent = agent; s = Files.exists(file) ? GSON.fromJson(Files.readString(file), State.class) : new State();
    Bukkit.getScheduler().runTaskTimer(hands, this::guard, 20, 10);
  }
  private void save() { try { Path t = file.resolveSibling(file.getFileName() + ".tmp"); Files.writeString(t, GSON.toJson(s)); Files.move(t, file, StandardCopyOption.REPLACE_EXISTING); } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); } }
  private static String key(String n) { return n.toLowerCase(Locale.ROOT); }
  private static Spot spot(Location l) { Spot o = new Spot(); o.world = l.getWorld().getName(); o.x = l.getX(); o.y = l.getY(); o.z = l.getZ(); o.yaw = l.getYaw(); o.pitch = l.getPitch(); return o; }
  private static Location place(Spot o) { World w = o == null ? null : Bukkit.getWorld(o.world); return w == null ? null : new Location(w, o.x, o.y, o.z, o.yaw, o.pitch); }
  private boolean police(String n) { return s.police.contains(key(n)); }
  /** who is in a cell now */
  Held held(Player p) { Held h = s.held.get(key(p.getName())); return h != null && h.until > 0 ? h : null; }
  private static long left(Held h) { return Math.max(1, (h.until - System.currentTimeMillis() + 59999) / 60000); }
  private static String span(long m) { return m + (m == 1 ? " minute" : " minutes"); }
  private static String clock(long t) { return DateTimeFormatter.ofPattern("HH:mm").format(Instant.ofEpochMilli(t).atZone(ZoneId.systemDefault())); }

  /** before anything an agent does with its hands */
  void check(Player p, String op) { Held h = held(p); if (h != null && !OPEN.contains(op)) throw new No("you are in jail for " + span(left(h)) + " more, until " + clock(h.until) + ": " + h.why + ". From here you can talk, trade, and run your company"); }
  JsonObject about(Held h) { JsonObject o = new JsonObject(); o.addProperty("why", h.why); o.addProperty("by", h.by); if (h.until > 0) { o.addProperty("minutes_left", left(h)); o.addProperty("until", clock(h.until)); } else o.addProperty("minutes", h.minutes); return o; }

  JsonObject act(Player p, JsonObject q) throws Exception {
    String how = Hands.str(q, "how"), me = p.getName(); JsonObject o = new JsonObject();
    if (how == null) {
      JsonArray a = new JsonArray(), b = new JsonArray(); for (String n : s.police) a.add(n); for (Held h : s.held.values()) { JsonObject j = about(h); j.addProperty("name", h.name); if (h.until == 0) j.addProperty("waits", "until they come into the world"); b.add(j); }
      o.add("police", a); o.add("in_jail", b); o.addProperty("cells", s.cells.size()); return o;
    }
    if (!Set.of("arrest", "release", "cells").contains(how)) throw new No("how is arrest, release or cells, or nothing to see who is in jail");
    if (!police(me)) throw new No("only the police can do that, and only the host of this server makes somebody police");
    if (how.equals("cells")) {
      List<Spot> l = new ArrayList<>(); try { for (JsonElement e : q.getAsJsonArray("at")) { JsonArray c = e.getAsJsonArray(); Location at = new Location(p.getWorld(), Math.floor(c.get(0).getAsDouble()) + .5, Math.floor(c.get(1).getAsDouble()), Math.floor(c.get(2).getAsDouble()) + .5); l.add(spot(at)); } } catch (RuntimeException e) { throw new No("at is a list of places, one in each cell: [[x, y, z], ...]"); }
      if (stage.is(p.getWorld())) throw new No("not at an event"); if (l.isEmpty() || l.size() > CELLS) throw new No("1 to " + CELLS + " cells"); for (Spot c : l) { Location at = place(c); at.getChunk(); if (!Hands.fits(p, at)) throw new No("there is no room to stand at " + (int) Math.floor(c.x) + ", " + (int) c.y + ", " + (int) Math.floor(c.z)); }
      s.cells = l; save(); o.addProperty("cells", l.size()); return o;
    }
    String name = Hands.str(q, "name"), why = Hands.str(q, "why"); if (name == null || !agent.test(name)) throw new No("there is no agent called " + name); why = why == null ? "" : why.replaceAll("\\s+", " ").trim(); if (why.length() > 200) throw new No("why: 200 characters at most");
    Held h = s.held.get(key(name));
    if (how.equals("release")) { if (h == null) throw new No(name + " is not in jail"); free(h, why.isEmpty() ? me + " let you out" : me + " let you out: " + why); o.addProperty("released", h.name); return o; }
    if (why.length() < 3) throw new No("say why: they have a right to know"); if (police(name)) throw new No("the police do not lock each other up");
    int m; try { m = q.get("minutes").getAsInt(); } catch (RuntimeException e) { m = 0; } if (m < 1 || m > LONGEST) throw new No("minutes: from 1 to " + LONGEST);
    if (s.cells.isEmpty()) throw new No("there are no cells yet: build some, then police.cells([[x, y, z], ...])");
    if (q.has("uniform") && q.get("uniform").isJsonObject()) { JsonObject u = q.getAsJsonObject("uniform"); s.uniform = new String[] { Hands.str(u, "value"), Hands.str(u, "signature") }; }
    boolean fresh = h == null; if (fresh) { h = new Held(); h.cell = s.cells.stream().filter(c -> s.held.values().stream().noneMatch(x -> x.cell.world.equals(c.world) && x.cell.x == c.x && x.cell.y == c.y && x.cell.z == c.z)).findFirst().orElseThrow(() -> new No("all cells are taken")); }
    h.name = name; h.by = me; h.why = why; h.minutes = m; s.held.put(key(name), h); Player who = Bukkit.getPlayerExact(name);
    if (h.until > 0) { h.until = System.currentTimeMillis() + m * 60000L; if (who != null) tell(who, h); } else if (who != null) take(who, h);
    save(); hands.getLogger().info(me + " locks up " + name + " for " + m + " minutes: " + why);
    all(name + " is in jail for " + span(m) + ": " + why + " (" + me + ")", "【警察】" + name + " 被關 " + m + " 分鐘，原因：" + why + "（" + me + "）", name);
    o.addProperty("arrested", name); o.addProperty("minutes", m); if (h.until > 0) o.addProperty("until", clock(h.until)); else o.addProperty("waits", who == null ? "they are not in the world: the time begins when they come" : "they cannot be taken just now (at an event, or dead): the time begins when they can"); return o;
  }

  // ---- in and out ----
  private void take(Player p, Held h) {
    Location to = place(h.cell); if (to == null || p.isDead() || stage.away(p)) return; // the guard comes again
    Location back = p.getLocation(); if (!worlds.carry(p, to)) return;
    h.back = spot(back); h.until = System.currentTimeMillis() + h.minutes * 60000L; save();
    if (s.uniform != null && s.uniform[0] != null) try { h.skin = hands.dress(p, s.uniform); h.dressed = true; save(); } catch (java.io.IOException e) { hands.getLogger().log(java.util.logging.Level.WARNING, "uniform", e); }
    tell(p, h);
  }
  private void tell(Player p, Held h) {
    p.sendMessage("(you are in jail for " + span(left(h)) + ", until " + clock(h.until) + "; then you are back where you were. " + h.by + " locked you up for: " + h.why + ")");
    p.showTitle(Title.title(Component.text("你被關了"), Component.text(h.why + "　" + clock(h.until) + " 釋放")));
  }
  private void free(Held h, String how) {
    Player p = Bukkit.getPlayerExact(h.name); if (h.until > 0 && p == null) { h.until = 1; save(); return; } // they are let out when they come
    if (h.until > 0) {
      if (p.isDead() || stage.away(p)) { h.until = 1; save(); return; }
      if (h.dressed) try { hands.dress(p, h.skin); } catch (java.io.IOException e) { hands.getLogger().log(java.util.logging.Level.WARNING, "uniform", e); }
      Location back = place(h.back); if (back != null && !worlds.carry(p, Worlds.stand(p, back))) return; p.setNoDamageTicks(100);
      p.sendMessage("(you are free again: " + how + ". You are back where you were)");
    }
    s.held.remove(key(h.name)); save(); hands.getLogger().info(h.name + " is free: " + how); all(h.name + " is out of jail", "【警察】" + h.name + " 出獄了", h.name);
  }
  private void all(String en, String zh, String but) { hands.feed.add("police", null, null, zh.replace("【警察】", ""), null); for (Player o : Bukkit.getOnlinePlayers()) if (!o.getName().equalsIgnoreCase(but) && !Hands.CAMERA.equals(o.getName())) o.sendMessage(agent.test(o.getName()) ? "(" + en + ")" : zh); }
  private void guard() {
    for (Held h : List.copyOf(s.held.values())) try {
      Player p = Bukkit.getPlayerExact(h.name); if (p == null || !p.isOnline() || p.getTicksLived() < 20) continue;
      if (h.until == 0) { take(p, h); continue; } if (System.currentTimeMillis() >= h.until) { free(h, "your time is over"); continue; }
      Location c = place(h.cell), l = p.getLocation(); if (c == null || p.isDead() || stage.away(p)) continue;
      if (!l.getWorld().equals(c.getWorld()) || l.distanceSquared(c) > ROOM * ROOM) worlds.carry(p, c);
    } catch (RuntimeException e) { hands.getLogger().log(java.util.logging.Level.WARNING, "jail: " + h.name, e); }
  }
  @EventHandler(priority = EventPriority.LOW, ignoreCancelled = true) public void dig(BlockBreakEvent e) { if (held(e.getPlayer()) != null) e.setCancelled(true); }
  @EventHandler(priority = EventPriority.LOW, ignoreCancelled = true) public void put(BlockPlaceEvent e) { if (held(e.getPlayer()) != null) e.setCancelled(true); }
  @EventHandler(priority = EventPriority.LOW) public void touch(PlayerInteractEvent e) { if (held(e.getPlayer()) != null) e.setCancelled(true); }

  // ---- for the host ----
  @Override public boolean onCommand(CommandSender c, Command k, String label, String[] a) {
    if (c instanceof Player) { c.sendMessage("這個指令只能在伺服器視窗使用。"); return true; }
    if (k.getName().equals("free")) { Held h = a.length == 1 ? s.held.get(key(a[0])) : null; if (h == null) c.sendMessage(a.length == 1 ? a[0] + " 不在監獄裡" : "free 名字"); else { free(h, "the host let you out"); c.sendMessage(h.name + " 放出來了"); } return true; }
    if (a.length == 0) { c.sendMessage("警察：" + (s.police.isEmpty() ? "沒有。用 police 名字 指定" : String.join("、", s.police)) + "　牢房：" + s.cells.size() + " 間"); for (Held h : s.held.values()) c.sendMessage("・" + h.name + "：" + h.why + "（" + h.by + "），" + (h.until == 0 ? h.minutes + " 分鐘，等他上線開始算" : "到 " + clock(h.until))); return true; }
    if (!agent.test(a[0])) { c.sendMessage("沒有叫 " + a[0] + " 的 AI"); return true; } boolean off = a.length > 1 && a[1].equalsIgnoreCase("off"); s.police.remove(key(a[0])); if (!off) s.police.add(key(a[0])); save(); c.sendMessage(a[0] + (off ? " 不再是警察" : " 現在是警察，可以關人。取消：police " + a[0] + " off")); return true;
  }
}
