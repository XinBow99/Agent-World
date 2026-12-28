package camera.mixin;

import camera.Reel;
import net.minecraft.client.DeltaTracker;
import net.minecraft.client.renderer.GameRenderer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.*;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** While a film is taken: before each picture the camera is put on its way, and after it the picture is kept. */
@Mixin(GameRenderer.class)
abstract class Rolling {
  @Inject(method = "render", at = @At("HEAD")) private void before(DeltaTracker d, boolean level, CallbackInfo ci) { Reel r = Reel.now; if (r != null) r.before(d.getGameTimeDeltaPartialTick(true)); }
  @Inject(method = "render", at = @At("TAIL")) private void after(DeltaTracker d, boolean level, CallbackInfo ci) { Reel r = Reel.now; if (r != null) r.after(); }
}
