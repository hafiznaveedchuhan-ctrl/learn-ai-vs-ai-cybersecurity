# Step 06 notes: Network Services and Security

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | Which traffic gets priority on a branch's link to head office, and what is dropped first when it is full (design call) | A: voice first, then ATM transactions, then the core banking app, then other staff traffic; guest internet dropped first. B: ATM first, then the core banking app, then voice; guest internet dropped first | Me | A. When a branch's link to HQ is full, voice goes first (EF), then ATM transactions, then the core banking app, then other staff traffic. Guest internet is dropped first. TCP checks every packet and sends a lost one again, so ATM and banking app traffic arrives complete and safe, only a little later. Voice runs on UDP, which sends straight away and never sends anything again; a voice packet that is late or lost breaks the call. So voice must get room first. | If voice traffic grew so large that no room was left for ATM transactions, I'd put a limit on voice so the ATM share is always kept. |

## What I did and how to repeat it

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
