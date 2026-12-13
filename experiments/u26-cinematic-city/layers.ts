import { mulberry32 } from "../../src/engine/city/city";

// Paint once per seed. Each strip has overscan for its own camera travel.
// Coordinates in the atlas use a 1280 × 720 design frame with 128px gutters.
export function paintLayers(seed: number) {
  const sheet = Object.assign(document.createElement("canvas"), { width:1536, height:768 });
  const g = sheet.getContext("2d")!;
  const random = mulberry32(seed + "|midnight-quay");
  const between = (a: number,b: number) => a + (b-a)*random();
  function rect(x: number, y: number, w: number, h: number, fill: string) {
    g.fillStyle = fill;
    g.fillRect(x,y,w,h);
  }
  function dot(x: number, y: number, r: number, fill: string) {
    g.fillStyle = fill;
    g.beginPath();
    g.arc(x,y,r,0,2*Math.PI);
    g.fill();
  }
  function glow(x: number, y: number, r: number, rgb: string, opacity: number) {
    const halo = g.createRadialGradient(x,y,0,x,y,r);
    for (const [t,a] of [[0,1],[.12,.64],[.36,.22],[1,0]] as const) {
      halo.addColorStop(t, `rgba(${rgb},${a*opacity})`);
    }
    g.fillStyle = halo;
    g.fillRect(x-r,y-r,2*r,2*r);
  }

  // Three rows of distant offices. Small districts share roof height,
  // window temperature and floor pitch. Isolated spires break the ridgeline.
  for (let row = 0; row < 3; row++) {
    for (let x = -25; x < sheet.width;) {
      const w = Math.round(between(10,38) + row*4);
      const district = .5+.5*Math.cos(x*.023+row);
      const h = Math.floor(between(120,240)+55*district-41*row);
      const y = 428-h;
      const ink = ["#48516b","#283852","#152238"][row]!;
      rect(x,y,w,h,ink);
      rect(x,y,.26*w,h,"#0516303b");
      rect(x+2,y-6,w-5,6,ink);
      if (random() < .42) {
        const mast = Math.round(between(12,43));
        rect(x+w*.5,y-mast,1,mast,ink);
        rect(x+w*.28,y-12,w*.44,12,ink);
        dot(x+w*.5,y-mast,.95,"#ff7967");
      }
      const step = between(3,5);
      const tint = random() < .43 ? "#bbdfff" : "#ffd6a1";
      for (let f = y+4; f < 424; f+=step) {
        const floor = random() ** 2;
        for (let k = 2; k < w-2; k+=3.6) {
          if (random() > .48) continue;
          g.globalAlpha = floor*between(.1,.64);
          rect(x+k,f,1.5,1.1,tint);
        }
      }
      g.globalAlpha = 1;
      x += w + Math.floor(between(-2,9));
    }
  }

  // Waterfront, measured up from y=520. Low shopfronts, awnings, trees,
  // streetlights and the coping of the sea wall all feed the reflection.
  rect(0,507,1536,13,"#101321");
  for (let x=0; x<1536;) {
    const w = Math.floor(between(16,56));
    const h = Math.floor(between(10,28));
    rect(x,508-h,w,h,"#101525");
    rect(x,507-h,w,1,"#6d5c56");
    const warm = random()>.22;
    for (let k=2;k<w-4;k+=5) {
      g.globalAlpha = between(.12,.82);
      rect(x+k,510-h,3,h-5,warm?"#ffc06c":"#8fddf8");
      rect(x+k,512-h,3,1,"#fff0c6");
    }
    g.globalAlpha = 1;
    rect(x,501,w,1.8,"#211a21");
    rect(x+1,500,w-3,.75,warm?"#d59550":"#99d6df");
    x+=w+between(1,12);
  }
  for (let x=0; x<1536; x+=between(6,19)) {
    rect(x,516,1,4,"#efad67");
    if (random()<.55) {
      const y=between(489,503);
      rect(x,y,1,512-y,"#070d17");
      for (let i=0;i<23;i++) dot(x+between(-5,5),y+between(-6,4),between(.6,3),"#080f1df2");
    }
  }
  rect(0,513,1536,.7,"#f59745");
  rect(0,515,1536,1,"#574334");
  for (let x=5;x<1536;x+=23) {
    const y = 498+3*Math.sin(x*.03);
    rect(x,y,.9,514-y,"#060c18");
    rect(x-2,y,4,.85,"#0c1624");
    glow(x,y+1,16,"255,124,33",.74);
    dot(x,y+1,1.25,"#fff1b4");
    glow(x,516,5,"255,135,43",.9);
    dot(x,516,.8,"#ffeabe");
  }

  // Near bank, y=768 at the foot of the frame. Handrail, clipped trees
  // and out-of-focus lamps frame the view without crossing the message.
  rect(0,747,1536,21,"#040911");
  rect(0,746,1536,1,"#6f5440");
  for (let x=0;x<1536;x+=44) {
    rect(x,727,2,21,"#04070d");
    rect(x,726,2,1,"#ca955f");
  }
  for (const y of [726,733,741]) rect(0,y,1536,1.8,"#080d17");
  for (const x of [97,235,1303,1446]) {
    rect(x-2,648,4,100,"#080f1a");
    rect(x-5,738,10,12,"#080f1a");
    rect(x-9,657,18,3,"#080f1a");
    rect(x-8,634,16,23,"#0a101c");
    rect(x-11,635,22,3,"#0a101c");
    rect(x-1,626,2,10,"#121521");
    glow(x,647,61,"255,142,43",.48);
    rect(x-5,639,10,16,"#ffbe60");
    rect(x-3,639,6,13,"#fff2bf");
    glow(x,647,23,"255,201,117",.52);
    glow(x,746,19,"250,155,54",.19);
  }
  // Two onlookers against the water, backlit by the right-hand lantern.
  // Drawn in silhouette with a shared, slightly leaning shoulder line.
  g.save();
  g.translate(1228,748);
  g.fillStyle = "#050a13";
  g.fill(new Path2D("M-8 0 L-6 -23 L-11 -24 Q-6 -34 -7 -43 Q-5 -46 -1 -46 L4 -46 Q10 -45 11 -37 L9 -20 L5 -20 L6 0 L2 0 L0 -18 L-4 0 Z"));
  dot(1,-50,5.9,"#070a14");
  g.fillStyle = "#080c19";
  g.fill(new Path2D("M7 0 L9 -15 L4 -15 Q10 -24 7 -34 Q6 -39 11 -41 L17 -41 Q23 -38 22 -28 L25 -15 L19 -15 L19 0 L15 0 L13 -14 L11 0 Z"));
  dot(12,-45,6.4,"#080c19");
  g.fillStyle = "#612836";
  g.fill(new Path2D("M6 -41 L17 -42 L18 -39 L15 -38 L21 -26 L18 -27 L12 -38 L7 -39 Z"));
  g.strokeStyle = "#eab370aa";
  g.lineWidth = .85;
  g.stroke(new Path2D("M13 -51 Q19 -51 18 -42 L22 -37 L24 -24 M3 -56 L7 -52"));
  g.restore();
  for (const sign of [-1,1]) {
    for (let i=0;i<145;i++) {
      const u=between(0,1);
      const x=768+sign*(686-u*202), y=746-152*(1-u)**2*random();
      const r=between(4,20);
      dot(x,y,r,"#040915ee");
      for (let j=0;j<22;j++) {
        const a=between(0,Math.PI*2);
        dot(x+r*Math.sin(a),y+r*Math.cos(a),between(1,5),random()<.06?"#45392dae":"#07111cf2");
      }
    }
  }
  return sheet;
}
