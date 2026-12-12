"""Tests for geofence.py (task B4): inside, outside, edge, poor GPS accuracy, several sites."""
import math

import pytest

from ai.liveness.geofence import (INSIDE, OUTSIDE, WEAK_GPS, EARTH_RADIUS_M, Site, evaluate_location,
                                  gps_accuracy_ok, haversine, inside_any_site, inside_site)

CENTER = (30.0, 31.2)
SITE = Site("S1", "Test Site", CENTER[0], CENTER[1], radius_m=100.0)


def north_of_center(metres: float):
    """A point exactly `metres` due north of the centre."""
    return CENTER[0] + math.degrees(metres / EARTH_RADIUS_M), CENTER[1]


# ---------------- haversine ----------------
def test_haversine_zero_distance():
    assert haversine(30, 31, 30, 31) == 0.0


def test_haversine_one_degree_of_latitude():
    assert haversine(0, 0, 1, 0) == pytest.approx(111_195, abs=2)


def test_haversine_is_symmetric():
    a, b = haversine(30.0, 31.2, 31.2, 29.9), haversine(31.2, 29.9, 30.0, 31.2)
    assert a == pytest.approx(b)


def test_haversine_known_city_distance():
    # Cairo -> Alexandria is about 180 km in a straight line
    d = haversine(30.0444, 31.2357, 31.2001, 29.9187)
    assert 175_000 < d < 185_000


def test_haversine_antipodes():
    assert haversine(0, 0, 0, 180) == pytest.approx(math.pi * EARTH_RADIUS_M, rel=1e-9)


@pytest.mark.parametrize("lat,lon", [(91, 0), (-91, 0), (0, 181), (0, -181), (float("nan"), 0)])
def test_haversine_rejects_invalid_coordinates(lat, lon):
    with pytest.raises(ValueError):
        haversine(lat, lon, 0, 0)


# ---------------- GPS accuracy ----------------
@pytest.mark.parametrize("acc,expected", [(5, True), (50, True), (50.1, False), (500, False),
                                          (None, False), (float("nan"), False), (-1, False), (0, True)])
def test_gps_accuracy_ok(acc, expected):
    assert gps_accuracy_ok(acc, max_accuracy_m=50) is expected


# ---------------- inside_site ----------------
def test_clearly_inside():
    assert inside_site(*north_of_center(10), accuracy_m=5, site=SITE)


def test_clearly_outside():
    assert not inside_site(*north_of_center(1000), accuracy_m=5, site=SITE)


def test_right_at_the_edge_counts_as_inside():
    lat, lon = north_of_center(100.0)
    edge_site = Site("E", "Edge", CENTER[0], CENTER[1], radius_m=haversine(lat, lon, *CENTER))
    assert inside_site(lat, lon, 5, edge_site)          # exactly on the circle


def test_just_inside_and_just_outside_the_edge():
    assert inside_site(*north_of_center(99.0), accuracy_m=5, site=SITE)
    assert not inside_site(*north_of_center(101.0), accuracy_m=5, site=SITE)


def test_poor_gps_accuracy_rejects_even_when_inside():
    assert not inside_site(*north_of_center(10), accuracy_m=500, site=SITE)


def test_accuracy_exactly_at_the_limit_is_accepted():
    assert inside_site(*north_of_center(10), accuracy_m=50, site=SITE, max_accuracy_m=50)


def test_inactive_site_never_accepts():
    off = Site("S2", "Closed", CENTER[0], CENTER[1], 100.0, active=False)
    assert not inside_site(*CENTER, accuracy_m=5, site=off)


# ---------------- several sites ----------------
SITE_FAR = Site("S3", "Far Site", 30.05, 31.3, radius_m=200.0)


def test_inside_any_site_returns_the_matching_site():
    assert inside_any_site(*CENTER, accuracy_m=5, sites=[SITE_FAR, SITE]) is SITE
    assert inside_any_site(30.05, 31.3, accuracy_m=5, sites=[SITE, SITE_FAR]) is SITE_FAR


def test_inside_any_site_none_when_inside_none():
    assert inside_any_site(30.2, 31.2, accuracy_m=5, sites=[SITE, SITE_FAR]) is None


def test_inside_any_site_empty_list():
    assert inside_any_site(*CENTER, accuracy_m=5, sites=[]) is None


def test_overlapping_sites_pick_the_nearest_centre():
    near = Site("N", "Near", CENTER[0], CENTER[1], radius_m=500)
    big = Site("B", "Big", north_of_center(200)[0], CENTER[1], radius_m=500)
    assert inside_any_site(*north_of_center(20), accuracy_m=5, sites=[big, near]) is near


def test_inside_any_site_ignores_inactive_sites():
    off = Site("S2", "Closed", CENTER[0], CENTER[1], 100.0, active=False)
    assert inside_any_site(*CENTER, accuracy_m=5, sites=[off]) is None


# ---------------- evaluate_location (used by decision.py) ----------------
def test_evaluate_inside():
    r = evaluate_location(*north_of_center(10), accuracy_m=5, sites=[SITE])
    assert r.status == INSIDE and r.site is SITE and r.distance_m == pytest.approx(10, abs=0.1)


def test_evaluate_outside_reports_distance_to_nearest_site():
    r = evaluate_location(*north_of_center(500), accuracy_m=5, sites=[SITE, SITE_FAR])
    assert r.status == OUTSIDE and r.site is None and r.distance_m == pytest.approx(500, abs=0.5)


def test_evaluate_weak_gps_is_not_the_same_as_outside():
    r = evaluate_location(*north_of_center(10), accuracy_m=500, sites=[SITE])
    assert r.status == WEAK_GPS


@pytest.mark.parametrize("lat,lon", [(None, None), (None, 31.2), (30.0, None)])
def test_evaluate_no_fix_is_weak_gps(lat, lon):
    assert evaluate_location(lat, lon, 5, [SITE]).status == WEAK_GPS


def test_evaluate_invalid_coordinates_is_weak_gps_not_a_crash():
    assert evaluate_location(999, 31.2, 5, [SITE]).status == WEAK_GPS


def test_evaluate_no_active_sites_is_outside():
    off = Site("S2", "Closed", CENTER[0], CENTER[1], 100.0, active=False)
    assert evaluate_location(*CENTER, accuracy_m=5, sites=[off]).status == OUTSIDE
