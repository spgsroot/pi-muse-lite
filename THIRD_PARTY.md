# Provenance

This repository is a local profile and launcher for Pi, not the upstream Pi runtime. Dependencies are resolved from npm by the lockfiles. The project is not affiliated with the upstream maintainers.

| Component | Role | Terms |
|---|---|---|
| [Pi Coding Agent](https://www.npmjs.com/package/@earendil-works/pi-coding-agent/v/1.10.0) | CLI, tool execution, extension hooks | MIT |
| [pi-acp](https://www.npmjs.com/package/pi-acp/v/0.0.36) | ACP adapter | MIT |
| [MCP TypeScript SDK](https://github.com/modelcontextprotocol/typescript-sdk) | Browser transport | MIT |
| [Playwright](https://github.com/microsoft/playwright) | Browser automation | Apache-2.0 |
| [Zod](https://github.com/colinhacks/zod) | Tool schemas | MIT |
| [pi-loop-police 1.14.1](https://www.npmjs.com/package/pi-loop-police/v/1.14.1) | Pure sequence and suffix functions, adapted in `guard/vendor/loop.ts` | MIT per npm manifest |
| [@narumitw/pi-auto-thinking 0.1.15](https://www.npmjs.com/package/@narumitw/pi-auto-thinking/v/0.1.15) | Local scoring rules, adapted in `guard/vendor/score.ts` | MIT |

See the [vendored license notices](guard/vendor/LICENSE) and tarball SHA-256 values in both source headers. No model weights, Chrome installation, private MCP integrations, chat history or host-specific ACP configuration are distributed. Browser and model terms apply separately. No additional license grant for original harness code is implied by these third-party notices.

The public export resolves the project directory at setup, uses a local Pi installation and does not include unrelated private catalog adapters. The ACP bridge passes prompts through by default. Root and bridge dependency overrides update vulnerable transitive versions of semver, minimatch and Zod. Recheck `npm audit` in all three directories when upgrading.
