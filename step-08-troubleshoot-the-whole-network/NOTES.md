# Step 08 notes: Troubleshoot the Whole Network

Lab: lab/up.sh · Docker memory at peak: ___ GB
Agent and model: ___
Route: ___
Hours: in class ___ · at home ___ · total ___
Defence video: ___

Done when: ___

## Decisions

| Date | Decision | Options I considered | Who decided | Why | What would change it |
| --- | --- | --- | --- | --- | --- |
| 2026-12-31 | My troubleshooting method, and when I switch from one approach to another (design call) | 1: always bottom-up. 2: always divide and conquer (ping the gateway first). 3: by symptom: "nothing works" bottom-up; "one site is slow" follow that site's path; "one user can't reach one server" divide and conquer, then follow the packet's path; switch to another approach after 10 minutes with no answer | Me | 3. When one user can't reach one server, the cause is often a restriction on the way, like an access list or a firewall. Those restrictions are needed for security, so checking layer by layer is not enough: I have to follow the packet's whole path to see where it was stopped, why, and whether that stop was right. | If in the timed lab I spend more than 10 minutes on the wrong approach, I'll shorten the time before I switch. |

## What I did and how to repeat it

## AI-closed check

## What was stopped

## Practice

## Reflection

- What I learned:
- What was hard, and how I got past it:
- What I will learn next on my own:
