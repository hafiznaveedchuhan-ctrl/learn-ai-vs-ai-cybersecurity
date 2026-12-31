# Step 07 notes: The Network as Code

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | Which questions must the check answer before any change is applied, and which block a change outright (design call) | A: strict. Four questions block a change outright (guests reaching inside, anything but the admin desktop reaching management, ATMs reaching anything but the ATM controller, a route leak or a site losing its path to HQ); unused ACL lines and new paths only warn. B: soft. Every question only warns, and a person makes the final call | Me | A. At a bank a sensitive change has to be checked point by point, at an expert level, before it reaches the network. One small mistake, like a guest reaching the file server, can cause a very big loss, and a warning is easy to click past at 2 a.m., so the most dangerous holes must stop the change by themselves. | If a blocking check kept stopping safe changes by mistake, I'd fix the check, never turn it into a warning. |

## What I did and how to repeat it

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
