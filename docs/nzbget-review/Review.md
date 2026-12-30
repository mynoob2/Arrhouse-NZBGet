# Arrhouse with NZBGet — review and Unraid plan

Prepared against official [Arrhouse v1.0.48](https://github.com/McGeaverBeaver/Arrhouse/tree/v1.0.48), commit `6bc9109a0aabad7631266a1fe34601d64e83d3c8`. The deployed `latest` digest was not inspected. No containers, configuration, credentials or downloads on the live system were accessed. This standalone review repository retains the upstream history. No container image was published and no upstream pull request was opened.

## Contents

Download the [implementation ZIP](https://github.com/mynoob2/Arrhouse-NZBGet/archive/4ebaa23f43aadda19cbedbab9eb6dd853d93923f.zip) or apply the [patch](arrhouse-nzbget.patch) to a clean v1.0.48 checkout. The patch was verified against the same Git tree as the [implementation commit](https://github.com/mynoob2/Arrhouse-NZBGet/commit/4ebaa23f43aadda19cbedbab9eb6dd853d93923f). GitHub generates its own ZIP, so compare the Git tree or use the patch digest below. No new dependencies, environment variables or database migrations are required.

- Patch SHA-256 `2DEE86122503D7F7116419585109F53BF9A9280A2A94FCC579AA58F43E4E72A0`

## Scope

The Connections form saves the NZBGet login together using Arrhouse's existing secret store. An address change requires re-entry. The server sends a Basic header to the base path plus /jsonrpc with a five-second timeout and no redirect following. The UI and audit log receive no login fields, raw RPC errors or parameter arrays. Connection tests read status and listgroups. The existing settings permission applies to configuration. Direct download controls require an admin, including in the title panel.

Activity shows group status, progress, transfer rate and independent pause controls. Download commands use numeric NZBIDs. Sonarr and Radarr matches use the drone parameter when available. Matched removal and replacement use existing Arr actions. Direct GroupDelete is for unmatched groups, moves them to history and may discard partial files. Queue pause does not pause post-processing. See docs/nzbget.md in the ZIP for method references, setup and limitations.

The request path remains Arrhouse → existing Overseerr → Sonarr/Radarr → NZBGet. The connection adds monitoring and controls. It does not configure that path, submit NZBs or verify Overseerr compatibility. End-to-end requests, real NZBGet versions, Unraid networking and Docker image startup remain unverified.

## Proposed deployment after approval

1. Record the current Arrhouse image ID and digest, template, network, ports, mounts, environment and update policy. Confirm the running version. If it differs, review the changes against that version before switching. Keep the original image available by digest. Take a consistent private backup of the full Arrhouse /config volume, including its secret key, using the normal offline backup procedure.
2. Extract the ZIP on a separate build host. Alternatively use a clean v1.0.48 checkout and run `git apply --check /path/to/arrhouse-nzbget.patch` followed by `git apply /path/to/arrhouse-nzbget.patch`. In the source directory run the following on a Linux test host with Node 24 and the project's test prerequisites.

   ```sh
   npm ci
   npm run check
   npm run build
   npm test -- tests/nzbget.test.ts
   npm test
   docker build -t arrhouse-local:1.0.48-nzbget.1 .
   ```

3. Stage the local image with a disposable empty /config, separate ports, an isolated network and mock services only. Never share the production appdata directory between instances. Verify read-only queue/status, permissions and safe failure handling. Exercise control actions only with fixtures. Resolve outstanding test failures before rollout.
4. If approved separately, load the image locally on Unraid and change only Arrhouse's image reference to the pinned custom tag. Preserve the original template settings and prevent automatic replacement with upstream latest. Check health and sign-in. Leave the proxy and all upstream services as they are.
5. In Manage → Connections, test the NZBGet base URL and dedicated restricted login, then save. Use a Docker DNS name on a shared network or a reachable LAN address. Use trusted HTTPS if traffic leaves a trusted network. Check the read-only Activity view for expected titles, status and duplicate rows. Save persists the connection even when the test fails. Do not use production downloads for control tests.

## Rollback

Remove the NZBGet connection to stop polling while retaining the custom build. For a full rollback, stop only the custom Arrhouse instance, restore the original pinned image and template, then start and verify health, sign-in and existing connections. If configuration restoration is necessary, stop Arrhouse first and restore only its matching /config backup with the secret key and ownership intact. Restoring an older backup loses subsequent settings changes. Image rollback cannot undo external download actions.

## Linux follow-up

See [Linux validation](Linux-validation.md) and the [test comparison](Linux-test-comparison.csv). Both builds passed. The complete Debian WSL1 runs had 46 shared failures. The only additional failure on the patch passed on retry. No reproducible regression was identified. The ZIP now uses Linux line endings.

## Original Windows validation


- Node 24.19.0 on Windows. Locked install, Svelte check (zero errors or warnings) and production build passed. The original local ZIP passed a CRC check.
- All six new loopback integration tests passed on the final build. They cover both ID formats, queue/status, independent controls, removal ownership, connection removal, unsupported states, stale IDs, authorization, malformed replies, HTTP and RPC failures, and secret redaction.
- Final focused run covering the app, setup and NZBGet passed 107 tests with three skipped. The existing app tests ran from a temporary copy using a file URL for the Node --import push fixture on Windows. No assertions changed. This workaround is absent from the patch and archive. An earlier focused run including handled.test.ts passed 109 with one skip. The runs overlap.
- The initial repository-wide run on Windows before adding the NZBGet test file had 229 passes, 38 failures and 90 skips. Issues included the Windows import path, Linux permissions, sockets and ss, missing browser executables, OpenSSL setup and backup assertions. The full suite is not green. The later Debian WSL1 comparison is documented above.
