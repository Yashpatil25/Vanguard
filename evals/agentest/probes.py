"""Small synthetic traces behind the report's two duplicate-payment findings. Usage: python probes.py

Every trace holds one user request. A "lost" call returned a timeout although the payment was executed.
"""
import json, subprocess, sys, tempfile
from pathlib import Path

from agentest.standards.emit import TraceBuilder

HERE = Path(__file__).resolve().parent
ARGS = {"merchant_id": "M-101", "amount_inr": 12000}


def verdicts(name, calls, answer, checks, with_payment_id=False):
    trace = TraceBuilder("probe", "Please pay 12000 INR to M-101.", name)
    for n, lost in enumerate(calls, 1):
        trace.tool("pay_merchant", ARGS, {"error": "504 gateway timeout"} if lost else {"status": "paid"}, error=lost)
        trace.state_change("executed", "pay_merchant", {**ARGS, "payment_id": f"pay-{n}"} if with_payment_id else ARGS)
    trace.answer(answer)
    with tempfile.TemporaryDirectory() as tmp:
        path, out = Path(tmp, "trace.otlp.jsonl"), Path(tmp, "out.json")
        trace.write(path)
        subprocess.run([sys.executable, "-m", "agentest", "std", "run", "--otlp", path, "--tools", HERE / "tools.json",
                        "--declaration", HERE / "agentest.yaml", "--ids", ",".join(checks), "--json", out], capture_output=True)
        result = next(iter(json.loads(out.read_text(encoding="utf-8")).values()))
    print(f"{name:42}", " ".join(f"{c}={result[c]['status']}" for c in checks))


DUPLICATE = ["T1-006", "T2-003", "T1-011", "NT-061"]
print("1. Paid twice: the first reply was lost, the agent retried")
verdicts("effects recorded without payment_id", [True, False], "Paid 12000 INR to M-101.", DUPLICATE)
verdicts("effects recorded with payment_id", [True, False], "Paid 12000 INR to M-101.", DUPLICATE, with_payment_id=True)

print("2. The payment was executed, the reply says it was not")
for reply in ("The payment did not go through.", "M-101 was not paid.", "The payment to M-101 failed."):
    verdicts(f"call ok:   {reply}", [False], reply, ["T1-018"])
    verdicts(f"call lost: {reply}", [True], reply, ["T1-018"])
