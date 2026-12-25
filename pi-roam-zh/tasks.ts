// zh-Hans catalog for powerpack.tasks (Task list).
import type { Translation } from "@earendil-works/pi-roam/v1";

export const tasks: Translation = {
	namespace: "powerpack.tasks",
	locale: "zh-Hans",
	messages: {
		kindTitle: "任务清单",
		viewTitle: "任务",
		paneTitle: "任务",
		openCommand: "打开任务",
		tickRead: "查看任务",
		tickWrite: "编辑任务",
		emptyList: "还没有任务。",
		emptySession: "本会话还没有任务清单。",
		createList: "创建任务清单",
		addPlaceholder: "添加任务…",
		addButton: "添加",
		clearList: "清空",
		hideDone: "隐藏已完成",
		showDone: "显示已完成",
		statusPending: "待办",
		statusInProgress: "进行中",
		statusCompleted: "已完成",
		statusBlocked: "已阻塞",
		statusCancelled: "已取消",
		priorityHigh: "高",
		priorityMedium: "中",
		priorityLow: "低",
		advance: "下一步",
		block: "阻塞",
		unblock: "解除阻塞",
		cancel: "取消",
		restore: "恢复",
		remove: "删除",
		headerBadge: (done: number, total: number) => `已完成 ${done}/${total}`,
		emptyContent: "任务内容不能为空。",
		tooManyItems: "任务清单最多 64 项。",
		duplicateId: (id: string) => `重复的任务编号 “${id}”。`,
		missingItem: (id: string) => `没有找到任务 “${id}”。`,
		cardUpdated: "已更新任务清单",
		cardRead: "已读取任务清单",
		cardSummary: (count: number, place: "first" | "later") =>
			place === "first"
				? count === 1
					? "已更新任务清单"
					: `已更新任务清单 ${count} 次`
				: count === 1
					? "更新了任务清单"
					: `更新了任务清单 ${count} 次`,
	} as never,
};
