use crate::easing::ease_unit;
use crate::numeric::{half_edge, input};
use crate::playback::Time;
use crate::{Curve, Failure};

const SIGNS: [[i8; 3]; 8] = [
    [-1, -1, -1],
    [-1, -1, 1],
    [-1, 1, -1],
    [-1, 1, 1],
    [1, -1, -1],
    [1, -1, 1],
    [1, 1, -1],
    [1, 1, 1],
];

/// An admitted logical cube in the fixed motif.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Cube {
    sign: [i8; 3],
    half_edge: f64,
    center: [f64; 3],
}

impl Cube {
    /// The cube's exact XYZ sign identity.
    pub fn sign(&self) -> [i8; 3] {
        self.sign
    }

    pub fn half_edge(&self) -> f64 {
        self.half_edge
    }

    pub fn center(&self) -> [f64; 3] {
        self.center
    }
}

/// The eight logical cubes. Their identities are independent of array order.
pub type Pose = [Cube; 8];

/// Evaluate the fixed motif at an explicitly supplied folded phase.
pub fn phase_pose(p: f64, h: f64, g: f64, curve: Curve) -> Result<Pose, Failure> {
    let phase = input(p, 0.0, 1.0)?;
    let (h, g) = dimensions(h, g)?;
    evaluate(phase, h, g, curve)
}

/// Evaluate the motif at elapsed microseconds and leg duration.
pub fn timed_pose(
    elapsed: i64,
    duration: i64,
    h: f64,
    g: f64,
    curve: Curve,
) -> Result<Pose, Failure> {
    let time = Time::new(elapsed, duration)?;
    let (h, g) = dimensions(h, g)?;
    evaluate(time.playback().p, h, g, curve)
}

fn dimensions(h: f64, g: f64) -> Result<(f64, f64), Failure> {
    Ok((half_edge(h)?, input(g, 0.0, 4.0)?))
}

fn evaluate(phase: f64, h: f64, g: f64, curve: Curve) -> Result<Pose, Failure> {
    let eased = ease_unit(phase, curve)?;
    // A single rounding gives the exact endpoint sums and permits rounded contact.
    let rho = g.mul_add(eased, h);
    admit(&cubes(h, rho), phase, h, g)
}

fn cubes(h: f64, rho: f64) -> Pose {
    SIGNS.map(|sign| Cube {
        sign,
        half_edge: h,
        center: signed_center(sign, rho),
    })
}

fn signed_center(sign: [i8; 3], rho: f64) -> [f64; 3] {
    sign.map(|axis| f64::from(axis) * rho)
}

fn admit(candidate: &[Cube], phase: f64, h: f64, g: f64) -> Result<Pose, Failure> {
    let pose: &Pose = candidate
        .try_into()
        .map_err(|_| Failure::InternalInvariant)?;
    let rho = pose[0].center[0].abs();
    let cap = h + g;
    if !(h..=cap).contains(&rho)
        || ((phase == 0.0 || g == 0.0) && rho != h)
        || (phase == 1.0 && rho != cap)
    {
        return Err(Failure::InternalInvariant);
    }

    // Eight unique signed octants and rho >= h imply disjoint logical interiors.
    let mut seen = [false; 8];
    for cube in pose {
        let index = SIGNS
            .iter()
            .position(|&sign| sign == cube.sign)
            .ok_or(Failure::InternalInvariant)?;
        if seen[index] || cube.half_edge != h || cube.center != signed_center(cube.sign, rho) {
            return Err(Failure::InternalInvariant);
        }
        seen[index] = true;
    }
    Ok(*pose)
}

#[cfg(feature = "conformance")]
pub mod conformance {
    use super::*;

    /// Represent an unchecked candidate cube for test-only admission.
    pub fn injected_cube(sign: [i8; 3], half_edge: f64, center: [f64; 3]) -> Cube {
        Cube {
            sign,
            half_edge,
            center,
        }
    }

    /// Validate ordinary phase inputs before testing exact pose admission.
    pub fn fault_pose(
        p: f64,
        h: f64,
        g: f64,
        _curve: Curve,
        candidate: &[Cube],
    ) -> Result<Pose, Failure> {
        let phase = input(p, 0.0, 1.0)?;
        let (h, g) = dimensions(h, g)?;
        admit(candidate, phase, h, g)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn pose_admission_checks_the_exact_geometry() {
        let h = 0.5;
        let g = 0.5;
        let original = cubes(h, 0.75);
        let mut reordered = original;
        reordered.reverse();
        assert_eq!(admit(&reordered, 0.5, h, g), Ok(reordered));

        let mut changed = original;
        changed[0].center[0] = -changed[0].center[0];
        assert_eq!(admit(&changed, 0.5, h, g), Err(Failure::InternalInvariant));
        changed = original;
        changed[0].center[2] = changed[0].center[2].next_down();
        assert_eq!(admit(&changed, 0.5, h, g), Err(Failure::InternalInvariant));
        changed[0].center[2] = f64::NAN;
        assert_eq!(admit(&changed, 0.5, h, g), Err(Failure::InternalInvariant));
        changed = original;
        changed[0].half_edge = h.next_up();
        assert_eq!(admit(&changed, 0.5, h, g), Err(Failure::InternalInvariant));
        changed = original;
        changed[0] = changed[1];
        assert_eq!(admit(&changed, 0.5, h, g), Err(Failure::InternalInvariant));
        changed = original;
        changed[0].sign[2] = 0;
        assert_eq!(admit(&changed, 0.5, h, g), Err(Failure::InternalInvariant));
        assert_eq!(
            admit(&original[1..], 0.5, h, g),
            Err(Failure::InternalInvariant)
        );
        for rho in [h.next_down(), (h + g).next_up()] {
            assert_eq!(
                admit(&cubes(h, rho), 0.5, h, g),
                Err(Failure::InternalInvariant)
            );
        }
        assert_eq!(admit(&original, 0.0, h, g), Err(Failure::InternalInvariant));
        assert_eq!(admit(&original, 1.0, h, g), Err(Failure::InternalInvariant));
    }
}
