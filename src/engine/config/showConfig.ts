import {segmentGraphemes,type GlyphSnapshot} from "../glyph/glyph";
import {LATIN_UNITS,type LatinUnits} from "../glyph/latinWords";
import {ENTER_IDS,EXIT_IDS,HOLD_IDS} from "../animation/effects";
import {PRESET_IDS} from "../animation/presets";
import {SCROLL_DIRECTIONS} from "../mapping/scroll";
import {effectiveTimelineMs} from "../animation/schedule";
import {WEATHER_KINDS} from "../renderer/weather";
import {CAMERA_MODES} from "../renderer/camera";
export const SCHEMA_VERSION=1; export const RENDERER_VERSION="0.5.1"; export const GLYPH_VERSION="embedded-16-v1";
export type PlaybackMode="per-char"|"whole"|"per-word"|"per-line"|"scroll";
export type ThemeId="midnight-gold"|"neon-future"|"moonlit-city"|"winter-letter"|"harbor-lights"|"minimal-noir"|"painted-night"|"starry-night";
export interface Scene{text:string;durationMs?:number;enter?:string;hold?:string;exit?:string}
export interface PlaybackConfig{mode:PlaybackMode;loop:boolean;enterMs:number;holdMs:number;exitMs:number;speed?:number;preset?:string;enter?:string;hold?:string;exit?:string;segmentSeparator?:string;scrollDirection?:string;lowMotion?:boolean;/** U7: "word" lights Latin words whole (fireworks past 8 letters); absent or "letter" = letter by letter, as every pre-U7 show */latinUnits?:LatinUnits}
export interface ShowConfig{schemaVersion:number;rendererVersion:string;glyphVersion:string;seed:number;title:string;sender?:string;/** words the writer hid in a room by the opening window */keepsake?:string;replyWindow?:"east";finale?:"city";scenes:Scene[];theme:ThemeId;city:{layout:string;buildingCount:number;textFit?:"1"};typography:{matrixSize:number;letterSpacing:number;lineSpacing:number};lighting:{brightness:number;glow:number;ambient:number};weather:{kind:string;intensity:number};camera:{mode:string;track?:"1"|"2"};playback:PlaybackConfig;aspectRatio:string;textColor?:string;glyphSnapshots?:GlyphSnapshot[]}
export function createDefaultShowConfig():ShowConfig{return{schemaVersion:SCHEMA_VERSION,rendererVersion:RENDERER_VERSION,glyphVersion:GLYPH_VERSION,seed:20261129,title:"我想你了",scenes:[{text:"我想你了♡"}],theme:"midnight-gold",city:{layout:"skyline",buildingCount:18},typography:{matrixSize:24,letterSpacing:3,lineSpacing:3},lighting:{brightness:1,glow:0.8,ambient:0.35},weather:{kind:"auto",intensity:0},camera:{mode:"auto"},playback:{mode:"scroll",loop:true,enterMs:900,holdMs:1400,exitMs:700,speed:1,preset:"romantic-letter",enter:"random-converge",hold:"breathe",exit:"fade",segmentSeparator:"",scrollDirection:"rtl",lowMotion:false},aspectRatio:"16:9"}}
export const LIMITS={textLength:500,scenes:32,matrixSize:48,buildingCount:64,titleLength:80,senderLength:32,keepsakeLength:24,phaseMs:60000,timelineMs:600000};
const themes=["midnight-gold","neon-future","moonlit-city","winter-letter","harbor-lights","minimal-noir","painted-night","starry-night"];
const modes=["per-char","whole","per-word","per-line","scroll"];
const object=(v:unknown):v is Record<string,unknown>=>v!==null&&typeof v==="object"&&!Array.isArray(v);
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==="number"&&Number.isInteger(v)&&v>=min&&v<=max;
const unit=(v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1;
const label=(v:unknown)=>typeof v==="string"&&v.trim().length>0&&v.length<=80;
const duration=(v:unknown):v is number=>integer(v,1,LIMITS.phaseMs);
export function validateShowConfigStructure(v:unknown):{ok:true;config:ShowConfig}|{ok:false;errors:string[]}{
 if(!object(v))return{ok:false,errors:["config must be object"]};
 const c=v; const e:string[]=[];
 if(c.schemaVersion!==SCHEMA_VERSION)e.push("unsupported schemaVersion");
 if(!label(c.rendererVersion)||!label(c.glyphVersion))e.push("invalid renderer/glyph version");
 if(typeof c.title!=="string"||c.title.length>LIMITS.titleLength)e.push(`title must be at most ${LIMITS.titleLength} code units`);
 if(c.finale!==undefined&&c.finale!=="city")e.push("invalid finale");
 if(c.replyWindow!==undefined&&c.replyWindow!=="east")e.push("invalid reply window");
 if(c.sender!==undefined&&(typeof c.sender!=="string"||c.sender.length>LIMITS.senderLength||/[\r\n]/.test(c.sender)))e.push("invalid sender");
 if(c.keepsake!==undefined&&(typeof c.keepsake!=="string"||c.keepsake.length>LIMITS.keepsakeLength||/[\r\n]/.test(c.keepsake)))e.push("invalid hidden words");
 if(!Array.isArray(c.scenes)||c.scenes.length===0||c.scenes.length>LIMITS.scenes)e.push(`use 1–${LIMITS.scenes} scenes`);
 else{let total=0; for(const s of c.scenes){if(!object(s)||typeof s.text!=="string"||s.text.length===0){e.push("scene text must be a nonempty string");continue;} total+=s.text.length; if(/<script|javascript:/i.test(s.text))e.push("unsafe text"); if(s.durationMs!==undefined&&!duration(s.durationMs))e.push("invalid scene duration"); if(s.enter!==undefined&&!(ENTER_IDS as string[]).includes(s.enter as string))e.push("invalid scene enter effect"); if(s.hold!==undefined&&!(HOLD_IDS as string[]).includes(s.hold as string))e.push("invalid scene hold effect"); if(s.exit!==undefined&&!(EXIT_IDS as string[]).includes(s.exit as string))e.push("invalid scene exit effect");} if(total>LIMITS.textLength)e.push(`text must be at most ${LIMITS.textLength} code units`);}
 if(typeof c.theme!=="string"||!themes.includes(c.theme))e.push("invalid theme");
 if(!object(c.city)||!label(c.city.layout)||!integer(c.city.buildingCount,1,LIMITS.buildingCount)||(c.city.textFit!==undefined&&c.city.textFit!=="1"))e.push("invalid city layout or building count");
 if(!object(c.typography)||typeof c.typography.matrixSize!=="number"||![8,16,24,32,48].includes(c.typography.matrixSize)||!integer(c.typography.letterSpacing,0,48)||!integer(c.typography.lineSpacing,0,48))e.push("invalid matrix size or spacing");
 if(!object(c.lighting)||!unit(c.lighting.brightness)||!unit(c.lighting.glow)||!unit(c.lighting.ambient))e.push("invalid lighting");
 if(!object(c.weather)||typeof c.weather.kind!=="string"||!(c.weather.kind==="auto"||(WEATHER_KINDS as readonly string[]).includes(c.weather.kind))||!unit(c.weather.intensity))e.push("invalid weather");
 if(!object(c.camera)||(c.camera.track!==undefined&&c.camera.track!=="1"&&c.camera.track!=="2")||typeof c.camera.mode!=="string"||!(c.camera.mode==="auto"||(CAMERA_MODES as readonly string[]).includes(c.camera.mode))||!label(c.aspectRatio))e.push("invalid camera or aspect ratio");
 if(!object(c.playback)||typeof c.playback.mode!=="string"||!modes.includes(c.playback.mode)||typeof c.playback.loop!=="boolean"||!duration(c.playback.enterMs)||!duration(c.playback.holdMs)||!duration(c.playback.exitMs))e.push("invalid playback mode, loop or phase duration");
 else{const pb=c.playback as Record<string,unknown>; if(pb.speed!==undefined&&!(typeof pb.speed==="number"&&Number.isFinite(pb.speed)&&pb.speed>=0.25&&pb.speed<=4))e.push("invalid playback speed"); if(pb.preset!==undefined&&!(typeof pb.preset==="string"&&(PRESET_IDS as string[]).includes(pb.preset)))e.push("invalid animation preset"); if(pb.enter!==undefined&&!(ENTER_IDS as string[]).includes(pb.enter as string))e.push("invalid enter effect"); if(pb.hold!==undefined&&!(HOLD_IDS as string[]).includes(pb.hold as string))e.push("invalid hold effect"); if(pb.exit!==undefined&&!(EXIT_IDS as string[]).includes(pb.exit as string))e.push("invalid exit effect"); if(pb.segmentSeparator!==undefined&&!(typeof pb.segmentSeparator==="string"&&pb.segmentSeparator.length<=4))e.push("invalid segment separator"); if(pb.scrollDirection!==undefined&&!(SCROLL_DIRECTIONS as string[]).includes(pb.scrollDirection as string))e.push("invalid scroll direction"); if(pb.lowMotion!==undefined&&typeof pb.lowMotion!=="boolean")e.push("invalid lowMotion flag"); if(pb.latinUnits!==undefined&&!(LATIN_UNITS as readonly unknown[]).includes(pb.latinUnits))e.push("invalid latinUnits");}
 if(typeof c.seed!=="number"||!Number.isFinite(c.seed))e.push("seed must be finite number");
 if(c.textColor!==undefined&&!(typeof c.textColor==="string"&&/^#[0-9a-fA-F]{6}$/.test(c.textColor)))e.push("invalid text color");
 if(c.glyphSnapshots!==undefined){ const gs=c.glyphSnapshots; if(!Array.isArray(gs)||gs.length>64)e.push("invalid glyph snapshots"); else{let cells=0; for(const s of gs){ if(!object(s)||typeof s.char!=="string"||s.char.length===0||s.char.length>8||![8,16,24,32,48].includes(s.size as number)||!label(s.fontId)||!label(s.glyphVersion)||!integer(s.width,1,48)||!integer(s.height,1,48)||!Array.isArray(s.data)||s.data.length!==s.width*(s.height as number)||!s.data.every((v:unknown)=>typeof v==="number"&&Number.isFinite(v)&&v>=0&&v<=1)){e.push("invalid glyph snapshot entry");break;} cells+=s.data.length; } if(cells>32768)e.push("glyph snapshots too large"); } }
 return e.length?{ok:false,errors:e}:{ok:true,config:c as unknown as ShowConfig};
}
export function validateShowConfig(v:unknown):ReturnType<typeof validateShowConfigStructure>{
 const result=validateShowConfigStructure(v);
 if(!result.ok)return result;
 const total=effectiveTimelineMs(result.config);
 if(total<=0)return{ok:false,errors:["text produces no playback segments"]};
 if(total>LIMITS.timelineMs)return{ok:false,errors:["timeline must be at most 10 minutes"]};
 return result;
}
/** Parse an "W:H" aspect-ratio label to a number; anything else (including
 * legacy/free-form labels from share links) falls back to 16:9. The result
 * is clamped to sane stage proportions. */
export function aspectRatioValue(aspect:string):number{ const m=/^(\d+(?:\.\d+)?):(\d+(?:\.\d+)?)$/.exec(aspect.trim()); if(!m)return 16/9; const w=Number(m[1]),h=Number(m[2]); if(!(w>0&&h>0))return 16/9; return Math.min(3.5,Math.max(0.3,w/h)); }
export function createTextShowConfig(base:ShowConfig,text:string):ShowConfig{
 const scenes=segmentGraphemes(text).map(ch=>({text:ch}));
 const result=validateShowConfig({...base,title:text,scenes});
 if(!result.ok)throw new Error(result.errors.join("; "));
 return result.config;
}
export function migrateShowConfig(v:unknown):ShowConfig{ // stub: only v1 known; unknown versions fall back to default with title preserved if safe
 const d=createDefaultShowConfig(); if(v&&typeof v==="object"&&(v as any).title&&typeof (v as any).title==="string") d.title=(v as any).title.slice(0,80); return d;}
