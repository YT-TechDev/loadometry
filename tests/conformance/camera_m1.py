"""Independent M1 camera transition oracle and vector generator (Phase 8F-1).

Imports nothing from the implementation. Two kinds of expectations:

* Represented decisions (admission, the relative scalar and branch, the
  configured adapter) follow the normative binary64 operation order of
  docs/specifications/v020-design/camera-lifecycle.md M1 with Python floats,
  which are IEEE binary64 with correctly rounded division and square root and
  no fused or reassociated operations. These are exact bit expectations.
* Real-valued references (interior samples, zoom, projected coordinates) use
  60-digit decimal arithmetic on the exact binary64 inputs: an explicit
  axis-angle geodesic and rotation matrices, not the sinc sampler or the
  production quaternion sandwich. Only the represented branch sign is shared,
  as qualification gate Q2 requires near the cut.

Usage: python3 -B tests/conformance/camera_m1.py [--check]
Writes (or with --check, compares) tests/conformance/camera_m1_vectors.txt.
"""

import math
import random
import struct
import sys
from decimal import Decimal as D, getcontext
from fractions import Fraction
from pathlib import Path

getcontext().prec = 60
OUT = Path(__file__).with_name("camera_m1_vectors.txt")
CYCLE = 1 << 52
MAX_SAFE = (1 << 53) - 1


# ---------------------------------------------------------------- binary64 M1

def norm64(q):
    m = max(map(abs, q))
    s = [a / m for a in q]
    x, y, z, w = (a * a for a in s)
    n = math.sqrt(((x + y) + z) + w)
    return tuple(a / n for a in s)


def canon64(q):
    x, y, z, w = q
    lead = next((v for v in (w, x, y, z) if v != 0), 0.0)
    return tuple(((-v if lead < 0 else v) or 0.0) for v in q)


def admit64(q):
    assert all(-1 <= v <= 1 for v in q) and any(q)
    return canon64(norm64(q))


def relative64(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    d = (((ax * bx) + (ay * by)) + (az * bz)) + (aw * bw)
    v = [((aw * b[i]) - (bw * a[i])) - ((a[j] * b[k]) - (a[k] * b[j])) or 0.0
         for i, j, k in ((0, 1, 2), (1, 2, 0), (2, 0, 1))]
    if d < 0:
        sign = -1
    elif d > 0:
        sign = 1
    else:
        sign = -1 if next(x for x in v if x) < 0 else 1
    pair = [(sign * x) or 0.0 for x in (*v, d)]
    return d, sign, norm64(pair)


def mul64(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    vec = [((aw * b[i]) + (bw * a[i])) + ((a[j] * b[k]) - (a[k] * b[j]))
           for i, j, k in ((0, 1, 2), (1, 2, 0), (2, 0, 1))]
    return (*vec, (aw * bw) - (((ax * bx) + (ay * by)) + (az * bz)))


def half_turn64(deg):
    if deg in (0.0, 360.0, -360.0):
        return 0.0, 1.0
    h = deg / 2
    k = math.floor(h / 90 + .5)
    r = (h - 90 * k) * float.fromhex("0x1.1df46a2529d39p-6")

    def series(t, sine):
        total = t
        for n in range(1, 10):
            den = (2 * n) * (2 * n + 1) if sine else (2 * n - 1) * (2 * n)
            t = ((-t) * (r * r)) / den
            total = total + t
        return total

    s, c = series(r, True), series(1.0, False)
    return [(s, c), (c, -s), (-s, -c), (-c, s)][k % 4]


def configured64(yaw, pitch, roll):
    sz, cz = half_turn64(roll)
    sx, cx = half_turn64(pitch)
    sy, cy = half_turn64(yaw)
    q = mul64(mul64((0.0, 0.0, sz, cz), (sx, 0.0, 0.0, cx)), (0.0, sy, 0.0, cy))
    return canon64(norm64(q))


# ------------------------------------------------------- 60-digit references

def dec(x):
    return D(Fraction(x).numerator) / D(Fraction(x).denominator)


def _pi():
    def atan_inv(n):
        x, n2, total, k, term = D(1) / n, n * n, D(0), 0, D(1) / n
        while term != 0:
            total += term / (2 * k + 1) * (1 if k % 2 == 0 else -1)
            term /= n2
            k += 1
        return total
    return 16 * atan_inv(5) - 4 * atan_inv(239)


PI = _pi()


def dsin(x):
    x = x % (2 * PI)
    total, term, n = D(0), x, 1
    while abs(term) > D(10) ** -70:
        total += term
        term = -term * x * x / ((n + 1) * (n + 2))
        n += 2
    return total


def dcos(x):
    return dsin(x + PI / 2)


def datan(x):
    if x < 0:
        return -datan(-x)
    if x > 1:
        return PI / 2 - datan(1 / x)
    for _ in range(3):  # halve the argument three times
        x = x / (1 + (1 + x * x).sqrt())
    total, term, k = D(0), x, 0
    while abs(term) > D(10) ** -70:
        total += term / (2 * k + 1) * (1 if k % 2 == 0 else -1)
        term *= x * x
        k += 1
    return 8 * total


def datan2(y, x):
    """Angle in [0, pi] for y >= 0. The exact real scalar can be slightly
    negative where the represented scalar selected the branch (F01)."""
    assert y >= 0
    if x > 0:
        return datan(y / x)
    if x == 0:
        return PI / 2 if y > 0 else D(0)
    return PI - datan(y / -x)


def dnormalize(q):
    n = sum(v * v for v in q).sqrt()
    return [v / n for v in q]


def dmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return [aw * bx + bw * ax + (ay * bz - az * by),
            aw * by + bw * ay + (az * bx - ax * bz),
            aw * bz + bw * az + (ax * by - ay * bx),
            aw * bw - (ax * bx + ay * by + az * bz)]


def dcanon(q):
    x, y, z, w = q
    lead = next((v for v in (w, x, y, z) if abs(v) > D(10) ** -40), D(1))
    return [-v if lead < 0 else v for v in q]


def ease_real(s, easing):
    if easing == 0:
        return s
    if easing == 1:
        return (1 - dcos(PI * s)) / 2
    return 4 * s ** 3 if s <= D(1) / 2 else 1 - 4 * (1 - s) ** 3


def geodesic_ref(a, b, u, sign):
    """Axis-angle reference for start * (conj(start) * sign * target)^u."""
    da = dnormalize([dec(v) for v in a])
    db = dnormalize([dec(sign * v) for v in b])
    r = dmul([-da[0], -da[1], -da[2], da[3]], db)
    vn = sum(v * v for v in r[:3]).sqrt()
    if vn == 0:
        return dcanon(da)
    theta = datan2(vn, r[3])
    axis = [v / vn for v in r[:3]]
    s, c = dsin(u * theta), dcos(u * theta)
    return dcanon(dnormalize(dmul(da, [axis[0] * s, axis[1] * s, axis[2] * s, c])))


def matrix(q):
    x, y, z, w = dnormalize(q)
    return [[1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w)],
            [2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w)],
            [2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]]


def to_view(q, p):
    m = matrix(q)  # world-to-view applies the transpose (inverse) rotation
    return [sum(m[r][c] * p[r] for r in range(3)) for c in range(3)]


def axis_angle_ref(axis, degrees):
    n = sum(dec(v) ** 2 for v in axis).sqrt()
    half = dec(degrees) * PI / 360
    s = dsin(half)
    return [dec(v) / n * s for v in axis] + [dcos(half)]


def rot_x(t):
    return [[1, 0, 0], [0, dcos(t), -dsin(t)], [0, dsin(t), dcos(t)]]


def rot_y(t):
    return [[dcos(t), 0, dsin(t)], [0, 1, 0], [-dsin(t), 0, dcos(t)]]


def rot_z(t):
    return [[dcos(t), -dsin(t), 0], [dsin(t), dcos(t), 0], [0, 0, 1]]


def mat_mul(a, b):
    return [[sum(a[i][k] * b[k][j] for k in range(3)) for j in range(3)] for i in range(3)]


# --------------------------------------------------------------------- output

def h(x):
    return struct.unpack("<Q", struct.pack("<d", float(x)))[0].to_bytes(8, "big").hex()


def hs(values):
    return " ".join(h(v) for v in values)


lines = ["# Generated by tests/conformance/camera_m1.py; do not edit.",
         "# Floats are big-endian hex of binary64 bits."]
rng = random.Random(80101)


def rand_q():
    while True:
        q = tuple(rng.uniform(-1, 1) for _ in range(4))
        if any(q):
            return q


# admit <raw xyzw> <admitted xyzw>
F01_A = (.5, .5, .5, .5)
F01_B1 = (1.0, -2.0 ** -56, -1.0, 0.0)
F01_B2 = (1.0, 2.0 ** -56, -1.0, -2.0 ** -56)
READMIT = (.8037537107803467, -.0697708767564984, .45171704242802746, .7569547494789017)
SUB = 5e-324
admits = [
    (0.0, 0.0, 0.0, 1.0), (0.0, 0.0, 0.0, -1.0), (-1.0, 0.0, 0.0, 0.0), (1.0, 0.0, 0.0, 0.0),
    (0.0, -1.0, 0.0, 0.0), (0.0, 0.0, -1.0, -0.0), F01_A, F01_B1, F01_B2,
    tuple(-v for v in F01_B1), tuple(-v for v in F01_B2), READMIT, tuple(-v for v in READMIT),
    admit64(READMIT), (-0.0, -0.6, 0.0, -0.8), (SUB, 0.0, 0.0, 0.0), (SUB, SUB, 0.0, 1e-310),
    (1.0, SUB, -SUB, 0.0), (0.0, -0.0, -SUB, -0.0), (1e-300, 1.0, 1e-200, 1e-17),
    (1.0, 2.0 ** -30, 2.0 ** -60, 2.0 ** -90), (-2.0 ** -1074, 2.0 ** -1022, 0.0, 0.0),
    (0.0, -0.0, -1e-3, 0.0), (1.0, 1.0, 1.0, 1.0), (-1.0, 1.0, -1.0, 1.0),
] + [rand_q() for _ in range(40)]
for raw in admits:
    lines.append(f"admit {hs(raw)} {hs(admit64(raw))}")
# Readmission is not idempotent for the F01 control input.
assert admit64(READMIT)[1] == -.05838788333076059
assert admit64(admit64(READMIT))[1] == -.05838788333076058
assert admit64(READMIT) == admit64(tuple(-v for v in READMIT))


def cut_target(a, delta, axis=(0.0, 1.0, 0.0)):
    half = (math.pi + delta) / 2
    return admit64(mul64(a, (*(v * math.sin(half) for v in axis), math.cos(half))))


A = admit64(F01_A)
B1, B2 = admit64(F01_B1), admit64(F01_B2)
IDENT = (0.0, 0.0, 0.0, 1.0)
XHALF = admit64((1.0, 0.0, 0.0, 0.0))
ROT = admit64((0.6, 0.0, 0.0, 0.8))
pairs = [(A, B1), (A, B2), (IDENT, XHALF), (XHALF, IDENT), (A, A), (IDENT, IDENT)]
for delta in (1e-3, -1e-3, 1e-9, -1e-9, 2.0 ** -40, -2.0 ** -40):
    pairs.append((ROT, cut_target(ROT, delta)))
pairs += [(admit64(rand_q()), admit64(rand_q())) for _ in range(30)]
# pair <a> <b> <represented d> <sign> <normalized signed pair>
for a, b in pairs:
    d, sign, pair = relative64(a, b)
    lines.append(f"pair {hs(a)} {hs(b)} {h(d)} {sign} {hs(pair)}")
assert relative64(A, B1)[:2] == (0.0, 1) and relative64(A, B2)[:2] == (4.906538933386797e-18, 1)
# Deliberately wrong (x, z, y, w) dot order selects the opposite sign.
for b in (B1, B2):
    ax, ay, az, aw = A
    bx, by, bz, bw = b
    wrong = (((ax * bx) + (az * bz)) + (ay * by)) + (aw * bw)
    vx = ((aw * bx) - (bw * ax)) - ((ay * bz) - (az * by))
    assert (wrong < 0) or (wrong == 0 and vx < 0)

# config <yaw> <pitch> <roll> <adapter quaternion>
configs = [(20.0, 25.0, 0.0), (0.0, 0.0, 0.0), (360.0, -360.0, 0.0), (90.0, 0.0, 0.0),
           (0.0, 90.0, 0.0), (0.0, 0.0, 90.0), (180.0, 180.0, 180.0), (-180.0, 0.0, 0.0),
           (359.99, -270.0, 45.5), (-123.456, 78.9, -0.01), (270.0, -90.0, 135.0),
           (89.99, 90.01, -359.99)]
configs += [tuple(round(rng.uniform(-360, 360), 3) for _ in range(3)) for _ in range(12)]
for yaw, pitch, roll in configs:
    q = configured64(yaw, pitch, roll)
    lines.append(f"config {hs((yaw, pitch, roll))} {hs(q)}")
    # Independent D2 basis transform Rz(roll) Rx(pitch) Ry(yaw).
    deg = lambda v: dec(v) * PI / 180
    ref = mat_mul(mat_mul(rot_z(deg(roll)), rot_x(deg(pitch))), rot_y(deg(yaw)))
    got = matrix([dec(v) for v in q])
    assert max(abs(got[i][j] - ref[i][j]) for i in range(3) for j in range(3)) < D(2) ** -50

# sample <name> <start> <z0> <target> <z1> <duration us> <elapsed us> <easing>
#        <exact: 0 interior, 1 start, 2 target> <reference q> <reference zoom>
samples = []


def add_sample(name, a, z0, b, z1, dur, el, easing):
    samples.append((name, a, z0, b, z1, dur, el, easing))


ROOT_HALF = math.sqrt(.5)
add_sample("identity-x-half-mid", IDENT, .25, XHALF, 1.0, 1_000_000, 500_000, 0)
add_sample("f01-cut-1-mid", A, 1.0, B1, 1.0, 600_000, 300_000, 0)
add_sample("f01-cut-2-mid", A, 1.0, B2, 1.0, 600_000, 300_000, 0)
add_sample("tie-negative-local-x", XHALF, .5, IDENT, .5, 1000, 250, 0)
add_sample("zoom-clock-250ms", IDENT, .25, IDENT, 1.0, 1_000_000, 250_000, 0)
add_sample("zoom-retarget-250ms", IDENT, .4375, IDENT, .75, 500_000, 250_000, 0)
add_sample("hold-identical", A, .5, A, .75, 1000, 400, 0)
add_sample("start-exact", A, .25, B2, 1.0, 1000, 0, 2)
# C(N) is not idempotent on this admitted value, so only an exact copy passes.
add_sample("start-exact-readmission", admit64(READMIT), .5, A, 1.0, 1000, 0, 0)
add_sample("target-exact-readmission", A, .5, admit64(READMIT), 1.0, 1000, 1000, 0)
add_sample("target-exact", A, .25, B2, 1.0, 1000, 1000, 1)
add_sample("target-after", A, .25, B2, 1.0, 1000, MAX_SAFE, 0)
add_sample("zero-duration", A, .25, B1, 1.0, 0, 0, 0)
add_sample("zero-duration-late", A, .25, B1, 1.0, 0, 12345, 1)
add_sample("max-duration-first-us", A, .25, B2, 1.0, 60_000_000, 1, 2)
for delta in (1e-3, -1e-3, 2.0 ** -40, -2.0 ** -40):
    add_sample(f"cut-{delta:+.3g}", ROT, .25, cut_target(ROT, delta), 1.0, 1000, 500, 0)
for angle in (1e-12, 2.0 ** -40, 1e-6, 2.0 ** -12, 3e-4):
    near = admit64(mul64(ROT, (math.sin(angle / 2), 0.0, 0.0, math.cos(angle / 2))))
    add_sample(f"near-{angle:.3g}", ROT, .25, near, .25, 1000, 300, 0)
SUBQ = admit64((1.0, SUB, -SUB, 0.0))
add_sample("subnormal-endpoints", SUBQ, 1.0, admit64((SUB, 1.0, 0.0, 1e-310)), .25, 7, 3, 0)
add_sample("unequal-endpoints", admit64((1e-300, 1.0, 1e-200, 1e-17)),
           .3, admit64((1.0, 2.0 ** -30, 2.0 ** -60, 2.0 ** -90)), .9, 1000, 333, 2)
for easing in (0, 1, 2):
    for el in (1, 250, 500, 750, 999):
        add_sample(f"easing-{easing}-{el}", ROT, .25, B2, 1.0, 1000, el, easing)
for i in range(40):
    dur = rng.randrange(1, 60_000_001)
    add_sample(f"random-{i}", admit64(rand_q()), rng.uniform(.25, 1), admit64(rand_q()),
               rng.uniform(.25, 1), dur, rng.randrange(1, dur) if dur > 1 else 0, rng.randrange(3))

for name, a, z0, b, z1, dur, el, easing in samples:
    if el >= dur:
        exact, q, zoom = 2, b, z1
    elif el == 0:
        exact, q, zoom = 1, a, z0
    else:
        exact = 0
        u = ease_real(D(el) / D(dur), easing)
        _, sign, _ = relative64(a, b)
        q = geodesic_ref(a, b, u, sign)
        zoom = dec(z0) + (dec(z1) - dec(z0)) * u
    lines.append(f"sample {name} {hs(a)} {h(z0)} {hs(b)} {h(z1)} {dur} {el} {easing} "
                 f"{exact} {hs(q)} {h(zoom)}")

# Fixed-text F01 midpoint checks from the accepted R1 resolution.
for b, rough in ((B1, (.853553390593274, .353553390593274, -.146446609406726, .353553390593274)),
                 (B2, (-.146446609406726, .353553390593274, .853553390593274, .353553390593274))):
    ref = geodesic_ref(A, b, D(1) / 2, relative64(A, b)[1])
    assert max(abs(float(r) - v) for r, v in zip(ref, rough)) < 1e-14
    na, nb = dnormalize([dec(x) for x in A]), dnormalize([dec(y) for y in b])
    closed = dnormalize([x + y for x, y in zip(na, nb)])  # independent halfway
    assert max(abs(r - c) for r, c in zip(ref, dcanon(closed))) < D(10) ** -40

# orbit <name> <count> <radius> <size> <object raw> <tag> <start> <z0> <target> <z1>
#       <duration> <elapsed> <easing> <path> <axis xyz> <angle> <camera raw> <ping-pong>
#       <reference zoom> <centers far-to-near ...>
PATHS = {0: None, 2: (0.0, 1.0, 0.0), 3: (1.0, 0.0, 0.0), 8: "orbit"}
RY90 = admit64((0.0, ROOT_HALF, 0.0, ROOT_HALF))


def orbit_case(name, count, radius, size, obj_raw, tag, a, z0, b, z1, dur, el, easing,
               path, axis, angle, cam_raw, ping):
    if tag == 0:
        base, zoom = [dec(v) for v in a], dec(z0)
    elif el >= dur:
        base, zoom = [dec(v) for v in b], dec(z1)
    elif el == 0:
        base, zoom = [dec(v) for v in a], dec(z0)
    else:
        u = ease_real(D(el) / D(dur), easing)
        base = geodesic_ref(a, b, u, relative64(a, b)[1])
        zoom = dec(z0) + (dec(z1) - dec(z0)) * u
    folded = 2 * min(cam_raw, CYCLE - cam_raw) if ping else cam_raw
    phase = Fraction(folded, CYCLE)
    if path == 0:
        motion = [D(0), D(0), D(0), D(1)]
    elif path == 8:
        motion = axis_angle_ref(axis, Fraction(angle) * phase)
    else:
        motion = axis_angle_ref(PATHS[path], 360 * phase)
    view = dmul(motion, base)
    obj_phase = Fraction(obj_raw, CYCLE)
    centers = []
    for i in range(count):
        t = 2 * PI * (dec(obj_phase) + D(i) / D(count))
        world = [dec(radius) * dcos(t), D(0), dec(radius) * dsin(t)]
        centers.append((to_view(view, world), i))
    centers.sort(key=lambda c: (c[0][2], c[1]))
    zs = [c[0][2] for c in centers]
    assert all(b - a > D(10) ** -9 for a, b in zip(zs, zs[1:])), name
    flat = [v for c in centers for v in c[0]]
    lines.append(
        f"orbit {name} {count} {h(radius)} {h(size)} {obj_raw} {tag} {hs(a)} {h(z0)} {hs(b)} "
        f"{h(z1)} {dur} {el} {easing} {path} {hs(axis)} {h(angle)} {cam_raw} {ping} "
        f"{h(zoom)} {hs(flat)}")
    return flat


ZERO4 = (0.0, 0.0, 0.0, 0.0)
known = orbit_case("q1-known-yx", 1, 1.0, .25, 0, 0, RY90, 1.0, ZERO4, 0.0, 0, 0, 0,
                   3, (0.0, 0.0, 0.0), 0.0, CYCLE // 4, 0)
assert max(abs(v - e) for v, e in zip(known, (0, 0, 1))) < D(10) ** -40
orbit_case("held-config-default", 8, 1.5, .25, CYCLE // 7, 0, configured64(20.0, 25.0, 0.0),
           .8, ZERO4, 0.0, 0, 0, 0, 0, (0.0, 0.0, 0.0), 0.0, 0, 0)
orbit_case("segment-right", 7, 1.0, .3, CYCLE // 3, 1, configured64(20.0, 25.0, 0.0), .25,
           admit64((0.1, -0.7, 0.2, 0.4)), 1.0, 600_000, 210_000, 1, 2, (0.0, 0.0, 0.0), 0.0,
           CYCLE // 5, 0)
orbit_case("segment-orbit-axis", 5, 2.0, .4, 12345, 1, A, .5, B2, .75, 1000, 500, 0, 8,
           (0.3, -0.4, 0.5), 270.0, CYCLE // 3, 1)
orbit_case("segment-cut-up", 6, 1.25, .2, CYCLE // 11, 1, ROT, 1.0,
           cut_target(ROT, -2.0 ** -40), .25, 1000, 400, 2, 3, (0.0, 0.0, 0.0), 0.0,
           CYCLE // 9, 0)

text = "\n".join(lines) + "\n"
if "--check" in sys.argv:
    if OUT.read_text() != text:
        sys.exit("camera_m1_vectors.txt differs from the generator output")
    print("camera_m1_vectors.txt matches the independent generator")
else:
    OUT.write_text(text)
    print(f"wrote {len(lines) - 2} vectors to {OUT}")
