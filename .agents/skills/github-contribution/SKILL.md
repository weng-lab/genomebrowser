---
name: github-contribution
description: Help draft new genomebrowser feature requests through simple Q&A, and prepare, update, or comment on GitHub issues, pull requests, and commits (including media attachments and agent attribution). Use for any GitHub contribution, not ordinary implementation or package releases.
---

# GitHub contribution

Use the [contribution guide](../../../docs/contributing/README.md) to choose the PR structure and follow the review lifecycle.

1. Describe the actual change using the matching template in `.github/`. You can open or update a draft before capturing final evidence.
2. Before opening a ready PR or marking a draft ready, check that the description and [applicable evidence](../../../docs/contributing/verify.md#evidence) are complete and match the latest change. For UI or interaction changes visible in `apps/web`, including package UI, use [verify-web](../verify-web/SKILL.md) for before/after screenshots or a deterministic recording (`verify-web.mjs replay --record`). If capture is blocked, state the exact blocker in `## Evidence` and keep the PR in draft.
3. Set labels and the assignee on every issue or PR (including drafts) before handoff:
   - **Labels:** Inspect the linked issue's labels (`gh issue view N --json labels`), `gh label list`, and the changed area(s) (such as `app`, `core`, `tracks`, `ui`, `reader`, `tools`, `agent-dx`, `chore`, `documentation`, `refactor`, or `bug`). Apply all matching labels without dropping existing ones (`gh pr create --label ...` or `gh pr edit N --add-label ...`).
   - **Assignee:** Resolve the contributor's GitHub login and assign them:
     - Use a login the user named for this work.
     - Otherwise compare `git var GIT_AUTHOR_IDENT` with `gh api user --jq '{login, name, type}'`. Use that login only when it plausibly belongs to the person asking; a matching name is evidence, not proof.
     - If the account is a bot or shared, the identities conflict, or it stays unclear, leave the assignee unset and state why in your handoff. Never assume the repository owner or PR creator, and never change auth or Git identity to make them match.
     - Assign with `gh pr create --assignee LOGIN` or `gh pr edit N --add-assignee LOGIN`, keeping existing assignees. If you opened the PR with a host/MCP tool that cannot set assignees (such as `pull_request_create`), follow up immediately with `gh pr edit N --add-assignee LOGIN`.
   - **Verify from GitHub:** Because additive metadata writes can silently be ignored without permission and some host PR tools omit metadata in their responses, always confirm the final state with `gh pr view N --json isDraft,assignees,labels,closingIssuesReferences` (or `gh issue view N --json assignees,labels` for issues) before finishing.
4. Only post, open, mark ready, request review, or merge when the user authorizes that action. When updating an existing issue or PR, keep unrelated content and metadata.

## Attaching media

Never commit screenshots or recordings to the repository. With `gh` 2.99.0+, pass `--attach <path>` once per file when creating, editing, or commenting on a PR or issue. Supported formats include PNG, JPEG, GIF, WebP, and SVG (up to 10 MB), plus MP4, MOV, and WebM videos (10 MB free / 100 MB paid).

- **Screenshots** — Write `![After](./after.png)` in the body and pass `--attach ./after.png`. GitHub CLI rewrites the Markdown image reference in place.
- **Width-capped images and videos** — GitHub CLI leaves local paths in HTML `<img>` tags and bare video paths unchanged. It appends unmatched uploads to the end of the body. To place them yourself, use two steps:

  1. Upload with `--attach ./after.png --attach ./demo.mp4`. Leave placeholders where the media should appear. For a PR, save the resulting body with `gh pr view N --json body --jq .body > body.md`.
  2. Move the appended `https://github.com/user-attachments/assets/...` URLs into place. Use the image URL as the `src` in `<img src="URL" width="420" alt="After" />` and put the video URL alone in its own paragraph. Remove the leftover attachment markup and run `gh pr edit N --body-file body.md` without reattaching the files.

For issues, use `gh issue view` and `gh issue edit`. For comments, read and edit the comment itself, leaving the PR or issue description intact.

## Agent attribution

End every agent-written GitHub issue, PR description, or comment with a single-line blockquote naming the exact model (including version and tier/variant, such as `GPT-6.2 Sol`, `GPT-6.3 Astra`, `Claude Opus 5.5`, or `Gemini 4 Neon`) and the full platform stack used, bolding both:

> Written with **<Model>** via **<Harness>**
> Written with **<Model>** via **<Harness> in <Host App>**

Use human-readable names for both the agent harness (`Codex`, `Claude Code`, `Pi`, `OpenCode`, `Antigravity`, `Cursor`, etc.) and any host app or environment (`T3 Code`, `VS Code`, `Cursor`, `Codex app`, `GitHub Actions`, etc.). For example:

- `> Written with **Claude Opus 5.5** via **Claude Code in VS Code**`
- `> Written with **GPT-6.3 Astra** via **Codex in T3 Code**`
- `> Written with **GPT-6.2 Sol** via **Codex**`
- `> Written with **Gemini 4 Neon** via **Antigravity in T3 Code**`
- `> Written with **GPT-6 Luna** via **OpenCode in GitHub Actions**`

Before posting, generate and validate the line with [detect-attribution.mjs](scripts/detect-attribution.mjs):

```bash
node .agents/skills/github-contribution/scripts/detect-attribution.mjs
```

- Pass `--model "<exact-model>"`, `--harness "<harness>"`, and/or `--host "<host>"` when your runtime context supplies them (for example in Claude Code, Antigravity, Pi, or OpenCode).
- **Never post a bare model family** such as `GPT-6`, `Claude Opus`, or `Gemini 4`. In Codex, a system prompt that mentions `GPT-6` only names the family—run `detect-attribution.mjs` so it reads the active `$CODEX_THREAD_ID`'s latest `turn_context.payload.model` and `session_meta.payload.originator`/`source` from `${CODEX_HOME:-~/.codex}/sessions/` (with `archived_sessions/` and `state_*.sqlite` fallbacks, never `config.toml` or other threads).
- If `detect-attribution.mjs` exits non-zero (for example, a sandbox blocks `~/.codex` or runtime context omits the exact model or host app), **ask the contributor once before posting** rather than guessing or dropping the version/tier. Only in non-interactive runs with no contributor present may you omit unknown details.
- Thinking/effort tiers (`low`, `medium`, `high`, `xhigh`, `max`) are stripped automatically and do not need to be included.

## New feature requests

Use what the user already said and check for an existing issue. Ask one short question at a time for what is missing:

- What should the user be able to do?
- Is there a Figma link or mockup? A placeholder is fine.
- Any other context or open questions?

Draft a title with User stories, Designs, and Additional context, leaving undecided details as questions. Show the draft before posting unless the user already approved the wording and posting.
