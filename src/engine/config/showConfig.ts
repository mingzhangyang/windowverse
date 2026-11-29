
export const SCHEMA_VERSION=1; export const RENDERER_VERSION="0.1.0"; export const GLYPH_VERSION="embedded-16-v1";
export type PlaybackMode="per-char"|"whole"|"per-word"|"per-line"|"scroll";
export type ThemeId="midnight-gold"|"neon-future"|"moonlit-city"|"winter-letter"|"harbor-lights"|"minimal-noir";
export interface Scene{text:string;durationMs?:number}
export interface ShowConfig{schemaVersion:number;rendererVersion:string;glyphVersion:string;seed:number;title:string;scenes:Scene[];theme:ThemeId;city:{layout:string;buildingCount:number};typography:{matrixSize:number;letterSpacing:number;lineSpacing:number};lighting:{brightness:number;glow:number;ambient:number};weather:{kind:string;intensity:number};camera:{mode:string};playback:{mode:PlaybackMode;loop:boolean;enterMs:number;holdMs:number;exitMs:number};aspectRatio:string}
export function createDefaultShowConfig():ShowConfig{return{schemaVersion:SCHEMA_VERSION,rendererVersion:RENDERER_VERSION,glyphVersion:GLYPH_VERSION,seed:20261129,title:"我想你了",scenes:[{text:"我"},{text:"想"},{text:"你"},{text:"了"},{text:"♡"}],theme:"midnight-gold",city:{layout:"skyline",buildingCount:18},typography:{matrixSize:16,letterSpacing:2,lineSpacing:2},lighting:{brightness:1,glow:0.8,ambient:0.35},weather:{kind:"clear",intensity:0},camera:{mode:"slow-zoom-out"},playback:{mode:"per-char",loop:true,enterMs:900,holdMs:1400,exitMs:700},aspectRatio:"16:9"}}
export const LIMITS={textLength:500,scenes:32,matrixSize:48,buildingCount:64,titleLength:80};
export function validateShowConfig(v:unknown):{ok:true;config:ShowConfig}|{ok:false;errors:string[]}{
 if(!v||typeof v!=="object")return{ok:false,errors:["config must be object"]};
 const c=v as ShowConfig; const e:string[]=[];
 if(c.schemaVersion!==SCHEMA_VERSION)e.push(`unsupported schemaVersion ${String(c.schemaVersion)}`);
 if(typeof c.title!=="string"||c.title.length>LIMITS.titleLength)e.push("title too long");
 if(!Array.isArray(c.scenes)||c.scenes.length===0||c.scenes.length>LIMITS.scenes)e.push("scenes count out of range");
 else{let total=0; for(const s of c.scenes){if(typeof s.text!=="string")e.push("scene text must be string"); else total+=s.text.length; if(/<script|javascript:/i.test(s.text))e.push("unsafe text");} if(total>LIMITS.textLength)e.push("text too long");}
 if(!c.typography||c.typography.matrixSize>LIMITS.matrixSize||c.typography.matrixSize<8)e.push("matrix size out of range");
 if(!c.city||c.city.buildingCount>LIMITS.buildingCount||c.city.buildingCount<1)e.push("building count out of range");
 if(typeof c.seed!=="number"||!Number.isFinite(c.seed))e.push("seed must be finite number");
 return e.length?{ok:false,errors:e}:{ok:true,config:c};
}
export function migrateShowConfig(v:unknown):ShowConfig{ // stub: only v1 known; unknown versions fall back to default with title preserved if safe
 const d=createDefaultShowConfig(); if(v&&typeof v==="object"&&(v as any).title&&typeof (v as any).title==="string") d.title=(v as any).title.slice(0,80); return d;}
