# Local room load test

Run from the game's project directory with Node 24+ and the built terrain in `dist/`. Start with the small default ramp. Run one command at a time and keep other CPU-heavy work idle.

```sh
node tools/room-load.mjs
node tools/room-load.mjs --seats=10 --stages=16,32,40,50 --seconds=6
node tools/room-load.mjs --seats=10 --stages=16,32 --seconds=6 --mode=teams
node tools/room-load.mjs --seats=1 --stages=32,128,256 --seconds=6
node --test tests/room-load.mjs
```

The client forks its own room process on an ephemeral 127.0.0.1 port. It accepts no external destination. Each pilot opens a real stream, reads compact snapshots with the browser decoder, pursues targets at altitude, posts pose updates about every 80 ms and fires on lock. For comparison, add `--format=legacy`. Co-op uses the server's normal NPCs. Pilot movement is synthetic. These runs exclude browser rendering, asset downloads, TLS, reverse proxies and internet latency.

The disposable server uses a separate simulated address per pilot and admits rooms without queue pacing. Its normal resource monitor runs in observation mode. The harness stops advancing if the monitor reports pressure, client or server saturation, excessive memory or stalled ticks. Limits are 256 rooms, 512 pilots, 160 new pilots per stage and ten increasing stages. The configured service room limit is separate. Ctrl+C stops the run.

## Reading a row

Each line is one JSON sample after 1.2 seconds of settling. Room and pilot counts are concurrent. `activePilots` counts pilots with an acknowledged pose in the window. A pilot waiting to respawn still receives frames.

- `server.cpuPct` and `client.cpuPct` measure CPU time relative to one core. `eluPct` measures event-loop utilization. `server.pressure` includes peaks from the admission monitor. `rssMiB` is resident memory at sample end.
- `server.tickMs` measures intervals between actual per-room simulation steps. The nominal interval is 50 ms. `frameGapMs` measures received frame spacing and `stateRttMs` measures state acknowledgments. Rates are per connected pilot.
- `frameMbps` and `stateMbps` count payloads. `server.txMbps` and `rxMbps` include HTTP overhead from all sockets, excluding transport headers. Divide transmit Mbps by eight to estimate outgoing MB/s.
- A null `stop` means the sample cleared the safety checks. A completed ramp establishes a tested workload only. Recheck the deployment host's upload budget, file descriptor allowance and available memory before changing limits.
