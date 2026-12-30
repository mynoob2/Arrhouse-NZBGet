# NZBGet in Activity

In **Manage → Connections → NZBGet**, enter the base address reachable from the Arrhouse container, for example `http://nzbget:6789` on a shared Docker network. A base path is allowed. Omit `/jsonrpc` and keep credentials out of the address. Use a dedicated restricted username and password from NZBGet Settings → Security. Use HTTPS with a trusted certificate when crossing an untrusted network. Basic authentication alone does not encrypt traffic.

Choose **Test** first. It reads both status and the queue without changing downloads. Save persists the settings even if the service is temporarily unavailable. Leave both secret fields empty to keep them at the same address. Re-enter both after changing the address. Remove the connection to stop polling.

Requests continue through Seerr or Overseerr and Sonarr or Radarr. Arrhouse does not add NZBs or change download clients in those apps. Connect their queues too so Activity can match titles and route removals and replacement searches correctly.

## Controls

- The NZBGet heading shows download speed and pause state. Pause all and Resume all affect only that client's download queue. Post-processing and scanning are independent. SABnzbd keeps its own controls.
- Admins can pause, resume, move up one position, or remove a queued group. Resume the queue before pausing or resuming a group. Priorities and scheduler rules can still affect execution order. Fetching, post-processing and unknown states are read-only.
- Matched removals and Another copy use the existing Sonarr or Radarr workflow. An unmatched removal uses GroupDelete, which moves the group to history. NZBGet controls file cleanup. Treat removal as destructive. There is no manual history purge or post-job cancellation.
- Matching uses the drone parameter when present, falling back to the numeric NZBID. Each connected Arr queue supplies up to 500 records. Only one NZBGet instance is supported. A missing or incomplete Arr queue can leave groups unmatched. Check the title and client before removing. Direct removal is blocked when a configured Arr queue reports an error.
- Activity reports total speed and progress from group size and remaining bytes. For active downloads, time estimates come from the matched Arr job when available. Post-processing progress can differ from download progress.

## API and testing

Targets the NZBGet 18+ [editqueue signature](https://nzbget.com/documentation/api/editqueue/). The server uses [JSON-RPC](https://nzbget.com/documentation/api/) over POST with a Basic header, [status](https://nzbget.com/documentation/api/status/), [listgroups](https://nzbget.com/documentation/api/listgroups/), pausedownload, resumedownload and editqueue. No redirects are followed. A rejected write or unconfirmed result is reported without retrying. Refresh after a timeout before trying again.

The tracking convention follows [Sonarr](https://github.com/Sonarr/Sonarr/blob/develop/src/NzbDrone.Core/Download/Clients/Nzbget/Nzbget.cs) and [Radarr](https://github.com/Radarr/Radarr/blob/develop/src/NzbDrone.Core/Download/Clients/Nzbget/Nzbget.cs).

Run `npm ci`, `npm run check`, `npm run build` and `npm test -- tests/nzbget.test.ts` with Node 24. Tests use temporary configuration and loopback stand-ins.
