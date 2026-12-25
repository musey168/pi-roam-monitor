// The plugin's texts people read: every label on the monitor pane and the refusal of a caller who is not a person.
// The pane is Simplified Chinese whatever the Pi's language, so the English catalog repeats the same texts. Pi names
// Simplified Chinese `zh-Hans`; contributing a bare `zh` makes Pi's locale matching choose it for every plugin.

import { monitorPlugin } from "./plugin.ts";

const zh = {
	paneTitle: "监控",
	noPerson: "监控只有登录的人能看。",
	overallHealth: "整体状态",
	healthOk: "正常",
	healthWarn: "警告",
	healthCritical: "严重",
	sampling: "正在采集…",
	updatedAt: (time: string) => `更新于 ${time}`,
	time: (name: string, time: string) => `${name} ${time}`,
	staleError: (error: string) => `数据过期：${error}`,
	staleSince: (error: string, time: string) => `数据过期：${error}（上次成功 ${time}）`,
	dash: "—",

	localTitle: "本机",
	hostname: "主机名",
	osVersion: "macOS",
	uptime: "运行时间",
	lanIps: "内网 IP",
	lanIpsNone: "无",
	cpu: "CPU",
	cpuCores: (cores: number) => `${cores} 核`,
	memory: "内存",
	swap: "交换分区",
	disks: "磁盘",
	network: "网络",
	netDown: "下行",
	netUp: "上行",
	gpu: "GPU",
	gpuNone: "无数据",
	gpuActive: (percent: string) => `活跃 ${percent}`,
	gpuPower: (power: string) => `功耗 ${power}`,
	trend: "最近 1 小时",
	cpuLegend: "CPU",
	memLegend: "内存",
	ofTotal: (used: string, total: string) => `${used} / ${total}`,

	tokenPlanTitle: "阿里云 Token Plan",
	tokenPlanShort: "Token Plan",
	monthUsed: "本月已用",
	resetTime: "重置时间",
	resetNone: "未知",
	quotaData: "配额数据",
	quotaYes: "有",
	quotaNo: "无",

	usageTitle: "阿里云 Token Plan 用量",
	usageShort: "用量",
	totalTokens: "总 Token 数 · 近 7 天",
	cacheHitRate: "缓存命中率",
	cacheHitDetail: (cached: string, input: string) => `缓存/总输入 token：${cached} / ${input}`,
	dailyUsage: "每日用量",
	cachedLegend: "缓存输入",
	uncachedLegend: "未缓存输入",
	outputLegend: "输出",
	usageEmpty: "暂无用量数据",
};

export const messages = monitorPlugin.messages({ "zh-Hans": zh, en: zh });
