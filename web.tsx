// The monitor on the page: its one app (the three readings) and its texts.
import { defineFacet, Translations } from "@earendil-works/pi-roam/v1";
import { appView, MonitoringIcon } from "@earendil-works/pi-roam/v1/web";
import { MonitorApp } from "./contract.ts";
import { messages } from "./messages.ts";
import { MonitorAppView } from "./monitor-app.tsx";

export default defineFacet((_host, self) => {
	appView(self, {
		id: MonitorApp,
		title: messages.message("appTitle"),
		icon: MonitoringIcon,
		component: MonitorAppView,
	});
	self.contribute(Translations, messages.translations);
});
