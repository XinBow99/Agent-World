package camera.mixin;

import com.mojang.blaze3d.platform.Window;
import org.lwjgl.glfw.GLFW;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.*;

/** The window is made but never shown, so it takes no screen and no focus. */
@Mixin(Window.class)
abstract class Unseen {
  @Redirect(method = "<init>", at = @At(value = "INVOKE", target = "Lorg/lwjgl/glfw/GLFW;glfwCreateWindow(IILjava/lang/CharSequence;JJ)J", remap = false))
  private long create(int w, int h, CharSequence title, long monitor, long share) {
    if (System.getenv("CAMERA_WINDOW") == null) GLFW.glfwWindowHint(GLFW.GLFW_VISIBLE, GLFW.GLFW_FALSE);
    return GLFW.glfwCreateWindow(w, h, title, monitor, share);
  }
}
