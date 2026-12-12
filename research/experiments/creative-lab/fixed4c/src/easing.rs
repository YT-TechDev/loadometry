use std::f64::consts::FRAC_PI_2;

use crate::Failure;
use crate::numeric::{input, output};

/// Easing functions defined by the current mathematical profile.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Curve {
    Linear,
    EaseInOutSine,
}

/// Ease a folded phase in the closed unit interval.
pub fn ease(phase: f64, curve: Curve) -> Result<f64, Failure> {
    ease_unit(input(phase, 0.0, 1.0)?, curve)
}

pub(crate) fn ease_unit(phase: f64, curve: Curve) -> Result<f64, Failure> {
    if curve == Curve::Linear || matches!(phase, 0.0 | 0.5 | 1.0) {
        return Ok(phase);
    }

    // The reflected sine square keeps the argument at most pi/4.
    let distance = phase.min(1.0 - phase);
    let sine = (FRAC_PI_2 * distance).sin();
    let square = sine * sine;
    let eased = if phase < 0.5 { square } else { 1.0 - square };
    output(eased, 0.0, 1.0)
}
