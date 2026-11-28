#!/usr/bin/env python3
"""CI kontrola: v repu nesmí být platné rodné číslo (ani devítimístné staré RČ bez kontrolní číslice).

Fiktivní RČ v podkladech a syntetických datech mají záměrně NEPLATNOU kontrolní číslici, ta projdou.
Pravidlo platnosti: 10místné RČ je platné, když je dělitelné 11, nebo když prvních 9 číslic mod 11 = 10 a poslední číslice je 0.
"""
import re
import subprocess
import sys

RC = re.compile(r"(?<![\d/.:-])(\d{2})(\d{2})(\d{2})\s?/?\s?(\d{3,4})(?![\d/.:-])")  # s lomítkem i bez
SKIP = ("package-lock.json", ".claude/skills/", ".pdf", ".png", ".jpg", ".xlsx", ".pptx")


def is_real_looking(m: re.Match) -> bool:
    yy, mm, dd, tail = m.groups()
    month = int(mm) % 50 % 20 if int(mm) > 12 else int(mm)
    if not (1 <= month <= 12 and 1 <= int(dd) <= 31):
        return False  # není datum → není RČ
    if len(tail) == 3:
        return True  # staré devítimístné RČ nejde ověřit → blokovat
    n = f"{yy}{mm}{dd}{tail}"
    return int(n) % 11 == 0 or (int(n[:9]) % 11 == 10 and n[9] == "0")


def main() -> int:
    # -z: bez něj git dává cesty s diakritikou do uvozovek s escapy a open() je tiše přeskočil
    out = subprocess.run(["git", "ls-files", "-z"], capture_output=True, check=True).stdout
    files = [p for p in out.decode("utf-8").split("\0") if p]
    bad = []
    for f in files:
        if any(s in f for s in SKIP):
            continue
        try:
            text = open(f, encoding="utf-8").read()
        except (UnicodeDecodeError, FileNotFoundError, IsADirectoryError, PermissionError):
            continue
        for m in RC.finditer(text):
            if is_real_looking(m):
                bad.append(f"{f}: {m.group(0)}")
    if bad:
        print("Nalezeno možné skutečné RČ:\n" + "\n".join(bad))
        return 1
    print(f"OK: {len(files)} souborů bez platného RČ")
    return 0


if __name__ == "__main__":
    sys.exit(main())
