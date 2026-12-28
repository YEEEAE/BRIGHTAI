"""Run the repository's actual checks on the final working tree, retaining exit codes."""
import datetime
import json
import os
import pathlib
import subprocess
import xml.etree.ElementTree as ET

root = pathlib.Path(__file__).resolve().parent
logs = root / "evidence/regression"
logs.mkdir(exist_ok=True)
commands = [
    "npm run build", "npm run typecheck", "npm run test:seo",
    "npm run test:links", "npm run test:resources", "npm run seo:verify",
    "npm run seo:performance:verify", "npm run test:security:smoke",
    "node scripts/seo-claim-integrity-gate.mjs --check",
    "node scripts/seo-brand-consistency-gate.mjs --check",
    "node --test tests/seo23-sector-links.test.mjs",
    "npm run test:accessibility:smoke",
]
results = []
for n, command in enumerate(commands, 1):
    env = os.environ.copy()
    if "accessibility:smoke" in command:
        urls = [e.text for e in ET.parse("dist/client/sitemap-0.xml").iter() if e.tag.endswith("}loc")]
        from urllib.parse import urlsplit
        env["AUDIT_PATHS"] = ",".join(urlsplit(url).path for url in urls)
    log = logs / f"{n:02}.log"
    start = datetime.datetime.now(datetime.timezone.utc).isoformat()
    with log.open("w") as f:
        try:
            code = subprocess.run(command.split(), stdout=f, stderr=subprocess.STDOUT,
                                  env=env, timeout=900).returncode
        except subprocess.TimeoutExpired:
            code = 124
    results.append(dict(command=command, exit_code=code, status="PASS" if code == 0 else "FAIL",
                        started_at=start, log=str(log.relative_to(root)),
                        scope="90 sitemap routes" if "accessibility:smoke" in command else "project default"))
    (root / "REGRESSION-TEST-RESULTS.json").write_text(json.dumps(results, indent=2))
    print(command, code, flush=True)
