//! Private D2 cycle reduction and traversal semantics.

use crate::{Curve, Failure, Pose, ease, phase_pose};

pub const CYCLE_UNITS: u64 = 1 << 52;
const MAX_ELAPSED: u64 = (1 << 53) - 1;
const MAX_CYCLE_US: u64 = 2 * u32::MAX as u64;
const RATE_SCALE: i128 = 1_000_000_000_000;
const MIN_VELOCITY: u64 = 10_000_000_000;
const MAX_VELOCITY: u64 = 25_000_000_000_000;

/// Reduce signed motion from an integer anchor. Velocity is the signed product
/// of the Host's speed and local rate, each represented in integer millionths.
pub fn track_position(
    raw: u64,
    elapsed: u64,
    cycle_us: u64,
    velocity: i64,
) -> Result<u64, Failure> {
    if raw >= CYCLE_UNITS
        || elapsed > MAX_ELAPSED
        || !(1..=MAX_CYCLE_US).contains(&cycle_us)
        || !(MIN_VELOCITY..=MAX_VELOCITY).contains(&velocity.unsigned_abs())
    {
        return Err(Failure::InvalidInput);
    }
    // The signed numerator uses at most 98 bits. The modulus uses at most
    // 73 bits, so the remainder times CYCLE_UNITS fits within signed i128.
    let denominator = i128::from(cycle_us) * RATE_SCALE;
    let displacement = i128::from(elapsed) * i128::from(velocity);
    let wrapped = displacement.rem_euclid(denominator);
    let increment = wrapped * i128::from(CYCLE_UNITS) / denominator;
    Ok((raw + increment as u64) % CYCLE_UNITS)
}

#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Easing {
    Linear,
    EaseInOutSine,
    EaseInOutCubic,
}

/// A bounded raw cycle sample, before folding and easing.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub struct CycleSample {
    pub raw: u64,
    pub ping_pong: bool,
    pub easing: Easing,
}

impl CycleSample {
    pub fn traversal(self) -> Result<f64, Failure> {
        if self.raw >= CYCLE_UNITS {
            return Err(Failure::InvalidInput);
        }
        let folded = if self.ping_pong {
            2 * self.raw.min(CYCLE_UNITS - self.raw)
        } else {
            self.raw
        };
        let phase = folded as f64 / CYCLE_UNITS as f64;
        self.easing.apply(phase)
    }
}

impl Easing {
    /// Apply the shared D2 easing definition to a progress in [0, 1].
    pub(crate) fn apply(self, phase: f64) -> Result<f64, Failure> {
        match self {
            Easing::Linear => Ok(phase),
            Easing::EaseInOutSine => ease(phase, Curve::EaseInOutSine),
            Easing::EaseInOutCubic => {
                let distance = phase.min(1.0 - phase);
                let cubic = 4.0 * distance * distance * distance;
                Ok(if phase <= 0.5 { cubic } else { 1.0 - cubic })
            }
        }
    }
}

/// Reenter the established exact pose predicates using an eased D2 traversal.
pub fn block_pose(sample: CycleSample, half_edge: f64, gap: f64) -> Result<Pose, Failure> {
    if !sample.ping_pong && gap != 0.0 {
        return Err(Failure::InvalidInput);
    }
    phase_pose(sample.traversal()?, half_edge, gap, Curve::Linear)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(raw: u64, ping_pong: bool, easing: Easing) -> CycleSample {
        CycleSample {
            raw,
            ping_pong,
            easing,
        }
    }

    #[test]
    fn signed_reduction_keeps_exact_joins_and_scales_after_remainder() {
        let q = CYCLE_UNITS;
        let unit = RATE_SCALE as i64;
        assert_eq!(track_position(q / 8, 0, 3, -unit), Ok(q / 8));
        assert_eq!(track_position(0, 1, 3, unit), Ok(q / 3));
        assert_eq!(track_position(0, 1, 3, -unit), Ok(2 * q / 3));
        assert_eq!(track_position(0, 3, 3, -unit), Ok(0));
        assert_eq!(track_position(0, 3, 6, -unit), Ok(q / 2));
        assert_eq!(track_position(3 * q / 4, 1, 4, unit), Ok(0));
        assert_eq!(track_position(q / 4, 1, 4, -unit), Ok(0));

        let before = track_position(0, MAX_ELAPSED, 1_000, -25 * unit).unwrap();
        // 2^53 - 1 has final two decimal digits 91 and remainder 31 modulo 40.
        // At rate 25, the complete cycle is exactly 40 ticks.
        assert_eq!(before, 9 * q / 40);
        let boundary = track_position(0, MAX_ELAPSED - 31, 1_000, -25 * unit);
        assert_eq!(boundary, Ok(0));
        assert_eq!(
            track_position(0, 1, MAX_CYCLE_US, MIN_VELOCITY as i64),
            Ok(q / (100 * MAX_CYCLE_US))
        );
        assert_eq!(
            track_position(0, 1, MAX_CYCLE_US, -(MIN_VELOCITY as i64)),
            Ok(q - 1 - q / (100 * MAX_CYCLE_US))
        );
    }

    #[test]
    fn track_position_rejects_out_of_domain_integers() {
        for (raw, elapsed, cycle, velocity) in [
            (CYCLE_UNITS, 0, 1, MIN_VELOCITY as i64),
            (0, MAX_ELAPSED + 1, 1, MIN_VELOCITY as i64),
            (0, 0, 0, MIN_VELOCITY as i64),
            (0, 0, MAX_CYCLE_US + 1, MIN_VELOCITY as i64),
            (0, 0, 1, MIN_VELOCITY as i64 - 1),
            (0, 0, 1, MAX_VELOCITY as i64 + 1),
            (0, 0, 1, 0),
            (0, 0, 1, i64::MIN),
        ] {
            assert_eq!(
                track_position(raw, elapsed, cycle, velocity),
                Err(Failure::InvalidInput)
            );
        }
    }

    #[test]
    fn exact_boundaries_and_easing_follow_the_fold() {
        for easing in [
            Easing::Linear,
            Easing::EaseInOutSine,
            Easing::EaseInOutCubic,
        ] {
            assert_eq!(sample(0, true, easing).traversal(), Ok(0.0));
            assert_eq!(sample(CYCLE_UNITS / 4, true, easing).traversal(), Ok(0.5));
            assert_eq!(sample(CYCLE_UNITS / 2, true, easing).traversal(), Ok(1.0));
            assert_eq!(
                sample(3 * CYCLE_UNITS / 4, true, easing).traversal(),
                Ok(0.5)
            );
            assert_eq!(
                sample(CYCLE_UNITS, true, easing).traversal(),
                Err(Failure::InvalidInput)
            );
        }
        let cubic = |raw| sample(raw, true, Easing::EaseInOutCubic).traversal();
        assert_eq!(cubic(CYCLE_UNITS / 8), Ok(0.0625));
        assert_eq!(cubic(7 * CYCLE_UNITS / 8), Ok(0.0625));
        assert_eq!(cubic(3 * CYCLE_UNITS / 8), Ok(0.9375));
        assert_eq!(
            sample(CYCLE_UNITS / 2, false, Easing::EaseInOutCubic).traversal(),
            Ok(0.5)
        );
        let sine = sample(CYCLE_UNITS / 8, true, Easing::EaseInOutSine)
            .traversal()
            .unwrap();
        assert!((sine - (2.0 - 2.0_f64.sqrt()) / 4.0).abs() < 2.0_f64.powi(-50));
        assert_eq!(
            sample(CYCLE_UNITS - 1, true, Easing::Linear).traversal(),
            Ok(2.0 / CYCLE_UNITS as f64)
        );
    }

    #[test]
    fn extended_block_uses_exact_contact_and_extent() {
        let cubic = |raw| sample(raw, true, Easing::EaseInOutCubic);
        assert_eq!(
            block_pose(cubic(0), 0.5, 0.75),
            phase_pose(0.0, 0.5, 0.75, Curve::Linear)
        );
        assert_eq!(
            block_pose(cubic(CYCLE_UNITS / 2), 0.5, 0.75),
            phase_pose(1.0, 0.5, 0.75, Curve::Linear)
        );
        assert_eq!(
            block_pose(cubic(CYCLE_UNITS / 8), 0.5, 0.75),
            phase_pose(0.0625, 0.5, 0.75, Curve::Linear)
        );
        let repeat = sample(1, false, Easing::Linear);
        assert!(block_pose(repeat, 0.5, 0.0).is_ok());
        assert_eq!(block_pose(repeat, 0.5, 0.75), Err(Failure::InvalidInput));
    }
}
