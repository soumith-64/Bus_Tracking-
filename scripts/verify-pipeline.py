"""
Repeatable multi-agent verification workflow for Smart College Bus Tracking (Team Winter Warriors).
Invoked via Antigravity `run_workflow(ScriptPath=...)`.
Runs: design-audit -> typecheck -> lint -> unit & rules tests -> build -> VERIFIER audit.
"""
import subprocess

phase("Static & Design Gate")
steps = [
    ("Design Audit", ["npm", "run", "design-audit"]),
    ("Typecheck", ["npm", "run", "typecheck"]),
    ("Lint", ["npm", "run", "lint"]),
    ("Unit Tests", ["npm", "run", "test:unit"]),
    ("Rules Tests", ["npm", "run", "test:rules"]),
    ("Production Build", ["npm", "run", "build"]),
]

results = []
for label, cmd in steps:
    proc = subprocess.run(cmd, capture_output=True, text=True)
    ok = proc.returncode == 0
    log(f"[{'PASS' if ok else 'FAIL'}] {label}")
    results.append({"step": label, "ok": ok, "tail": (proc.stdout + proc.stderr)[-600:]})
    if not ok:
        raise RuntimeError(f"{label} failed:\n{results[-1]['tail']}")

phase("VERIFIER Quality Gate")
verdict = await agent(
    "Review the verification results and confirm every Section 7 design rule and Section 10 DoD static check is met. "
    f"Pipeline output summary: {results}. Return a short JSON verdict.",
    schema={
        "type": "object",
        "properties": {
            "approved": {"type": "boolean"},
            "summary": {"type": "string"},
        },
        "required": ["approved", "summary"],
    },
    role="VERIFIER",
    model="flash",
)
log("VERIFIER:", verdict)
print(verdict)
