package hands;

import com.google.gson.*;
import java.util.*;
import java.util.concurrent.CompletableFuture;
import org.bukkit.Bukkit;
import org.bukkit.command.*;
import org.bukkit.entity.Player;

/** /stock and /company, for people. The exchange is in the service, which waits here for what they type; the answer comes back as a whisper. */
final class Market implements TabExecutor {
  private static final List<String> WORDS = List.of("buy", "sell", "price", "find", "cancel", "deposit", "withdraw", "give", "repay", "ranks", "help"), FIRM = List.of("list", "see", "open", "about", "price", "hiring", "hire", "fire", "pay", "deposit", "withdraw", "close", "apply", "join", "decline", "quit", "order", "ask", "start", "done", "accept", "refuse", "drop", "help"), NAMED = List.of("give", "hire", "fire", "pay");
  private final Hands hands; private final java.util.function.Predicate<Player> agent;
  private final Map<UUID, Integer> last = new HashMap<>(); private JsonArray typed = new JsonArray(); private CompletableFuture<JsonObject> waiting; private int heard = -10000;
  Market(Hands hands, java.util.function.Predicate<Player> agent) { this.hands = hands; this.agent = agent; }

  /** the service asks what was typed: at once if there is something, else as soon as there is, or nothing after 20 seconds */
  void asked(CompletableFuture<JsonObject> f) {
    if (waiting != null) waiting.complete(new JsonObject()); waiting = f; heard = Bukkit.getCurrentTick(); tell();
    Bukkit.getScheduler().runTaskLater(hands, () -> { if (waiting == f) { waiting = null; heard = Bukkit.getCurrentTick(); f.complete(new JsonObject()); } }, 400);
  }
  private void tell() { if (waiting == null || typed.isEmpty()) return; JsonObject o = new JsonObject(); o.add("typed", typed); typed = new JsonArray(); CompletableFuture<JsonObject> f = waiting; waiting = null; heard = Bukkit.getCurrentTick(); f.complete(o); }

  @Override public boolean onCommand(CommandSender c, Command k, String label, String[] a) {
    if (!(c instanceof Player p) || agent.test(p)) return true; int now = Bukkit.getCurrentTick();
    if (waiting == null && now - heard > 200) { p.sendMessage("這個世界現在沒有開股市和公司。"); return true; }
    if (now - last.getOrDefault(p.getUniqueId(), -100) < 10 || typed.size() >= 100) { p.sendMessage("太快了，等一下再試。"); return true; }
    last.put(p.getUniqueId(), now); String s = String.join(" ", a); JsonObject o = new JsonObject(); o.addProperty("name", p.getName()); o.addProperty("words", s.length() > 250 ? s.substring(0, 250) : s); if (k.getName().equals("company")) o.addProperty("company", true); typed.add(o); tell(); return true;
  }
  @Override public List<String> onTabComplete(CommandSender c, Command k, String label, String[] a) {
    if (!(c instanceof Player p)) return List.of(); List<String> all = a.length == 1 ? k.getName().equals("company") ? FIRM : WORDS : a.length == 2 && NAMED.contains(a[0].toLowerCase(Locale.ROOT)) ? Bukkit.getOnlinePlayers().stream().filter(o -> o != p && !Hands.CAMERA.equals(o.getName())).map(Player::getName).toList() : List.of();
    return all.stream().filter(x -> x.toLowerCase(Locale.ROOT).startsWith(a[a.length - 1].toLowerCase(Locale.ROOT))).toList();
  }
}
