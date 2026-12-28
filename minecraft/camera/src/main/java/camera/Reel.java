package camera;

import com.google.gson.*;
import com.mojang.blaze3d.platform.NativeImage;
import java.io.*;
import java.nio.ByteBuffer;
import java.nio.channels.*;
import java.nio.file.*;
import java.util.*;
import java.util.concurrent.*;
import net.minecraft.client.*;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.phys.Vec3;
import org.lwjgl.system.MemoryUtil;

/** One film: a way through points in time, a picture for each 30th of a second, and ffmpeg, which makes an mp4 of them. */
public final class Reel {
  public static volatile Reel now;
  static final int FPS = 30, WAITING = 45; // pictures that may wait for ffmpeg: each takes megabytes
  record Point(double t, Vec3 from, JsonElement with, Vec3 at, JsonElement who) { }
  record Shot(NativeImage picture, int skipped) { }
  final List<Point> way = new ArrayList<>(); final int total; int k, late, skipped; long began; boolean take; volatile Throwable wrong;
  final Map<String, Vec3> last = new HashMap<>(); final Map<String, Long> when = new HashMap<>();
  final BlockingQueue<Shot> shots = new LinkedBlockingQueue<>(); final CountDownLatch rolling = new CountDownLatch(1), taken = new CountDownLatch(1);

  Reel(JsonObject q) {
    for (JsonElement e : q.getAsJsonArray("path")) { JsonObject p = e.getAsJsonObject(); boolean spot = p.get("at").isJsonArray(); way.add(new Point(p.get("t").getAsDouble(), vec(p.get("from")), p.get("with"), spot ? vec(p.get("at")) : null, spot ? null : p.get("at"))); }
    for (var e : q.getAsJsonObject("who").entrySet()) last.put(e.getKey(), vec(e.getValue()));
    total = Math.max(1, (int) Math.round(way.getLast().t * FPS));
  }
  static Vec3 vec(JsonElement e) { JsonArray a = e.getAsJsonArray(); return new Vec3(a.get(0).getAsDouble(), a.get(1).getAsDouble(), a.get(2).getAsDouble()); }

  /** where somebody is, a little softened: what goes over the net comes in steps */
  Vec3 whereIs(JsonElement who, float part) {
    Minecraft mc = Minecraft.getInstance(); String key = who.getAsString(); Entity e = null;
    if (who.getAsJsonPrimitive().isNumber()) e = mc.level.getEntity(who.getAsInt()); else for (var p : mc.level.players()) if (p.getGameProfile().name().equalsIgnoreCase(key)) e = p;
    Vec3 was = last.get(key); if (e == null) return was; Vec3 is = e.getPosition(part); long t = System.nanoTime(); Long before = when.put(key, t);
    if (before != null && was != null && was.distanceTo(is) < 8) is = was.lerp(is, 1 - Math.exp((before - t) / 0.12e9));
    last.put(key, is); return is;
  }
  Vec3 from(Point p, float part) { return p.with == null ? p.from : whereIs(p.with, part).add(p.from); }
  Vec3 at(Point p, float part) { return p.who == null ? p.at : whereIs(p.who, part).add(0, 1.2, 0); }

  /** through every point without a corner: at each it goes in the direction between its neighbours */
  static double soft(double[] t, double[] v, double u) {
    double h = t[2] - t[1], s = (u - t[1]) / h, a = (v[2] - v[0]) / (t[2] - t[0]) * h, b = (v[3] - v[1]) / (t[3] - t[1]) * h, s2 = s * s, s3 = s2 * s;
    return (2 * s3 - 3 * s2 + 1) * v[1] + (s3 - 2 * s2 + s) * a + (3 * s2 - 2 * s3) * v[2] + (s3 - s2) * b;
  }
  static Vec3 along(Vec3[] p, double[] t, double u) {
    return new Vec3(soft(t, new double[]{p[0].x, p[1].x, p[2].x, p[3].x}, u), soft(t, new double[]{p[0].y, p[1].y, p[2].y, p[3].y}, u), soft(t, new double[]{p[0].z, p[1].z, p[2].z, p[3].z}, u));
  }

  /** on the render thread, before a picture: it is put where it belongs at the moment of that picture, not where the clock is, so that it glides */
  public void before(float part) {
    Minecraft mc = Minecraft.getInstance(); if (k >= total || mc.player == null || mc.level == null) return;
    long n = System.nanoTime(); if (began == 0) began = n; double sec = (n - began) / 1e9; take = sec * FPS >= k && shots.size() < WAITING;
    while (take && sec * FPS > k + 1.5 && k < total - 1) { k++; skipped++; late++; }
    double u = (double) k / FPS; int i = 0; while (i < way.size() - 2 && way.get(i + 1).t <= u) i++;
    Vec3[] f = new Vec3[4], a = new Vec3[4]; double[] t = new double[4];
    for (int j = 0; j < 4; j++) { int w = i + j - 1, c = Math.clamp(w, 0, way.size() - 1); Point p = way.get(c); f[j] = from(p, part); a[j] = at(p, part); t[j] = p.t + (w - c) * 1e-9; }
    if (i == 0) t[0] = t[1] - 1e-9; // at the ends it goes on as it goes there
    if (t[0] >= t[1] - 1e-6) { t[0] = t[1] - (t[2] - t[1]); f[0] = f[1].scale(2).subtract(f[2]); a[0] = a[1].scale(2).subtract(a[2]); }
    if (t[3] <= t[2] + 1e-6) { t[3] = t[2] + (t[2] - t[1]); f[3] = f[2].scale(2).subtract(f[1]); a[3] = a[2].scale(2).subtract(a[1]); }
    Vec3 eye = along(f, t, u), see = along(a, t, u).subtract(eye); var me = mc.player;
    me.setDeltaMovement(0, 0, 0); me.setPos(eye.x, eye.y - me.getEyeHeight(), eye.z); me.setOldPosAndRot();
    if (see.lengthSqr() > 1e-6) { float yaw = (float) Math.toDegrees(Math.atan2(-see.x, see.z)), pitch = (float) -Math.toDegrees(Math.atan2(see.y, Math.hypot(see.x, see.z))); me.setYRot(yaw); me.setXRot(pitch); me.yRotO = yaw; me.xRotO = pitch; }
  }
  public void after() {
    if (!take || k >= total) return; take = false; int miss = skipped; skipped = 0; boolean end = ++k >= total;
    try { Screenshot.takeScreenshot(Minecraft.getInstance().getMainRenderTarget(), i -> { shots.add(new Shot(i, miss)); if (end) taken.countDown(); }); }
    catch (Throwable t) { wrong = t; taken.countDown(); }
    rolling.countDown();
  }

  /** starts at once; the file is there when this comes back */
  static Path make(Reel r, Runnable begun) throws Exception {
    Minecraft mc = Minecraft.getInstance(); Path out = Files.createTempFile("film", ".mp4"); var target = mc.getMainRenderTarget(); int w = target.width, h = target.height; Process p = null; boolean good = false;
    try {
      try { p = new ProcessBuilder(Eye.env("FFMPEG", "ffmpeg"), "-y", "-loglevel", "error", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", w + "x" + h, "-r", "" + FPS, "-i", "-", "-vf", "crop=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-preset", "veryfast", "-crf", "21", "-pix_fmt", "yuv420p", "-movflags", "+faststart", out.toString()).redirectErrorStream(true).redirectOutput(ProcessBuilder.Redirect.DISCARD).start(); }
      catch (IOException e) { throw new IllegalStateException("there is no ffmpeg beside this camera, so it takes only pictures"); }
      now = r; long end = System.currentTimeMillis() + (long) (r.way.getLast().t * 1000) + 20000;
      if (!r.rolling.await(8, TimeUnit.SECONDS)) throw new IllegalStateException("the camera did not begin"); begun.run();
      ByteBuffer before = MemoryUtil.memAlloc(w * h * 4); boolean any = false;
      try (WritableByteChannel in = Channels.newChannel(p.getOutputStream())) {
        for (int n = 0; n < r.total; ) {
          Shot s = r.shots.poll(500, TimeUnit.MILLISECONDS); if (r.wrong != null) throw new IllegalStateException("the picture was lost: " + r.wrong);
          if (s == null) { if (System.currentTimeMillis() > end || mc.level == null) throw new IllegalStateException("the camera stopped on the way"); continue; }
          try (NativeImage i = s.picture) {
            if (i.getWidth() != w || i.getHeight() != h) throw new IllegalStateException("the picture changed its size");
            ByteBuffer b = MemoryUtil.memByteBuffer(i.getPointer(), w * h * 4);
            for (int j = 0; j < s.skipped; j++, n++) { ByteBuffer o = any ? before : b; o.rewind(); while (o.hasRemaining()) in.write(o); } // time that was missed shows the picture before it
            b.rewind(); while (b.hasRemaining()) in.write(b); n++; b.rewind(); before.clear(); before.put(b); any = true;
          }
        }
      } finally { MemoryUtil.memFree(before); }
      if (!p.waitFor(60, TimeUnit.SECONDS) || p.exitValue() != 0) throw new IllegalStateException("ffmpeg could not make the film"); good = true; return out;
    } finally { now = null; if (p != null) p.destroyForcibly(); for (Shot s; (s = r.shots.poll()) != null; ) s.picture.close(); if (!good) Files.deleteIfExists(out); }
  }
}
