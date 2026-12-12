//! Private D3 geometry for the centered orthographic camera.

use crate::{
    Failure,
    camera::{Camera, CommandCamera, Rotation},
    motion::CycleSample,
    transition::CameraPose,
};
use std::f64::consts::{FRAC_PI_3, FRAC_PI_4, TAU};

const MAX_MARKS: usize = 64;
const CRYSTAL_FACES: usize = 12;

#[derive(Clone, Copy, Debug)]
pub enum Geometry {
    Helix {
        count: usize,
        turns: f64,
        radius: f64,
        height: f64,
    },
    Crystal {
        size: f64,
        pulse: f64,
    },
    Wave {
        count: usize,
        amplitude: f64,
        wavelength: f64,
    },
    Particle {
        count: usize,
        radius: f64,
        seed: u32,
    },
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Mark {
    pub index: usize,
    pub center: [f64; 3],
    pub radii: [f64; 2],
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Facet {
    pub index: usize,
    pub vertices: [[f64; 2]; 3],
}

#[derive(Debug, PartialEq)]
pub struct Frame {
    extent: f64,
    marks: [Mark; MAX_MARKS],
    mark_count: usize,
    facets: [Facet; CRYSTAL_FACES],
    facet_count: usize,
}

impl Frame {
    /// Stable logical half-extent of the centered orthographic fit.
    pub fn extent(&self) -> f64 {
        self.extent
    }

    /// Occupied screen marks sorted far-to-near, with exact ties by identity.
    pub fn marks(&self) -> &[Mark] {
        &self.marks[..self.mark_count]
    }

    /// Projected front faces in identity order, with vertices in Y-up view.
    pub fn facets(&self) -> &[Facet] {
        &self.facets[..self.facet_count]
    }

    fn new(extent: f64) -> Self {
        Self {
            extent,
            marks: [Mark {
                index: 0,
                center: [0.0; 3],
                radii: [0.0; 2],
            }; MAX_MARKS],
            mark_count: 0,
            facets: [Facet {
                index: 0,
                vertices: [[0.0; 2]; 3],
            }; CRYSTAL_FACES],
            facet_count: 0,
        }
    }

    fn from_marks(
        extent: f64,
        count: usize,
        view: Rotation,
        sample: impl Fn(usize) -> ([f64; 3], [f64; 2]),
    ) -> Self {
        let mut frame = Self::new(extent);
        frame.mark_count = count;
        let marks = &mut frame.marks[..count];
        for (index, mark) in marks.iter_mut().enumerate() {
            let (world, radii) = sample(index);
            let center = view.world_to_view(world).map(canonical_zero);
            *mark = Mark {
                index,
                center,
                radii,
            };
        }
        sort_far_to_near(marks);
        frame
    }
}

/// One non-generic depth sort shared by every mark geometry.
fn sort_far_to_near(marks: &mut [Mark]) {
    marks.sort_unstable_by(|a, b| {
        a.center[2]
            .total_cmp(&b.center[2])
            .then_with(|| a.index.cmp(&b.index))
    });
}

fn canonical_zero(value: f64) -> f64 {
    if value == 0.0 { 0.0 } else { value }
}

/// Evaluate independent D2 samples without a clock or per-frame state.
pub fn evaluate(geometry: Geometry, object: CycleSample, camera: Camera) -> Result<Frame, Failure> {
    let phase = object_phase(object)?;
    let view = camera.centered_projection()?;
    geometry_frame(geometry, phase, view)
}

/// Evaluate a command-path base pose or segment with the retained geometry.
/// Returns the frame and the sampled base pose; the Host forwards the sampled
/// zoom to preparation.
pub fn evaluate_command(
    geometry: Geometry,
    object: CycleSample,
    camera: CommandCamera,
) -> Result<(Frame, CameraPose), Failure> {
    let phase = object_phase(object)?;
    let (view, pose) = camera.projection()?;
    Ok((geometry_frame(geometry, phase, view)?, pose))
}

fn object_phase(object: CycleSample) -> Result<f64, Failure> {
    let traversal = object.traversal()?;
    Ok(if traversal == 1.0 { 0.0 } else { traversal })
}

fn geometry_frame(geometry: Geometry, phase: f64, view: Rotation) -> Result<Frame, Failure> {
    let frame = match geometry {
        Geometry::Helix {
            count,
            turns,
            radius,
            height,
        } if (2..=32).contains(&count)
            && (1.0..=4.0).contains(&turns)
            && (0.25..=3.0).contains(&radius)
            && (0.25..=4.0).contains(&height) =>
        {
            helix(count, turns, radius, height, phase, view)
        }
        Geometry::Crystal { size, pulse }
            if (0.25..=2.0).contains(&size) && (0.0..=0.5).contains(&pulse) =>
        {
            crystal(size, pulse, phase, view)
        }
        Geometry::Wave {
            count,
            amplitude,
            wavelength,
        } if (2..=32).contains(&count)
            && (0.0..=2.0).contains(&amplitude)
            && (2.0..=16.0).contains(&wavelength) =>
        {
            wave(count, amplitude, wavelength, phase, view)
        }
        Geometry::Particle {
            count,
            radius,
            seed,
        } if (1..=MAX_MARKS).contains(&count) && (0.25..=3.0).contains(&radius) => {
            particle(count, radius, seed, phase, view)
        }
        _ => return Err(Failure::InvalidInput),
    };
    Ok(frame)
}

fn helix(count: usize, turns: f64, radius: f64, height: f64, phase: f64, view: Rotation) -> Frame {
    let ball = radius.hypot(height / 2.0);
    let spin = TAU * phase + FRAC_PI_4;
    Frame::from_marks(ball * 1.17, count, view, |index| {
        let axial = index as f64 / (count - 1) as f64;
        let angle = TAU * turns * axial + spin;
        let (sin, cos) = angle.sin_cos();
        let mark_radius = ball * (0.132 + 0.038 * (TAU * (axial - phase)).cos());
        (
            [radius * cos, height * (axial - 0.5), radius * sin],
            [mark_radius; 2],
        )
    })
}

fn crystal(size: f64, pulse: f64, phase: f64, view: Rotation) -> Frame {
    let upper = 1.29;
    let mut frame = Frame::new(upper * (size + 0.25) * (1.0 + pulse));
    let (sin_turn, cos_turn) = (TAU * phase).sin_cos();
    let (sin_tilt, cos_tilt) = 0.21_f64.sin_cos();
    let scale = size * (1.0 + pulse * sin_turn);
    let points: [[f64; 2]; 8] = std::array::from_fn(|index| {
        let [x, y, z] = match index {
            6 => [0.0, upper, 0.0],
            7 => [0.0, -1.02, 0.0],
            _ => {
                let (sin, cos) = (TAU * index as f64 / 6.0).sin_cos();
                [0.77 * cos, -0.12, 0.77 * sin]
            }
        };
        let tilted_y = cos_tilt * y - sin_tilt * z;
        let tilted_z = sin_tilt * y + cos_tilt * z;
        let world = [
            cos_turn * x + sin_turn * tilted_z,
            tilted_y,
            -sin_turn * x + cos_turn * tilted_z,
        ];
        let [x, y, _] = view.world_to_view(world.map(|value| value * scale));
        [canonical_zero(x), canonical_zero(y)]
    });
    for j in 0..6 {
        let k = (j + 1) % 6;
        for (index, vertices) in [
            (2 * j, [points[6], points[k], points[j]]),
            (2 * j + 1, [points[7], points[j], points[k]]),
        ] {
            let [[ax, ay], [bx, by], [cx, cy]] = vertices;
            let signed_area = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax);
            if signed_area > 0.0 {
                frame.facets[frame.facet_count] = Facet { index, vertices };
                frame.facet_count += 1;
            }
        }
    }
    frame
}

fn wave(count: usize, amplitude: f64, wavelength: f64, phase: f64, view: Rotation) -> Frame {
    let x_max = 0.2 * (count - 1) as f64;
    let profile = amplitude / (0.5 + amplitude);
    let extent = x_max.hypot(amplitude) + 0.165 + 0.16 * profile;
    Frame::from_marks(extent, count, view, |index| {
        let angle = TAU * (index as f64 / wavelength - phase) + FRAC_PI_4;
        let (sin, cos) = angle.sin_cos();
        (
            [
                0.4 * (index as f64 - (count - 1) as f64 / 2.0),
                amplitude * sin,
                0.42 * amplitude * cos,
            ],
            [0.146, 0.165 + 0.08 * profile * (1.0 + sin)],
        )
    })
}

fn particle(count: usize, radius: f64, seed: u32, phase: f64, view: Rotation) -> Frame {
    let turn = TAU * phase;
    Frame::from_marks(radius * 1.11 + 0.2, count, view, |index| {
        let [latitude, azimuth, distance, drift, size] =
            std::array::from_fn(|lane| seeded_draw(seed, (5 * index + lane + 1) as u32));
        let y = 2.0 * latitude - 1.0;
        let horizontal = (1.0 - y * y).sqrt();
        let angle = TAU * azimuth + 0.54 * (turn + TAU * drift).sin();
        let (sin, cos) = angle.sin_cos();
        let radial = radius
            * (0.46 + 0.54 * distance.cbrt())
            * (0.84 + 0.16 * (turn - TAU * distance + FRAC_PI_3).cos());
        (
            [
                radial * horizontal * cos,
                radial * y,
                radial * horizontal * sin,
            ],
            [radius * (0.048 + 0.062 * size); 2],
        )
    })
}

fn seeded_draw(seed: u32, address: u32) -> f64 {
    let mut bits = seed.wrapping_add(address.wrapping_mul(0x9e37_79b9));
    bits = (bits ^ (bits >> 16)).wrapping_mul(0x85eb_ca6b);
    bits = (bits ^ (bits >> 13)).wrapping_mul(0xc2b2_ae35);
    f64::from(bits ^ (bits >> 16)) / 4_294_967_296.0
}
