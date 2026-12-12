"""
geofence.py  --  task B3
========================
A geofence is an imaginary circle around a work site: a centre point
(latitude, longitude) plus a radius in metres. A worker may check in only
while the phone is inside the circle AND the GPS reading is trustworthy.

Functions (names come from the task plan):
    haversine()        distance in metres between two GPS points
    inside_site()      True only if accuracy is good AND distance <= radius
    inside_any_site()  same, for a worker assigned to several sites
Extra helper used by decision.py:
    evaluate_location()  returns "inside" / "outside" / "weak_gps" + the reason
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from typing import Optional, Sequence

from ai.liveness.config import CONFIG

EARTH_RADIUS_M = 6_371_008.8  # mean Earth radius in metres

INSIDE = "inside"
OUTSIDE = "outside"
WEAK_GPS = "weak_gps"


@dataclass(frozen=True)
class Site:
    """A work site (what the backend sends to the phone)."""
    site_id: str
    name: str
    lat: float
    lon: float
    radius_m: float
    active: bool = True  # management can deactivate a site; an inactive site accepts nobody


@dataclass(frozen=True)
class LocationResult:
    """Outcome of the location check, used by decision.py."""
    status: str                    # INSIDE, OUTSIDE or WEAK_GPS
    site: Optional[Site]           # the matched site when status == INSIDE
    distance_m: Optional[float]    # distance to the matched / nearest site centre
    reason: str                    # short human-readable explanation


def _validate_lat_lon(lat: float, lon: float) -> None:
    if any(v is None or (isinstance(v, float) and math.isnan(v)) for v in (lat, lon)):
        raise ValueError("latitude/longitude missing or NaN")
    if not -90.0 <= lat <= 90.0:
        raise ValueError(f"latitude out of range: {lat}")
    if not -180.0 <= lon <= 180.0:
        raise ValueError(f"longitude out of range: {lon}")


def haversine(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in METRES between two points given in degrees.

    The Earth is (almost) a sphere, so we cannot use the flat-map formula
    sqrt(dx^2 + dy^2). The haversine formula handles the curvature.
    """
    _validate_lat_lon(lat1, lon1)
    _validate_lat_lon(lat2, lon2)
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = phi2 - phi1
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(a)))


def gps_accuracy_ok(accuracy_m: Optional[float],
                    max_accuracy_m: float = CONFIG.max_gps_accuracy_m) -> bool:
    """True if the GPS accuracy value exists and is within the allowed limit."""
    if accuracy_m is None or math.isnan(accuracy_m) or accuracy_m < 0:
        return False
    return accuracy_m <= max_accuracy_m


def inside_site(lat: float, lon: float, accuracy_m: Optional[float], site: Site,
                max_accuracy_m: float = CONFIG.max_gps_accuracy_m) -> bool:
    """True only if (1) the site is active, (2) GPS accuracy is within the limit
    and (3) the distance to the site centre is within the radius.
    A point exactly ON the circle counts as inside."""
    if not site.active:
        return False
    if not gps_accuracy_ok(accuracy_m, max_accuracy_m):
        return False
    return haversine(lat, lon, site.lat, site.lon) <= site.radius_m


def inside_any_site(lat: float, lon: float, accuracy_m: Optional[float],
                    sites: Sequence[Site],
                    max_accuracy_m: float = CONFIG.max_gps_accuracy_m) -> Optional[Site]:
    """For workers assigned to several sites: return the site the worker is
    inside (the nearest one if circles overlap), or None if inside none."""
    best: Optional[Site] = None
    best_distance = float("inf")
    for site in sites:
        if inside_site(lat, lon, accuracy_m, site, max_accuracy_m):
            d = haversine(lat, lon, site.lat, site.lon)
            if d < best_distance:
                best, best_distance = site, d
    return best


def evaluate_location(lat: Optional[float], lon: Optional[float], accuracy_m: Optional[float],
                      sites: Sequence[Site],
                      max_accuracy_m: float = CONFIG.max_gps_accuracy_m) -> LocationResult:
    """Full location verdict. Separates "outside" from "weak GPS", because the
    decision logic treats them differently (outside = block, weak GPS = retry)."""
    if lat is None or lon is None:
        return LocationResult(WEAK_GPS, None, None, "no GPS fix")
    try:
        _validate_lat_lon(lat, lon)
    except ValueError as exc:
        return LocationResult(WEAK_GPS, None, None, f"invalid coordinates: {exc}")
    if not gps_accuracy_ok(accuracy_m, max_accuracy_m):
        return LocationResult(WEAK_GPS, None, None,
                              f"GPS accuracy {accuracy_m} m is worse than the {max_accuracy_m} m limit")

    active = [s for s in sites if s.active]
    if not active:
        return LocationResult(OUTSIDE, None, None, "worker has no active site assigned")

    match = inside_any_site(lat, lon, accuracy_m, active, max_accuracy_m)
    if match is not None:
        d = haversine(lat, lon, match.lat, match.lon)
        return LocationResult(INSIDE, match, d, f"inside {match.name} ({d:.0f} m from centre)")

    nearest = min(active, key=lambda s: haversine(lat, lon, s.lat, s.lon))
    d = haversine(lat, lon, nearest.lat, nearest.lon)
    return LocationResult(OUTSIDE, None, d,
                          f"{d:.0f} m from {nearest.name} (radius {nearest.radius_m:.0f} m)")
