// Page facet for musey.zh: Simplified Chinese catalogs for installed community plugins, plus their titles and
// descriptions on the Plugins page. Prompts, tool descriptions and logs stay English (Pi's rule).
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { PluginTexts, type PluginTextsEntry } from "@earendil-works/pi-roam/v1/web";
import { automations } from "./automations.ts";
import { tasks } from "./tasks.ts";

export const pluginTexts: PluginTextsEntry = {
	locale: "zh-Hans",
	plugins: {
		"superdao.automations": {
			title: "自动化",
			description: "定时、webhook 或文件夹监视来启动或唤醒会话：每次运行让 agent 执行一段指令。",
		},
		"powerpack.tasks": {
			title: "任务清单",
			description: "会话里的协作任务清单：侧边面板、实时更新，压缩上下文后自动带摘要。",
		},
		"thurstonsand.sessions": {
			title: "Pi 会话检索",
			description: "单人 Pi 用：每个 agent 可搜索和回忆所有已索引的会话（含私有会话和子代理），还能用简报开新会话。",
		},
		"fu5ha.web-access": {
			title: "联网访问",
			description: "给 agent 的网页搜索和读页工具，由 pi-web-access 在工作的机器上运行。",
		},
	},
};

export default defineFacet((_host, self) => {
	self.contribute(Translations, [automations, tasks]);
	self.contribute(PluginTexts, [pluginTexts]);
});
