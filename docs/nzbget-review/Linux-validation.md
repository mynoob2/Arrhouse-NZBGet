# Arrhouse NZBGet regression comparison

**No reproducible patch-only failure was found.** The suite remains red on both revisions. No application code or test assertions were changed during this follow-up. The locally generated ZIP uses Linux line endings. The patch is unchanged.

| Full run | Passed | Failed | Skipped | Files | Duration |
|---|---:|---:|---:|---:|---:|
| Clean v1.0.48 | 324 | 46 | 0 | 33 | 538.36 s |
| NZBGet patch | 329 | 47 | 0 | 34 | 530.60 s |

## What changed

- Matched by file and full test name, 323 existing tests passed in both runs and 46 failed in both. No existing tests were missing. All six new tests in `tests/nzbget.test.ts` passed.
- The only changed result among the 370 existing tests was `tests/gaps.test.ts:83`, which checks duplicate show names on Home. In the full run, Chromium crashed on the patched page during navigation before the assertion. Running the identical test separately with the same Chromium mode reversed the result. Clean timed out and patched passed. Both passed with single-process Chromium. This points to browser instability, with no reproducible difference attributable to the patch.
- Both revisions passed all 99 tests in `tests/app.test.ts`, including 25 request tests and 12 Activity tests. Both passed type checks with zero warnings and built successfully.
- Of the 46 shared failures, 45 were browser tests. In paired single-process Chromium retries, 25 passed on both and 20 failed on both. Some retries still lost the browser when opening another context. Others timed out or failed assertions. The remaining shared failure was the streaming socket check at `tests/streaming.test.ts:173`. WSL1 reported that the netlink protocol used by `ss` was unavailable. This test was not retried in a different browser mode.
- The CSV lists all 376 tests, the first error line on each full run, and the separate retry outcomes. Blank retry cells mean no browser retry was needed or applicable. Most retries selected the individual test. Setup and OPNsense were retried as complete files to preserve earlier setup. Results from retries do not replace the full-suite counts. Individual retries can lack state established by earlier tests.

## Environment and limits

The baseline was the official tag at `6bc9109a0aabad7631266a1fe34601d64e83d3c8`. The patched Git tree was `1283f159c8f8ce465834443cb3daca2e43d7e182`. Both were exported with Git autocrlf disabled. The locally generated ZIP was checked byte for byte against all 552 files of the patched Linux source archive. This resolved a packaging issue where CRLF caused the upstream backup schema assertion to fail. It passed on both final runs.

A disposable Debian 12.15 WSL1 distribution hosted both snapshots in separate Linux directories under a non-root test account. WSL2 could not start because virtualization was unavailable. WSL1 translates Linux system calls on Windows. **This does not establish a green native Linux or Docker run.** The test harness ran locally with test fixtures and temporary configuration. No production access, real downloads, real credentials, deployment or changes to Unraid were involved.

The same Node 24.24.0, Vitest 5.1.2 and Chromium headless shell 156.0.8078.159 were used on both sides. WSL1 required a 4 KiB load alignment adjustment in the temporary Node executable and a test-only runtime shim to distinguish a shared SQLite WAL lock from an exclusive lock. A two-process SQLite probe failed before that adjustment and passed after it. Neither change is in the implementation or patch. Standard Chromium encountered network process crashes, so both final runs used the Debian Chromium headless shell. Initial environment diagnostics were excluded from the counts.

The full suites ran sequentially. Separate browser retries overlapped some of the full runs, which may affect timings. For each revision the following commands used the same locked packages and no test filters. Dependencies were installed from the populated local cache.

```sh
export CI=true TZ=UTC CHROME=/usr/bin/chromium-headless-shell
npm ci --offline --no-audit --no-fund
npm run check
npm run build
node node_modules/vitest/vitest.mjs run --maxWorkers=3 --reporter=verbose --reporter=json --outputFile.json=../results.json
```

For release confidence, repeat on a native Linux runner with standard Chrome and working netlink before deploying. Real NZBGet operation and the end-to-end Overseerr request path remain unverified.
