package hands;

import com.google.gson.*;
import com.mojang.serialization.JsonOps;
import hands.Hands.No;
import io.papermc.paper.event.player.AsyncChatEvent;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.stream.Collectors;
import net.kyori.adventure.audience.Audience;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.serializer.plain.PlainTextComponentSerializer;
import net.minecraft.server.level.ServerPlayer;
import org.bukkit.*;
import org.bukkit.command.*;
import org.bukkit.entity.*;
import org.bukkit.event.*;
import org.bukkit.event.entity.*;
import org.bukkit.event.player.*;
import org.bukkit.inventory.ItemStack;
import org.bukkit.persistence.PersistentDataType;
import org.bukkit.potion.*;

/**
 * A creative world beside the main one, in the same server. Everybody has a bag, a health, a bed and a place in each, and none of it goes across.
 * What waits in the other world lies in the player's own save, which is written in one piece with where they are and what they carry: whatever happens to the server, nothing is there twice and nothing is gone.
 */
final class Worlds implements Listener, TabExecutor {
  static final String CREATIVE = "creative", NAME = System.getenv("CREATIVE_WORLD"), MAIN = System.getenv("CITY") != null ? "city" : "survival";
  private static final int CALM = 30, NEAR = 16; // to leave the main world: seconds since the last wound, blocks to the next monster
  private static final Gson GSON = new Gson();
  /** a refusal, also in the words of the people here */
  static final class Not extends No { final String zh; Not(String en, String zh) { super(en); this.zh = zh; } }
  static final class Effect { String type; int ticks, level; boolean ambient, particles, icon; }
  /** all that belongs to a player in one world */
  static final class Bag { String world, mode, items, chest; double x, y, z, health; float yaw, pitch, xp, full, tired; int level, total, food, fire, frost, air; boolean flies; JsonElement bed; List<Effect> effects = new ArrayList<>(); }

  private final Hands hands; private final Stage stage; private final java.util.function.Predicate<Player> agent; private final NamespacedKey side, kept;
  private final Map<UUID, Long> hurt = new HashMap<>(); private final Set<UUID> going = new HashSet<>(); private final Map<UUID, Said> said = new ConcurrentHashMap<>();
  private record Said(long at, Set<String> to) { }
  /** the creative world, or null where there is only one */
  final World second;

  Worlds(Hands hands, Stage stage, java.util.function.Predicate<Player> agent) throws java.io.IOException {
    this.hands = hands; this.stage = stage; this.agent = agent; side = new NamespacedKey(hands, "side"); kept = new NamespacedKey(hands, "kept");
    if (NAME == null || NAME.isBlank()) { second = null; return; }
    if (Bukkit.getWorld(NAME) != null) throw new IllegalStateException("CREATIVE_WORLD is the main world itself: " + NAME);
    boolean fresh = !new java.io.File(Bukkit.getWorldContainer(), NAME + "/level.dat").exists();
    second = Ground.open(NAME); // one that is there already stays what it is
    if (second == null) throw new IllegalStateException("the creative world could not be opened: " + NAME);
    second.setGameRule(GameRule.KEEP_INVENTORY, true); if (fresh) second.setGameRule(GameRule.DO_MOB_SPAWNING, false);
    hands.getLogger().info("two worlds: " + MAIN + " (" + Bukkit.getWorlds().getFirst().getName() + ") and " + CREATIVE + " (" + NAME + (fresh ? ", new)" : ")"));
  }

  // ---- who is where ----
  /** which of the two a world belongs to: the nether and the end are the main one's */
  private String of(World w) { return second != null && w.equals(second) ? CREATIVE : MAIN; }
  /** whose bag they carry; at an event, where they came from */
  String at(Player p) { return CREATIVE.equals(p.getPersistentDataContainer().get(side, PersistentDataType.STRING)) ? CREATIVE : MAIN; }
  /** those in one room hear each other */
  String room(Player p) { return second == null ? MAIN : stage.is(p.getWorld()) ? "event" : of(p.getWorld()); }
  /** the world whose name their posts carry */
  String home(Player p) { return stage.is(p.getWorld()) ? at(p).equals(CREATIVE) && second != null ? second.getName() : Bukkit.getWorlds().getFirst().getName() : p.getWorld().getName(); }
  /** is that world part of the one they are in? A world that is not open now is part of none */
  boolean here(Player p, String world) { if (second == null || world == null) return true; World w = Bukkit.getWorld(world); return w != null && of(w).equals(stage.is(p.getWorld()) ? at(p) : of(p.getWorld())); }
  GameMode mode(Player p) { return second != null && p.getWorld().equals(second) ? GameMode.CREATIVE : Hands.MODE; }
  private static GameMode usual() { return Hands.MODE != null ? Hands.MODE : Bukkit.getDefaultGameMode(); }
  private List<Player> in(String room) { return Bukkit.getOnlinePlayers().stream().filter(p -> room(p).equals(room)).collect(Collectors.toList()); }

  // ---- two bags ----
  private static String pack(ItemStack[] l) { return Base64.getEncoder().encodeToString(ItemStack.serializeItemsAsBytes(l)); }
  private static ItemStack[] unpack(String t) { return ItemStack.deserializeItemsFromBytes(Base64.getDecoder().decode(t)); }
  private static Bag pack(Player p, Location l) {
    Bag b = new Bag(); b.world = l.getWorld().getName(); b.x = l.getX(); b.y = l.getY(); b.z = l.getZ(); b.yaw = l.getYaw(); b.pitch = l.getPitch(); b.mode = p.getGameMode().name(); b.flies = p.isFlying();
    b.items = pack(p.getInventory().getContents()); b.chest = pack(p.getEnderChest().getContents()); b.level = p.getLevel(); b.xp = p.getExp(); b.total = p.getTotalExperience();
    b.health = p.getHealth(); b.food = p.getFoodLevel(); b.full = p.getSaturation(); b.tired = p.getExhaustion(); b.fire = p.getFireTicks(); b.frost = p.getFreezeTicks(); b.air = p.getRemainingAir();
    ServerPlayer.RespawnConfig c = Hands.nms(p).getRespawnConfig(); if (c != null) b.bed = ServerPlayer.RespawnConfig.CODEC.encodeStart(JsonOps.INSTANCE, c).result().orElse(null);
    for (PotionEffect e : p.getActivePotionEffects()) { Effect f = new Effect(); f.type = e.getType().getKey().toString(); f.ticks = e.getDuration(); f.level = e.getAmplifier(); f.ambient = e.isAmbient(); f.particles = e.hasParticles(); f.icon = e.hasIcon(); b.effects.add(f); }
    return b;
  }
  private static void wear(Player p, Bag b, GameMode mode) {
    for (PotionEffect e : List.copyOf(p.getActivePotionEffects())) p.removePotionEffect(e.getType());
    p.setItemOnCursor(null); p.setGameMode(mode); p.setFallDistance(0); p.setArrowsInBody(0);
    if (b == null) { p.getInventory().clear(); p.getEnderChest().clear(); p.setLevel(0); p.setExp(0); p.setTotalExperience(0); p.setFoodLevel(20); p.setSaturation(5); p.setExhaustion(0); p.setHealth(max(p)); p.setFireTicks(0); p.setFreezeTicks(0); p.setRemainingAir(p.getMaximumAir()); Hands.nms(p).setRespawnPosition(null, false); return; }
    p.getInventory().setContents(unpack(b.items)); p.getEnderChest().setContents(unpack(b.chest)); p.setLevel(b.level); p.setExp(b.xp); p.setTotalExperience(b.total); p.setFoodLevel(b.food); p.setSaturation(b.full); p.setExhaustion(b.tired);
    for (Effect f : b.effects) { PotionEffectType t = Registry.EFFECT.get(NamespacedKey.fromString(f.type)); if (t != null) p.addPotionEffect(new PotionEffect(t, f.ticks, f.level, f.ambient, f.particles, f.icon)); }
    p.setHealth(Math.max(.5, Math.min(b.health, max(p)))); p.setFireTicks(b.fire); p.setFreezeTicks(b.frost); p.setRemainingAir(b.air); if (b.flies && p.getAllowFlight()) p.setFlying(true);
    Hands.nms(p).setRespawnPosition(b.bed == null ? null : ServerPlayer.RespawnConfig.CODEC.parse(JsonOps.INSTANCE, b.bed).result().orElse(null), false);
  }
  private static double max(Player p) { return p.getAttribute(org.bukkit.attribute.Attribute.MAX_HEALTH).getValue(); }
  private Bag waiting(Player p) { byte[] t = p.getPersistentDataContainer().get(kept, PersistentDataType.BYTE_ARRAY); return t == null ? null : GSON.fromJson(new String(t, StandardCharsets.UTF_8), Bag.class); }
  /** the bag of one world is put away and that of the other taken up, all in one tick. from: where they stood in the world they leave */
  private void swap(Player p, String to, Location from) {
    Bag now = pack(p, from), then = waiting(p); var d = p.getPersistentDataContainer();
    d.set(kept, PersistentDataType.BYTE_ARRAY, GSON.toJson(now).getBytes(StandardCharsets.UTF_8)); d.set(side, PersistentDataType.STRING, to);
    wear(p, then, to.equals(CREATIVE) ? GameMode.CREATIVE : then == null ? usual() : GameMode.valueOf(then.mode)); p.saveData();
  }

  // ---- coming and going ----
  /** The main world is no fun if one can step out of it whenever it bites. */
  private void mayLeave(Player p) {
    long since = System.currentTimeMillis() - hurt.getOrDefault(p.getUniqueId(), 0L); if (since < CALM * 1000L) { long s = CALM - since / 1000; throw new Not("you were hurt a moment ago: you can leave in " + s + " seconds, if nothing hurts you until then", "剛剛才受傷，" + s + " 秒內沒再受傷才能離開"); }
    if (p.getWorld().hasMetadata("danger")) throw new Not("not while the sirens sound", "警報還在響，現在不能離開");
    if (!p.isOnGround() && !p.isInWater() && !p.isClimbing()) throw new Not("you are in the air: stand somewhere first", "先站穩才能離開");
    Mob m = p.getNearbyEntities(NEAR, NEAR / 2.0, NEAR).stream().filter(e -> e instanceof Enemy && e instanceof Mob).map(e -> (Mob) e).filter(e -> p.equals(e.getTarget()) || p.hasLineOfSight(e)).min(Comparator.comparingDouble(e -> e.getLocation().distanceSquared(p.getLocation()))).orElse(null);
    if (m != null) { String n = m.getType().getKey().getKey().replace('_', ' '); throw new Not("not with a monster so close: " + n + ", " + Math.round(m.getLocation().distance(p.getLocation())) + " blocks away", "附近有怪，現在不能離開"); }
  }
  private static Location start(World w) { Location l = w.getSpawnLocation().toCenterLocation(); l.setY(Math.floor(l.getY())); return l; }
  /** there, or where there is room for a body: something may have been built in the meantime */
  static Location stand(Player p, Location l) { l.getChunk(); if (Hands.fits(p, l)) return l; Location r = Hands.room(p, l, null); if (r != null) return r; r = l.clone(); r.setY(l.getWorld().getHighestBlockYAt(l) + 1); return r; }
  /** by force, into either world: nobody asks whether they may leave */
  boolean carry(Player p, Location to) {
    String was = at(p), is = of(to.getWorld()); to.getChunk(); p.closeInventory(); if (p.isSleeping()) p.wakeup(false); p.leaveVehicle(); p.eject(); p.releaseLeftShoulderEntity(); p.releaseRightShoulderEntity();
    Location from = p.getLocation(); if (!p.teleport(to)) return false; p.setFallDistance(0); if (second != null && !was.equals(is)) swap(p, is, from); return true;
  }
  void go(Player p, String to, CompletableFuture<JsonObject> f) {
    if (second == null) throw new Not("there is only this one world", "這裡只有一個世界"); String was = at(p);
    if (to == null) { JsonObject o = new JsonObject(); o.addProperty("where", room(p)); JsonArray a = new JsonArray(); a.add(MAIN); a.add(CREATIVE); o.add("worlds", a); f.complete(o); return; }
    if (!to.equals(CREATIVE) && !to.equals(MAIN)) throw new Not("there are two worlds: '" + MAIN + "' and '" + CREATIVE + "'", "只有兩個世界：" + MAIN + "、" + CREATIVE);
    if (stage.away(p)) throw new Not("you are at an event: event.exit() first", "你在活動裡，先輸入 /event leave"); if (p.isDead()) throw new No("you are dead");
    if (was.equals(to)) throw new Not("you are there already", "你已經在那裡了"); if (p.isInsideVehicle()) throw new Not("you are riding: dismount first", "先從坐騎上下來"); if (p.isSleeping()) throw new Not("you are in bed: get up first", "先起床");
    if (was.equals(MAIN)) mayLeave(p); if (!going.add(p.getUniqueId())) throw new Not("you are on your way already", "已經在路上了");
    Bag b = waiting(p); World w = b == null ? null : Bukkit.getWorld(b.world); Location old = w == null || !of(w).equals(to) ? null : new Location(w, b.x, b.y, b.z, b.yaw, b.pitch), l = old != null ? old : start(to.equals(CREATIVE) ? second : Bukkit.getWorlds().getFirst());
    l.getWorld().getChunkAtAsync(l).whenComplete((c, x) -> { try {
      going.remove(p.getUniqueId()); if (x != null) throw x; if (!p.isOnline() || p.isDead() || !at(p).equals(was) || stage.away(p)) throw new No("you are no longer where you were"); if (was.equals(MAIN)) mayLeave(p);
      Location there = stand(p, l);
      p.closeInventory(); p.eject(); p.releaseLeftShoulderEntity(); p.releaseRightShoulderEntity(); Location from = p.getLocation(); String out = room(p);
      if (!p.teleport(there)) throw new No("the world does not let you go there"); swap(p, to, from);
      hands.getLogger().info(p.getName() + " goes from " + was + " to " + to); hands.feed.add("go", p.getName(), to, null, null); Component en = Component.text(p.getName() + " went to the " + to + " world"), zh = Component.text(p.getName() + (to.equals(CREATIVE) ? " 去了創造世界" : " 去了生存世界")); for (String r : List.of(out, to)) for (Player o : in(r)) if (o != p && !Hands.CAMERA.equals(o.getName())) o.sendMessage(agent.test(o) ? en : zh);
      JsonObject r = new JsonObject(); r.addProperty("where", to); r.addProperty("x", there.getX()); r.addProperty("y", there.getY()); r.addProperty("z", there.getZ()); f.complete(r);
    } catch (Throwable t) { f.completeExceptionally(t); } });
  }
  /** Whoever got into the other world by another way, a command or a world that is no longer there, has the bag of the world they stand in. */
  private void settle(Player p, boolean join) {
    if (!p.isOnline() || Hands.CAMERA.equals(p.getName()) || stage.away(p) || stage.is(p.getWorld())) return; String is = of(p.getWorld()); if (is.equals(at(p))) return;
    Bag b = waiting(p); swap(p, is, p.getLocation()); hands.getLogger().info(p.getName() + " is in the " + is + " world now, and has what they carry there");
    World w = b == null || !join ? null : Bukkit.getWorld(b.world); if (w != null) p.teleportAsync(new Location(w, b.x, b.y, b.z, b.yaw, b.pitch)); // the world they slept in is not open any more: back to where they left this one
  }
  @EventHandler(priority = EventPriority.LOW) public void join(PlayerJoinEvent e) { settle(e.getPlayer(), true); }
  @EventHandler public void changed(PlayerChangedWorldEvent e) { Bukkit.getScheduler().runTask(hands, () -> settle(e.getPlayer(), false)); }
  @EventHandler(priority = EventPriority.HIGH) public void wake(PlayerRespawnEvent e) { Player p = e.getPlayer(); if (second != null && !stage.away(p) && at(p).equals(CREATIVE) && !e.getRespawnLocation().getWorld().equals(second)) e.setRespawnLocation(stand(p, start(second))); }
  @EventHandler(priority = EventPriority.MONITOR, ignoreCancelled = true) public void hurt(EntityDamageEvent e) { if (second != null && e.getEntity() instanceof Player p && e.getFinalDamage() > 0 && room(p).equals(MAIN)) hurt.put(p.getUniqueId(), System.currentTimeMillis()); }

  /** No gate leads out of the creative world: behind it lies the main world's nether, and things would come through as well as people. */
  @EventHandler(ignoreCancelled = true) public void gate(org.bukkit.event.world.PortalCreateEvent e) { if (e.getWorld().equals(second)) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void portal(PlayerPortalEvent e) { if (e.getFrom().getWorld().equals(second)) e.setCancelled(true); }
  @EventHandler(ignoreCancelled = true) public void portal(EntityPortalEvent e) { if (e.getFrom().getWorld().equals(second)) e.setCancelled(true); }

  // ---- words stay in the world where they are said, but for those they call by name, or @all ----
  private static final java.util.regex.Pattern CALL = java.util.regex.Pattern.compile("[@＠]([A-Za-z][A-Za-z0-9_]{1,15}|大家)");
  private static final Set<String> ALL = Set.of("all", "everyone", "大家");
  @EventHandler(ignoreCancelled = true) public void chat(AsyncChatEvent e) {
    if (second == null) return; Player p = e.getPlayer(); String r = room(p); Set<String> to = new HashSet<>(); long now = System.currentTimeMillis();
    var m = CALL.matcher(PlainTextComponentSerializer.plainText().serialize(e.message())); while (m.find()) to.add(m.group(1).toLowerCase(Locale.ROOT));
    Said last = said.get(p.getUniqueId()); if (agent.test(p) && last != null && now - last.at < 1000) to.addAll(last.to); said.put(p.getUniqueId(), new Said(now, to)); // what an agent says may take several lines
    if (!Collections.disjoint(to, ALL)) return;
    e.viewers().removeIf((Audience a) -> a instanceof Player o && !room(o).equals(r) && !to.contains(o.getName().toLowerCase(Locale.ROOT)));
  }
  @EventHandler(priority = EventPriority.HIGHEST) public void death(PlayerDeathEvent e) {
    Component t = e.deathMessage(); if (second == null || t == null) return; e.deathMessage(null); e.deathScreenMessageOverride(t); Bukkit.getConsoleSender().sendMessage(t); for (Player o : in(room(e.getPlayer()))) o.sendMessage(t);
  }
  @EventHandler(priority = EventPriority.HIGHEST) public void deed(PlayerAdvancementDoneEvent e) { Component t = e.message(); if (second == null || t == null) return; e.message(null); for (Player o : in(room(e.getPlayer()))) o.sendMessage(t); }

  // ---- for people: /go ----
  @Override public boolean onCommand(CommandSender c, Command k, String label, String[] a) {
    if (!(c instanceof Player p) || agent.test(p)) return true; CompletableFuture<JsonObject> f = new CompletableFuture<>();
    try { go(p, a.length > 0 ? a[0].toLowerCase(Locale.ROOT) : at(p).equals(CREATIVE) ? MAIN : CREATIVE, f); } catch (Throwable x) { f.completeExceptionally(x); }
    f.whenComplete((o, x) -> { if (x != null) { c.sendMessage(x instanceof Not n ? n.zh : "不行：" + x.getMessage()); if (!(x instanceof No)) hands.getLogger().log(java.util.logging.Level.WARNING, "go", x); } else c.sendMessage(o.get("where").getAsString().equals(CREATIVE) ? "這裡是創造世界。你在生存世界的東西和位置都留著，輸入 /go 回去" : "回到生存世界了，東西和位置跟你離開時一樣"); });
    return true;
  }
  @Override public List<String> onTabComplete(CommandSender c, Command k, String label, String[] a) { return a.length == 1 ? List.of(MAIN, CREATIVE).stream().filter(x -> x.startsWith(a[0].toLowerCase(Locale.ROOT))).toList() : List.of(); }
}
