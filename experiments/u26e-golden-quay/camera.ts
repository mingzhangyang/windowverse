export type View = "fixed" | "film" | "orbit";
export interface Orbit { angle: number; altitude: number; radius: number }

// Rows of an orthonormal camera frame. Use the same projection for the
// shader, the shoreline and the independent image-space contrast samples.
export class Camera {
  readonly axes = new Float32Array(9);
  readonly eye = new Float32Array(3);
  readonly focal = 1100;

  move(view:View, ms:number, horizon:number, orbit:Orbit) {
    const target = horizon-360;
    let angle=0, altitude=target, radius=this.focal;
    if(view==="film") {
      const t=Math.max(0,Math.min(1,ms/15000));
      const s=Math.max(0,1-t*1.9)**2;
      angle=-.35+.66*t-.28*s;
      altitude+=222*s+29*Math.sin(t*Math.PI);
      radius+=215*s+53*t;
    } else if(view==="orbit") {
      ({angle,altitude,radius}=orbit);
    }
    const a=Math.cos(angle), b=Math.sin(angle);
    const pitch=Math.atan2(altitude-target,radius);
    const c=Math.cos(pitch), s=Math.sin(pitch);
    this.eye[0]=b*radius; this.eye[1]=altitude; this.eye[2]=a*radius;
    const m=this.axes;
    m[0]=a; m[1]=-b*s; m[2]=-b*c;
    m[3]=0; m[4]=c; m[5]=-s;
    m[6]=-b; m[7]=-a*s; m[8]=-a*c;
  }

  project(x:number,y:number,z:number) {
    const m=this.axes;
    x-=this.eye[0]!; y-=this.eye[1]!; z-=this.eye[2]!;
    const scale=this.focal/(x*m[2]!+y*m[5]!+z*m[8]!);
    return {x:scale*(x*m[0]!+z*m[6]!), y:scale*(x*m[1]!+y*m[4]!+z*m[7]!)};
  }
}
