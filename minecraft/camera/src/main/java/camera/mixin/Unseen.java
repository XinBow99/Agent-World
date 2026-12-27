package camera.mixin;

import com.mojang.blaze3d.platform.Window;
import org.lwjgl.glfw.GLFW;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.*;

/** The window is made but never shown, so it takes no screen and no focus. Said with the first hints, since other mods make the window in their own way. */
@Mixin(Window.class)
abstract class Unseen {
  @Redirect(method = "<init>", at = @At(value = "INVOKE", target = "Lorg/lwjgl/glfw/GLFW;glfwDefaultWindowHints()V", remap = false))
  private void hints() {
    GLFW.glfwDefaultWindowHints();
    if (System.getenv("CAMERA_WINDOW") == null) GLFW.glfwWindowHint(GLFW.GLFW_VISIBLE, GLFW.GLFW_FALSE);
  }
}
