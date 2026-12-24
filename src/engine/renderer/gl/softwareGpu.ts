const SOFTWARE = /swiftshader|llvmpipe|softpipe|software|basic render driver/i;

/** The rasterizer's name when WebGL2 runs on the CPU, null on a real GPU. */
export function softwareRasterizer(gl: WebGL2RenderingContext): string | null {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
  return SOFTWARE.test(name) ? name : null;
}
