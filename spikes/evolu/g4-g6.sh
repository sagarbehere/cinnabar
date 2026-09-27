#!/usr/bin/env bash
# G4: two replicas sync through the local relay.
# G6: concurrent offline edits to two different custom properties on the same task,
#     comparing props-as-JSON-column (A) with one-row-per-property (B).
set -euo pipefail
cd "$(dirname "$0")"
rm -rf data/peer-a data/peer-b
peer() { node src/peer.ts "$@" 2>/dev/null | { grep -v -E '^(createEvolu|tabLeader|leaderAcquired)' || true; }; }

echo "1. A creates a task online"
ID=$(peer peer-a online seed "Raw SQL WHERE through Kysely")
echo "   task $ID"

echo "2. B comes online and receives it (G4)"
peer peer-b online set-json "$ID" seen "yes" >/dev/null
peer peer-b online show "$ID"

echo "3. Both go offline and edit different properties of the same task"
peer peer-a offline set-json "$ID" priority P1
peer peer-a offline set-row  "$ID" priority P1
sleep 1
peer peer-b offline set-json "$ID" energy high
peer peer-b offline set-row  "$ID" energy high

echo "4. Both reconnect; each pushes its offline changes and pulls the other's"
peer peer-a online show "$ID" priority >/dev/null
peer peer-b online show "$ID" priority,energy >/dev/null
echo "5. Converged state on each replica"
peer peer-a online show "$ID" priority,energy
peer peer-b online show "$ID" priority,energy
