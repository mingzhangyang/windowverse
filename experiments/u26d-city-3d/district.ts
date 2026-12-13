import * as T from "three";
import { mulberry32, type City } from "../../src/engine/city/city";
import type { SceneGeom } from "../../src/engine/renderer/sceneGeometry";
import type { FrameResult } from "../../src/engine/renderer/renderer";
import { hexToRgb } from "../../src/engine/renderer/renderMath";
import { instances } from "../u26-cinematic-city/city";
import { solidVS, solidFS } from "./materials";

export const waterY = -9;
const night = [.019,.032,.057] as const;
const amber = [2.65,1.36,.39] as const;
const red = [3.5,.123,.037] as const;
const cool = [1.17,1.91,2.47] as const;
type RGB = readonly [number,number,number];

// Unit box centred on all three axes. Shared opaque material for the
// buildings, cars, lights and panes, with one style attribute per box.
export function district(city: City, geom: SceneGeom, clear: ReadonlyMap<string,number>,
  uniforms: Record<string,T.IUniform>) {
  const {walls,panes,keys}=instances(city,geom,clear);
  const rnd=mulberry32(city.seed+"|district");
  const transforms: number[]=[];
  const styles: number[]=[];
  function box(x:number,y:number,z:number,w:number,h:number,d:number, color:RGB, kind=4) {
    transforms.push(x,y,z,w,h,d);
    styles.push(...color,kind);
  }
  const matrix=new T.Matrix4();
  const material=new T.ShaderMaterial({vertexShader:solidVS,fragmentShader:solidFS,uniforms});
  function batch() {
    const geometry=new T.BoxGeometry();
    const attr=new T.InstancedBufferAttribute(new Float32Array(styles),4);
    geometry.setAttribute("style",attr);
    const mesh=new T.InstancedMesh(geometry,material,styles.length/4);
    for(let i=0;i<mesh.count;i++){
      const j=i*6;
      matrix.makeScale(transforms[j+3]!,transforms[j+4]!,transforms[j+5]!);
      matrix.setPosition(transforms[j]!,transforms[j+1]!,transforms[j+2]!);
      mesh.setMatrixAt(i,matrix);
    }
    transforms.length=styles.length=0;
    return {mesh,attr};
  }
  function plant(x:number,y:number,z:number,w:number,d:number) {
    for(let k=0;k<3;k++) {
      const h=w*(.03+.052*rnd());
      box(x+w*(k-1)*.23,y+h/2,z,w*.176,h,d*.25,[.45,0,0],3);
    }
    box(x,y+.35,z+d*.49,w,.7,.9,amber);
  }
  // Calibrate the front row in a 1280 x 720 reference gate. Z=0 is the
  // shared plane of the letter. Each non-message plot has its own setback.
  const factor=720/(geom.horizon/.78);
  const front=(z:number)=>-(z-1)*142;
  for(let i=0;i<walls.length;i+=8) {
    const w=walls[i+2]!*factor, h=walls[i+3]!*factor;
    const x=walls[i]!*factor-640+w/2, y=(geom.horizon-walls[i+1]!)*factor-h/2;
    const z=front(walls[i+4]!);
    const kind=walls[i+7]!;
    const depth=Math.max(1,Math.min(94,w*.81));
    if(kind===3) box(x,y,z-2,3,2,3,red);
    else if(kind===2) box(x,y,z-2,1.2,h,1.2,[.27,.31,.39]);
    else {
      box(x,y,z-depth/2,w,h,depth,[rnd(),rnd(),rnd()],kind===1?2:kind===4?3:0);
      if (h>70) plant(x,y+h/2,z-depth/2,w,depth);
    }
  }
  // Surround the authored block with actual rows of buildings and cross
  // streets, preserving a view corridor both along the river and on approach.
  function tower(x:number,z:number,w:number,h:number,d:number) {
    const tone:RGB=[rnd(),rnd(),rnd()];
    const setback=rnd()<.44;
    const base=setback ? .77*h : h;
    box(x,base/2,z,w,base,d,tone,1);
    if(setback) box(x,(h+base)/2,z,w*.74,h-base,d*.8,tone,1);
    const rw=setback?w*.74:w, rd=setback?d*.8:d;
    plant(x,h,z,rw,rd);
    if(rnd()<.37) {
      const rise=h*(.025+.07*rnd());
      box(x,h+rise/2,z,rw*.59,rise,rd*.52,tone,2);
      box(x,h+rise+11,z,1.2,22,1.2,[.25,.25,.34]);
      box(x,h+rise+22,z,2.4,2,2.4,red);
    }
  }
  for(let row=0;row<10;row++) {
    for(let col=-14;col<=14;col++) {
      if(row===0 && Math.abs(col)<6) continue;
      const x=col*132+(rnd()-.5)*16, z=-60-row*165;
      const side=Math.min(1,Math.abs(x)/560);
      const h=65+rnd()**1.65*(125+side*120+row*9);
      tower(x,z,54+rnd()*53,h,64+rnd()*66);
    }
  }
  // The second bank has a gap down the centre of the opening dolly.
  for(let row=0;row<4;row++) for(let i=-11;i<=11;i++) {
    const x=i*162;
    if(x>-1150 && x< -494) continue;
    tower(x,1210+row*174,94+rnd()*43,165+298*rnd(),112);
  }
  // Two apartment rows frame a boulevard under the moving camera.
  for(let j=0;j<6;j++) {
    const z=1250+j*155;
    tower(-986,z,127,180+rnd()*228,117);
    tower(-664,z,138,205+rnd()*184,124);
  }
  box(-822,.25,1645,151,.5,955,night,5);
  for(let j=0;j<40;j++) for(const side of [-1,1]) {
    const z=1180+j*24;
    box(-822+side*35,7,z,.8,13,.8,night);
    box(-822+side*35,14,z,2,1.7,3,amber);
    box(-822+side*11,.8,z,1,.2,10,[.56,.57,.52]);
    box(-822+side*45,2,z,10,4,20,[.028,.098,.065]);
  }
  box(0,-5,-1090,5400,10,2320,night);
  box(0,-5,1820,5400,10,1430,night);
  // Paving, road markings, shop windows and a rhythm of double lamps.
  for(const shore of [70,1105]) {
    const s=shore===70 ? 1:-1;
    const z=shore-29*s;
    box(0,.25,z,4200,.5,31,[.056,.061,.085]);
    box(0,.45,shore,4230,1.35,3,[.33,.234,.132]);
    box(0,-3.6,shore+s,4230,.78,2,[.69,.318,.079]);
    for(let x=-1850;x<1850;x+=31) {
      box(x,.6,z,12,.15,.52,[.42,.376,.236]);
      const h=6+rnd()*13;
      box(x,h*.5,shore-58*s,26,h,13,[rnd(),.2,.4],6);
      box(x,h,shore-51*s,24,.87,2,rnd()>.77?cool:amber);
      box(x,6,shore-4*s,.75,12,.75,night);
      box(x,12,shore-4*s,1,.62,5,night);
      box(x,11.6,shore-6*s,1.9,1.46,2,amber);
      box(x,.91,shore,2.1,.7,1,amber);
      const tree=3+rnd()*3;
      box(x+10,tree*.55,shore-9*s,.85,tree,.9,night);
      box(x+10,tree+2,shore-9*s,tree,tree*1.41,tree,[.028,.081,.074]);
    }
  }
  for(let i=-13;i<=13;i++) {
    const x=i*132+66;
    box(x,.03,-816,15,.1,1610,[.068,.079,.12]);
    for(let j=0;j<17;j++) box(x+7,.27,-55-j*92,1,.43,41,[.89,.375,.104]);
  }
  const buildings=batch();
  for(let i=0;i<panes.length;i+=8) {
    const w=panes[i+2]!*factor,h=panes[i+3]!*factor;
    const x=panes[i]!*factor-640+w/2;
    const y=(geom.horizon-panes[i+1]!)*factor-h/2;
    box(x,y,front(panes[i+4]!)+.16,w,h,.22,night,-1);
  }
  const windows=batch();
  windows.attr.setUsage(T.DynamicDrawUsage);
  const colors=new Map<string,number[]>();
  // Keep traffic transforms local to a single vehicle for motion updates.
  const vehicleOffsets:number[]=[];
  const fleet=48;
  for(let i=0;i<fleet;i++) {
    const dir=i%2===0?1:-1;
    const z=41+dir*6;
    vehicleOffsets.push((i/2|0)*130+rnd()*76-1560);
    box(0,2,z,9,2.5,4,[.14,.108,.12]);
    box(-dir*.6,3.7,z,4.7,1.28,3,[.13,.22,.29]);
    box(dir*4.4,1.9,z,1,1.1,4.22,cool);
    box(-dir*4.4,1.9,z,1,1.1,4.22,red);
  }
  const cars=batch().mesh;
  cars.frustumCulled=false;
  cars.instanceMatrix.setUsage(T.DynamicDrawUsage);
  const original=cars.instanceMatrix.array.slice();
  box(0,1,0,60,5,17,night);
  box(0,4,0,55,1,14,[.65,.34,.13]);
  box(2,8,0,38,7,12,[.06,.085,.14]);
  for(let k=0;k<9;k++) box(-14+4*k,8,0,2.95,4,12.5,amber);
  box(-9,14,0,1,10,1,[.19,.23,.26]);
  box(-9,19,0,1.8,1.6,2,cool);
  box(-28,4,6,2,1.3,1,red);
  const ferry=batch().mesh;

  function update(frame:FrameResult,seconds:number) {
    const light=windows.attr;
    for(const [i,key] of keys.entries()) {
      const lamp=frame.lit.get(key);
      if(!lamp) {light.setXYZW(i,0,0,0,-1);continue;}
      let rgb=colors.get(lamp.color);
      if(!rgb) {rgb=hexToRgb(lamp.color).map(v=>v/255);colors.set(lamp.color,rgb);}
      const gain=panes[i*8+7] ? .34+.77*(frame.bustle??0):1.5;
      const power=lamp.isText ? -5-lamp.brightness : -1-Math.min(2.95,Math.sqrt(lamp.brightness)*gain);
      light.setXYZW(i,rgb[0]!,rgb[1]!,rgb[2]!,power);
    }
    light.needsUpdate=true;
    for(let i=0;i<fleet;i++) {
      const x=T.MathUtils.euclideanModulo(vehicleOffsets[i]!+(i%2===0?33:-27)*seconds+1560,3120)-1560;
      for(let k=0;k<4;k++) {
        const index=(i*4+k)*16+12;
        cars.instanceMatrix.array[index]=original[index]!+x;
      }
    }
    cars.instanceMatrix.needsUpdate=true;
    ferry.position.set(426-19*seconds,waterY+.55*Math.sin(seconds*1.5),254);
  }
  // Billboards are world-space lamp halos, depth-tested against the
  // branches and poles. The reflection camera sees the same light sources.
  const dots:number[]=[];
  for(const z of [65,1110]) for(let x=-1850;x<1850;x+=31) dots.push(x,11.6,z);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute("position",new T.Float32BufferAttribute(dots,3));
  const lamps=new T.Points(geometry,new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    vertexShader:`
      void main(){
        vec4 p=modelViewMatrix*vec4(position,1.);
        gl_Position=projectionMatrix*p;
        gl_PointSize=clamp(36000./(-p.z),4.,128.);
      }`,
    fragmentShader:`
      void main(){
        float d=length(gl_PointCoord-.5);
        gl_FragColor=vec4(1.34,.71,.22,exp(-10.*d)*.69+exp(-d*43.));
      }`,
  }));
  const meshes=[buildings.mesh,windows.mesh,cars,ferry];
  function dispose(){
    for(const mesh of meshes){mesh.geometry.dispose();mesh.dispose();}
    material.dispose();lamps.geometry.dispose();lamps.material.dispose();
  }
  return {meshes:[...meshes,lamps],update,dispose,ferry,windows:keys.length};
}
