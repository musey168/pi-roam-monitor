import assert from "node:assert/strict";
import test from "node:test";
import { personPaths, PullCalls, recentPaths, PULL_LIMIT, PULL_PATH } from "../pr-links.ts";

const url = "https://github.com/Some-Org/.github/pull/84";
const path = "some-org/.github/pull/84";

test("canonical GitHub links only, without queries, fragments, subpages or duplicate spellings", () => {
  assert.deepEqual(personPaths(`见：[PR](${url}?token=secret#issuecomment-5) ${url.toLowerCase()}/files, <https://github.com/other/repo/pull/84>.`),
    [path, "other/repo/pull/84"]);
  assert.deepEqual(personPaths(`链接：${url}。`), [path]);
});

test("no host confusion, credentials, dot traversal, odd schemes or malformed numbers", () => {
  const bad = ["http://github.com/a/b/pull/2", "https://github.com.evil.test/a/b/pull/2",
    "https://secret@github.com/a/b/pull/2", "https://github.com/a/../pull/2", "https://github.com/a/b/pull/0",
    "https://github.com/a/ghp_secret/pull/2", `${url}abc`, `javascript:${url}`, `https://example.test/?to=${url}`];
  for (const link of bad) assert.deepEqual(personPaths(link), [], link);
  const allowed = new RegExp(PULL_PATH);
  assert.equal(allowed.test(path), true);
  for (const unsafe of ["../a/pull/1", "a/../pull/1", "//other.host", `${path}?t=aaa`, `${path}#secret`]) {
    assert.equal(allowed.test(unsafe), false);
  }
});

test("bounded, ordered, distinct results", () => {
  const many = Array.from({ length: 90 }, (_, i) => `o/r/pull/${i + 1}`);
  const paths = personPaths(many.map(value => `https://github.com/${value}`).join(" "));
  assert.deepEqual(paths, many.slice(0, PULL_LIMIT));
  assert.deepEqual(recentPaths([paths[1], ...paths]), [paths[1], paths[0], ...paths.slice(2)]);
});

test("bash calls count only on matching success, once, without interpreting shell code", () => {
  const calls = new PullCalls();
  calls.start("1:A", "gh pr create --fill");
  calls.start("2:A", `gh pr merge '${url}' --squash`);
  assert.equal(calls.finish("2:A", false, ""), path);
  assert.equal(calls.finish("1:A", false, `warning\n${url}\n`), path);
  assert.equal(calls.finish("1:A", false, url), undefined);
  for (const cmd of ["gh pr list", `gh pr view ${url}`, `gh pr comment 84 --body ${url}`, `echo gh pr close ${url}`,
    `gh pr create && echo ${url}`, `gh pr create\necho ${url}`, "gh pr merge 84"]) {
    calls.start("1:B", cmd);
    assert.equal(calls.finish("1:B", false, url), undefined, cmd);
  }
  calls.start("1:C", `gh pr close ${url}`);
  assert.equal(calls.finish("1:C", true, url), undefined);
});
