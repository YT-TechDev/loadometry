//! Private v0.2.0 camera transition arithmetic (ADR-0011, M1).
//!
//! Orientations are unit Hamilton quaternions in XYZW order (scalar last),
//! with right-handed active rotations of column vectors. Every operation
//! below uses separately rounded binary64 in the written order. Rust never
//! contracts a multiply and an add into a fused operation and has no
//! reassociation or flush-to-zero, so the order written here is the order
//! evaluated in native and Wasm release builds.
//!
//! External admission (`admit`) normalizes and canonicalizes raw input once.
//! Internal reuse (`endpoint`) only validates stored components and never
//! normalizes or converts them again.

use crate::{Failure, motion::Easing};

/// A quaternion `[x, y, z, w]`.
pub type Quaternion = [f64; 4];

pub const MIN_ZOOM: f64 = 0.25;
pub const MAX_ZOOM: f64 = 1.0;
/// Integer microseconds of the largest admitted duration (60 000 ms).
pub const MAX_DURATION_US: i64 = 60_000_000;
const MAX_ELAPSED_US: i64 = (1 << 53) - 1;
/// Below this magnitude sinc uses its two-term Taylor polynomial.
const TAYLOR_LIMIT: f64 = 1.0 / 4096.0;
/// Integrity bound for the squared norm of a stored endpoint. Admission
/// produces a squared norm within a few units in the last place of one; this
/// only rejects corrupted private input and never changes an accepted value.
const ENDPOINT_NORM_BOUND: f64 = 1.0 / 17_592_186_044_416.0; // 2^-44

fn positive_zero(value: f64) -> f64 {
    if value == 0.0 { 0.0 } else { value }
}

/// N(q): scale by the largest magnitude, then divide by the scaled norm.
/// The caller guarantees finite components that are not all zero; admission
/// and the relative pair establish that precondition.
pub fn normalize([x, y, z, w]: Quaternion) -> Quaternion {
    let m = x.abs().max(y.abs()).max(z.abs()).max(w.abs());
    let scaled = [x / m, y / m, z / m, w / m];
    let [sx, sy, sz, sw] = scaled.map(|value| value * value);
    let norm = (((sx + sy) + sz) + sw).sqrt();
    scaled.map(|value| value / norm)
}

/// C(q): make the first nonzero of (w, x, y, z) positive and clear signed zeros.
pub fn canonical(q: Quaternion) -> Quaternion {
    let [x, y, z, w] = q;
    let negative = [w, x, y, z]
        .into_iter()
        .find(|value| *value != 0.0)
        .is_some_and(|value| value < 0.0);
    q.map(|value| positive_zero(if negative { -value } else { value }))
}

/// External admission: four finite numbers in [-1, 1], not all zero, become
/// C(N(q)). Equal raw input always yields identical components, and q and -q
/// yield the same tuple. Re-admitting a returned value need not keep its bits.
pub fn admit(q: Quaternion) -> Result<Quaternion, Failure> {
    if !q.iter().all(|value| (-1.0..=1.0).contains(value)) || q.iter().all(|v| *v == 0.0) {
        return Err(Failure::InvalidInput);
    }
    Ok(canonical(normalize(q)))
}

/// Internal reuse: validate a stored endpoint without changing its bits.
pub fn endpoint(q: Quaternion) -> Result<Quaternion, Failure> {
    let [x, y, z, w] = q;
    let squared = (((x * x) + (y * y)) + (z * z)) + (w * w);
    if !q.iter().all(|value| (-1.0..=1.0).contains(value))
        || q.iter()
            .any(|value| value.to_bits() == (-0.0_f64).to_bits())
        || canonical(q) != q
        || (squared - 1.0).abs() > ENDPOINT_NORM_BOUND
    {
        return Err(Failure::InvalidInput);
    }
    Ok(q)
}

/// The represented relative scalar d and the sign-selected, unnormalized
/// pair (v, d) of conj(a) * b, before N. The selected scalar is never negative.
pub fn relative_pair(a: Quaternion, b: Quaternion) -> Result<(f64, Quaternion), Failure> {
    let [ax, ay, az, aw] = a;
    let [bx, by, bz, bw] = b;
    let (px, py, pz, pw) = (ax * bx, ay * by, az * bz, aw * bw);
    let d = ((px + py) + pz) + pw;
    let v = [(0, 1, 2), (1, 2, 0), (2, 0, 1)].map(|(i, j, k)| {
        positive_zero(((aw * b[i]) - (bw * a[i])) - ((a[j] * b[k]) - (a[k] * b[j])))
    });
    let negate = if d < 0.0 {
        true
    } else if d > 0.0 {
        false
    } else {
        // Exact represented tie: the first nonzero start-local axis is positive.
        v.into_iter()
            .find(|value| *value != 0.0)
            .ok_or(Failure::InternalInvariant)?
            < 0.0
    };
    let signed = |value: f64| positive_zero(if negate { -value } else { value });
    // The same represented d, with the selected sign, is N's scalar input.
    Ok((d, [signed(v[0]), signed(v[1]), signed(v[2]), signed(d)]))
}

/// The relative rotation, normalized by N without canonicalization or a
/// second branch selection.
pub fn relative(a: Quaternion, b: Quaternion) -> Result<Quaternion, Failure> {
    Ok(normalize(relative_pair(a, b)?.1))
}

/// Hamilton product a * b in the M1 operation order.
pub fn multiply(a: Quaternion, b: Quaternion) -> Quaternion {
    let [ax, ay, az, aw] = a;
    let [bx, by, bz, bw] = b;
    let vector = [(0, 1, 2), (1, 2, 0), (2, 0, 1)]
        .map(|(i, j, k)| ((aw * b[i]) + (bw * a[i])) + ((a[j] * b[k]) - (a[k] * b[j])));
    let scalar = (aw * bw) - (((ax * bx) + (ay * by)) + (az * bz));
    [vector[0], vector[1], vector[2], scalar]
}

fn sinc(x: f64) -> f64 {
    if x == 0.0 {
        1.0
    } else if x.abs() < TAYLOR_LIMIT {
        1.0 - (x * x) / 6.0
    } else {
        x.sin() / x
    }
}

/// An interior geodesic sample start * r^u with C(N) applied once.
fn interior(start: Quaternion, r: Quaternion, u: f64) -> Result<Quaternion, Failure> {
    let [rx, ry, rz, rw] = r;
    let m = rx.abs().max(ry.abs()).max(rz.abs());
    if m == 0.0 {
        // A zero represented relative vector holds the stored orientation.
        return Ok(start);
    }
    let (sx, sy, sz) = (rx / m, ry / m, rz / m);
    let norm = m * (((sx * sx) + (sy * sy)) + (sz * sz)).sqrt();
    let theta = norm.atan2(rw);
    let angle = u * theta;
    let factor = (u * sinc(angle)) / sinc(theta);
    let power = [rx * factor, ry * factor, rz * factor, angle.cos()];
    let sample = canonical(normalize(multiply(start, power)));
    if sample.iter().all(|value| (-1.0..=1.0).contains(value)) {
        Ok(sample)
    } else {
        Err(Failure::InternalInvariant)
    }
}

/// An exact base pose: admitted orientation and zoom.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct CameraPose {
    pub orientation: Quaternion,
    pub zoom: f64,
}

impl CameraPose {
    /// Validate a stored pose without changing its bits.
    pub fn validated(self) -> Result<Self, Failure> {
        if !(MIN_ZOOM..=MAX_ZOOM).contains(&self.zoom) {
            return Err(Failure::InvalidInput);
        }
        Ok(Self {
            orientation: endpoint(self.orientation)?,
            zoom: self.zoom,
        })
    }
}

/// A finite segment between stored endpoints at a bounded elapsed time.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Segment {
    pub start: CameraPose,
    pub target: CameraPose,
    /// Integer microseconds in [0, 60 000 000].
    pub duration_us: i64,
    /// Integer microseconds since the segment origin, in [0, 2^53 - 1].
    pub elapsed_us: i64,
    pub easing: Easing,
}

impl Segment {
    /// Sample the base pose. Endpoints are returned as exact copies.
    pub fn sample(self) -> Result<CameraPose, Failure> {
        let start = self.start.validated()?;
        let target = self.target.validated()?;
        if !(0..=MAX_DURATION_US).contains(&self.duration_us)
            || !(0..=MAX_ELAPSED_US).contains(&self.elapsed_us)
        {
            return Err(Failure::InvalidInput);
        }
        // Zero duration needs no division and has no interior sample.
        if self.elapsed_us >= self.duration_us {
            return Ok(target);
        }
        if self.elapsed_us == 0 {
            return Ok(start);
        }
        // Both integers are exact in binary64; one rounded division.
        let progress = self.elapsed_us as f64 / self.duration_us as f64;
        let u = self.easing.apply(progress)?;
        if !(0.0..=1.0).contains(&u) {
            return Err(Failure::InternalInvariant);
        }
        let r = relative(start.orientation, target.orientation)?;
        let orientation = interior(start.orientation, r, u)?;
        let zoom = start.zoom + (target.zoom - start.zoom) * u;
        if !zoom.is_finite() {
            return Err(Failure::InternalInvariant);
        }
        Ok(CameraPose {
            orientation,
            // Clamp only roundoff to the zoom domain.
            zoom: zoom.clamp(MIN_ZOOM, MAX_ZOOM),
        })
    }
}

/// A held pose or a finite segment, as supplied by the Host.
#[derive(Clone, Copy, Debug, PartialEq)]
pub enum BasePose {
    Held(CameraPose),
    Segment(Segment),
}

impl BasePose {
    pub fn sample(self) -> Result<CameraPose, Failure> {
        match self {
            BasePose::Held(pose) => pose.validated(),
            BasePose::Segment(segment) => segment.sample(),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    const IDENTITY: Quaternion = [0.0, 0.0, 0.0, 1.0];

    #[test]
    fn canonical_clears_signed_zeros_and_orders_the_sign_lead() {
        let q = canonical([-0.0, -0.6, 0.0, -0.8]);
        assert_eq!(q.map(f64::to_bits), [0.0, 0.6, 0.0, 0.8].map(f64::to_bits));
        // A zero scalar leaves X as the lead.
        assert_eq!(canonical([-1.0, 0.0, 0.0, -0.0]), [1.0, 0.0, 0.0, 0.0]);
        assert_eq!(canonical([0.0, -0.0, -1.0, 0.0]), [0.0, 0.0, 1.0, 0.0]);
    }

    #[test]
    fn admission_rejects_out_of_domain_input() {
        for q in [
            [0.0; 4],
            [-0.0, 0.0, -0.0, 0.0],
            [f64::NAN, 0.0, 0.0, 1.0],
            [f64::INFINITY, 0.0, 0.0, 1.0],
            [1.0_f64.next_up(), 0.0, 0.0, 0.0],
            [0.0, 0.0, 0.0, (-1.0_f64).next_down()],
        ] {
            assert_eq!(admit(q), Err(Failure::InvalidInput));
        }
        assert_eq!(admit([0.0, 0.0, 0.0, -1.0]), Ok(IDENTITY));
        assert_eq!(admit([0.0, 0.0, 0.0, f64::from_bits(1)]), Ok(IDENTITY));
    }

    #[test]
    fn endpoint_validation_never_renormalizes() {
        assert_eq!(endpoint(IDENTITY), Ok(IDENTITY));
        // A non-canonical sign, a signed zero or a non-unit tuple is corrupted.
        for q in [
            [0.0, 0.0, 0.0, -1.0],
            [-0.0, 0.0, 0.0, 1.0],
            [0.0, 0.0, 0.0, 0.5],
            [0.0; 4],
            [f64::NAN, 0.0, 0.0, 1.0],
        ] {
            assert_eq!(endpoint(q), Err(Failure::InvalidInput));
        }
    }

    #[test]
    fn exact_zero_relative_scalar_and_vector_is_an_invariant_failure() {
        assert_eq!(
            relative([0.0; 4], IDENTITY),
            Err(Failure::InternalInvariant)
        );
    }

    #[test]
    fn sinc_switches_to_taylor_below_the_limit() {
        assert_eq!(sinc(0.0), 1.0);
        let below = TAYLOR_LIMIT.next_down();
        assert_eq!(sinc(below), 1.0 - (below * below) / 6.0);
        assert_eq!(sinc(TAYLOR_LIMIT), TAYLOR_LIMIT.sin() / TAYLOR_LIMIT);
    }
}
