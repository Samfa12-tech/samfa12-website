import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { verifyBuildIdentity, waitForPagesArtifact } from "../.github/pages-artifact/wait-for-pages-artifact.mjs";

const id = "15544573159";
const name = "github-pages-46756199091-1";
const selected = { name, id: Number(id) };

test("waits with capped backoff only for an absent exact artifact", async () => {
  let elapsed = 0;
  let calls = 0;
  const delays = [];
  const result = await waitForPagesArtifact({
    name, id,
    now: () => elapsed,
    pause: async (ms) => { delays.push(ms); elapsed += ms; },
    listArtifacts: async () => ({
      artifacts: [
        { name: "github-pages-46756199091-2", id: Number(id) + 1 },
        { name: "github-pages-46987908109-1", id: Number(id) + 2 },
        ...(++calls === 6 ? [selected] : []),
      ],
    }),
  });
  assert.equal(result, selected);
  assert.deepEqual(delays, [1000, 2000, 4000, 8000, 8000]);
});

test("never accepts a duplicate name or a different ID", async () => {
  for (const artifacts of [[selected, selected], [{ ...selected, id: 22 }]]) {
    let calls = 0;
    await assert.rejects(
      waitForPagesArtifact({ name, id, listArtifacts: async () => { ++calls; return { artifacts }; } }),
      /Multiple Pages artifacts|does not match uploaded ID/,
    );
    assert.equal(calls, 1);
  }
});

test("uses an absolute deadline during backoff and stalled API calls", async () => {
  let elapsed = 0;
  const delays = [];
  await assert.rejects(waitForPagesArtifact({
    name, id, timeoutMs: 5500,
    now: () => elapsed,
    pause: async (ms) => { delays.push(ms); elapsed += ms; },
    listArtifacts: async () => ({ artifacts: [] }),
  }), /did not become visible within 5500 ms/);
  assert.deepEqual(delays, [1000, 2000, 2500]);
  await assert.rejects(waitForPagesArtifact({
    name, id, timeoutMs: 10, listArtifacts: () => new Promise(() => {}),
  }), /did not become visible within 10 ms/);
});

test("propagates lookup authorization and service errors rather than proceeding", async () => {
  const denied = new Error("access denied");
  let calls = 0;
  await assert.rejects(waitForPagesArtifact({
    name, id, listArtifacts: async () => { ++calls; throw denied; },
  }), (error) => error === denied);
  assert.equal(calls, 1);
});

test("full reruns use a new artifact; deploy-only retries reuse only the selected build", () => {
  const original = { name, id, runId: "46756199091", currentAttempt: "1", buildAttempt: "1" };
  assert.doesNotThrow(() => verifyBuildIdentity(original));
  assert.doesNotThrow(() => verifyBuildIdentity({ ...original, currentAttempt: "2" }));
  assert.doesNotThrow(() => verifyBuildIdentity({
    ...original, currentAttempt: "2", buildAttempt: "2", name: "github-pages-46756199091-2",
  }));
  for (const wrong of [
    { runId: "46753134023" }, { buildAttempt: "2" },
    { currentAttempt: "2", buildAttempt: "2" }, { id: "" },
    { name: "github-pages" }, { currentAttempt: "02" },
  ]) {
    assert.throws(() => verifyBuildIdentity({ ...original, ...wrong }), /not from the selected build/);
  }
});

test("workflow uses the upload identity end to end and preserves stats triggers", () => {
  const workflow = readFileSync(new URL("../.github/workflows/pages.yml", import.meta.url), "utf8");
  assert.match(workflow, /push:\s+branches:\s+- main\s+workflow_dispatch:\s+workflow_run:/);
  assert.match(workflow, /Update public marketplace statistics\s+- Update Briarhold browser statistics/);
  assert.match(workflow, /workflow_run\.conclusion == 'success'/);
  assert.match(workflow, /github-pages-\$\{GITHUB_RUN_ID\}-\$\{GITHUB_RUN_ATTEMPT\}/);
  assert.match(workflow, /artifact_id: \$\{\{ steps\.upload\.outputs\.artifact_id \}\}/);
  assert.match(workflow, /name: \$\{\{ steps\.build_identity\.outputs\.artifact_name \}\}/);
  assert.match(workflow, /deploy:\s+needs: build/);
  assert.match(workflow, /PAGES_ARTIFACT_ID: \$\{\{ needs\.build\.outputs\.artifact_id \}\}/);
  assert.match(workflow, /PAGES_ARTIFACT_NAME: \$\{\{ needs\.build\.outputs\.artifact_name \}\}/);
  assert.match(workflow, /artifact_name: \$\{\{ needs\.build\.outputs\.artifact_name \}\}/);
  assert.match(workflow, /retention-days: 1/);
  assert.doesNotMatch(workflow, /actions:\s*(read|write)/);
});
