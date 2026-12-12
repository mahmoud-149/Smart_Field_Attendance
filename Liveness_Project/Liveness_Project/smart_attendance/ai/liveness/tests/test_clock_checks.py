"""Tests for clock_checks.py (task B15)."""
import pytest

from ai.liveness.clock_checks import FLAG_CLOCK_SKEW, ClockAnchor, check_clock
from ai.liveness.config import with_overrides

NOW = 1_800_000_000.0   # an arbitrary epoch time (seconds)


# ---------------- online: device clock vs server clock ----------------
def test_online_matching_clocks_are_fine():
    r = check_clock(NOW, 100.0, server_time_s=NOW)
    assert r.flags == () and r.verified and r.source == "server" and r.skew_s == 0


@pytest.mark.parametrize("offset", [600, -600, 3600, -86400])
def test_online_big_difference_is_flagged_in_both_directions(offset):
    r = check_clock(NOW + offset, 100.0, server_time_s=NOW)
    assert r.flags == (FLAG_CLOCK_SKEW,) and r.skew_s == offset


def test_online_the_limit_itself_is_allowed_one_second_more_is_not():
    assert check_clock(NOW + 120, 0, server_time_s=NOW).flags == ()
    assert check_clock(NOW + 121, 0, server_time_s=NOW).flags == (FLAG_CLOCK_SKEW,)


def test_online_limit_comes_from_the_config():
    assert check_clock(NOW + 300, 0, server_time_s=NOW, cfg=with_overrides(clock_max_skew_s=600)).flags == ()


# ---------------- offline: monotonic clock + anchor from the last sync ----------------
ANCHOR = ClockAnchor(server_time_s=NOW, device_wall_s=NOW + 4, monotonic_s=1000.0)   # device was 4 s off at sync time


def test_offline_untouched_clock_is_fine():
    # 5 minutes later, the device clock moved forward exactly 5 minutes
    r = check_clock(NOW + 4 + 300, 1300.0, anchor=ANCHOR)
    assert r.flags == () and r.verified and r.source == "anchor" and r.skew_s == pytest.approx(4)


def test_offline_clock_set_forward_is_caught():
    r = check_clock(NOW + 4 + 300 + 3600, 1300.0, anchor=ANCHOR)
    assert r.flags == (FLAG_CLOCK_SKEW,) and r.skew_s == pytest.approx(3604)


def test_offline_clock_set_backward_is_caught():
    r = check_clock(NOW + 4 + 300 - 7200, 1300.0, anchor=ANCHOR)
    assert r.flags == (FLAG_CLOCK_SKEW,)


def test_offline_long_time_after_sync_still_works_because_the_stopwatch_keeps_counting():
    one_day = 86_400
    assert check_clock(NOW + 4 + one_day, 1000.0 + one_day, anchor=ANCHOR).flags == ()


def test_reboot_since_the_sync_cannot_be_verified_and_raises_no_flag():
    r = check_clock(NOW + 5000, 50.0, anchor=ANCHOR)       # monotonic clock restarted from ~0
    assert r.flags == () and not r.verified and r.source == "reboot" and r.skew_s is None


def test_nothing_to_compare_with_is_unverified_not_flagged():
    r = check_clock(NOW, 100.0)
    assert r.flags == () and not r.verified and r.source == "none"


def test_server_time_wins_when_both_are_available():
    r = check_clock(NOW, 1300.0, server_time_s=NOW, anchor=ANCHOR)
    assert r.source == "server" and r.skew_s == 0
