package camera;

import com.google.gson.*;
import com.mojang.blaze3d.platform.NativeImage;
import com.sun.net.httpserver.*;
import java.awt.image.BufferedImage;
import java.io.*;
import java.net.*;
import java.net.http.*;
import java.nio.charset.StandardCharsets;
import java.nio.file.*;
import java.security.MessageDigest;
import java.util.concurrent.*;
import javax.imageio.*;
import javax.imageio.stream.MemoryCacheImageOutputStream;
import net.fabricmc.api.ClientModInitializer;
import net.minecraft.client.*;
import net.minecraft.client.gui.screens.*;
import net.minecraft.client.multiplayer.ServerData;
import net.minecraft.client.multiplayer.resolver.ServerAddress;
import net.minecraft.world.level.chunk.status.ChunkStatus;

/** Keeps itself in the world, and answers on this computer only: POST /shot with a JPEG of what it sees, POST /film with an mp4 of what it saw on its way. */
public final class Eye implements ClientModInitializer {
  static final int IDLE = 10, BUSY = 120, FILMING = 60, SEEN = 5; // frames a second; chunks each way that must be there
  static String env(String k, String d) { String v = System.getenv(k); return v == null || v.isEmpty() ? d : v; }
  final String server = "127.0.0.1:" + env("MC_PORT", "25565"), hands = "http://127.0.0.1:" + env("HANDS_PORT", "25580") + "/";
  final HttpClient http = HttpClient.newHttpClient();
  String token() throws IOException { return Files.readString(Path.of(System.getenv("HANDS_TOKEN"))).trim(); }

  @Override public void onInitializeClient() {
    try {
      HttpServer s = HttpServer.create(new InetSocketAddress(InetAddress.getLoopbackAddress(), Integer.parseInt(env("CAMERA_PORT", "25590"))), 0);
      s.setExecutor(Executors.newSingleThreadExecutor(r -> { Thread t = new Thread(r, "eye"); t.setDaemon(true); return t; }));
      s.createContext("/shot", this::serve); s.createContext("/film", this::film);
      s.start();
    } catch (IOException e) { throw new UncheckedIOException(e); }
    Thread t = new Thread(this::stay, "stay"); t.setDaemon(true); t.start();
  }

  /** in the world whenever the world is there */
  void stay() {
    for (;;) try {
      Thread.sleep(3000);
      Minecraft mc = Minecraft.getInstance();
      if (mc == null || mc.level != null || mc.getOverlay() != null || mc.screen == null || mc.screen instanceof ConnectScreen || mc.screen instanceof LevelLoadingScreen) continue;
      HttpRequest q = HttpRequest.newBuilder(URI.create(hands)).header("X-Token", token()).POST(HttpRequest.BodyPublishers.ofString("{\"op\":\"expect\",\"player\":\"Camera\"}")).build();
      http.send(q, HttpResponse.BodyHandlers.discarding());
      mc.execute(() -> {
        mc.options.hideGui = true; mc.options.pauseOnLostFocus = false; mc.options.inactivityFpsLimit().set(InactivityFpsLimit.MINIMIZED); // nobody ever touches it: that is no reason to slow down
        mc.options.chunkSectionFadeInTime().set(0.0); // land that comes in shows at once, or the picture has it half made of mist
        ConnectScreen.startConnecting(new TitleScreen(), mc, ServerAddress.parseString(server), new ServerData("world", server, ServerData.Type.OTHER), false, null);
      });
      Thread.sleep(5000);
    } catch (InterruptedException e) { return; } catch (Exception e) { /* the world is not up yet */ }
  }

  void allowed(HttpExchange x) throws IOException { if (!MessageDigest.isEqual(String.valueOf(x.getRequestHeaders().getFirst("X-Token")).getBytes(StandardCharsets.UTF_8), token().getBytes(StandardCharsets.UTF_8))) throw new IllegalStateException("bad token"); }
  static JsonObject read(HttpExchange x, int most) throws IOException { return JsonParser.parseString(new String(x.getRequestBody().readNBytes(most), StandardCharsets.UTF_8)).getAsJsonObject(); }

  /** The answer begins when the camera rolls: a line that says so. When all is taken comes a line about it, and then the mp4. */
  void film(HttpExchange x) throws IOException {
    Minecraft mc = Minecraft.getInstance(); Path file = null; JsonObject said = new JsonObject();
    try (x) {
      OutputStream out;
      try { allowed(x); JsonObject q = read(x, 400000); Reel r = new Reel(q); x.sendResponseHeaders(200, 0); out = x.getResponseBody();
        try {
          ready(q); mc.submit(() -> mc.options.framerateLimit().set(FILMING)).get(5, TimeUnit.SECONDS);
          file = Reel.make(r, () -> { try { out.write("{\"rolling\":true}\n".getBytes(StandardCharsets.UTF_8)); out.flush(); } catch (IOException e) { throw new UncheckedIOException(e); } });
          said.addProperty("frames", r.total); said.addProperty("missed", r.late);
        } catch (Exception e) { said.addProperty("error", String.valueOf(e.getMessage())); }
        out.write((said + "\n").getBytes(StandardCharsets.UTF_8)); if (file != null) Files.copy(file, out);
      } catch (IllegalStateException | JsonParseException e) { x.sendResponseHeaders(503, -1); }
    } finally { if (file != null) Files.deleteIfExists(file); mc.execute(() -> mc.options.framerateLimit().set(IDLE)); }
  }

  void serve(HttpExchange x) throws IOException {
    int code = 200; byte[] out; String type = "image/jpeg";
    try {
      allowed(x); out = shot(read(x, 4096));
    } catch (Exception e) { code = 503; type = "text/plain"; out = String.valueOf(e.getMessage()).getBytes(StandardCharsets.UTF_8); }
    try (x) { x.getResponseHeaders().set("Content-Type", type); x.sendResponseHeaders(code, out.length); x.getResponseBody().write(out); }
  }

  /** With shaders, light, shadow and reflection settle over some frames. Iris is no part of this: whoever wants it puts it into run/mods. */
  static final boolean IRIS = net.fabricmc.loader.api.FabricLoader.getInstance().isModLoaded("iris");
  static final int SETTLE = 30;
  static boolean shaders() {
    if (!IRIS) return false;
    try { Class<?> a = Class.forName("net.irisshaders.iris.api.v0.IrisApi"); return (boolean) a.getMethod("isShaderPackInUse").invoke(a.getMethod("getInstance").invoke(null)); }
    catch (ReflectiveOperationException e) { return true; }
  }

  /** waits until the camera stands there and all the land around it can be seen */
  void ready(JsonObject q) throws Exception {
    Minecraft mc = Minecraft.getInstance();
    double x = q.get("x").getAsDouble(), y = q.get("y").getAsDouble(), z = q.get("z").getAsDouble(); float yaw = q.get("yaw").getAsFloat(), pitch = q.get("pitch").getAsFloat();
    mc.submit(() -> mc.options.framerateLimit().set(BUSY)).get(5, TimeUnit.SECONDS);
    long end = System.currentTimeMillis() + 12000, dressed = end - 9000; int good = 0; boolean there = false;
    while (good < 4 && System.currentTimeMillis() < end) {
      int now = mc.submit(() -> {
        if (mc.level == null || mc.player == null) return 0;
        if (mc.screen != null) mc.setScreen(null);
        mc.options.hideGui = true;
        if (mc.player.position().distanceTo(new net.minecraft.world.phys.Vec3(x, y, z)) > 0.6) return 0;
        mc.player.setDeltaMovement(0, 0, 0); mc.player.setYRot(yaw); mc.player.setXRot(pitch); mc.player.yRotO = yaw; mc.player.xRotO = pitch;
        int cx = (int) Math.floor(x) >> 4, cz = (int) Math.floor(z) >> 4;
        for (int i = -SEEN; i <= SEEN; i++) for (int j = -SEEN; j <= SEEN; j++) if (mc.level.getChunkSource().getChunk(cx + i, cz + j, ChunkStatus.FULL, false) == null) return 1;
        // a skin just put on is still on its way: without it the picture shows somebody else
        if (System.currentTimeMillis() < dressed) for (var p : mc.level.players()) if (p != mc.player && !p.getGameProfile().properties().get("textures").isEmpty() && !mc.getSkinManager().get(p.getGameProfile()).isDone()) return 1;
        return mc.levelRenderer.hasRenderedAllSections() ? 2 : 1;
      }).get(5, TimeUnit.SECONDS);
      there |= now > 0; good = now == 2 ? good + 1 : 0;
      Thread.sleep(35);
    }
    if (!there) throw new IllegalStateException("the camera could not get there");
    if (mc.submit(Eye::shaders).get(5, TimeUnit.SECONDS)) for (int i = 0; i < SETTLE; i++) {
      mc.submit(() -> { if (mc.player != null) { mc.player.setDeltaMovement(0, 0, 0); mc.player.setYRot(yaw); mc.player.setXRot(pitch); } }).get(5, TimeUnit.SECONDS); Thread.sleep(4);
    }
  }

  byte[] shot(JsonObject q) throws Exception {
    Minecraft mc = Minecraft.getInstance();
    try {
      ready(q); CompletableFuture<BufferedImage> f = new CompletableFuture<>();
      mc.execute(() -> Screenshot.takeScreenshot(mc.getMainRenderTarget(), i -> { try (NativeImage n = i) {
        BufferedImage b = new BufferedImage(n.getWidth(), n.getHeight(), BufferedImage.TYPE_INT_RGB);
        b.setRGB(0, 0, n.getWidth(), n.getHeight(), n.getPixels(), 0, n.getWidth()); f.complete(b);
      } catch (Throwable t) { f.completeExceptionally(t); } }));
      BufferedImage b = f.get(5, TimeUnit.SECONDS);
      ImageWriter w = ImageIO.getImageWritersByFormatName("jpeg").next(); ImageWriteParam p = w.getDefaultWriteParam();
      p.setCompressionMode(ImageWriteParam.MODE_EXPLICIT); p.setCompressionQuality(0.88f);
      ByteArrayOutputStream o = new ByteArrayOutputStream();
      try (MemoryCacheImageOutputStream m = new MemoryCacheImageOutputStream(o)) { w.setOutput(m); w.write(null, new IIOImage(b, null, null), p); } finally { w.dispose(); }
      return o.toByteArray();
    } finally { mc.execute(() -> mc.options.framerateLimit().set(IDLE)); }
  }
}
