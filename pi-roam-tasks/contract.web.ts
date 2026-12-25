// Page contract for musey.tasks: side pane token so any view can open the session's Tasks pane.

import { plugin } from "@earendil-works/pi-roam/v1/web";

const tasksWeb = plugin("musey.tasks");

/** Token for the session's Tasks side pane (`useSessionSide().open(TasksPane)`). */
export const TasksPane = tasksWeb.sidePart<undefined>("pane");
