# Development Workflow

How we build Monetise iKasi on top of the upstream Business Tycoon fork.

## 1. Repositories and remotes

| Remote | URL | Rule |
|--------|-----|------|
| `origin` | `https://github.com/iCreativate/monetise-ikasi` | Our fork. Push **only with owner approval**. |
| `upstream` | `https://github.com/TeamDay-AI/business-tycoon` | Original project. **Fetch-only. Never push.** |

Verify before any push:

```bash
git remote -v
git branch --show-current
```

Optional safety — make accidental upstream pushes impossible locally:

```bash
git remote set-url --push upstream DISABLED
```

## 2. Branch model

```
main         ← stable, approved states only
  └─ development   ← integration branch
        ├─ feature/<topic>
        └─ fix/<topic>
```

- Start work from `development`: `git checkout development && git checkout -b feature/<topic>`.
- Keep branches small and short-lived; map each to a roadmap milestone task.
- Merge into `development` once verified (section 5) and approved. Promote `development` → `main` only at agreed milestone boundaries.
- Never commit directly to `main`.

## 3. Baseline and diffing

- Tag `baseline-upstream-7da41dc` = unmodified upstream game code.
- Commit following it on `development` adds documentation only.

```bash
git diff --stat baseline-upstream-7da41dc..development      # everything Monetise changed
git diff baseline-upstream-7da41dc..development -- src/      # game-code changes only
```

## 4. Staying in sync with upstream (optional)

We do not auto-track upstream. If we choose to pull upstream fixes:

```bash
git fetch upstream
git log --oneline development..upstream/main    # review first
git checkout -b chore/upstream-sync development
git merge upstream/main                          # resolve conflicts deliberately
```

Merge only after review; the game is being heavily transformed and blind merges will conflict.

## 5. Verification checklist (every change)

1. `python3 -m http.server 8000` → open `http://localhost:8000` (stop the server when done).
2. Load the game: no console errors; mission modal → company picker → start; HUD ticks; Build and Hire panels open; a room can be placed and agents move.
3. Economy edits → `node tools/balance-sim.js`; update `docs/balance.md` + inline constants if numbers changed.
4. New/changed precached files → bump `CACHE_VERSION` in `sw.js`; remember the service worker is **inactive on localhost**.
5. Mobile-facing changes → test on Android Chrome, landscape.
6. Update `CHANGELOG.md` and affected docs in the same commit.
7. Before a merge to `main`, run every `node tools/*-test.mjs` and `node tools/*-check.mjs` (headless Chrome; each starts and stops its own server), including the whole-game checks: `node tools/e2e-check.mjs` (a full playthrough with the books checked after every step, and save and reload) and `node tools/ui-audit.mjs`, also with `--width 915 --height 412` (every panel opened, every enabled button clicked; fails on a button that does nothing, a panel that scrolls sideways, a console error or a missing asset). Shared Chrome harness: `tools/cdp.mjs`.

## 6. Commits

[Conventional Commits](https://www.conventionalcommits.org/):

```
feat(config): add ikasi_spaza company type
fix(engine): clamp pinch zoom
docs: update roadmap status
chore: bump service worker cache
```

- One logical change per commit; imperative mood; body explains why.
- No generated placeholder art, no secrets, no large reformat-only diffs.

## 7. Review and approval gates

| Action | Approval needed |
|--------|-----------------|
| Commit to local feature/development branch | No |
| Push any branch | **Yes — owner** |
| Merge to `development` | Yes (self-review + owner for milestone work) |
| Merge to `main` / release | **Yes — owner** |
| Delete code/systems | **Yes — owner** |
| Change `LICENSE`/attribution | Add-only; owner approval |

Milestone boundaries (see `TECHNICAL_ROADMAP.md`) end with a report and wait for approval.

## 8. Licence and attribution

- `LICENSE` (MIT, © 2026 TeamDay AI) must remain in the repo root, unmodified.
- Any added Monetise copyright line goes **in addition to** the upstream notice, never replacing it.
- README/credits must acknowledge the upstream project when rebranded.
- Third-party art/audio must have documented licences before being committed.

## 9. Local environment

- Requirements: modern browser; Python 3 or Node for a static server; Node only for `tools/balance-sim.js`.
- No `npm install`, no build.
- Git identity: set per-repo `user.name` / `user.email` before committing.

## 10. Release (future)

Hosting is currently inherited from upstream: `.github/workflows/deploy.yml` force-pushes `main` to `gh-pages` on every push to `main`. **Do not push `main` without approval**, since that triggers a deploy of the fork. Revisit hosting and Android packaging in Milestone 7.
