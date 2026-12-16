# D10 local changes

```
src/features/account/profile/ProfileView.astro     |  5 +-
 src/features/account/profile/styles.css            | 32 ++-------
 src/features/account/settings/SettingsView.astro   | 14 +++-
 src/features/governance-lab/app/LabApp.astro       | 40 ++++++++----
 .../governance-lab/firewall/Workspace.astro        | 11 +---
 .../governance-lab/human-gate/Workspace.astro      | 59 ++++++++---------
 src/features/governance-lab/ledger/Chain.astro     |  2 +-
 src/features/governance-lab/ledger/Workspace.astro | 10 +--
 .../governance-lab/risk-engine/Workspace.astro     |  2 +-
 .../governance-lab/secure-chat/Workspace.astro     | 12 +---
 .../governance-lab/workspace/KernelWorkspace.astro |  3 +-
 src/features/trial/onboarding/OnboardingView.astro |  1 +
 src/layouts/AppLayout.astro                        |  3 +-
 src/scripts/lab-app.ts                             | 76 +++++++++++++++++++++-
 src/scripts/settings.ts                            | 24 +++++--
 src/styles/lab-app.css                             |  6 +-
 tests/google-direct-auth.e2e.mjs                   | 18 ++++-
 tests/profile-settings.e2e.mjs                     |  3 +
 tests/trial-workspace.e2e.mjs                      |  1 +
 19 files changed, 204 insertions(+), 118 deletions(-)
```

New files include src/styles/workspace.css and tests/helpers/workspace-visual.mjs. Source fingerprints in CURRENT-STATE.json.
