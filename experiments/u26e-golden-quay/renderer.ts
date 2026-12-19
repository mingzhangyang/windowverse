import type { City } from "../../src/engine/city/city";
import { PANE_SNAP_MIN, type SceneGeom } from "../../src/engine/renderer/sceneGeometry";
import type { FrameResult } from "../../src/engine/renderer/renderer";
import { Camera, type View } from "./camera";
import { atlasWidth, district, quayZ, stride, waterY } from "./district";
import * as shader from "./shaders";
import { withCosts, type Costs } from "./shaders";
export type { Costs };

// Four indexed vertices per face. Winding is counter-clockwise from outside.
function cube() {
  const vertices:number[]=[], indices:number[]=[];
  for (let axis=0; axis<3; axis++) for (const sign of [-1,1]) {
    const start=vertices.length/6;
    for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]] as const) {
      const v=[0,0,0], n=[0,0,0];
      n[axis]=sign; v[axis]=sign*.5;
      v[(axis+1)%3]=a*sign*.5; v[(axis+2)%3]=b*.5;
      vertices.push(...v,...n);
    }
    indices.push(start,start+1,start+2,start,start+2,start+3);
  }
  return {vertices:new Float32Array(vertices),indices:new Uint8Array(indices)};
}

export function createRenderer(canvas:HTMLCanvasElement, costs:Partial<Costs>={}) {
  const context=canvas.getContext("webgl2",{alpha:false,antialias:false,depth:false,preserveDrawingBuffer:true});
  if (!context) throw Error("需要 WebGL2");
  const gl=context;
  const width=gl.drawingBufferWidth, height=gl.drawingBufferHeight;
  const release:(()=>void)[]=[];
  function destroy(){
    gl.useProgram(null);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    while(release.length) release.pop()!();
  }
  function program(vs:string, fs:string) {
    const p=gl.createProgram()!;
    release.push(()=>gl.deleteProgram(p));
    for (const [kind,src] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]] as const) {
      const s=gl.createShader(kind)!;
      gl.shaderSource(s,src); gl.compileShader(s);
      gl.attachShader(p,s); gl.deleteShader(s);
      if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s)!);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p)!);
    const slots=new Map<string,WebGLUniformLocation>();
    return {use:()=>gl.useProgram(p),loc(key:string){
      if(!slots.has(key)) slots.set(key,gl.getUniformLocation(p,key)!);
      return slots.get(key)!;
    }};
  }
  function texture(linear:boolean) {
    const t=gl.createTexture()!;
    release.push(()=>gl.deleteTexture(t));
    gl.bindTexture(gl.TEXTURE_2D,t);
    for (const k of [gl.TEXTURE_MIN_FILTER,gl.TEXTURE_MAG_FILTER])
      gl.texParameteri(gl.TEXTURE_2D,k,linear ? gl.LINEAR : gl.NEAREST);
    for (const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D,k,gl.CLAMP_TO_EDGE);
    return t;
  }
  function target(w:number,h:number,depth=false) {
    const t=texture(true);
    gl.texStorage2D(gl.TEXTURE_2D,1,gl.RGBA8,w,h);
    const f=gl.createFramebuffer()!;
    release.push(()=>gl.deleteFramebuffer(f));
    gl.bindFramebuffer(gl.FRAMEBUFFER,f);
    gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,t,0);
    if(depth) {
      const z=gl.createRenderbuffer()!;
      release.push(()=>gl.deleteRenderbuffer(z));
      gl.bindRenderbuffer(gl.RENDERBUFFER,z);
      gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,w,h);
      gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,z);
    }
    if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error("Incomplete render target");
    return {t,w,h,bind(){ gl.bindFramebuffer(gl.FRAMEBUFFER,f); gl.viewport(0,0,w,h); }};
  }
  function buffer(target:number) {
    const b=gl.createBuffer()!;
    release.push(()=>gl.deleteBuffer(b));
    gl.bindBuffer(target,b);
    return b;
  }
  function sample(slot:number,t:WebGLTexture) {
    gl.activeTexture(gl.TEXTURE0+slot);
    gl.bindTexture(gl.TEXTURE_2D,t);
  }
  function triangle(){ gl.drawArrays(gl.TRIANGLES,0,3); }
  function init() {
    const bake=program(shader.full,shader.clouds), sky=program(shader.full,shader.sky);
    const solid=program(shader.solidVS,withCosts(shader.solidFS,costs));
    const reduce=program(shader.full,shader.reduce), post=program(shader.waterVS,withCosts(shader.finish,costs));
    const drawSky=costs.sky!==false, bloom=costs.bloom!==false;
    const clouds=target(1024,384);
    // Only the wave channels tile. Sky UVs stay within the same image.
    for (const k of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])
      gl.texParameteri(gl.TEXTURE_2D,k,gl.REPEAT);
    gl.disable(gl.DEPTH_TEST);
    bake.use(); triangle();
    const scene=target(width,height,true);
    const chain=[2,4,8].map(k=>target(Math.max(1,width/k|0),Math.max(1,height/k|0)));
    const atlas=texture(false);
    const vao=gl.createVertexArray()!;
    release.push(()=>gl.deleteVertexArray(vao));
    gl.bindVertexArray(vao);
    const mesh=cube();
    buffer(gl.ELEMENT_ARRAY_BUFFER);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,mesh.indices,gl.STATIC_DRAW);
    buffer(gl.ARRAY_BUFFER);
    gl.bufferData(gl.ARRAY_BUFFER,mesh.vertices,gl.STATIC_DRAW);
    for(let i=0;i<2;i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i,3,gl.FLOAT,false,24,i*12);
    }
    const batch=buffer(gl.ARRAY_BUFFER);
    for(let i=0;i<4;i++) {
      gl.enableVertexAttribArray(i+2);
      gl.vertexAttribPointer(i+2,4,gl.FLOAT,false,stride*4,i*16);
      gl.vertexAttribDivisor(i+2,1);
    }
    gl.bindVertexArray(null);
    solid.use();
    gl.uniform1f(solid.loc("pixels"),height/720);
    gl.uniform1f(solid.loc("snapMin"),PANE_SNAP_MIN);
    post.use();
    ["scene","small","mediumGlow","wideGlow","weather"].forEach((key,i)=>gl.uniform1i(post.loc(key),i));
    const cam=new Camera();
    const orbit={angle:-.36,radius:1150,altitude:262};
    const stats={instances:0,panes:0,draws:0,upload:0,triangles:0,
      targetBytes:width*height*6+4*(clouds.w*clouds.h+chain.reduce((s,t)=>s+t.w*t.h,0))};
    let block:ReturnType<typeof district> | undefined;
    let allocatedRows=0;
    function setCity(city:City,geom:SceneGeom) {
      block=district(city,geom,width,height);
      const {instances,lights}=block;
      stats.instances=instances.length/stride;
      stats.panes=lights.indices.size;
      gl.bindBuffer(gl.ARRAY_BUFFER,batch);
      gl.bufferData(gl.ARRAY_BUFFER,instances,gl.STATIC_DRAW);
      sample(0,atlas);
      const rows=lights.bytes.length/(atlasWidth*4);
      if (allocatedRows<rows) {
        allocatedRows=rows;
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,atlasWidth,rows,0,gl.RGBA,gl.UNSIGNED_BYTE,lights.bytes);
      } else {
        gl.texSubImage2D(gl.TEXTURE_2D,0,0,0,atlasWidth,rows,gl.RGBA,gl.UNSIGNED_BYTE,lights.bytes);
      }
    }
    function draw(frame:FrameResult, ms:number, view:View) {
      if (!block || !release.length) throw Error("场景未就绪");
      const {lights,horizon,aspect}=block;
      cam.move(view,ms,horizon,orbit);
      lights.update(frame);
      sample(0,atlas);
      const rows=lights.end-lights.first;
      stats.upload=rows*atlasWidth*4;
      if(rows) gl.texSubImage2D(gl.TEXTURE_2D,0,0,lights.first,atlasWidth,rows,gl.RGBA,gl.UNSIGNED_BYTE,lights.bytes,lights.first*atlasWidth*4);
      scene.bind();
      gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.CULL_FACE);
      if(drawSky) gl.clear(gl.DEPTH_BUFFER_BIT);
      else {
        // The sky pass normally covers every empty pixel. Without it, clear
        // to the zenith colour in the scene's sqrt(linear / 4) encoding.
        gl.clearColor(.5*Math.sqrt(.031),.5*Math.sqrt(.064),.5*Math.sqrt(.144),1);
        gl.clear(gl.DEPTH_BUFFER_BIT|gl.COLOR_BUFFER_BIT);
      }
      solid.use();
      gl.uniform3fv(solid.loc("eye"),cam.eye);
      gl.uniformMatrix3fv(solid.loc("basis"),false,cam.axes);
      gl.uniform2f(solid.loc("focal"),cam.focal/360/aspect,cam.focal/360);
      gl.uniform1f(solid.loc("bustle"),frame.bustle??0);
      gl.bindVertexArray(vao);
      gl.drawElementsInstanced(gl.TRIANGLES,36,gl.UNSIGNED_BYTE,0,stats.instances);
      gl.bindVertexArray(null);
      gl.disable(gl.CULL_FACE);
      if(drawSky){
        sky.use(); sample(0,clouds.t);
        gl.uniform4f(sky.loc("lens"),aspect,cam.axes[6]!*1.45,-cam.axes[5]!*1.45,ms*.001);
        triangle();
      }
      gl.disable(gl.DEPTH_TEST);
      reduce.use();
      let src=scene;
      if(bloom) for(const dst of chain) {
        dst.bind(); sample(0,src.t);
        gl.uniform2f(reduce.loc("delta"),.75/src.w,.75/src.h);
        triangle(); src=dst;
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER,null); gl.viewport(0,0,width,height);
      post.use(); sample(0,scene.t);
      for(let i=0;i<chain.length;i++) sample(i+1,chain[i]!.t);
      sample(4,clouds.t);
      gl.uniform3fv(post.loc("eye"),cam.eye);
      gl.uniformMatrix3fv(post.loc("basis"),false,cam.axes);
      gl.uniform1f(post.loc("focal"),cam.focal);
      // Project the actual bank, including the tilt on oblique shots.
      const l=cam.project(-250,waterY,quayZ), r=cam.project(250,waterY,quayZ);
      const slope=(r.y-l.y)/(r.x-l.x);
      gl.uniform4f(post.loc("river"),.5+(l.y-slope*l.x)/720,slope*aspect,ms*.001,aspect);
      triangle();
      stats.draws=2+(drawSky?1:0)+(bloom?chain.length:0);
      stats.triangles=stats.instances*12+stats.draws-1;
    }
    return {setCity,draw,destroy,stats,orbit,cam,gl};
  }
  try { return init(); } catch(error) {destroy(); throw error;}
}
