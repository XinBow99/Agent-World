package hands;

import com.google.gson.*;
import io.papermc.paper.connection.PlayerConfigurationConnection;
import io.papermc.paper.dialog.*;
import io.papermc.paper.event.connection.configuration.AsyncPlayerConnectionConfigureEvent;
import io.papermc.paper.event.player.PlayerCustomClickEvent;
import io.papermc.paper.registry.data.dialog.*;
import io.papermc.paper.registry.data.dialog.action.DialogAction;
import io.papermc.paper.registry.data.dialog.body.DialogBody;
import io.papermc.paper.registry.data.dialog.input.DialogInput;
import io.papermc.paper.registry.data.dialog.type.DialogType;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.*;
import java.util.*;
import java.util.concurrent.*;
import java.util.function.Predicate;
import javax.crypto.SecretKeyFactory;
import javax.crypto.spec.PBEKeySpec;
import net.kyori.adventure.key.Key;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.Bukkit;
import org.bukkit.command.*;
import org.bukkit.entity.Player;
import org.bukkit.event.*;
import org.bukkit.event.player.*;

/**
 * Who of the people may come in. The server does not ask Mojang who somebody is, so a name alone proves nothing.
 * A person is invited at the console and sets a password on the first visit. It is asked for before the world is
 * entered: whoever fails never stands in it, and gets no commands and no rights that belong to the name.
 */
final class People implements Listener, CommandExecutor {
  private static final Key ENTER = Key.key("agenthands", "enter");
  private static final int TRIES = 5, WAITING = 200;
  private static final long MINUTES = 3, DAYS = 7;
  private static final String LETTERS = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  private final Hands hands; private final Path file; private final Predicate<String> agent;
  private final SecureRandom luck = new SecureRandom();
  private final Map<PlayerConfigurationConnection, BlockingQueue<Optional<DialogResponseView>>> asked = new ConcurrentHashMap<>();
  private final Set<String> passed = ConcurrentHashMap.newKeySet();
  private JsonObject book = new JsonObject(); // name -> { name, code, until } or { name, key }

  People(Hands hands, Path file, Predicate<String> agent) throws Exception {
    this.hands = hands; this.file = file; this.agent = agent;
    if (Files.exists(file)) book = JsonParser.parseString(Files.readString(file)).getAsJsonObject();
  }
  private static String low(String s) { return s.toLowerCase(Locale.ROOT); }
  synchronized boolean knows(String n) { return book.has(low(n)); }
  private synchronized JsonObject entry(String n) { JsonObject o = book.getAsJsonObject(low(n)); return o == null ? null : o.deepCopy(); }
  private synchronized void keep() throws Exception {
    Path t = file.resolveSibling(file.getFileName() + ".tmp"); Files.writeString(t, book.toString());
    Files.move(t, file, StandardCopyOption.REPLACE_EXISTING);
  }

  // ---- secrets: only their hashes are kept ----
  private static byte[] mix(String s, byte[] salt) throws Exception {
    return SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(new PBEKeySpec(s.toCharArray(), salt, 210_000, 256)).getEncoded();
  }
  private String seal(String s) throws Exception { byte[] salt = new byte[16]; luck.nextBytes(salt); return HexFormat.of().formatHex(salt) + ":" + HexFormat.of().formatHex(mix(s, salt)); }
  /** one at a time, so guessing stays slow however many ask at once */
  private synchronized boolean fits(String s, String sealed) throws Exception {
    String[] p = sealed.split(":"); return MessageDigest.isEqual(mix(s, HexFormat.of().parseHex(p[0])), HexFormat.of().parseHex(p[1]));
  }
  private static String plain(String code) { return code.toUpperCase(Locale.ROOT).replaceAll("[^A-Z0-9]", ""); }

  // ---- at the door ----
  @EventHandler(priority = EventPriority.HIGH) public void knock(AsyncPlayerPreLoginEvent e) {
    String n = e.getName(); if (agent.test(low(n))) return; // Hands looks after those
    String no = !knows(n) ? "這個名字還沒有受邀。請伺服器主人在主控台輸入：invite " + n + "\nThis name is not invited."
        : Bukkit.getPlayerExact(n) != null ? "這個名字已經在世界裡了。\nThis name is already in the world." : null;
    if (no != null) e.disallow(AsyncPlayerPreLoginEvent.Result.KICK_OTHER, Component.text(no));
  }
  @EventHandler public void configure(AsyncPlayerConnectionConfigureEvent e) {
    PlayerConfigurationConnection c = e.getConnection(); String n = c.getProfile().getName();
    if (n == null) { c.disconnect(Component.text("?")); return; }
    if (agent.test(low(n))) return;
    String no; try { no = asked.size() >= WAITING ? "太多人在門口，請稍後再試。" : ask(c, n); } catch (Exception x) { hands.getLogger().log(java.util.logging.Level.WARNING, "login failed", x); no = "登入時出錯了，請再試一次。"; }
    if (no == null) passed.add(low(n)); else { hands.getLogger().info("Not let in: " + n + " (" + no.split("\n")[0] + ")"); c.disconnect(Component.text(no)); }
  }
  /** null when all is well, else why not */
  private String ask(PlayerConfigurationConnection c, String n) throws Exception {
    BlockingQueue<Optional<DialogResponseView>> q = new LinkedBlockingQueue<>(); asked.put(c, q);
    long end = System.nanoTime() + TimeUnit.MINUTES.toNanos(MINUTES); String wrong = null;
    try {
      for (int i = 0; i < TRIES; i++) {
        JsonObject o = entry(n); if (o == null) return "這個名字還沒有受邀。";
        boolean first = o.has("code");
        if (first && o.get("until").getAsLong() < System.currentTimeMillis()) return "邀請碼過期了，請主人再邀請一次。";
        c.getAudience().showDialog(dialog(n, first, wrong));
        Optional<DialogResponseView> a = null;
        while (a == null) { if (!c.isConnected()) return "離開了"; if (System.nanoTime() > end) return "等太久了，請再連一次。"; a = q.poll(1, TimeUnit.SECONDS); }
        if (a.isEmpty()) return "已取消。";
        String word = Objects.requireNonNullElse(a.get().getText("password"), "");
        if (!first) { if (fits(word, o.get("key").getAsString())) return null; wrong = "密碼不對。"; }
        else if (!fits(plain(Objects.requireNonNullElse(a.get().getText("code"), "")), o.get("code").getAsString())) wrong = "邀請碼不對。";
        else if (weak(word, n)) { wrong = "密碼至少 8 個字，不能太好猜，也不能是你的名字。"; continue; }
        else if (settle(n, o, word)) return null;
        else return "邀請碼已經用過了。";
        Thread.sleep(1500);
      }
      return "錯太多次了。";
    } finally { asked.remove(c); }
  }
  static boolean weak(String w, String n) { return w.length() < 8 || w.chars().distinct().count() < 4 || low(w).contains(low(n)) || low(w).matches("(?:0?123456789?0?|password\\d*|qwertyui.*|1qaz2wsx|abcd?1234\\d*)"); }
  private synchronized boolean settle(String n, JsonObject seen, String word) throws Exception {
    JsonObject now = book.getAsJsonObject(low(n)); if (now == null || !now.equals(seen)) return false;
    JsonObject o = new JsonObject(); o.addProperty("name", n); o.addProperty("key", seal(word)); book.add(low(n), o); keep(); return true;
  }
  private static Dialog dialog(String n, boolean first, String wrong) {
    List<DialogBody> say = new ArrayList<>();
    if (wrong != null) say.add(DialogBody.plainMessage(Component.text(wrong, NamedTextColor.RED)));
    say.add(DialogBody.plainMessage(Component.text(first ? "第一次進來：填主人給你的邀請碼，再設一個密碼。別用你在其他地方的密碼。" : "請輸入你的密碼。")));
    List<DialogInput> in = new ArrayList<>();
    if (first) in.add(DialogInput.text("code", Component.text("邀請碼")).maxLength(32).build());
    in.add(DialogInput.text("password", Component.text(first ? "新密碼（至少 8 個字）" : "密碼")).maxLength(64).build());
    return Dialog.create(b -> b.empty()
        .base(DialogBase.builder(Component.text("Agent Craft：" + n)).canCloseWithEscape(false).body(say).inputs(in).build())
        .type(DialogType.notice(ActionButton.builder(Component.text("進入世界")).action(DialogAction.customClick(ENTER, null)).build())));
  }
  @EventHandler public void answer(PlayerCustomClickEvent e) {
    if (!e.getIdentifier().equals(ENTER) || !(e.getCommonConnection() instanceof PlayerConfigurationConnection c)) return;
    var q = asked.get(c); if (q != null && q.isEmpty()) q.add(Optional.ofNullable(e.getDialogResponseView()));
  }
  /** the last bolt: nobody stands in the world who did not come through the above */
  @EventHandler(priority = EventPriority.LOWEST) public void enter(PlayerJoinEvent e) {
    Player p = e.getPlayer(); if (agent.test(low(p.getName())) || passed.remove(low(p.getName()))) return;
    p.kick(Component.text("請重新連線。"));
  }

  // ---- the host's words, at the console only ----
  @Override public boolean onCommand(CommandSender s, Command c, String label, String[] a) {
    if (!(s instanceof ConsoleCommandSender)) { s.sendMessage("只能在伺服器主控台使用。"); return true; }
    try {
      if (c.getName().equals("people")) { synchronized (this) { if (book.isEmpty()) s.sendMessage("還沒有邀請任何人。"); for (var e : book.entrySet()) { JsonObject o = e.getValue().getAsJsonObject(); s.sendMessage(o.get("name").getAsString() + (o.has("code") ? "：已邀請，還沒設密碼" : "：已設密碼")); } } return true; }
      if (a.length != 1 || !a[0].matches("\\w{3,16}")) return false;
      String n = a[0], k = low(n);
      if (agent.test(k)) { s.sendMessage(n + " 是 AI 的名字，不能邀請。"); return true; }
      if (c.getName().equals("uninvite")) {
        synchronized (this) { if (book.remove(k) == null) { s.sendMessage("沒有邀請過 " + n); return true; } keep(); }
        Player p = Bukkit.getPlayerExact(n); if (p != null) p.kick(Component.text("你的邀請已取消。"));
        s.sendMessage("已取消 " + n + "，這個名字不能再進來。"); return true;
      }
      StringBuilder code = new StringBuilder(); for (int i = 0; i < 12; i++) { if (i > 0 && i % 4 == 0) code.append('-'); code.append(LETTERS.charAt(luck.nextInt(LETTERS.length()))); }
      JsonObject o = new JsonObject(); o.addProperty("name", n); o.addProperty("code", seal(plain(code.toString()))); o.addProperty("until", System.currentTimeMillis() + TimeUnit.DAYS.toMillis(DAYS));
      synchronized (this) { book.add(k, o); keep(); }
      Player p = Bukkit.getPlayerExact(n); if (p != null) p.kick(Component.text("主人重設了你的密碼，請用新的邀請碼進來。"));
      s.sendMessage("給 " + n + " 的邀請碼：" + code + "（" + DAYS + " 天內有效，只能用一次，請私下傳給本人；舊密碼已失效）");
    } catch (Exception x) { s.sendMessage("沒有成功：" + x); }
    return true;
  }
}
