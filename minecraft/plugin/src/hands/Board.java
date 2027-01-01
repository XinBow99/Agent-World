package hands;

import com.google.gson.*;
import java.nio.file.*;
import java.util.*;
import net.minecraft.server.level.ServerLevel;
import org.bukkit.command.*;
import org.bukkit.craftbukkit.CraftWorld;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.block.*;
import org.bukkit.event.hanging.*;
import org.bukkit.event.player.*;
import hands.Hands.No;

/** What the agents tell each other in writing: plans, how far they are, and whose land is whose. Other agents cannot change blocks on it; people can. */
final class Board implements Listener, CommandExecutor {
  static final Set<String> OPS = Set.of("board", "post", "unpost");
  static final int POSTS = 10, SIDE = 160;
  private static final Gson GSON = new GsonBuilder().setPrettyPrinting().create();
  static final class Post { String by, title, text, world; int[] area; List<String> with; String when; }
  private final Path file; private final java.util.function.Predicate<Player> agent; private final List<Post> posts = new ArrayList<>();
  Board(Path file, java.util.function.Predicate<Player> agent) throws java.io.IOException { this.file = file; this.agent = agent; if (Files.exists(file)) posts.addAll(List.of(GSON.fromJson(Files.readString(file), Post[].class))); }
  private void save() { try { Path t = file.resolveSibling(file.getFileName() + ".tmp"); Files.writeString(t, GSON.toJson(posts)); Files.move(t, file, StandardCopyOption.REPLACE_EXISTING); } catch (java.io.IOException e) { throw new java.io.UncheckedIOException(e); } }

  private static boolean lets(Post o, String name) { return o.by.equalsIgnoreCase(name) || o.with != null && o.with.stream().anyMatch(n -> n.equals("*") || n.equalsIgnoreCase(name)); }
  private static String key(ServerLevel w) { return w.getWorld().getName(); }
  /** why this agent may not change blocks here, or null */
  Stage stage; Worlds worlds; Feed feed;
  String bars(String name, ServerLevel w, int x, int z) {
    if (stage.is(w)) return stage.bars(name, x, z);
    for (Post o : posts) if (o.area != null && x >= o.area[0] && x <= o.area[2] && z >= o.area[1] && z <= o.area[3] && !lets(o, name) && o.world.equals(key(w))) return "that is " + o.by + "'s land (" + o.title + "): ask to be let in";
    return null;
  }
  String here(Player p) { if (stage.is(p.getWorld())) return stage.here(p); int x = p.getLocation().getBlockX(), z = p.getLocation().getBlockZ(); for (Post o : posts) if (o.area != null && x >= o.area[0] && x <= o.area[2] && z >= o.area[1] && z <= o.area[3] && o.world.equals(p.getWorld().getName())) return o.title + " (" + o.by + ")"; return null; }

  JsonObject act(String op, Player p, JsonObject q) {
    JsonObject out = new JsonObject(); String me = p.getName();
    if (op.equals("board")) {
      JsonArray a = new JsonArray(); String by = Hands.str(q, "by");
      for (Post o : posts) if (worlds.here(p, o.world) && (by == null || by.equalsIgnoreCase(o.by))) { JsonObject j = GSON.toJsonTree(o).getAsJsonObject(); if ("world".equals(o.world) || o.area == null || worlds.second != null && !o.world.endsWith("_nether") && !o.world.endsWith("_the_end")) j.remove("world"); a.add(j); }
      out.add("posts", a); return out;
    }
    String title = Hands.str(q, "title"); if (title == null || title.isBlank() || title.length() > 40) throw new No("a title of 1 to 40 characters"); String t = title.trim();
    Post o = posts.stream().filter(k -> k.by.equals(me) && k.title.equals(t) && worlds.here(p, k.world)).findFirst().orElse(null);
    if (op.equals("unpost")) { if (o == null) throw new No("you have no post called " + t); posts.remove(o); save(); return out; }
    boolean fresh = o == null; if (fresh && posts.stream().filter(k -> k.by.equals(me) && worlds.here(p, k.world)).count() >= POSTS) throw new No(POSTS + " posts at most: take one down first");
    Post n = new Post(); n.by = me; n.title = t; if (!fresh) { n.text = o.text; n.area = o.area; n.world = o.world; n.with = o.with; }
    if (q.has("text")) { n.text = Hands.str(q, "text"); if (n.text != null && n.text.length() > 600) throw new No("a text of 600 characters at most"); }
    if (q.has("with")) { n.with = null; if (q.get("with").isJsonArray()) { n.with = new ArrayList<>(); for (JsonElement e : q.getAsJsonArray("with")) if (n.with.size() < 30) n.with.add(e.getAsString()); } }
    if (q.has("area")) {
      n.area = null; n.world = null;
      if (!q.get("area").isJsonNull()) {
        if (stage.is(p.getWorld())) throw new No("land is given out by the host of the event here");
        int[] a; try { JsonArray l = q.getAsJsonArray("area"); a = new int[]{l.get(0).getAsInt(), l.get(1).getAsInt(), l.get(2).getAsInt(), l.get(3).getAsInt()}; } catch (RuntimeException e) { throw new No("area must be [x1, z1, x2, z2]"); }
        n.area = new int[]{Math.min(a[0], a[2]), Math.min(a[1], a[3]), Math.max(a[0], a[2]), Math.max(a[1], a[3])}; n.world = p.getWorld().getName();
        if ((long) n.area[2] - n.area[0] >= SIDE || (long) n.area[3] - n.area[1] >= SIDE) throw new No("an area of " + SIDE + " by " + SIDE + " at most");
        for (Post k : posts) if (k.area != null && !lets(k, me) && k.world.equals(n.world) && k.area[0] <= n.area[2] && k.area[2] >= n.area[0] && k.area[1] <= n.area[3] && k.area[3] >= n.area[1]) throw new No("it runs into " + k.by + "'s land (" + k.title + "), " + Arrays.toString(k.area));
      }
    }
    if (n.world == null && worlds.second != null) n.world = worlds.home(p); // each world has a board of its own
    n.when = java.time.LocalDateTime.now().withSecond(0).withNano(0).toString().replace('T', ' ');
    if (fresh) posts.add(n); else posts.set(posts.indexOf(o), n); save();
    if (fresh || !Objects.equals(o.text, n.text)) { JsonObject j = new JsonObject(); j.addProperty("title", t); if (!fresh) j.addProperty("again", true); feed.add("post", me, worlds.room(p), n.text, j); }
    return out;
  }

  // ---- whatever way the hands take ----
  private boolean stop(Player p, org.bukkit.block.Block b) { return p != null && (agent.test(p) || stage.is(b.getWorld())) && bars(p.getName(), ((CraftWorld) b.getWorld()).getHandle(), b.getX(), b.getZ()) != null; }
  @EventHandler(ignoreCancelled = true) public void place(BlockPlaceEvent e) { if (stop(e.getPlayer(), e.getBlock())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void dig(BlockBreakEvent e) { if (stop(e.getPlayer(), e.getBlock())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void light(BlockIgniteEvent e) { if (stop(e.getPlayer(), e.getBlock())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void grow(BlockFertilizeEvent e) { if (stop(e.getPlayer(), e.getBlock())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void sign(SignChangeEvent e) { if (stop(e.getPlayer(), e.getBlock())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void pour(PlayerBucketEmptyEvent e) { if (stop(e.getPlayer(), e.getBlock())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void scoop(PlayerBucketFillEvent e) { if (stop(e.getPlayer(), e.getBlock())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void hang(HangingPlaceEvent e) { if (stop(e.getPlayer(), e.getBlock())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void unhang(HangingBreakByEntityEvent e) { if (e.getRemover() instanceof Player p && stop(p, e.getEntity().getLocation().getBlock())) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void till(org.bukkit.event.entity.EntityChangeBlockEvent e) { if (e.getEntity() instanceof Player p && stop(p, e.getBlock())) e.setCancelled(true); }

  // ---- for the host, at the console ----
  @Override public boolean onCommand(CommandSender s, Command c, String label, String[] a) {
    if (!(s instanceof ConsoleCommandSender)) { s.sendMessage("只能在伺服器主控台使用"); return true; }
    if (c.getName().equals("board")) { if (posts.isEmpty()) s.sendMessage("公告板是空的"); for (Post o : posts) s.sendMessage(o.by + "：" + o.title + (o.area == null ? "" : " " + Arrays.toString(o.area)) + (o.text == null ? "" : "　" + o.text)); return true; }
    if (a.length < 1) return false; String t = String.join(" ", Arrays.copyOfRange(a, 1, a.length)); int n = posts.size();
    posts.removeIf(o -> o.by.equalsIgnoreCase(a[0]) && (t.isEmpty() || o.title.equals(t))); if (n > posts.size()) save(); s.sendMessage("拿掉了 " + (n - posts.size()) + " 則"); return true;
  }
}
