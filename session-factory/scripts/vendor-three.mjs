// Paseo 只提供 react、react-native、zod 和 SDK；three 需要预先打成插件目录里的单个文件。
import {build} from "esbuild";
import {writeFile} from "node:fs/promises";
await writeFile("client/vendor/three-entry.tmp.js", [
  'export * from "three";',
  'export {OrbitControls} from "three/examples/jsm/controls/OrbitControls.js";',
  'export {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";',
].join("\n"));
await build({entryPoints: ["client/vendor/three-entry.tmp.js"], outfile: "client/vendor/three.js", bundle: true, format: "esm", platform: "neutral", target: "es2020", minify: true, legalComments: "eof"});
await writeFile("client/vendor/three.d.ts", [
  "// 类型来自 @types/three；运行时代码在 three.js（scripts/vendor-three.mjs 生成）。",
  'export * from "three";',
  'export {OrbitControls} from "three/examples/jsm/controls/OrbitControls.js";',
  'export {RoundedBoxGeometry} from "three/examples/jsm/geometries/RoundedBoxGeometry.js";',
  "",
].join("\n"));
const {rm} = await import("node:fs/promises");
await rm("client/vendor/three-entry.tmp.js");
console.log("client/vendor/three.js generated");
