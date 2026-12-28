# IndexNow for Codex

Local MCP server and plugin for the IndexNow protocol. Node.js 22 is used. No dependencies are required.

## Configuration

Set `INDEXNOW_HOST` to the owned hostname (default `brightai.live`) and `INDEXNOW_KEY_FILE` to the absolute path of the matching local `<key>.txt` file in the environment of the MCP process. The file must contain only the key. Host the same file at the HTTPS root of the configured website. Keep the key file out of plugin archives and source control. The server reads it locally and sends it only to the configured host and IndexNow when ownership is checked and a submission is authorized.

For a manual Codex MCP setup, use the absolute path to `server/index.mjs` as the Node argument and set the two environment variables in the server configuration. For plugin installation, register the plugin directory in a local Codex marketplace and use the host's plugin installation flow. Set the environment for the Codex process before starting it. The portable manifest uses `${PLUGIN_ROOT}` for the server entrypoint.

## Tools

- `indexnow_validate` checks and deduplicates URLs on the configured host without network access.
- `indexnow_check_ownership` fetches the public key file and checks its contents.
- `indexnow_submit` checks ownership then sends the approved URLs to IndexNow. Set `confirmed` to true only after the user approves the exact list.

A successful notification does not guarantee indexing. See https://www.indexnow.org/documentation for protocol details. No URLs are submitted automatically.

## Tests

Run `node --test server/*.test.mjs` from this directory. Tests use temporary keys and a simulated HTTP transport.
