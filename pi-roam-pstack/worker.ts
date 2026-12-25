// Worker facet for musey.pstack: one prompt section that routes non-trivial coding work through pstack's
// poteto-mode skill, the Pi substitute for Cursor's Custom Mode. No tools, no state.
import { defineFacet } from "@earendil-works/pi-roam/v1";
import { defineExtension, section } from "@earendil-works/pi-roam/v1/worker";
import { HarnessPlugins } from "@earendil-works/pi-roam/v1/worker/harness";
import { pstack } from "./plugin.ts";

/** Where the pstack Pi fork keeps its skills on this machine. */
const PSTACK = "~/.config/pi/skills/pstack-pi";

export const ROUTER = [
  "pstack (Pi)：碰到以下任意一种编程任务，先读并遵循 " + PSTACK + "/skills/poteto-mode/SKILL.md（它和随后的技能会带你读它的 Pi 适配说明），再动手：",
  "- 改动涉及一个以上文件，或改了别的文件会调用的签名",
  "- 涉及设计或架构取舍",
  "- 原因不明的 bug，或性能问题",
  "其他任务（单文件小改、提问、一行改动）直接做，并在真实产物上验证。",
  "用户点名了具体 pstack 技能（tdd、architect、how、why、arena、interrogate、unslop 等）时，直接读 " + PSTACK + "/skills/<name>/SKILL.md 并遵循；其余技能用 @名字 调用。",
  "用户指令（AGENTS.md、直接要求）优先于本段。",
].join("\n");

export default defineFacet((_host, self) => {
  self.contribute(HarnessPlugins, [
    defineExtension({
      name: pstack.id("router"),
      sections: [section("pstack", () => ROUTER)],
    }),
  ]);
});
