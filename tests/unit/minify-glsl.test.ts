import { describe, expect, it } from "vitest";
import { minifyGlsl, minifyShaderModule } from "../../build/minifyGlsl";

describe("GLSL minifier for the world renderer's chunk", () => {
  it("drops comments and layout, keeps directives and line breaks", () => {
    expect(minifyGlsl("#version 300 es\n#define  A (1. + x)\n  // note\n  float a = b - -c; // why\n\n  if(a<1. && b>2.) c = vec2( a, b );\n"))
      .toBe("#version 300 es\n#define  A (1. + x)\nfloat a=b - -c;\nif(a<1. && b>2.)c=vec2(a,b);\n");
  });

  it("touches template literals only, whatever surrounds them", () => {
    const code = [
      "// a `quoted` word // stays",
      'const s = "a  `  b", t = \'// no\'; /* ` */',
      "const glsl = `",
      "  float a = ${k > 0 ? `x // gone\n  + y` : \"  z\"} * 2.; // gone",
      "  float b;`;",
      "const n = a  /  b;",
    ].join("\n");
    expect(minifyShaderModule(code)).toBe([
      "// a `quoted` word // stays",
      'const s = "a  `  b", t = \'// no\'; /* ` */',
      "const glsl = `",
      "float a=${k > 0 ? `x\n+ y` : \"  z\"}*2.;",
      "float b;`;",
      "const n = a  /  b;",
    ].join("\n"));
  });
});
