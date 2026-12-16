# Operator-issued licences

POST /app/api/operator/contracts/ uses the authenticated Kernel handler. Each request binds an event ID, decision reference, contract reference and one to five distinct versioned product lines. Migration 0067 takes tenant locks and checks the approved operator roster and unexpired contract mandate. It delegates changes to the existing 0053 function. A failed line rolls back every change. Duplicate responses describe the original action, never current access.

A trial conversion requires a finite, separately authorized retention deadline covering the term. Original read access and trial timestamps are preserved. Recheck after trial expiry and deny full export for a partial licence. Perpetual conversion needs a separate retention design. Contract events and product history are stored transactionally. Cryptographic Ledger anchoring of contract events remains open.
