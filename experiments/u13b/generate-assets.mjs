// Original offline artwork for the U13b image-pipeline experiment (not AI-generated).
// Run: node experiments/u13b/generate-assets.mjs
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { join } from "node:path";
function generateArtwork() {
  const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
  const mix=(a,b,t)=>a+(b-a)*t;
  const smooth=t=>t*t*(3-2*t);
  function hash(x,y,s=0){let h=Math.imul(x+71,374761393)^Math.imul(y+131,668265263)^Math.imul(s+1,1274126177);h=Math.imul(h^(h>>>13),1274126177);return ((h^(h>>>16))>>>0)/4294967296;}
  function noise(x,y,s){let i=Math.floor(x),j=Math.floor(y),u=smooth(x-i),v=smooth(y-j);return mix(mix(hash(i,j,s),hash(i+1,j,s),u),mix(hash(i,j+1,s),hash(i+1,j+1,s),u),v);}
  const u32=n=>[(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255];
  function chunk(name,bytes){const type=Array.from(name,c=>c.charCodeAt(0));let crc=0xffffffff;for(const b of [...type,...bytes]){crc^=b;for(let k=0;k<8;k++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return [...u32(bytes.length),...type,...bytes,...u32((crc^0xffffffff)>>>0)];}
  // Single fixed-Huffman DEFLATE block, greedy previous-match LZ77; zlib wrapper.
  function zlib(data){const out=[0x78,0x01];let acc=0,n=0;const bits=(v,k)=>{acc|=v<<n;n+=k;while(n>=8){out.push(acc&255);acc>>>=8;n-=8;}};const rev=(v,k)=>{let r=0;while(k--){r=(r<<1)|(v&1);v>>>=1;}return r;};const lit=v=>{if(v<144)bits(rev(0x30+v,8),8);else if(v<256)bits(rev(0x190+v-144,9),9);else if(v<280)bits(rev(v-256,7),7);else bits(rev(0xc0+v-280,8),8);};
    const lb=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258],le=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0],db=[1,2,3,4,5,7,9,13,17,25,33,49,65,97,129,193,257,385,513,769,1025,1537,2049,3073,4097,6145,8193,12289,16385,24577],de=[0,0,0,0,1,1,2,2,3,3,4,4,5,5,6,6,7,7,8,8,9,9,10,10,11,11,12,12,13,13];
    const last=new Int32Array(65536).fill(-1);const key=i=>((data[i]*251+data[i+1])*251+data[i+2])&65535;
    bits(1,1);bits(1,2);
    for(let i=0;i<data.length;){let len=0,dist=0;if(i+2<data.length){const k=key(i),p=last[k];last[k]=i;if(p>=0&&i-p<=32768){const max=Math.min(258,data.length-i);while(len<max&&data[p+len]===data[i+len])len++;dist=i-p;}}
      if(len>=3){let j=lb.length-1;while(lb[j]>len)j--;lit(257+j);bits(len-lb[j],le[j]);j=db.length-1;while(db[j]>dist)j--;bits(rev(j,5),5);bits(dist-db[j],de[j]);for(let k=1;k<len&&i+k+2<data.length;k++)last[key(i+k)]=i+k;i+=len;}else{lit(data[i]);i++;}}
    lit(256);if(n)out.push(acc&255);let a=1,b=0;for(const v of data){a=(a+v)%65521;b=(b+a)%65521;}out.push(...u32((b<<16)|a));return out;
  }
  function png(w,h,palette,pixels){const scan=new Uint8Array((w+1)*h);for(let y=0;y<h;y++)scan.set(pixels.subarray(y*w,(y+1)*w),y*(w+1)+1);const head=[...u32(w),...u32(h),8,3,0,0,0];return Uint8Array.from([137,80,78,71,13,10,26,10,...chunk("IHDR",head),...chunk("PLTE",palette.flatMap(p=>p.slice(0,3))),...chunk("tRNS",palette.map(p=>p[3]??255)),...chunk("IDAT",zlib(scan)),...chunk("IEND",[])]);}
  const files={};
  function add(name,w,h,palette,pixels){files[name]={width:w,height:h,bytes:png(w,h,palette,pixels)};}
  // No celestial objects or city baked into the sky: existing seeded moon,
  // stars and animated cloud sprites remain in the live engine.
  {const w=1024,h=512,p=[],px=new Uint8Array(w*h);
    for(let k=0;k<4;k++)for(let i=0;i<48;i++){let t=i/47;let a=k/3;p.push([Math.round(3+33*t+13*a*t),Math.round(7+39*t+3*a*t),Math.round(19+49*t-7*a*t),255]);}
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){const u=x/(w-1),v=y/(h-1);const cloud=noise(u*5.4,v*21,17)*.62+noise(u*13,v*55,22)*.26+noise(u*32,v*110,5)*.12;
      const band=Math.exp(-(((v-.50)/.14)**2))*.15+Math.exp(-(((v-.79)/.17)**2))*.27;
      const wisps=Math.max(0,cloud-.34)*band;const glow=Math.exp(-(((u-.47)/.35)**2))*Math.pow(v,4.3)*.26;
      const level=clamp(Math.round((Math.pow(v,1.47)*.80+wisps+glow)*47+(hash(x,y,9)-.5)*.95),0,47);
      const warm=clamp(Math.round(glow*10+wisps*3+(hash(x,y,18)-.5)*.7),0,3);px[y*w+x]=warm*48+level;}
    add("sky.png",w,h,p,px);
  }
  function skyline(name,w,h,tier){const p=tier===0?[[0,0,0,0],[36,48,67,151],[42,53,72,162],[50,58,73,145],[61,62,72,115],[99,91,86,85]]:[[0,0,0,0],[9,17,31,240],[13,23,39,239],[18,28,45,230],[32,40,54,210],[138,113,76,157],[205,168,109,150]];const px=new Uint8Array(w*h);const rect=(x,y,ww,hh,c)=>{for(let j=Math.max(0,Math.floor(y));j<Math.min(h,Math.ceil(y+hh));j++)for(let i=Math.max(0,Math.floor(x));i<Math.min(w,Math.ceil(x+ww));i++)px[j*w+i]=c;};
    let x=-15,i=0;while(x<w){let v=hash(i,tier,101),bw=Math.round(19+hash(i,12,tier)*51),profile=.55+.25*Math.sin((x/w)*Math.PI*3+.8)+.18*Math.cos((x/w)*Math.PI*7);let bh=Math.round(h*(.18+.65*v)*profile+(i%11===6?h*.18:0));bh=clamp(bh,15,h-13);const top=h-bh,col=1+Math.floor(hash(i,13,tier)*3);
      rect(x,top,bw,bh,col);if(i%4===1||i%7===0){rect(x+bw*.17,top-bh*.09,bw*.66,bh*.10,col);rect(x+bw*.33,top-bh*.15,bw*.34,bh*.08,col);}if(i%9===3){rect(x+bw*.49,top-bh*.18,1,bh*.18,col);}
      if(tier===1){rect(x+bw-2,top+2,2,bh-2,4);for(let row=top+8;row<h-5;row+=9)for(let k=x+5;k<x+bw-4;k+=7)if(hash(k,row,i)>.965)rect(k,row,1.5,1.4,hash(k,row,3)>.8?6:5);}
      x+=Math.max(13,bw-Math.round(hash(i,3,tier)*8));i++;}
    add(name,w,h,p,px);}
  skyline("far.png",1536,192,0);skyline("near.png",1536,256,1);
  function tile(name,w,h,water){const p=[];for(let i=0;i<31;i++){let v=i-15;p.push(v<0?[0,0,0,Math.round(-v*(water?2.6:3.7))]:[water?160:220,water?190:213,water?210:192,Math.round(v*(water?2.3:3.2))]);}const px=new Uint8Array(w*h);for(let y=0;y<h;y++)for(let x=0;x<w;x++){let a=x/w*Math.PI*2,b=y/h*Math.PI*2;let v=water?(Math.sin(b*8+.6*Math.sin(a*2))*.30+Math.sin(b*15+Math.sin(a*3+b*2))*.18+Math.sin(b*4-a*2)*.16+Math.sin(a*5+b*3)*.10)*(0.65+.35*Math.cos(a*3+b*2)):(Math.sin(a*5+b*2)*.20+Math.cos(a*13-b*7)*.14+Math.sin(a*23+b*19)*.12+Math.cos(a*3-b*11)*.24+Math.sin(a*31-b*29)*.10);px[y*w+x]=clamp(Math.round(15+v*15),0,30);}add(name,w,h,p,px);}
  tile("wall.png",128,128,false);tile("water.png",128,64,true);
  return files;
}
const dir=fileURLToPath(new URL("./assets/",import.meta.url));
for(const [name,asset] of Object.entries(generateArtwork()))writeFileSync(join(dir,name),asset.bytes);
