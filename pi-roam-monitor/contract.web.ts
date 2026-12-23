// The monitor plugin's web contract: the token of its session side pane, so another page part can open it.
import { plugin } from "@earendil-works/pi-roam/v1/web";

/** The plugin's names on the page: its side entry's token. */
const monitorWeb = plugin("musey.monitor");

/**
 * The monitor pane, a side entry of `SessionParts`: this Mac and the Aliyun Token Plan, no piece of the address
 * (`~side/musey.monitor.pane`).
 */
export const MonitorPane = monitorWeb.sidePart<undefined>("pane");
