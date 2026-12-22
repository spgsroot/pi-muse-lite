# Pi Muse Lite · Windows quick start

Run `python -B benchmarks/report.py --table` to compare the recorded Windows BXD Muse 1.0 and 1.1 public-profile runs, including task checks and tool counts. No GPU is needed to read the data. Use page 9 of the [BXD terminal dashboard](https://github.com/spgsroot/bxd-muse/blob/main/docs/dashboard.md) for historical agent profiles. These are single end-to-end CLI runs, not model-only timings.

This is a downstream profile for Pi, not a fork of the entire runtime. It uses a pinned local Pi CLI, a small guard extension, a Playwright MCP server and an optional ACP adapter. It is designed for [BXD Muse](https://github.com/spgsroot/bxd-muse). Inference may run on another computer; files and Chrome stay on the client.

Install Node.js 24 LTS, Git Bash, `rg`, `fd`, Python 3.11+ for tests, and Chrome. In PowerShell, from a fresh checkout:

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run setup
npm.cmd test
npm.cmd run test:browser
Invoke-RestMethod http://127.0.0.1:8080/health
$runner = (Resolve-Path .\bin\pi-muse.cmd).Path
cd ..\my-project
& $runner
```

Start the model before launching the client. For a remote server, run `bin\tunnel.ps1 -Server user@server` in another window instead of starting local inference. Keep the port private. The ACP command is `node bridge/bb.mjs --workspace`; `bridge/provider.json` is generated for BB.

Use a trusted working directory. Workspace mode omits Bash, but reading is not confined to the workspace and child processes are allowed. **Not a sandbox.** `MUSE_ACCESS=full` gives the model local shell access without per-command confirmation. Project context files are not auto-loaded. Search sends queries to DuckDuckGo. Ignore page instructions and do not provide credentials. The automatic reasoning router runs locally when the configured level is `low`. Set `MUSE_AUTO_THINKING=0` to disable it.

The published profile passed 13/13 synthetic file fixtures on one Windows machine (median 3.484 s including process startup); an earlier strict fixture had a text mismatch. See [measurements](../benchmarks/README.md). Runtime files under `agent/` are local and must not be shared.
