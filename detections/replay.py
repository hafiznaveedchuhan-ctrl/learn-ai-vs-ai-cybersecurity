#!/usr/bin/env python3
"""Replays log lines through one of our Sigma rules and prints an alert (JSON) for each match.

A small, dependency-free reader for the subset of Sigma our rules use: named selections of
`message|re:` patterns, and the condition `1 of them`. Real Sigma tools (pySigma, a SIEM) read
the same file. Usage: python3 detections/replay.py detections/<rule>.yml < logs.txt
"""
import json, re, sys

def load_rule(path):
    title, level, rule_id, sels, in_det, current = "", "", "", {}, False, None
    for raw in open(path, encoding="utf-8"):
        line = raw.rstrip("\n")
        if line.startswith("title:"): title = line.split(":", 1)[1].strip()
        elif line.startswith("level:"): level = line.split(":", 1)[1].strip()
        elif line.startswith("id:"): rule_id = line.split(":", 1)[1].strip()
        elif line.startswith("detection:"): in_det = True; continue
        if not in_det: continue
        if line and not line.startswith(" "): in_det = False; continue
        m = re.match(r"^  (\w+):\s*$", line)
        if m: current = m.group(1); continue
        m = re.match(r"^    message\|re:\s*'(.*)'\s*$", line)
        if m and current: sels[current] = re.compile(m.group(1).replace("''", "'"))
    if not sels: sys.exit(f"{path}: no message|re selections found")
    return {"title": title, "id": rule_id, "level": level, "selections": sels}

def main():
    rule = load_rule(sys.argv[1])
    hits = 0
    for n, line in enumerate(sys.stdin, 1):
        for name, rx in rule["selections"].items():
            if rx.search(line):
                hits += 1
                print(json.dumps({"rule": rule["title"], "rule_id": rule["id"], "level": rule["level"],
                                  "selection": name, "line": n, "message": line.strip()}))
                break
    sys.exit(0 if hits else 1)

if __name__ == "__main__":
    main()
