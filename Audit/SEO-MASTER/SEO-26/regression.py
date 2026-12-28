"""Run requested project checks with local-only browser services."""
import datetime
import json
import os
import pathlib
import socket
import subprocess
import time
import urllib.request
import xml.etree.ElementTree as ET
from urllib.parse import urlsplit

root = pathlib.Path(__file__).resolve().parent
logs = root / "evidence/regression"
logs.mkdir(parents=True, exist_ok=True)
commands = [
    "npm run build", "npm run typecheck", "npm run test:seo", "npm run test:links",
    "npm run test:resources", "npm run seo:verify", "npm run seo:performance:verify",
    "npm run test:security:smoke", "node scripts/seo-claim-integrity-gate.mjs --check",
    "node scripts/seo-brand-consistency-gate.mjs --check", "npm run test:accessibility:smoke",
]
results = []
for n, command in enumerate(commands, 1):
    env = os.environ.copy()
    server = None
    log = logs / f"{n:02}.log"
    start = datetime.datetime.now(datetime.timezone.utc).isoformat()
    with log.open("w") as f:
        try:
            if "accessibility:smoke" in command:
                with socket.socket() as sock:
                    sock.bind(("127.0.0.1", 0))
                    port = sock.getsockname()[1]
                origin = f"http://127.0.0.1:{port}"
                server = subprocess.Popen(["node", "scripts/server.mjs"], stdout=f, stderr=f,
                    env={"PATH": os.environ["PATH"], "HOST": "127.0.0.1", "PORT": str(port), "NODE_ENV": "production"})
                for _ in range(100):
                    try:
                        urllib.request.urlopen(origin, timeout=1).close()
                        break
                    except OSError:
                        if server.poll() is not None:
                            raise RuntimeError("Local server exited")
                        time.sleep(.1)
                env["BASE_URL"] = origin
                urls = [e.text for e in ET.parse("dist/client/sitemap-0.xml").iter() if e.tag.endswith("}loc")]
                env["AUDIT_PATHS"] = ",".join(urlsplit(u).path for u in urls)
            code = subprocess.run(command.split(), stdout=f, stderr=subprocess.STDOUT, env=env, timeout=900).returncode
        except (subprocess.TimeoutExpired, RuntimeError) as exc:
            print(str(exc), file=f)
            code = 124
        finally:
            if server is not None:
                server.terminate()
                server.wait(timeout=10)
    results.append(dict(command=command, exit_code=code, status="PASS" if code == 0 else "FAIL",
                        started_at=start, log=str(log.relative_to(root)), scope="local"))
    (root / "REGRESSION-TEST-RESULTS.json").write_text(json.dumps(results, indent=2))
    print(command, code, flush=True)
