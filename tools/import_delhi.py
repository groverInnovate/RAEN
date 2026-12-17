"""Extract only selected public report fields. Never store contact popups."""

import json
import re
import sys
from datetime import datetime
from html import unescape
from pathlib import Path


def cells(row):
    return [
        " ".join(unescape(re.sub("<[^>]*>", "", field)).split())
        for field in re.findall(r"<td[^>]*>(.*?)</td>", row, re.DOTALL | re.IGNORECASE)
    ]


def parse(report, directory):
    meta = {}
    for row in directory.split("</tr>"):
        fields = cells(row)
        if len(fields) == 12 and fields[1].isdigit():
            meta[int(fields[1])] = fields
    dates = [
        datetime.strptime(day, "%d/%m/%Y").date().isoformat()
        for day in re.findall(r'<td colspan="2">(\d+/\d+/\d+)</td>', report)
    ]
    if len(dates) != 7 or report.count("<td>Day</td><td>Night</td>") != 7:
        raise ValueError("Unexpected report headers")
    report = re.sub(
        r'<div id="sp\d+".*?</table>.*?</div>',
        "",
        report,
        flags=re.DOTALL | re.IGNORECASE,
    )
    records = []
    for row in report.split("</tr>"):
        fields = cells(row)
        if len(fields) != 18 or not fields[1].isdigit():
            continue
        code = int(fields[1])
        if code not in meta:
            continue
        m = meta[code]
        if m[3] != fields[2] or not fields[3].isdigit():
            continue
        records.append(
            {
                "code": code,
                "name": fields[2],
                "category": m[10],
                "capacity": int(fields[3]),
                "nights": [int(x) if x.isdigit() else None for x in fields[5::2]],
            }
        )
    return {"dates": dates, "shelters": records}


if __name__ == "__main__":
    data = parse(*(Path(p).read_text(encoding="latin1") for p in sys.argv[1:3]))
    if len(data["shelters"]) < 150 or len({s["code"] for s in data["shelters"]}) != len(
        data["shelters"]
    ):
        raise ValueError("Incomplete or ambiguous shelter report")
    Path("backend/raen/delhi.json").write_text(json.dumps(data, indent=2) + "\n")
