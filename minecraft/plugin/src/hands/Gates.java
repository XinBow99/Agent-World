package hands;

import java.util.*;
import java.util.function.Predicate;
import java.util.regex.*;
import net.kyori.adventure.text.Component;
import org.bukkit.*;
import org.bukkit.block.*;
import org.bukkit.block.sign.Side;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.block.Action;
import org.bukkit.event.player.*;
import org.bukkit.inventory.EquipmentSlot;

/** A sign with a line like "tp 120 70 -40", or "tp 120 70 -40 90" to look west on arrival, is a gate, where building is free: who clicks it, or steps on a pressure plate near it, is there. Anybody can make one, with a sign and nothing else. */
final class Gates implements Listener {
  private static final Pattern WAY = Pattern.compile("(?i)\\s*/?tp\\s+(-?\\d{1,8})[\\s,]+(-?\\d{1,3})[\\s,]+(-?\\d{1,8})(?:[\\s,]+(-?\\d{1,3}))?\\s*");
  private static final int NEAR = 2, REST = 1500; // blocks from plate to sign; ms before a plate takes the same person again
  private final Hands hands; private final Predicate<Player> free; private final Map<UUID, Long> last = new HashMap<>();
  Gates(Hands hands, Predicate<Player> free) { this.hands = hands; this.free = free; }

  /** where a sign leads and which way one looks there (999: as before), or null */
  static int[] way(String line) { Matcher m = WAY.matcher(line); return m.matches() ? new int[] {Integer.parseInt(m.group(1)), Integer.parseInt(m.group(2)), Integer.parseInt(m.group(3)), m.group(4) == null ? 999 : Integer.parseInt(m.group(4))} : null; }
  private static int[] way(Block b) {
    if (!(b.getState(false) instanceof Sign s)) return null;
    for (Side d : Side.values()) for (Component c : s.getSide(d).lines()) { int[] w = way(Hands.plain(c)); if (w != null) return w; }
    return null;
  }
  @EventHandler public void touch(PlayerInteractEvent e) {
    Block b = e.getClickedBlock(); Player p = e.getPlayer(); if (b == null || !free.test(p)) return;
    if (e.getAction() == Action.RIGHT_CLICK_BLOCK && e.getHand() == EquipmentSlot.HAND && !p.isSneaking()) { int[] w = way(b); if (w != null) { e.setCancelled(true); send(p, w); } } // sneaking, they can still change its words
    else if (e.getAction() == Action.PHYSICAL && Tag.PRESSURE_PLATES.isTagged(b.getType())) {
      if (System.currentTimeMillis() - last.getOrDefault(p.getUniqueId(), 0L) < REST) return; int[] best = null; double d = 99;
      for (int x = -NEAR; x <= NEAR; x++) for (int y = -NEAR; y <= NEAR + 1; y++) for (int z = -NEAR; z <= NEAR; z++) { double far = x * x + y * y + z * z; if (far < d) { int[] w = way(b.getRelative(x, y, z)); if (w != null) { best = w; d = far; } } }
      if (best != null) send(p, best);
    }
  }
  @EventHandler public void quit(PlayerQuitEvent e) { last.remove(e.getPlayer().getUniqueId()); }
  private void send(Player p, int[] w) {
    World at = p.getWorld(); Location to = new Location(at, w[0] + .5, w[1], w[2] + .5, w[3] == 999 ? p.getYaw() : w[3], w[3] == 999 ? p.getPitch() : 0);
    if (w[1] < at.getMinHeight() || w[1] > at.getMaxHeight() || !at.getWorldBorder().isInside(to)) { p.sendActionBar(Component.text("這個門通往世界外面")); return; }
    last.put(p.getUniqueId(), System.currentTimeMillis());
    at.getChunkAtAsync(to).thenAccept(c -> { if (!p.isOnline() || p.isDead() || p.getWorld() != at) return; p.leaveVehicle(); Location there = Hands.fits(p, to) ? to : Hands.room(p, to, null);
      if (there == null) { p.sendActionBar(Component.text("那裡被擋住了，沒有地方站")); return; } p.teleport(there); last.put(p.getUniqueId(), System.currentTimeMillis()); at.playSound(there, Sound.ENTITY_ENDERMAN_TELEPORT, .6f, 1.2f); })
      .exceptionally(x -> { hands.getLogger().log(java.util.logging.Level.WARNING, "gate", x); return null; });
  }
}
