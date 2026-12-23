// The monitor on the page: its session side pane (this Mac and the Aliyun Token Plan) and its texts.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { MonitoringIcon } from "@earendil-works/pi-roam/v1/web";
import { SessionParts, sidePart } from "@earendil-works/pi-roam/v1/web/transcript";
import { MonitorPane } from "./contract.web.ts";
import { messages } from "./messages.ts";
import { MonitorPaneView } from "./monitor-pane.tsx";

export default defineFacet((_host, self) => {
	self.contribute(SessionParts, [
		sidePart({
			token: MonitorPane,
			title: messages.message("paneTitle"),
			icon: MonitoringIcon,
			component: MonitorPaneView,
		}),
	]);
	self.contribute(Translations, messages.translations);
});
