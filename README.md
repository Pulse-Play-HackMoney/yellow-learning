# Yellow Quickstart

A **hands-on introduction to the Yellow Network** through building a simple prediction market. Learn by running real code and tinkering with the output—concepts are introduced gradually so you build a clear mental model of how Yellow works.

**Best for:** Developers who prefer learning by doing: run scripts, inspect results, and iterate.

---

## What You'll Build

You'll build a **binary prediction market** (yes/no outcomes, judge resolution) on Yellow Network across 10 incremental lessons. Each lesson introduces one concept and produces runnable code—from your first WebSocket connection and auth flow through creating markets, resolving outcomes, and settling funds.

---

## How This Repo Works

This repo is designed to be **taught by an LLM** (e.g. Claude Code, Cursor, or similar). The lesson flow, prompts, and progress are driven by three files:

| File | Role |
|------|------|
| **Instructor prompt** | Sets the stage for the LLM. In Claude Code this is `CLAUDE.md`; other environments may use a different name (e.g. a rule or project instructions file). It tells the LLM to teach from the lesson plan and keep progress updated. |
| **`LESSON_PLAN.md`** | The curriculum: 10 lessons, architecture, and what to build in each step. The instructor prompt references this so the LLM knows what to teach next. |
| **`progress.txt`** | Tracks where you are, issues encountered, and resolutions. When you (or a new LLM session) continue, the teacher reads this to pick up where you left off. |

You don’t need to read the whole lesson plan upfront—the LLM uses it to guide you step by step.

---

## Requirements to Use It Effectively

- **An LLM coding interface** (e.g. Claude Code, Cursor) so the “instructor” can run and modify code, run commands, and update `progress.txt`.
- **The three files above** present and understood:
  - Instructor prompt (e.g. `CLAUDE.md`) loaded so the LLM knows it’s teaching from `LESSON_PLAN.md` and must maintain `progress.txt`.
  - `LESSON_PLAN.md` in the repo (referenced by the instructor prompt).
  - `progress.txt` in the repo (empty when starting from scratch; append-only as you go).

---

## How to Start

1. **Clone or open this repo** and ensure these three pieces are in place:
   - Instructor prompt file (e.g. `CLAUDE.md`) that references `LESSON_PLAN.md` and `progress.txt`
   - `LESSON_PLAN.md`
   - `progress.txt` (can be empty when starting)

2. **Open the project in your LLM coding environment** and make sure the instructor prompt is active (e.g. in Claude Code, `CLAUDE.md` is automatically used).

3. **Ask the LLM to start teaching.** For example:
   - *“Start the Yellow Quickstart lesson.”*
   - *“Begin the first lesson from LESSON_PLAN.md.”*
   - *“I’m new here—teach me from the beginning.”*

4. The LLM will follow `LESSON_PLAN.md`, run and create code with you, and append notes to `progress.txt`. When you return later, prompt with something like *“Continue the lesson”* or *“Pick up where we left off”* so it can use `progress.txt` to resume.

---

## Tech Stack (As You’ll Build It)

- **TypeScript** with Node and `tsx` for running scripts
- **Yellow / Nitro**: Clearnode WebSocket, Nitro RPC, app sessions
- **viem** for chain and wallet interaction
- **@erc7824/nitrolite** for Yellow/Nitro client and message helpers

Details (dependencies, env vars, scripts) are introduced in Lesson 1 and later lessons; the LLM will set them up with you.

---

## Summary

- **Purpose:** Get you quickly building on Yellow with a concrete example (a prediction market) and a clear, step-by-step mental model.
- **Style:** Learn by running code and tinkering; the LLM teaches from `LESSON_PLAN.md` and keeps `progress.txt` updated.
- **Start:** Put the three files in place, open the repo in your LLM, and prompt it to start teaching.
