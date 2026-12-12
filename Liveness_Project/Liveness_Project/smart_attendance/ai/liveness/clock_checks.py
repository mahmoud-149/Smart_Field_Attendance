"""
clock_checks.py  --  task B15
=============================
Attendance records carry a time. A worker could cheat by changing the phone's
clock (arrive late, set the clock back, then check in). Two defences:

1. ONLINE: compare the device clock with the server clock. A big difference = flag.

2. OFFLINE (the usual case at a desert site): the phone also has a MONOTONIC
   clock, a stopwatch that only counts up and that the user cannot set.
   Every time the phone talks to the server it saves an "anchor":
       (server time, device clock, monotonic clock) at that moment.
   Later, offline:  expected server time now = anchor server time
                                               + (monotonic now - anchor monotonic)
   If the device clock disagrees with that estimate by more than the limit,
   somebody changed the clock after the last sync.

If neither server time nor a valid anchor is available (first launch, or the
phone rebooted, which resets the monotonic clock), the result says
verified=False. No flag is raised, but the record must be re-checked by the
server when it syncs.

The OS mock-location flag (isMock) is NOT part of this file: it is an input
field of the GPS fix (see movement_checks.GpsFix.is_mock).
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Optional, Tuple

from ai.liveness.config import CONFIG, Config

FLAG_CLOCK_SKEW = "clock_skew"


@dataclass(frozen=True)
class ClockAnchor:
    """Saved at the last successful sync with the server."""
    server_time_s: float   # server clock (epoch seconds) at sync time
    device_wall_s: float   # device clock (epoch seconds) at sync time
    monotonic_s: float     # monotonic clock (seconds) at sync time


@dataclass(frozen=True)
class ClockResult:
    flags: Tuple[str, ...]
    skew_s: Optional[float]   # device clock minus (estimated) server clock; None if unverifiable
    verified: bool            # False = nothing to compare against; server must re-check later
    source: str               # "server", "anchor", "reboot" or "none"


def check_clock(device_wall_s: float,
                monotonic_s: float,
                server_time_s: Optional[float] = None,
                anchor: Optional[ClockAnchor] = None,
                cfg: Config = CONFIG) -> ClockResult:
    """See the module docstring. All times are in seconds."""
    if server_time_s is not None:
        skew = device_wall_s - server_time_s
        source = "server"
    elif anchor is not None:
        elapsed = monotonic_s - anchor.monotonic_s
        if elapsed < 0:
            # monotonic clock went backwards = the phone rebooted since the sync
            return ClockResult((), None, False, "reboot")
        estimated_server_now = anchor.server_time_s + elapsed
        skew = device_wall_s - estimated_server_now
        source = "anchor"
    else:
        return ClockResult((), None, False, "none")

    flags = (FLAG_CLOCK_SKEW,) if abs(skew) > cfg.clock_max_skew_s else ()
    return ClockResult(flags, skew, True, source)
