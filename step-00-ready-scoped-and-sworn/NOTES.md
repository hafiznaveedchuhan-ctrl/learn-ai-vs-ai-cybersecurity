# Step 00 notes: Ready, Scoped and Sworn

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-30 | How I keep this bootcamp apart from the rest of my digital life (design call) | A: bootcamp-only Cloudflare and Neon accounts on a separate address, keys only in `.dev.vars` on my laptop. B: my existing Cloudflare and Neon accounts, where my other projects run | Me | A. My real projects already run on my main Cloudflare and Neon accounts, so the bootcamp uses separate accounts (a `+bootcamp` address) and nothing done here can delete or break them. Every key and password stays only in `.dev.vars` on my laptop, which is git-ignored, so I can run live tests in my own terminal while the credentials never reach GitHub. Nobody else uses this laptop. If I ever find a weakness in a real system by accident, I stop testing and report it to its owner or PKCERT. | If the free plans weren't enough and I had to pay, I'd still keep a separate paid account rather than mix it with my projects. |

## Set-up done

- Fork: github.com/hafiznaveedchuhan-ctrl/learn-ai-vs-ai-cybersecurity (main branch), synced before each step.
- Bootcamp accounts (2026-12-31): a new Cloudflare account and a new Neon account on a separate Gmail address. The `+bootcamp` address in my design call couldn't be used: Cloudflare refused it because my main Gmail already had a Cloudflare account, so a different address keeps the bootcamp apart instead.
- Lab images: built from `lab/images/` with `lab/build-images.sh` (router, switch, radius, desktop, web, files, dc1, mail).
- Secrets: `lab/secrets/` is git-ignored; `lab/up.sh` generates each password and key there. Nothing secret is committed.

## Readiness checks

## Fence tests

## Lab and emergency stop

## OpenCode

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
