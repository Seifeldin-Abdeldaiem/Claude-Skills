#!/usr/bin/env python3
"""Step 6: a short, warm first email built around the hook. It is a draft: nothing here sends anything.

  write_email.py DIR --name Jake --opener "I read your article on X and really enjoyed it!" \\
      --sender Ines --agency "Fennmoor" --website fennmoor.example --address "1 High St, Leeds"

The opener must be true. Read the article before you say you did.
"""
from __future__ import annotations

import argparse
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from store_io import rj  # noqa: E402


def contact(ev: dict) -> str:
    """An address the store publishes itself. Never guess one."""
    host = re.sub(r"^https?://(www\.)?", "", ev["store"])
    found = [m.lower() for p in ev["pages"] for m in re.findall(r"[\w.+-]+@" + re.escape(host), p["text"])]
    return max(set(found), key=found.count) if found else "[no published address found]"


def compose(fd: dict, ev: dict, a) -> str:
    hook = next((f for f in fd["findings"] if f["type"] == fd["hook"] and f["include"]), None)
    if not hook:
        raise SystemExit("error: no hook, so there is nothing worth writing to a stranger about")
    h, more = {**hook["hook"], "answer": hook["hook"].get("short") or hook["hook"]["answer"]}, sum(f["include"] for f in fd["findings"]) - 1
    if hook["type"] == "agent_silent":
        others = [r["label"].rstrip("?") for r in hook["facts"][1:] if r["silent"]][:4]
        subject = f"\"{h['question']}\""
        mid = (f"Your store has a tool that answers questions from AI shopping agents. I asked it: **\"{h['question']}\"**\n\n"
               f"It said: **\"{h['answer']}\"**\n\n"
               + (f"I asked {len(others)} more buyer questions, like \"{others[0]}?\" Same kind of answer.\n\n" if others else "")
               + "A person would never notice, because it's all on your site. But an AI shopper relying on that tool can't see "
                 f"the thing that makes {fd['brand']} special.")
    elif hook["type"] == "agent_wrong":
        subject, mid = f"\"{h['question']}\"", (
            f"Your store has a tool that answers questions from AI shopping agents. I asked it: **\"{h['question']}\"**\n\n"
            f"It said: **\"{h['answer']}\"**\n\nYour site says something different: {hook['site_says']}.\n\n"
            f"I asked {hook['asked']} ways and it never got there. A person sees it on your site. An AI shopper relying on that tool "
            "would pass the wrong answer on to its buyer.")
    elif hook["type"] == "not_found":
        subject, mid = f"I searched for \"{h['question']}\"", (
            f"I searched the web for **\"{h['question']}\"**. What came up: **{h['answer']}**\n\n{hook['wrong']} "
            "An AI assistant that searches the web can only suggest what it comes across.")
    elif hook["type"] == "pack_price":
        subject, mid = h["question"], (f"I looked at your prices the way an AI shopper would. **{h['answer']}**\n\n"
                                       "A person might shrug. An AI comparing unit prices can't explain that to its buyer.")
    else:
        subject, mid = f"What an AI shopper reads about {h['question']}", (
            f"Here is everything your store's product data says about {h['question']}: **\"{h['answer']}\"**\n\n"
            "A person scrolls down and finds the rest. A shopping tool that works from that data can't.")
    extra = f", plus {more} other thing{'s' if more != 1 else ''} that could trip up an AI" if more else ""
    return f"""**To:** {a.to or contact(ev)}
**Subject:** {subject}
**Attach:** {a.attach}

Hi {a.name},

{a.opener} So I tried something.

{mid}

I've attached a short report on it{extra}. The good news is that these look fixable.

I'm {a.sender} from {a.agency}. We help brands like yours get picked by AI assistants. Want me to show you this live, and how we'd fix it? It takes 10 minutes.

Warmly,
{a.sender}
{a.agency}, {a.website}
{a.address}

P.S. If this isn't for you, just let me know and I won't write again.
"""


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("dir", type=Path)
    ap.add_argument("--name", default="[first name]")
    ap.add_argument("--opener", default="[one true, specific, warm line about something they made.]")
    ap.add_argument("--sender", default="[your name]")
    ap.add_argument("--agency", default="[agency name]")
    ap.add_argument("--website", default="[website]")
    ap.add_argument("--address", default="[business mailing address]")
    ap.add_argument("--to", help="default: the address the store publishes most often")
    ap.add_argument("--attach", default="report.pdf")
    a = ap.parse_args()
    fd, ev = rj(a.dir / "findings.json"), rj(a.dir / "evidence.json")
    if not fd or not ev:
        ap.error(f"run find_aha.py on {a.dir} first")
    out = a.dir / "email.md"
    out.write_text(compose(fd, ev, a), encoding="utf-8")
    print(out)
    left = re.findall(r"\[[a-z][^\]]*\]", out.read_text(encoding="utf-8"))
    if left:
        print("still to fill in: " + ", ".join(dict.fromkeys(left)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
