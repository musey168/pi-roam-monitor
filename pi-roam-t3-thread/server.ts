import { defineFacet } from "@earendil-works/pi-roam/v1";
import { serveMarks, serveSelections } from "@earendil-works/pi-roam/v1/server";
import { disposition, lists, seen, until } from "./plugin.ts";
import { ByCreation } from "./new-selection.ts";
import { servePulls } from "./pr-server.ts";

export default defineFacet(host => {
  serveMarks(host, [disposition, seen, until]);
  serveSelections(host, [...Object.values(lists), ByCreation]);
  servePulls(host);
});
