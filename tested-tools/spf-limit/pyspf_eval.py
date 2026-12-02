#!/usr/bin/env python3
"""Evaluate a sender IP against a fixture zone with pyspf (an independent SPF implementation).
Usage: pyspf_eval.py zone.json domain ip   ->  prints result, code, explanation"""
import json, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import spf

zone = json.load(open(sys.argv[1]))
domain, ip = sys.argv[2], sys.argv[3]

def fake(name, qtype, *a, **k):
    name = name.lower().rstrip(".")
    out = []
    for v in zone.get(f"{name}|{qtype}", []):
        if qtype in ("TXT", "SPF"): out.append(((name, qtype), (v.encode(),)))
        elif qtype == "MX": out.append(((name, qtype), (10, v)))
        else: out.append(((name, qtype), v))
    return out

spf.DNSLookup = fake
res = spf.check2(i=ip, s=f"postmaster@{domain}", h=domain)
print(f"{ip:<16} -> {res[0]:<10} {res[-1]}")
