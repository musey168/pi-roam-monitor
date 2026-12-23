import { allOf, attention, int, marked, oneOf, plugin, unread, type SelectionDefinition } from "@earendil-works/pi-roam/v1";
import { SessionWorkspace } from "@earendil-works/pi-roam/v1/sessions";

export const thread = plugin("xingkaixin.t3-thread");
// The Coding app owns this mark. Only reference its wire name, never register it twice.
export const pin = { name: "pi.coding.pinned" };
export const disposition = thread.mark("disposition", oneOf("active", "snoozed", "settled"), "active");
export const until = thread.mark("until", int({ min: 0 }), 0);
export const seen = thread.mark("settled-through", int({ min: 0 }), 0);

function sessions(name: string, where: NonNullable<SelectionDefinition["where"]>, wakeOrder = false) {
  return thread.selection(name, {
    kinds: [SessionWorkspace], depth: "below", where,
    sort: wakeOrder ? [{ by: "mark", mark: until.name, dir: "asc" }] : [{ by: "touchedAt", dir: "desc" }],
  });
}

// Separate cursors keep old pins and wake-ups reachable even with a large inbox.
const normal = marked(disposition, "active");
const loose = marked(pin, false);
export const lists = {
  inbox: sessions("inbox", allOf(loose, normal, attention("none", "failed", "needs-you"))),
  working: sessions("working", allOf(loose, normal, attention("working"))),
  pinned: sessions("pins", marked(pin, true)),
  snoozed: sessions("snoozed", marked(disposition, "snoozed"), true),
  settled: sessions("settled", marked(disposition, "settled")),
  interrupted: sessions("interrupted", allOf(marked(disposition, "snoozed"), attention("failed", "needs-you"))),
  changed: sessions("changed", allOf(marked(disposition, "settled"), unread(seen, "touchedAt"))),
};
