# GitHub Pages: artifact identity and retries

Pages builds and validates current main, then uploads one artifact named
`github-pages-<workflow run ID>-<build attempt>`, retained for one day.
The dependent deploy job takes the exact artifact name, uploaded ID and source
commit from the build's outputs. It checks that the artifact is visible through
the same runner-scoped Actions toolkit lookup as deploy-pages v5, without an
extra REST permission or downloading the site. A missing name is polled for up
to 60 seconds (1 s initial delay, capped at 8 s); duplicates, ID mismatches and
API errors fail the job. The deployment action still makes its own lookup by
name, so an outage or expiration after the check can still fail deployment.

For an isolated deploy failure, rerun failed jobs while the artifact is
retained. A deploy-only retry deliberately uses that exact successful build's
outputs in the same run, not whatever happens to share a name across attempts.
A full rerun performs a fresh build and upload with a new attempt suffix. If
the artifact expired, rerun all jobs. If main has advanced, use a fresh Pages
run to publish current main; the deploy job rejects stale source rather than
rolling back the site. Neither retry requires another commit.

## Stats and billing

Keep the successful `workflow_run` trigger for both statistics producers:
their workflow-token pushes do not trigger a `push` workflow. Eight reviewed
producer runs (seven recent daily Briarhold runs and one weekly marketplace
run) each committed updates; none was a proven no-op. The success trigger can
still start Pages on a genuine no-op. Leave this unchanged until a separate
dedup check can prove the target source is already live, so it does not skip
recovery of a stats commit whose prior publication failed. Equal totals from
different rolling windows do not prove an update is redundant.

The failed upload example was 247,844,596 bytes. One-day retention is the
existing action default; it is now explicit. The storage improvement is
avoiding a second full upload for a deploy-only retry, not deleting old
artifacts or claiming a lower normal deployment cost. Check usage after rollout.

## Production verification (after integration approval)

1. Confirm the main-push run completes both jobs. Compare the build's source
   and artifact outputs with the probe log, then fetch the live site and
   confirm important pages still render.
2. If a deploy-only retry is needed, check the build was not re-run, the name
   and upload ID are unchanged, and the main revision is still current.
3. If a full retry is needed, check the suffix changes, the old upload is not
   selected, and only one new full site artifact is created. Do not rerun a
   healthy production deployment just to simulate failure.
