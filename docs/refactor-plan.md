# StockCrab refactor plan

The priority is to keep the behavior of the analysis extension consistent across the desktop and Lite builds. Prefer small, verifiable module boundaries over replacing the extension's script loader or changing the bundled engines.

## Implemented in this pass

| Area | Boundary | Regression to guard |
|---|---|---|
| Settings | A per-tab client sends changes to one serialized browser writer. | Concurrent, unrelated edits both persist; retries preserve newer edits, and loading a tab cannot save defaults or enable analysis. |
| Board | Position reading, session tickets, request construction, and the display are separate. | An old answer cannot paint a different board or position; a flip redraws an accepted answer without restarting the engine. |
| Engine | One worker owns one UCI stream; the router schedules primaries and optional threats by browser tab and frame. The UCI settings cache does not live in the model registry. | A timed-out worker cannot answer a later request, two tabs do not cancel each other's primary searches, and threats do not displace primaries. |
| Panel | The schema, config transformations, and styles are separate from DOM handlers. | Desktop and Lite render Gloss; late async results cannot overwrite newer UI state; the panel waits for storage. |
| Build | Shared build utilities and output guards; behavioral tests plus checks on all four archives in CI. | A packer cannot replace an arbitrary output directory and all referenced engine files are present in the correct variant. |

Use `python -B tools/check.py` and `node --test` for regressions. See [architecture](architecture.md) for the pack and local Chromium smoke commands. Archive checks do not replace a native Firefox or Android run.

## Next independent slices

1. **Position agreement.** The Chess.com reader currently accepts a game FEN that differs slightly from the rendered board. A reproduced fixture shows it can accept the old pawn on e2 after the DOM has moved it to e4. Separate the site adapters from reconciliation; wait for agreement when both sources are available, and only use fallback metadata that the adapter can actually support. Test the normal animation path and retain fixtures for Chess.com and Lichess analysis before replacing the compatibility heuristic.
2. **One model catalog across UI, engine and packaging.** The engine registry is now independent of browser APIs, but UI capabilities and some resource references are still duplicated. Describe IDs, variant availability, worker and sidecar files, and supported options once. Validate that every displayed model boots from its packaged assets; leave the bundled engine binaries unchanged.
3. **Start the worker only when needed.** After defining how a tab queries readiness without starting analysis, avoid loading the default engine for a settings-only session and retain a single worker under concurrent first requests.
