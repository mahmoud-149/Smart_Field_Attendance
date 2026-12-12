# Defended / undefended table (task B27): liveness, GPS spoofing, clock changes

How to read the **Evidence** column (be honest in the report):
* **Tested (logic):** automatic tests show the code reacts as designed, using simulated or fake data. It does not prove it works on real attacks.
* **To test (B17):** the design says it should work, but only a real attack on a real webcam can show it. **Fill the last column after your tests.**
* **Not testable here:** needs a real phone or hardware.

## Liveness

| Threat | Expected | How | Evidence | Your real result |
|---|---|---|---|---|
| Printed photo, still | Defended | cannot blink or turn when asked | To test (B17) | |
| Photo on a phone screen, still | Defended | same | To test (B17) | |
| Photo rotated or bent in the hand | Probably defended | a flat photo's nose-to-cheek ratio hardly changes when rotated | To test (B17) | |
| Photo with the eyes cut out | Defended | always at least one head-turn challenge (2 different of 3) | To test (B17) | |
| Recorded video, short, not matching the random challenges | Defended | random order and time limit | To test (B17) | |
| Looped video containing blink, left and right many times | **Partly / weak** | random order helps, but a long loop can match | To test (B17) | |
| Another person steps in (face jumps, size changes, second face) | Defended | continuity check | Tested (logic) + To test | |
| Swap at the same place and size | **Partly** | start-vs-end identity check, only with A's real model | Tested (logic with fake embeddings) | |
| Live deepfake / virtual camera | **Undefended** | out of scope | not tested | |
| 3D mask | **Undefended** | out of scope | not tested | |

## GPS spoofing

| Threat | Expected | How | Evidence | Your real result |
|---|---|---|---|---|
| Mock-location app on Android | Defended (basic) | OS mock flag, check-in blocked and flagged | Tested (logic, flag is an input); real flag: Not testable here | |
| Mock-location app on iOS | **Undefended with the considered plugin** | the plugin's flag is always false on iOS | Not testable here | |
| Rooted/hooked phone hiding the mock flag | **Undefended** | out of scope | not tested | |
| Position teleports into the site | Defended | location jump flag, manual review | Tested (logic, trace file) | |
| Frozen coordinates | Defended | frozen-location flag | Tested (logic, trace file) | |
| Impossible speed | Defended | impossible-speed flag | Tested (logic, trace file) | |
| Phone claims perfect accuracy | Defended | perfect-accuracy flag | Tested (logic, trace file) | |
| Spoofer that moves realistically with realistic noise | **Undefended** | looks like a real phone | not tested | |
| Signal-level spoofing (fake satellite signals) | **Undefended** | invisible to software | not tested | |
| Worker outside the site | Defended | geofence | Tested (logic) | |
| Weak GPS (bad accuracy) | Handled | retry, then manual review | Tested (logic) | |

## Clock changes

| Threat | Expected | How | Evidence | Your real result |
|---|---|---|---|---|
| Clock changed while online | Defended | compare with server time | Tested (logic) | |
| Clock changed while offline | Defended | monotonic clock + last-sync anchor | Tested (logic); real monotonic clock: Not testable here | |
| Clock changed, then the phone rebooted | **Undefended until sync** | monotonic clock restarts, result "unverified" | Tested (logic) | |
| First launch, never synced | **Undefended until sync** | nothing to compare with, result "unverified" | Tested (logic) | |

The server should re-check "unverified" records and timestamps when the phone syncs.
