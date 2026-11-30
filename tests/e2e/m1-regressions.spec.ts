import {test,expect} from "@playwright/test";
import type {ShowConfig} from "../../src/engine/config/showConfig";

test("system fonts render arbitrary Latin glyphs without CSS font faces",async({page})=>{
 await page.goto("/");
 const result=await page.evaluate(async()=>{
  const path="/src/engine/glyph/glyph.ts";
  const {detectFont,CanvasGlyphSource,EmbeddedGlyphSource}=await import(path);
  const status=await detectFont();const source=new CanvasGlyphSource();
  const matrices=[..."HELO"].map(c=>JSON.stringify(source.rasterize(c,16)));
  return {status:status.status,faceCount:document.fonts.size,distinct:new Set(matrices).size,allEmbeddedA:matrices.every(m=>m===JSON.stringify(new EmbeddedGlyphSource().rasterize("A",16)))};
 });
 expect(result.faceCount).toBe(0);expect(result.status).toBe("loaded");expect(result.distinct).toBe(4);expect(result.allEmbeddedA).toBe(false);
});

test("replay and city edits keep shared scenes and paused resize repaints",async({page})=>{
 await page.goto("/");
 const shared=await page.evaluate(async()=>{
  const configPath="/src/engine/config/showConfig.ts",codecPath="/src/sharing/codec/codec.ts";
  const {createDefaultShowConfig}=await import(configPath);const {encodeShowConfig}=await import(codecPath);
  const c:ShowConfig=createDefaultShowConfig();c.title="Canonical title";c.scenes=[{text:"HE",durationMs:2000,enter:"fade-in"},{text:"LO",durationMs:3000,hold:"static",exit:"morph"}];c.playback.mode="whole";c.city.layout="continuous-group";
  return encodeShowConfig(c);
 });
 await page.goto("/#s="+encodeURIComponent(shared));await page.reload();
 await expect(page.locator("#mode")).toContainText("Player mode");
 await expect(page.locator("#unit")).not.toHaveText("");
 await page.locator("#replay").click();await page.locator("#layout").selectOption("twin-towers");
 await expect(page.locator("#layoutNow")).toContainText("twin-towers");
 await page.locator("#pause").click();const before=await page.locator("#unit").textContent();
 const oldWidth=await page.locator("#stage").evaluate((c:HTMLCanvasElement)=>c.width);
 await page.setViewportSize({width:640,height:800});
 await expect.poll(()=>page.locator("#stage").evaluate((c:HTMLCanvasElement)=>c.width)).not.toBe(oldWidth);
 await expect.poll(()=>page.locator("#stage").evaluate((c:HTMLCanvasElement)=>c.getContext("2d")!.getImageData(0,0,1,1).data[3])).toBe(255);
 await expect(page.locator("#unit")).toHaveText(before!);
 await page.locator("#share").click();await expect(page.locator("#status")).toContainText("#s=");
 const url=(await page.locator("#status").textContent())!;
 const decoded=await page.evaluate(async(url)=>{const path="/src/sharing/codec/codec.ts";const {decodeShowConfig}=await import(path);return decodeShowConfig(decodeURIComponent(url.split("#s=")[1]!));},url);
 expect(decoded.scenes).toEqual([{text:"HE",durationMs:2000,enter:"fade-in"},{text:"LO",durationMs:3000,hold:"static",exit:"morph"}]);expect(decoded.playback.mode).toBe("whole");expect(decoded.title).toBe("Canonical title");
});
