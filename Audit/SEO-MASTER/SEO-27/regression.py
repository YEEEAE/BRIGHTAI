"""Run local-only checks sequentially and retain exit codes and logs."""
import json
import os
import pathlib
import socket
import subprocess
import time
import datetime

ROOT = pathlib.Path(__file__).resolve().parent
LOG = ROOT / "evidence" / "regression"
LOG.mkdir(parents=True, exist_ok=True)
commands = [
    ["npm", "run", "build"], ["npm", "run", "typecheck"],
    ["npm", "run", "test:seo"], ["npm", "run", "test:links"],
    ["npm", "run", "test:resources"], ["npm", "run", "seo:verify"],
    ["npm", "run", "seo:performance:verify"], ["npm", "run", "test:security:smoke"],
    ["node", "--test", "tests/seo-indexnow-readiness.test.mjs", "tests/indexnow-discovery.test.mjs"],
]
results = []
def run(command, env=None):
    started = datetime.datetime.now(datetime.timezone.utc).isoformat()
    log = LOG / f"{len(results)+1:02}.log"
    with log.open("w") as f:
        code = subprocess.run(command, stdout=f, stderr=subprocess.STDOUT, env=env).returncode
    results.append({"command": command, "started_at": started, "exit_code": code,
                    "status": "PASS" if code == 0 else "FAIL", "log": str(log.relative_to(ROOT)), "scope": "LOCAL"})
    print(" ".join(command), code, flush=True)
for command in commands:
    run(command)
# Own an isolated server and never stop a pre-existing preview.
with socket.socket() as sock:
    sock.bind(("127.0.0.1", 0))
    port = sock.getsockname()[1]
env = {**os.environ, "HOST": "127.0.0.1", "PORT": str(port), "NODE_ENV": "production"}
server = subprocess.Popen(["node", "scripts/server.mjs"], env=env, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
try:
    for _ in range(100):
        if server.poll() is not None: break
        try:
            with socket.create_connection(("127.0.0.1", port), timeout=.2): break
        except OSError: time.sleep(.1)
    run(["npm", "run", "test:accessibility:smoke"], {**env, "BASE_URL": f"http://127.0.0.1:{port}"})
finally:
    server.terminate()
    try: server.wait(timeout=10)
    except subprocess.TimeoutExpired: server.kill(); server.wait()
(ROOT / "REGRESSION-TEST-RESULTS.json").write_text(json.dumps(results, indent=2) + "\n")
raise SystemExit(any(r["exit_code"] for r in results))
