package hands;

import com.google.gson.*;
import it.unimi.dsi.fastutil.longs.*;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import java.util.function.*;
import java.util.regex.Pattern;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.tags.BlockTags;
import net.minecraft.world.level.block.*;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.properties.*;
import net.minecraft.world.level.levelgen.Heightmap;
import net.minecraft.world.phys.AABB;
import org.bukkit.Bukkit;
import org.bukkit.craftbukkit.block.data.CraftBlockData;
import org.bukkit.craftbukkit.util.CraftMagicNumbers;
import org.bukkit.entity.Player;
import org.bukkit.scheduler.BukkitRunnable;
import hands.Hands.No;

/** Creative building by the thousand: blocks are set as they are asked for, whatever is next to them, and can be taken back. */
final class Build {
  static final Set<String> OPS = Set.of("build", "fill", "copy", "undo", "survey", "blocks", "hop");
  static final int FAR = 128, MOST = 262144, KEPT = 400000;
  private static final int RAW = Block.UPDATE_CLIENTS | Block.UPDATE_KNOWN_SHAPE | Block.UPDATE_SUPPRESS_DROPS | Block.UPDATE_SKIP_BLOCK_ENTITY_SIDEEFFECTS | Block.UPDATE_SKIP_ON_PLACE;
  private static final long BUDGET = 25_000_000; // of a tick's 50 ms, for all builders together
  private final Hands hands; private final Board board; private final Predicate<Player> agent;
  private int active = 0;
  Build(Hands hands, Board board, Predicate<Player> agent) { this.hands = hands; this.board = board; this.agent = agent; }

  /** A block as it was asked for: its state, and which of its properties were named. Null: all of them. */
  record Want(BlockState state, Set<Property<?>> named) { boolean says(Property<?> p) { return named == null || named.contains(p); } }
  /** What one program, or one act, has changed. */
  static final class Job {
    final Object tag; final ServerLevel w; final LongArrayList at = new LongArrayList(); final List<BlockState> was = new ArrayList<>(), now = new ArrayList<>(); final Long2ObjectMap<CompoundTag> held = new Long2ObjectOpenHashMap<>(); final Map<Long, BlockState> soil = new HashMap<>(); // grass that dies under what is put on it
    Job(Object tag, ServerLevel w) { this.tag = tag; this.w = w; }
    void add(long p, BlockState a, BlockState b) { at.add(p); was.add(a); now.add(b); }
  }
  private final Map<UUID, ArrayDeque<Job>> past = new HashMap<>();
  private Job job(Player p, String tag, ServerLevel w) {
    var d = past.computeIfAbsent(p.getUniqueId(), k -> new ArrayDeque<>()); Job j = d.peekLast();
    if (j == null || !Objects.equals(j.tag, tag) || j.w != w) { d.add(j = new Job(tag, w)); if (d.size() > 30) d.removeFirst(); }
    return j;
  }
  /** what was done in a world they cannot go back to */
  void forget(Player p, String world) { var d = past.get(p.getUniqueId()); if (d != null) d.removeIf(j -> j.w.getWorld().getName().equals(world)); }
  private void trim(Player p) { var d = past.get(p.getUniqueId()); int n = 0; for (Job j : d) n += j.at.size(); while (n > KEPT && d.size() > 1) n -= d.removeFirst().at.size(); }
  /** single blocks count too, with what changed beside them, such as the other half of a door */
  Runnable watch(Player p, org.bukkit.block.Block b, String tag) {
    ServerLevel w = Hands.nms(p).level(); BlockPos c = new BlockPos(b.getX(), b.getY(), b.getZ()); List<BlockPos> l = new ArrayList<>(List.of(c)); for (Direction d : Direction.values()) l.add(c.relative(d));
    List<BlockState> was = l.stream().map(w::getBlockState).toList();
    return () -> { Job j = job(p, tag, w); for (int i = 0; i < l.size(); i++) { BlockState n = w.getBlockState(l.get(i)); if (n != was.get(i) && n.getFluidState().isSource() == was.get(i).getFluidState().isSource()) j.add(l.get(i).asLong(), was.get(i), n); else if (i == 0 && n != was.get(0)) j.add(l.get(0).asLong(), was.get(0), n); } trim(p); };
  }

  void start(String op, Player p, JsonObject q, CompletableFuture<JsonObject> f) {
    ServerLevel w = Hands.nms(p).level(); String tag = Hands.str(q, "tag");
    if (op.equals("survey")) { f.complete(survey(p, w, q)); return; }
    if (!Hands.maker(p)) throw new No(op + " works only in creative mode");
    switch (op) {
      case "blocks" -> f.complete(blocks(p, w, q));
      case "hop" -> f.complete(hop(p, w, q));
      case "undo" -> undo(p, f);
      case "fill" -> {
        int[] a = point(q, "from", 3), b = point(q, "to", 3); int[][] r = box(a, b); Want v = want(need(q, "block")); Predicate<BlockState> only = only(Hands.str(q, "only"));
        LongArrayList at = new LongArrayList(size(r));
        for (int y = r[0][1]; y <= r[1][1]; y++) for (int z = r[0][2]; z <= r[1][2]; z++) for (int x = r[0][0]; x <= r[1][0]; x++) at.add(BlockPos.asLong(x, y, z));
        new Work(p, w, at, i -> v, only, null, tag, op, f).begin();
      }
      case "build" -> {
        if (!q.has("blocks") || !q.get("blocks").isJsonArray()) throw new No("build([[x, y, z, 'stone'], ...]) needs a list");
        JsonArray l = q.getAsJsonArray("blocks"); if (l.isEmpty()) throw new No("the list is empty"); if (l.size() > MOST) throw new No(MOST + " blocks at a time at most");
        LongArrayList at = new LongArrayList(l.size()); List<Want> v = new ArrayList<>(l.size()); Map<String, Want> known = new HashMap<>();
        for (JsonElement e : l) { // one bad entry and nothing is built
          try { JsonArray c = e.getAsJsonArray(); at.add(BlockPos.asLong((int) Math.floor(c.get(0).getAsDouble()), (int) Math.floor(c.get(1).getAsDouble()), (int) Math.floor(c.get(2).getAsDouble()))); String s = c.get(3).getAsString(); Want g = known.get(s); if (g == null) known.put(s, g = want(s)); v.add(g); }
          catch (IllegalStateException | IndexOutOfBoundsException | UnsupportedOperationException | NumberFormatException x) { throw new No("not [x, y, z, 'block']: " + e); }
        }
        halves(at, v); new Work(p, w, at, v::get, null, null, tag, op, f).begin();
      }
      case "copy" -> {
        int[][] r = box(point(q, "from", 3), point(q, "to", 3)); int[] t = point(q, "at", 3); int n = size(r), turn = q.has("turn") && !q.get("turn").isJsonNull() ? Math.floorMod(q.get("turn").getAsInt(), 360) : 0; if (turn % 90 != 0) throw new No("turn is 90, 180 or 270 degrees to the right");
        String m = Hands.str(q, "mirror"); if (m != null && !m.equals("x") && !m.equals("z")) throw new No("mirror is 'x' (east and west change places) or 'z'");
        boolean air = !q.has("air") || q.get("air").isJsonNull() || q.get("air").getAsBoolean();
        Mirror mi = m == null ? Mirror.NONE : m.equals("x") ? Mirror.FRONT_BACK : Mirror.LEFT_RIGHT; Rotation ro = Rotation.values()[turn / 90]; // none, 90, 180, 270 clockwise
        int sx = r[1][0] - r[0][0], sz = r[1][2] - r[0][2]; LongArrayList at = new LongArrayList(n); List<Want> v = new ArrayList<>(n); Long2ObjectMap<CompoundTag> held = new Long2ObjectOpenHashMap<>(); BlockPos.MutableBlockPos c = new BlockPos.MutableBlockPos(); Map<BlockState, Want> known = new IdentityHashMap<>();
        for (int y = r[0][1]; y <= r[1][1]; y++) for (int z = r[0][2]; z <= r[1][2]; z++) for (int x = r[0][0]; x <= r[1][0]; x++) {
          c.set(x, y, z); if (!near(p, x, z) || !w.isLoaded(c)) throw new No("part of it is too far to see: tp or fly nearer");
          BlockState s = w.getBlockState(c); if (!air && s.isAir()) continue; if (barred(s.getBlock())) continue;
          int dx = x - r[0][0], dz = z - r[0][2]; if (mi == Mirror.FRONT_BACK) dx = sx - dx; if (mi == Mirror.LEFT_RIGHT) dz = sz - dz;
          int nx = turn == 90 ? sz - dz : turn == 180 ? sx - dx : turn == 270 ? dz : dx, nz = turn == 90 ? dx : turn == 180 ? sz - dz : turn == 270 ? sx - dx : dz;
          long to = BlockPos.asLong(t[0] + nx, t[1] + y - r[0][1], t[2] + nz); at.add(to); v.add(known.computeIfAbsent(s, k -> new Want(k.mirror(mi).rotate(ro), null)));
          BlockEntity be = s.hasBlockEntity() ? w.getBlockEntity(c) : null; if (be != null) held.put(to, be.saveWithFullMetadata(w.registryAccess()));
        }
        if (at.isEmpty()) throw new No("nothing there to copy"); new Work(p, w, at, v::get, null, held, tag, op, f).begin();
      }
      default -> throw new No("no such act: " + op);
    }
  }

  // ---- what was asked ----
  private static String need(JsonObject q, String k) { String s = Hands.str(q, k); if (s == null) throw new No(k + " is missing"); return s; }
  static int[] point(JsonObject q, String k, int n) {
    try { JsonArray a = q.getAsJsonArray(k); if (a.size() != n) throw new IllegalStateException(); int[] r = new int[n]; for (int i = 0; i < n; i++) r[i] = (int) Math.floor(a.get(i).getAsDouble()); return r; }
    catch (RuntimeException e) { throw new No(k + (n == 3 ? " must be [x, y, z]" : " must be [x, z]")); }
  }
  private static int[][] box(int[] a, int[] b) { int[][] r = new int[2][3]; for (int i = 0; i < 3; i++) { r[0][i] = Math.min(a[i], b[i]); r[1][i] = Math.max(a[i], b[i]); } size(r); return r; }
  private static int size(int[][] r) { long n = 1; for (int i = 0; i < 3; i++) { n *= (long) r[1][i] - r[0][i] + 1; if (n > MOST) throw new No("too big: " + MOST + " blocks at a time at most"); } return (int) n; }
  private static boolean near(Player p, int x, int z) { return Math.hypot(x + .5 - p.getX(), z + .5 - p.getZ()) <= FAR; }
  private static boolean barred(Block b) { return b instanceof GameMasterBlock || b == Blocks.END_PORTAL || b == Blocks.END_GATEWAY || b == Blocks.NETHER_PORTAL || b == Blocks.MOVING_PISTON; }
  private static Predicate<BlockState> only(String s) {
    if (s == null) return null;
    Pattern p = Pattern.compile(Arrays.stream(s.split("\\|")).map(t -> Arrays.stream(t.trim().split("\\*", -1)).map(Pattern::quote).reduce((a, b) -> a + ".*" + b).orElse("")).reduce((a, b) -> a + "|" + b).orElse("")); Map<Block, Boolean> known = new IdentityHashMap<>();
    return b -> known.computeIfAbsent(b.getBlock(), k -> p.matcher(name(b).replaceAll("^(cave|void)_air$", "air")).matches());
  }
  static String full(BlockState s) { return CraftBlockData.fromData(s).getAsString().substring(10); }
  static String name(BlockState s) { return full(s).replaceAll("\\[.*", ""); }
  /** 'oak_stairs[facing=east]': the block, or what an item becomes when it is placed */
  static Want want(String spec) {
    String id = spec.replaceAll("\\[.*", "").trim(); org.bukkit.Material m = org.bukkit.Material.matchMaterial(id); if (m == null) throw new No("no such block: " + id);
    Block b = m == org.bukkit.Material.WATER_BUCKET ? Blocks.WATER : m == org.bukkit.Material.LAVA_BUCKET ? Blocks.LAVA : m.isBlock() ? CraftMagicNumbers.getBlock(m) : m.isItem() && CraftMagicNumbers.getItem(m) instanceof net.minecraft.world.item.BlockItem i ? i.getBlock() : null;
    if (b == null) throw new No(id + " is not a block"); if (barred(b)) throw new No(id + " may not be placed");
    BlockState s = b.defaultBlockState(); Set<Property<?>> named = new HashSet<>(); int k = spec.indexOf('[');
    if (k >= 0) for (String kv : spec.substring(k + 1).replace("]", "").split(",")) {
      if (kv.isBlank()) continue; String[] h = kv.trim().split("="); if (h.length != 2) throw new No("write states like oak_stairs[facing=north]");
      Property<?> p = b.getStateDefinition().getProperty(h[0].trim()); if (p == null) throw new No(id + " has no " + h[0].trim() + "; it has " + b.getStateDefinition().getProperties().stream().map(Property::getName).toList());
      s = set(s, p, h[1].trim()); named.add(p);
    }
    if (s.hasProperty(BlockStateProperties.PERSISTENT) && !named.contains(BlockStateProperties.PERSISTENT)) s = s.setValue(BlockStateProperties.PERSISTENT, true); // leaves that stay
    return new Want(s, named);
  }
  private static <T extends Comparable<T>> BlockState set(BlockState s, Property<T> p, String v) { return s.setValue(p, p.getValue(v).orElseThrow(() -> new No(p.getName() + " cannot be " + v + "; it is one of " + p.getPossibleValues().stream().map(p::getName).toList()))); }
  private static <T extends Comparable<T>> BlockState same(BlockState to, BlockState from, Property<T> p) { return to.hasProperty(p) && from.hasProperty(p) ? to.setValue(p, from.getValue(p)) : to; }
  /** doors, tall flowers and beds come with their other half, unless a half was named */
  private static void halves(LongArrayList at, List<Want> v) {
    for (int i = 0, n = at.size(); i < n; i++) {
      Want g = v.get(i); BlockState s = g.state; long c = at.getLong(i);
      if (s.hasProperty(BlockStateProperties.DOUBLE_BLOCK_HALF) && !g.says(BlockStateProperties.DOUBLE_BLOCK_HALF)) { at.add(BlockPos.offset(c, Direction.UP)); v.add(new Want(s.setValue(BlockStateProperties.DOUBLE_BLOCK_HALF, DoubleBlockHalf.UPPER), g.named)); }
      if (s.hasProperty(BlockStateProperties.BED_PART) && !g.says(BlockStateProperties.BED_PART)) { at.add(BlockPos.offset(c, s.getValue(BlockStateProperties.HORIZONTAL_FACING))); v.add(new Want(s.setValue(BlockStateProperties.BED_PART, BedPart.HEAD), g.named)); }
    }
  }
  /** one block of the creative mode's place(), where a hand would have had nothing to put it on */
  JsonObject one(Player p, org.bukkit.block.Block b, String spec, String tag) {
    CompletableFuture<JsonObject> f = new CompletableFuture<>(); LongArrayList at = LongArrayList.of(BlockPos.asLong(b.getX(), b.getY(), b.getZ())); List<Want> v = new ArrayList<>(List.of(want(spec))); halves(at, v);
    Work k = new Work(p, Hands.nms(p).level(), at, v::get, null, null, tag, null, f); while (!k.step(Long.MAX_VALUE)) { }
    if (!k.failed.isEmpty()) throw new No(k.failed.keySet().iterator().next()); JsonObject o = new JsonObject(); o.addProperty("placed", full(k.w.getBlockState(BlockPos.of(at.getLong(0))))); return o;
  }

  // ---- the work, spread over as many ticks as it takes ----
  private final class Work {
    final Player p; final ServerLevel w; final LongArrayList at; final IntFunction<Want> v; final Predicate<BlockState> only; final Long2ObjectMap<CompoundTag> held; final String op; final CompletableFuture<JsonObject> f; final Job job;
    final LongOpenHashSet mine = new LongOpenHashSet(); final IntArrayList2 done = new IntArrayList2(); final List<BlockState> was = new ArrayList<>(); final LongArrayList sideAt = new LongArrayList(); final List<BlockState> sideWas = new ArrayList<>();
    final Map<String, Integer> failed = new LinkedHashMap<>(); final JsonArray ex = new JsonArray(); final BlockPos.MutableBlockPos c = new BlockPos.MutableBlockPos(); final List<AABB> people = new ArrayList<>();
    int phase = 0, i = 0, same = 0, lost = 0; final boolean undoing; List<BlockState> expect;
    Work(Player p, ServerLevel w, LongArrayList at, IntFunction<Want> v, Predicate<BlockState> only, Long2ObjectMap<CompoundTag> held, String tag, String op, CompletableFuture<JsonObject> f) {
      this.p = p; this.w = w; this.at = at; this.v = v; this.only = only; this.held = held; this.op = op; this.f = f; undoing = "undo".equals(op); job = undoing ? null : job(p, tag, w);
      for (Player o : p.getWorld().getPlayers()) if (!agent.test(o) && o.getGameMode() != org.bukkit.GameMode.SPECTATOR) people.add(Hands.nms(o).getBoundingBox().deflate(.01));
    }
    void begin() {
      active++;
      new BukkitRunnable() { public void run() {
        try { if (!step(System.nanoTime() + BUDGET / active)) return; cancel(); active--; free(); f.complete(answer()); }
        catch (Throwable t) { cancel(); active--; f.completeExceptionally(t); }
      } }.runTaskTimer(hands, 0, 1);
    }
    void no(long l, String why) { failed.merge(why, 1, Integer::sum); if (ex.size() < 8) { JsonArray a = new JsonArray(); a.add(BlockPos.getX(l)); a.add(BlockPos.getY(l)); a.add(BlockPos.getZ(l)); a.add(why); ex.add(a); } }
    /** true when all is done */
    boolean step(long until) {
      for (int n = 0; phase < 4; n++) {
        if ((n & 31) == 31 && System.nanoTime() > until) return false;
        int size = phase == 0 ? at.size() : done.size();
        if (i >= size) { phase++; i = 0; continue; }
        switch (phase) { case 0 -> put(i); case 1 -> { if (!undoing) shape(i); } case 2 -> beside(i); case 3 -> note(i); }
        i++;
      }
      if (job != null) { for (int k = 0; k < sideAt.size(); k++) { long l = sideAt.getLong(k); BlockState n = w.getBlockState(c.set(l)); if (n != sideWas.get(k)) job.add(l, sideWas.get(k), n); } trim(p); }
      return true;
    }
    void put(int i) {
      long l = at.getLong(i); c.set(l); Want g = v.apply(i);
      if (c.getY() < w.getMinY() || c.getY() > w.getMaxY()) { no(l, "outside the world"); return; }
      if (!near(p, c.getX(), c.getZ()) || !w.isLoaded(c)) { no(l, "more than " + FAR + " blocks away: tp or fly nearer"); return; }
      BlockState a = w.getBlockState(c), s = g.state; if (only != null && !only.test(a)) return;
      if (undoing && a.getBlock() != expect.get(i).getBlock() && !(a.getBlock() == Blocks.DIRT && expect.get(i).getBlock() instanceof SpreadingSnowyDirtBlock)) { lost++; return; }
      if (s.hasProperty(BlockStateProperties.WATERLOGGED) && !g.says(BlockStateProperties.WATERLOGGED) && a.getFluidState().isSource() && a.getFluidState().is(net.minecraft.tags.FluidTags.WATER)) s = s.setValue(BlockStateProperties.WATERLOGGED, true);
      CompoundTag tag = held == null ? null : held.get(l);
      if (a == s && tag == null || g.named != null && a.getBlock() == s.getBlock() && alike(a, g)) { same++; return; }
      String whose = board.bars(p.getName(), w, c.getX(), c.getZ()); if (whose != null) { no(l, whose); return; }
      BlockEntity had = a.hasBlockEntity() ? w.getBlockEntity(c) : null; if (had instanceof net.minecraft.world.Container k && !k.isEmpty()) { no(l, "a " + name(a) + " with things in it is there: empty it first"); return; }
      if (!s.getCollisionShape(w, c).isEmpty()) { AABB b = new AABB(c); for (AABB o : people) if (o.intersects(b)) { no(l, "a person stands there"); return; } }
      if (had != null && job != null) job.held.putIfAbsent(l, had.saveWithFullMetadata(w.registryAccess()));
      w.setBlock(c, s, RAW); if (w.getBlockState(c) != s) { no(l, "it could not be set"); return; }
      if (tag != null) { BlockEntity be = BlockEntity.loadStatic(c.immutable(), s, tag, w.registryAccess()); if (be != null) { w.setBlockEntity(be); w.sendBlockUpdated(c, s, s, 3); } }
      if (job != null && !s.isAir()) { long u = BlockPos.offset(l, Direction.DOWN); BlockState b = w.getBlockState(BlockPos.of(u)); if (b.getBlock() instanceof SpreadingSnowyDirtBlock) job.soil.putIfAbsent(u, b); }
      mine.add(l); done.add(i); was.add(a);
    }
    boolean alike(BlockState a, Want g) { for (Property<?> q : g.named) if (!a.getValue(q).equals(g.state.getValue(q))) return false; return !a.hasProperty(BlockStateProperties.PERSISTENT) || g.says(BlockStateProperties.PERSISTENT) || a.getValue(BlockStateProperties.PERSISTENT); }
    /** fences join, stairs turn their corners, sand and water start to move; what cannot hold on is taken away again */
    void shape(int k) {
      int i = done.get(k); long l = at.getLong(i); Want g = v.apply(i); c.set(l); BlockState a = w.getBlockState(c); if (a.getBlock() != g.state.getBlock() || a.isAir()) return;
      BlockState r = Block.updateFromNeighbourShapes(a, w, c.immutable());
      if (r.getBlock() != a.getBlock() && r.isAir() || !a.canSurvive(w, c)) { w.setBlock(c, was.get(k).canBeReplaced() ? was.get(k) : a.getFluidState().createLegacyBlock(), RAW); no(l, name(a) + " has nothing to hold on to"); return; }
      if (r.getBlock() == a.getBlock()) { if (g.named == null) r = a; else for (Property<?> q : g.named) r = same(r, a, q); }
      if (r != a) w.setBlock(c, r, RAW);
    }
    /** what stood next to it already */
    void beside(int k) {
      long l = at.getLong(done.get(k)); c.set(l); BlockState a = w.getBlockState(c); BlockPos here = c.immutable();
      for (Direction d : Direction.values()) {
        long m = BlockPos.offset(l, d); if (mine.contains(m)) continue; BlockPos o = here.relative(d); if (!w.isLoaded(o)) continue; BlockState b = w.getBlockState(o); if (b.isAir()) continue;
        if (b.isSolidRender() && !(b.getBlock() instanceof FallingBlock)) continue;
        BlockState r = b.updateShape(w, w, o, d.getOpposite(), here, a, w.random); if (r != b) { sideAt.add(m); sideWas.add(b); w.setBlock(o, r, Block.UPDATE_ALL | Block.UPDATE_SUPPRESS_DROPS); }
      }
      if (a.isSignalSource() || was.get(k).isSignalSource()) w.updateNeighborsAt(here, a.getBlock(), null); else if (!a.isAir() && !a.isSolidRender()) w.neighborChanged(here, a.getBlock(), null);
      else if (a.getBlock() == Blocks.REDSTONE_LAMP || a.getBlock() instanceof net.minecraft.world.level.block.piston.PistonBaseBlock) w.neighborChanged(here, a.getBlock(), null);
    }
    void note(int k) { if (job == null) return; long l = at.getLong(done.get(k)); BlockState n = w.getBlockState(c.set(l)); if (n != was.get(k)) job.add(l, was.get(k), n); }
    /** nobody of ours stays inside a wall */
    void free() {
      for (Player o : p.getWorld().getPlayers()) { if (!agent.test(o) || !Hands.maker(o)) continue; var e = Hands.nms(o); AABB b = e.getBoundingBox().deflate(.02); if (w.noCollision(e, b)) continue;
        for (int up = 1; up < 100; up++) if (w.noCollision(e, b.move(0, Math.floor(e.getY()) + up - e.getY(), 0))) { var t = o.getLocation(); t.setY(Math.floor(e.getY()) + up); o.teleport(t); break; } }
    }
    JsonObject answer() {
      int bad = failed.values().stream().mapToInt(x -> x).sum(), gone = 0; for (String s : failed.keySet()) if (s.endsWith("hold on to")) gone += failed.get(s);
      JsonObject o = new JsonObject(); o.addProperty("changed", done.size() - gone); if (same > 0) o.addProperty("same", same); if (lost > 0) o.addProperty("left_alone", lost + " were changed by someone since");
      if (bad > 0) { JsonObject m = new JsonObject(); failed.forEach(m::addProperty); o.add("failed", m); o.add("where", ex); }
      if (done.size() > 0) { c.set(at.getLong(done.get(0))); hands.getLogger().info(p.getName() + ": " + op + ", " + (done.size() - gone) + " blocks from " + c.toShortString() + " in " + p.getWorld().getName()); }
      return o;
    }
  }
  /** a list of plain ints */
  private static final class IntArrayList2 { int[] a = new int[64]; int n = 0; void add(int x) { if (n == a.length) a = Arrays.copyOf(a, n * 2); a[n++] = x; } int get(int i) { return a[i]; } int size() { return n; } }

  private void undo(Player p, CompletableFuture<JsonObject> f) {
    var d = past.get(p.getUniqueId()); Job j = null; while (d != null && !d.isEmpty() && (j == null || j.at.isEmpty())) j = d.peekLast().w == Hands.nms(p).level() ? d.removeLast() : null_();
    if (j == null || j.at.isEmpty()) throw new No("there is nothing of yours to take back (kept: the last 30 programs or acts, " + KEPT + " blocks, until the server restarts)");
    int n = j.at.size(); LongArrayList at = new LongArrayList(n); List<Want> v = new ArrayList<>(n); List<BlockState> now = new ArrayList<>(n); LongOpenHashSet seen = new LongOpenHashSet(); Map<BlockState, Want> known = new IdentityHashMap<>(); Long2IntOpenHashMap at2 = new Long2IntOpenHashMap();
    // a place changed several times goes back to how it was before the first
    for (int i = 0; i < n; i++) { long l = j.at.getLong(i); if (seen.add(l)) { at2.put(l, at.size()); at.add(l); v.add(known.computeIfAbsent(j.was.get(i), k -> new Want(k, null))); now.add(j.now.get(i)); } else now.set(at2.get(l), j.now.get(i)); }
    CompletableFuture<JsonObject> g = new CompletableFuture<>(); Job was = j; g.whenComplete((o, x) -> { if (x != null) { f.completeExceptionally(x); return; } if (o.get("changed").getAsInt() == 0 && o.has("failed")) d.addLast(was); else was.soil.forEach((l, b) -> { BlockPos c = BlockPos.of(l); if (was.w.isLoaded(c) && was.w.getBlockState(c).getBlock() == Blocks.DIRT && !was.w.getBlockState(c.above()).isSolidRender() && board.bars(p.getName(), was.w, c.getX(), c.getZ()) == null) was.w.setBlock(c, b, RAW); }); f.complete(o); }); // nothing could be done from here: it stays for another try
    Work k = new Work(p, j.w, at, v::get, null, j.held, null, "undo", g); k.expect = now; k.begin();
  }
  private static Job null_() { throw new No("your last work was in another dimension: go there to take it back"); }

  // ---- looking ----
  /** the lie of the land: the ground under trees and plants, and the top of what stands on it */
  private JsonObject survey(Player p, ServerLevel w, JsonObject q) {
    int[] a = point(q, "from", 2), b = point(q, "to", 2); int step = q.has("step") && !q.get("step").isJsonNull() ? Math.max(1, q.get("step").getAsInt()) : 1; int x0 = Math.min(a[0], b[0]), x1 = Math.max(a[0], b[0]), z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
    if (((long) (x1 - x0) / step + 1) * ((z1 - z0) / step + 1) > 10000) throw new No("10000 points at a time at most: take a bigger step"); JsonArray out = new JsonArray(); int far = 0; BlockPos.MutableBlockPos c = new BlockPos.MutableBlockPos();
    for (int z = z0; z <= z1; z += step) for (int x = x0; x <= x1; x += step) {
      if (!near(p, x, z) || !w.isLoaded(c.set(x, 64, z))) { far++; continue; }
      int top = w.getHeight(Heightmap.Types.WORLD_SURFACE, x, z) - 1, y = top; BlockState s = w.getBlockState(c.set(x, y, z));
      while (y > w.getMinY() && s.getFluidState().isEmpty() && (s.isAir() || s.canBeReplaced() || s.is(BlockTags.LEAVES) || s.is(BlockTags.LOGS) || s.getCollisionShape(w, c).isEmpty())) s = w.getBlockState(c.set(x, --y, z));
      JsonArray r = new JsonArray(); r.add(x); r.add(z); r.add(y); r.add(s.getFluidState().isEmpty() ? name(s) : s.getBlock() instanceof LiquidBlock ? name(s) : "water"); if (top > y) r.add(top); out.add(r);
    }
    JsonObject o = new JsonObject(); o.add("points", out); if (far > 0) o.addProperty("too_far", far); return o;
  }
  private JsonObject blocks(Player p, ServerLevel w, JsonObject q) {
    int[][] r = box(point(q, "from", 3), point(q, "to", 3)); Predicate<BlockState> only = only(Hands.str(q, "only")); JsonArray out = new JsonArray(); BlockPos.MutableBlockPos c = new BlockPos.MutableBlockPos(); Map<BlockState, String> names = new IdentityHashMap<>();
    for (int y = r[0][1]; y <= r[1][1]; y++) for (int z = r[0][2]; z <= r[1][2]; z++) for (int x = r[0][0]; x <= r[1][0]; x++) {
      if (!near(p, x, z) || !w.isLoaded(c.set(x, y, z))) throw new No("part of it is more than " + FAR + " blocks away: tp or fly nearer"); BlockState s = w.getBlockState(c); if (only == null ? s.isAir() : !only.test(s)) continue;
      if (out.size() >= 30000) throw new No("more than 30000 blocks: take a smaller box, or name what you look for with only");
      JsonArray a = new JsonArray(); a.add(x); a.add(y); a.add(z); a.add(names.computeIfAbsent(s, Build::full)); out.add(a);
    }
    JsonObject o = new JsonObject(); o.add("blocks", out); return o;
  }
  /** a short way through the air, for when the game holds a flying body back */
  private JsonObject hop(Player p, ServerLevel w, JsonObject q) {
    double x = q.get("x").getAsDouble(), y = q.get("y").getAsDouble(), z = q.get("z").getAsDouble(); var e = Hands.nms(p);
    if (e.position().distanceTo(new net.minecraft.world.phys.Vec3(x, y, z)) > 16) throw new No("too far"); if (!w.noCollision(e, e.getBoundingBox().move(x - e.getX(), y - e.getY(), z - e.getZ()).deflate(.01))) throw new No("no room there");
    var t = p.getLocation(); t.setX(x); t.setY(y); t.setZ(z); if (!p.teleport(t)) throw new No("held"); return new JsonObject();
  }
}
