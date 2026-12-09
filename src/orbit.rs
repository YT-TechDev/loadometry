//! Private D1 ring of disjoint spheres in a fixed orthographic view.

use crate::{Failure, playback::Time};
use std::f64::consts::TAU;

const MAX_COUNT: usize = 32;
// Greatest binary64 values at or below sin(pi / count) for counts 6 through 32.
// Keep in sync with packages/web/src/orbit-domain.ts.
const MINIMUM_HALF_CHORD: [f64; 27] = [
    0.5,
    0.4338837391175581,
    0.3826834323650897,
    0.3420201433256687,
    0.3090169943749474,
    0.28173255684142967,
    0.25881904510252074,
    0.23931566428755777,
    0.2225209339563144,
    0.20791169081775931,
    0.19509032201612825,
    0.1837495178165703,
    0.17364817766693033,
    0.1645945902807339,
    0.15643446504023087,
    0.14904226617617444,
    0.14231483827328512,
    0.13616664909624657,
    0.13052619222005157,
    0.12533323356430423,
    0.12053668025532305,
    0.11609291412523022,
    0.11196447610330786,
    0.10811901842394175,
    0.10452846326765347,
    0.10116832198743217,
    0.09801714032956059,
];

// Trigonometric coefficients for the fixed 20° yaw and 25° pitch.
const SIN_YAW: f64 = 0.3420201433256687;
const COS_YAW: f64 = 0.9396926207859084;
const SIN_PITCH: f64 = 0.42261826174069944;
const COS_PITCH: f64 = 0.9063077870366499;

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct ProjectedSphere {
    pub index: usize,
    /// View-space center in logical units. Positive Z faces the observer.
    pub center: [f64; 3],
}

#[derive(Debug)]
pub struct Frame {
    spheres: [ProjectedSphere; MAX_COUNT],
    count: usize,
}

impl Frame {
    /// Occupied spheres in far-to-near order, breaking ties by ring index.
    pub fn spheres(&self) -> &[ProjectedSphere] {
        &self.spheres[..self.count]
    }
}

/// Evaluate one explicit elapsed-time sample and project into the fixed view.
pub fn evaluate(
    elapsed: i64,
    duration: i64,
    count: usize,
    radius: f64,
    size: f64,
) -> Result<Frame, Failure> {
    let time = Time::new(elapsed, duration)?;
    if !(1..=MAX_COUNT).contains(&count)
        || !(0.25..=3.0).contains(&radius)
        || !(0.05..=0.5).contains(&size)
        || size > radius / 2.0
        || (count >= 6 && size >= radius * MINIMUM_HALF_CHORD[count - 6])
    {
        return Err(Failure::InvalidInput);
    }

    let angle = TAU * time.repeat_phase();
    let mut spheres = [ProjectedSphere {
        index: 0,
        center: [0.0; 3],
    }; MAX_COUNT];
    for (index, sphere) in spheres[..count].iter_mut().enumerate() {
        let (sin, cos) = (angle + TAU * index as f64 / count as f64).sin_cos();
        let world_x = radius * cos;
        let world_z = radius * sin;
        // Inverse camera orientation Ry(-20°) Rx(-25°), with ring world Y = 0.
        let pitched_z = COS_PITCH * world_z;
        let center = [
            COS_YAW * world_x - SIN_YAW * pitched_z,
            SIN_PITCH * world_z,
            SIN_YAW * world_x + COS_YAW * pitched_z,
        ];
        *sphere = ProjectedSphere {
            index,
            center: center.map(|component| if component == 0.0 { 0.0 } else { component }),
        };
    }
    spheres[..count].sort_unstable_by(|a, b| {
        a.center[2]
            .total_cmp(&b.center[2])
            .then_with(|| a.index.cmp(&b.index))
    });

    Ok(Frame { spheres, count })
}
