import type { LocateAnswer, PersonId, ShareRow } from "@earendil-works/pi-roam/v1";

// A person gets an explicit maker role at creation. Agents get no such role.
// Share masks an owner's local role with their global role, even on their own sessions.
export function creationEvidence(answer: LocateAnswer, person: PersonId) {
  if (answer.kind !== "ready" || answer.placement !== "people" || answer.through !== null) return "skip";
  const { row } = answer;
  if (!direct(row, person)) return "skip";
  if (row.owner) return "check-agent";
  return row.from === null && row.by.kind === "system" && row.by.as === "maker" ? "mine" : "skip";
}

export function direct(row: ShareRow, person: PersonId) {
  return row.rowHere && row.party.kind === "person" && row.party.person === person;
}
