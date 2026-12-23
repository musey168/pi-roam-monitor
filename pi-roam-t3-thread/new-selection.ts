import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";
import { thread } from "./plugin.ts";

// Selections contain live sessions only. Activity, pinning and our own groups don't affect this order.
export const ByCreation = thread.selection("by-creation", {
  kinds: [SessionWorkspace], depth: "below", sort: [{ by: "madeAt", dir: "desc" }],
});
