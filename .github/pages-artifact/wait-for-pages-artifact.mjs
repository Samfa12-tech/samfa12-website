// Keep this on the runner-scoped list used by actions/deploy-pages@v5.
// Supplying findBy would switch the toolkit to the public REST API.
import { setTimeout as sleep } from "node:timers/promises";

const digits = (value) => typeof value === "string" && /^[1-9][0-9]*$/.test(value);

export function verifyBuildIdentity({ runId, currentAttempt, buildAttempt, name, id }) {
  if (![runId, currentAttempt, buildAttempt, id].every(digits)
      || BigInt(buildAttempt) > BigInt(currentAttempt)
      || name !== `github-pages-${runId}-${buildAttempt}`) {
    throw new Error("Pages artifact identity is not from the selected build of this workflow run.");
  }
}

async function within(promise, milliseconds, error) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => { timer = setTimeout(() => reject(error), milliseconds); }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function waitForPagesArtifact({
  listArtifacts, name, id, timeoutMs = 60_000, pause = sleep,
  now = () => performance.now(), log = () => {},
}) {
  const deadline = now() + timeoutMs;
  const expired = new Error(`Pages artifact ${name} (ID ${id}) did not become visible within ${timeoutMs} ms. Retry the deploy job if the artifact has not expired, otherwise rerun all jobs.`);
  let delay = 1_000;
  for (;;) {
    const remaining = deadline - now();
    if (remaining <= 0) throw expired;
    const { artifacts } = await within(listArtifacts(), remaining, expired);
    if (!Array.isArray(artifacts)) throw new Error("Pages artifact lookup returned invalid metadata.");
    const matching = artifacts.filter((artifact) => artifact.name === name);
    if (matching.length > 1) throw new Error(`Multiple Pages artifacts have the exact name ${name}; refusing to deploy.`);
    if (matching.length === 1) {
      if (String(matching[0].id) !== id) throw new Error(`Pages artifact ${name} exists but does not match uploaded ID ${id}; refusing to deploy.`);
      return matching[0];
    }
    log(`Waiting for uploaded Pages artifact ${name} (ID ${id})`);
    const budget = deadline - now();
    if (budget <= 0) throw expired;
    await pause(Math.min(delay, budget));
    delay = Math.min(delay * 2, 8_000);
  }
}

export async function checkRunnerArtifact({ env = process.env, log = console.log }) {
  const name = env.PAGES_ARTIFACT_NAME;
  const id = env.PAGES_ARTIFACT_ID;
  verifyBuildIdentity({
    runId: env.GITHUB_RUN_ID,
    currentAttempt: env.GITHUB_RUN_ATTEMPT,
    buildAttempt: env.PAGES_BUILD_ATTEMPT,
    name, id,
  });
  if (env.PAGES_BUILD_ATTEMPT !== env.GITHUB_RUN_ATTEMPT) {
    log(`Deploy-only retry: using the exact output of build attempt ${env.PAGES_BUILD_ATTEMPT} in this run.`);
  }
  const { DefaultArtifactClient } = await import("@actions/artifact");
  const client = new DefaultArtifactClient();
  await waitForPagesArtifact({ listArtifacts: () => client.listArtifacts(), name, id, log });
  log(`Verified uploaded Pages artifact ${name} (ID ${id})`);
}
