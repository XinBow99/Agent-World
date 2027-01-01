package hands;

import com.google.gson.*;
import io.papermc.paper.advancement.AdvancementDisplay;
import io.papermc.paper.event.player.AsyncChatEvent;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import net.kyori.adventure.text.*;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import net.minecraft.world.level.chunk.LevelChunk;
import net.minecraft.world.level.levelgen.Heightmap;
import net.minecraft.world.level.material.MapColor;
import org.bukkit.Bukkit;
import org.bukkit.HeightMap;
import org.bukkit.World;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.entity.PlayerDeathEvent;
import org.bukkit.event.player.*;
import org.bukkit.event.server.BroadcastMessageEvent;

/** What everybody may hear anyway, in both worlds: open chat, who comes and goes, deaths, deeds, the board. The service waits here for it and shows it on a page. Whispers never come by. */
final class Feed implements Listener {
  private static final int MOST = 500;
  private final Hands hands; private final Worlds worlds; private final java.util.function.Predicate<Player> agent;
  private final Deque<JsonObject> news = new ArrayDeque<>(); private CompletableFuture<JsonObject> waiting; private boolean moved;
  Feed(Hands hands, Worlds worlds, java.util.function.Predicate<Player> agent) { this.hands = hands; this.worlds = worlds; this.agent = agent; }

  /** at once if there is something, else as soon as there is, or after 3 seconds; and who is here now, and where */
  void asked(CompletableFuture<JsonObject> f) {
    synchronized (this) { if (waiting != null) waiting.complete(new JsonObject()); waiting = f; } tell();
    Bukkit.getScheduler().runTaskLater(hands, () -> { synchronized (this) { if (waiting != f) return; moved = true; } tell(); }, 60);
  }
  private synchronized void tell() {
    if (waiting == null || news.isEmpty() && !moved) return; JsonObject o = new JsonObject(); JsonArray l = new JsonArray(), here = new JsonArray(); news.forEach(l::add); news.clear(); moved = false;
    for (Player p : Bukkit.getOnlinePlayers()) if (!Hands.CAMERA.equals(p.getName())) { JsonObject k = new JsonObject(); k.addProperty("name", p.getName()); k.addProperty("world", worlds.room(p)); if (agent.test(p)) k.addProperty("agent", true); World w = map(worlds.room(p)); if (p.getWorld().equals(w)) { k.addProperty("x", p.getX()); k.addProperty("y", p.getY()); k.addProperty("z", p.getZ()); if (w.getHighestBlockYAt(p.getLocation(), HeightMap.MOTION_BLOCKING) > p.getY() + 2) k.addProperty("under", true); } here.add(k); }
    o.add("news", l); o.add("here", here); CompletableFuture<JsonObject> f = waiting; waiting = null; f.complete(o);
  }
  /** world: where it was, or null if it is for all */
  void add(String kind, String who, String world, String text, JsonObject more) {
    JsonObject o = more == null ? new JsonObject() : more; o.addProperty("kind", kind); o.addProperty("at", System.currentTimeMillis()); if (who != null) o.addProperty("who", who); if (world != null) o.addProperty("world", world); if (text != null) o.addProperty("text", text);
    synchronized (this) { news.add(o); if (news.size() > MOST) news.poll(); } if (hands.isEnabled()) Bukkit.getScheduler().runTask(hands, this::tell); // a tick later, when who leaves has left
  }
  /** the world whose map that room has, or null: the nether, the end and events have none */
  private World map(String room) { return room.equals(Worlds.CREATIVE) ? worlds.second : room.equals(Worlds.MAIN) ? Bukkit.getWorlds().getFirst() : null; }

  // ---- the land from above, as a map in the game would show it: every second block of the chunks around those who are here ----
  private static final int SEE = 6; private JsonArray inks;
  JsonObject land() {
    JsonObject o = new JsonObject(), all = new JsonObject();
    if (inks == null) { inks = new JsonArray(); for (int i = 0; i < 256; i++) inks.add(i < 4 ? "" : String.format("#%06x", MapColor.getColorFromPackedId(i) & 0xffffff)); } o.add("inks", inks);
    for (Player p : Bukkit.getOnlinePlayers()) { String r = worlds.room(p); World w = map(r); if (!p.getWorld().equals(w) || Hands.CAMERA.equals(p.getName())) continue;
      if (!all.has(r)) all.add(r, new JsonObject()); JsonObject a = all.getAsJsonObject(r); var l = ((org.bukkit.craftbukkit.CraftWorld) w).getHandle(); int cx = p.getLocation().getBlockX() >> 4, cz = p.getLocation().getBlockZ() >> 4;
      for (int x = cx - SEE; x <= cx + SEE; x++) for (int z = cz - SEE; z <= cz + SEE; z++) { String k = x + "," + z; if (a.has(k)) continue; LevelChunk c = l.getChunkSource().getChunkNow(x, z); if (c != null) a.addProperty(k, Base64.getEncoder().encodeToString(seen(l, c))); } }
    o.add("worlds", all); return o;
  }
  private static byte[] seen(net.minecraft.server.level.ServerLevel l, LevelChunk c) {
    byte[] out = new byte[64]; var at = new net.minecraft.core.BlockPos.MutableBlockPos(); int x0 = c.getPos().getMinBlockX(), z0 = c.getPos().getMinBlockZ();
    for (int x = 0; x < 16; x += 2) for (int z = 0, last = Integer.MIN_VALUE; z < 16; z += 2) {
      int y = c.getHeight(Heightmap.Types.WORLD_SURFACE, x, z); MapColor m = MapColor.NONE; for (; y >= l.getMinY(); y--) { at.set(x0 + x, y, z0 + z); m = c.getBlockState(at).getMapColor(l, at); if (m != MapColor.NONE) break; }
      if (last == Integer.MIN_VALUE) { LevelChunk n = l.getChunkSource().getChunkNow(c.getPos().x, c.getPos().z - 1); last = n == null ? y : n.getHeight(Heightmap.Types.WORLD_SURFACE, x, 14); }
      out[z / 2 * 8 + x / 2] = m == MapColor.NONE ? 0 : m.getPackedId(m == MapColor.WATER || y == last ? MapColor.Brightness.NORMAL : y > last ? MapColor.Brightness.HIGH : MapColor.Brightness.LOW); last = y;
    }
    return out;
  }
  private static String plain(Component c) { return PlainTextComponentSerializer.plainText().serialize(c); }
  /** the words of the game by their names too, so that the page can say them in Chinese */
  private static JsonObject words(Component c) {
    JsonObject o = new JsonObject(); if (!(c instanceof TranslatableComponent t)) return o; o.addProperty("key", t.key()); JsonArray a = new JsonArray();
    for (TranslationArgument x : t.arguments()) { Component k = x.asComponent(); a.add(k instanceof TranslatableComponent n && n.arguments().isEmpty() ? n.key() : plain(k)); } o.add("args", a); return o;
  }
  private static boolean camera(Player p) { return Hands.CAMERA.equals(p.getName()); }

  @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true) public void chat(AsyncChatEvent e) { add("say", e.getPlayer().getName(), worlds.room(e.getPlayer()), plain(e.message()), null); }
  @EventHandler(priority = EventPriority.MONITOR) public void join(PlayerJoinEvent e) { if (!camera(e.getPlayer())) add("join", e.getPlayer().getName(), worlds.room(e.getPlayer()), null, null); }
  @EventHandler(priority = EventPriority.MONITOR) public void quit(PlayerQuitEvent e) { if (!camera(e.getPlayer())) add("quit", e.getPlayer().getName(), worlds.room(e.getPlayer()), null, null); }
  // before Worlds takes the message away, to give it to those of that world only
  @EventHandler(priority = EventPriority.HIGH, ignoreCancelled = true) public void death(PlayerDeathEvent e) { Component t = e.deathMessage(); if (t != null) add("death", e.getPlayer().getName(), worlds.room(e.getPlayer()), plain(t), words(t)); }
  @EventHandler(priority = EventPriority.HIGH) public void deed(PlayerAdvancementDoneEvent e) { AdvancementDisplay d = e.getAdvancement().getDisplay(); if (e.message() != null && d != null) add("deed", e.getPlayer().getName(), worlds.room(e.getPlayer()), plain(d.title()), null); }
  /** what a plugin tells a whole world, such as the city of its weather */
  @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true) public void told(BroadcastMessageEvent e) { Player p = e.getRecipients().stream().filter(Player.class::isInstance).map(Player.class::cast).findFirst().orElse(null); if (p != null) add("news", null, worlds.room(p), plain(e.message()), null); }
}
