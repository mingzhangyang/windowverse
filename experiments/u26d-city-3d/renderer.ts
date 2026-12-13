import * as T from "three";
import { mulberry32, type City } from "../../src/engine/city/city";
import type { SceneGeom } from "../../src/engine/renderer/sceneGeometry";
import type { FrameResult } from "../../src/engine/renderer/renderer";
import { district, waterY } from "./district";
import * as shaders from "./materials";

export type View = "film" | "fixed" | "orbit";
/** Parts of the pipeline the U26c bench can switch off one at a time to
 *  find where GPU time goes. All are on by default, as in the U26d page. */
export interface Costs {
  /** 4× MSAA on the scene target. */
  msaa: boolean;
  /** Half-float scene, mirror and probe targets (otherwise RGBA8). */
  hdr: boolean;
  /** The per-frame half-size render of the scene for the river. */
  mirror: boolean;
  /** The procedural sky dome with its cloud noise. */
  sky: boolean;
  /** A mip chain on the resolved scene, read by glow and depth of field. */
  mips: boolean;
}
const path = (p:number[][]) => new T.CatmullRomCurve3(p.map(([x,y,z])=>new T.Vector3(x,y,z)));
// Keyframes every 1.5 s. Stay inside the open avenue until over water,
// then arc to the shared front gate before the letter becomes readable.
const eye=path([
  [-846,633,2040],[-844,341,1720],[-826,188,1450],[-804,126,1075],
  [-663,125,832],[-388,139,775],[-130,176,870],[-20,196,922],
  [0,201.6,960],[16,211,994],[29,224,1026],
]);
const aim=path([
  [-816,76,1370],[-820,114,990],[-791,159,480],[-574,155,126],
  [-170,175,0],[-48,185,0],[0,201,0],[0,201.6,0],
  [0,201.6,0],[0,200,0],[0,192,0],
]);

function celebration(seed:number, clock:T.IUniform) {
  const rnd=mulberry32(seed+"|finale");
  const geometry=new T.BufferGeometry();
  const points:number[]=[], params:number[]=[];
  for(const [x,y,z,start,radius] of [[-476,418,-250,11,114],[516,395,-170,12.04,93],[-325,492,-370,12.91,83]] as const) {
    for(let i=0;i<380;i++) {
      const a=rnd()*Math.PI*2, s=2*rnd()-1, r=Math.sqrt(1-s*s)*radius*(.52+.48*rnd());
      points.push(x,y,z);
      params.push(Math.cos(a)*r,Math.sin(a)*r,s*radius,start+rnd()*.083);
    }
  }
  geometry.setAttribute("position",new T.Float32BufferAttribute(points,3));
  geometry.setAttribute("flight",new T.Float32BufferAttribute(params,4));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,uniforms:{clock},
    vertexShader:`
      attribute vec4 flight; uniform float clock; varying float light;
      void main(){
        float t=max(0.,clock-flight.w);
        vec3 p=position+flight.xyz*(1.-exp(-t*2.2));
        p.y-=34.*t*t;
        light=smoothstep(0.,.12,t)*(1.-smoothstep(.58,1.98,t));
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        gl_PointSize=1.+3.6*light;
      }`,
    fragmentShader:`
      varying float light;
      void main(){
        vec2 p=gl_PointCoord-.5;
        gl_FragColor=vec4(1.9,1.18,.43,light*exp(-dot(p,p)*18.));
      }`,
  });
  return new T.Points(geometry,material);
}

export function makeRenderer(canvas:HTMLCanvasElement, city:City, geom:SceneGeom, clear:ReadonlyMap<string,number>, costs:Partial<Costs>={}) {
  const on:Costs={msaa:true,hdr:true,mirror:true,sky:true,mips:true,...costs};
  const renderer=new T.WebGLRenderer({canvas,alpha:false,preserveDrawingBuffer:true});
  const { width:w, height:h }=canvas;
  const hdr=on.hdr && renderer.extensions.has("EXT_color_buffer_float");
  const type=hdr?T.HalfFloatType:T.UnsignedByteType;
  const scene=new T.Scene();
  const camera=new T.PerspectiveCamera(2*Math.atan(360/960)*180/Math.PI,16/9,1,8800);
  const mirror=camera.clone();
  const mirrored=new T.WebGLRenderTarget(w/2,h/2,{type});
  const target=new T.WebGLRenderTarget(w,h,{type,generateMipmaps:on.mips,
    minFilter:on.mips?T.LinearMipmapLinearFilter:T.LinearFilter,
    samples:on.msaa?Math.min(4,renderer.capabilities.maxSamples):0});
  const probe=new T.WebGLCubeRenderTarget(256,{type,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter});
  const environment=new T.CubeCamera(1,8000,probe);
  const seconds={value:0}, aerial={value:false};
  const uniforms={seconds,reflections:{value:false},environment:{value:null as T.CubeTexture|null}};
  const blocks=district(city,geom,clear,uniforms);
  const sky=new T.Mesh(new T.SphereGeometry(1,40,20),
    new T.ShaderMaterial({side:T.BackSide,depthWrite:false,vertexShader:shaders.skyVS,
      fragmentShader:shaders.skyFS,uniforms:{seconds,aerial}}));
  sky.frustumCulled=false;
  sky.renderOrder=1;
  const reflectedVP={value:new T.Matrix4()};
  const ferryX={value:0};
  const river=new T.Mesh(new T.PlaneGeometry(6000,1035),
    new T.ShaderMaterial({vertexShader:shaders.waterVS,fragmentShader:shaders.waterFS,
      uniforms:{mirrored:{value:mirrored.texture},seconds,reflectedVP,ferryX}}));
  river.rotation.x=-Math.PI/2;
  river.position.set(0,waterY,587.5);
  const fireworks=celebration(city.seed,seconds);
  scene.add(sky,...blocks.meshes,fireworks);
  // One static reflection probe between the two banks, before binding
  // its own texture. Moving highlights come from the per-frame river pass.
  function capture() {
    uniforms.reflections.value=false;
    uniforms.environment.value=null;
    environment.position.set(0,176,332);
    environment.update(renderer,scene);
    uniforms.environment.value=probe.texture;
    uniforms.reflections.value=true;
  }
  capture();
  // Switched off after the probe, so reflections still show the sky.
  sky.visible=on.sky;
  scene.add(river);
  const postScene=new T.Scene();
  const focus={value:960}, strength={value:.4};
  const post=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    vertexShader:shaders.postVS,fragmentShader:shaders.postFS,
    uniforms:{scene:{value:target.texture},focus,strength},
  }));
  post.frustumCulled=false;
  postScene.add(post);
  const look=new T.Vector3();
  const orbit={angle:0,altitude:330,radius:930};
  const stats={hdr,windows:blocks.windows,draws:0,triangles:0};
  renderer.info.autoReset=false;

  function draw(frame:FrameResult,ms:number,view:View) {
    renderer.info.reset();
    seconds.value=ms/1000;
    aerial.value=view==="orbit";
    blocks.update(frame,seconds.value);
    fireworks.visible=view==="film" && ms>11000;
    ferryX.value=blocks.ferry.position.x;
    const t=T.MathUtils.clamp(ms/15000,0,1);
    camera.position.set(0,201.6,960);
    look.set(0,201.6,0);
    if(view==="film") {
      eye.getPoint(t,camera.position);
      aim.getPoint(t,look);
    } else if(view==="orbit") {
      camera.position.set(orbit.radius*Math.sin(orbit.angle),orbit.altitude,orbit.radius*Math.cos(orbit.angle));
    }
    camera.lookAt(look);
    focus.value=camera.position.distanceTo(look);
    strength.value=view==="film" ? .5 : .33;
    mirror.position.copy(camera.position);
    mirror.position.y=2*waterY-camera.position.y;
    mirror.lookAt(look.x,2*waterY-look.y,look.z);
    mirror.updateMatrixWorld();
    reflectedVP.value.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    if(on.mirror) {
      river.visible=false;
      renderer.setRenderTarget(mirrored);
      renderer.render(scene,mirror);
      river.visible=true;
    }
    renderer.setRenderTarget(target);
    renderer.render(scene,camera);
    renderer.setRenderTarget(null);
    renderer.render(postScene,camera);
    stats.draws=renderer.info.render.calls;
    stats.triangles=renderer.info.render.triangles;
  }
  function destroy(){
    blocks.dispose();
    for(const mesh of [sky,river,post,fireworks]) { mesh.geometry.dispose(); mesh.material.dispose(); }
    for(const resource of [mirrored,target,probe,renderer]) resource.dispose();
  }
  // The U26c bench reads three.js's resource counts and the MSAA sample
  // count to estimate render-target memory.
  return {draw,orbit,stats,destroy,info:renderer.info,samples:target.samples};
}
