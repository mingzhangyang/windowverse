import { expect, test } from "@playwright/test";

test.use({ launchOptions: { args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"] } });

// Render the real water shader against controlled scene/glow textures. At a
// supported high oblique orbit, changing their edge texels must not change
// water whose reflected point is outside the screen. An in-frame sample is
// the positive control, so disabling all reflection cannot pass this test.
test("U26e rejects off-screen reflections at a high oblique orbit", async ({ page }) => {
  await page.route("**/u26e-reflection-fixture", route => route.fulfill({
    contentType: "text/html", body: "<!doctype html><title>Water fixture</title>",
  }));
  await page.goto("/u26e-reflection-fixture");
  const result = await page.evaluate(async () => {
    const { Camera } = await import("/experiments/u26e-golden-quay/camera.ts");
    const { finish, waterVS } = await import("/experiments/u26e-golden-quay/shaders.ts");
    const { quayZ, waterY } = await import("/experiments/u26e-golden-quay/district.ts");
    const w=320, h=180, aspect=w/h;
    const canvas=Object.assign(document.createElement("canvas"),{width:w,height:h});
    const gl=canvas.getContext("webgl2",{antialias:false});
    if(!gl) throw Error("WebGL2 unavailable");
    function compile(type, source){
      const shader=gl.createShader(type);
      gl.shaderSource(shader,source); gl.compileShader(shader);
      if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      return shader;
    }
    const program=gl.createProgram();
    gl.attachShader(program,compile(gl.VERTEX_SHADER,waterVS));
    gl.attachShader(program,compile(gl.FRAGMENT_SHADER,finish));
    gl.linkProgram(program);
    if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const loc=name=>gl.getUniformLocation(program,name);
    const textures=["scene","small","mediumGlow","wideGlow","weather"].map((name,i)=>{
      gl.activeTexture(gl.TEXTURE0+i);
      const tex=gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D,tex);
      for(const p of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D,p,gl.NEAREST);
      for(const p of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,p,gl.CLAMP_TO_EDGE);
      gl.uniform1i(loc(name),i);
      return tex;
    });
    function upload(i,rgba){
      gl.activeTexture(gl.TEXTURE0+i); gl.bindTexture(gl.TEXTURE_2D,textures[i]);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(rgba));
    }
    upload(1,[0,0,0,255]); upload(3,[0,0,0,255]);
    upload(4,[0,128,128,255]); // constant, almost flat water normal
    const cam=new Camera();
    cam.move("orbit",4000,560,{angle:-.76,altitude:640,radius:910});
    gl.uniform3fv(loc("eye"),cam.eye);
    gl.uniformMatrix3fv(loc("basis"),false,cam.axes);
    gl.uniform1f(loc("focal"),cam.focal);
    const l=cam.project(-250,waterY,quayZ), r=cam.project(250,waterY,quayZ);
    const slope=(r.y-l.y)/(r.x-l.x);
    gl.uniform4f(loc("river"),.5+(l.y-slope*l.x)/720,slope*aspect,4,aspect);
    gl.viewport(0,0,w,h);
    function render(level){
      upload(0,[level,level,level,255]); upload(2,[level,level,level,255]);
      gl.drawArrays(gl.TRIANGLES,0,3);
      function pixel(x,y){
        const rgba=new Uint8Array(4);
        gl.readPixels(Math.floor(x*w),Math.floor(y*h),1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);
        return [...rgba];
      }
      // With this camera and normal, (.76,.06) reprojects above the
      // screen while (.5,.06) remains safely within it; both are water.
      return { outside:pixel(.76,.06), inside:pixel(.5,.06) };
    }
    return { dark:render(0), bright:render(255), error:gl.getError() };
  });
  expect(result.error).toBe(0);
  expect(result.bright.outside).toEqual(result.dark.outside);
  expect(result.bright.inside[0]-result.dark.inside[0]).toBeGreaterThan(10);
});
