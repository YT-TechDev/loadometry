//! Rotations for the private centered orthographic camera.

use crate::{
    Failure,
    motion::CycleSample,
    transition::{BasePose, CameraPose},
};

#[derive(Clone, Copy, Debug)]
pub enum CameraPath {
    Fixed,
    Left,
    Right,
    Up,
    Down,
    DiagonalRight,
    DiagonalLeft,
    Swing,
    Orbit { axis: [f64; 3], angle_deg: f64 },
}

#[derive(Clone, Copy, Debug)]
pub struct Camera {
    pub yaw_deg: f64,
    pub pitch_deg: f64,
    pub roll_deg: f64,
    pub path: CameraPath,
    pub sample: CycleSample,
}

const X: [f64; 3] = [1.0, 0.0, 0.0];
const Y: [f64; 3] = [0.0, 1.0, 0.0];
const Z: [f64; 3] = [0.0, 0.0, 1.0];

fn unit_axis(axis: [f64; 3]) -> Result<[f64; 3], Failure> {
    if !axis.iter().all(|value| (-1.0..=1.0).contains(value)) {
        return Err(Failure::InvalidInput);
    }
    let max = axis[0].abs().max(axis[1].abs()).max(axis[2].abs());
    if max == 0.0 {
        return Err(Failure::InvalidInput);
    }
    let scaled = axis.map(|value| value / max);
    let norm = dot(scaled, scaled).sqrt();
    Ok(scaled.map(|value| value / norm))
}

fn dot([ax, ay, az]: [f64; 3], [bx, by, bz]: [f64; 3]) -> f64 {
    ax * bx + ay * by + az * bz
}

fn cross([ax, ay, az]: [f64; 3], [bx, by, bz]: [f64; 3]) -> [f64; 3] {
    [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx]
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) struct Rotation {
    scalar: f64,
    vector: [f64; 3],
}

impl Rotation {
    const IDENTITY: Self = Self {
        scalar: 1.0,
        vector: [0.0; 3],
    };

    fn axis_angle(axis: [f64; 3], degrees: f64) -> Self {
        if matches!(degrees, -360.0 | 0.0 | 360.0) {
            return Self::IDENTITY;
        }
        let (sin, cos) = (0.5 * degrees.to_radians()).sin_cos();
        Self {
            scalar: cos,
            vector: axis.map(|value| value * sin),
        }
    }

    fn compose(self, other: Self) -> Self {
        let cross = cross(self.vector, other.vector);
        Self {
            scalar: self.scalar * other.scalar - dot(self.vector, other.vector),
            vector: std::array::from_fn(|i| {
                self.scalar * other.vector[i] + other.scalar * self.vector[i] + cross[i]
            }),
        }
    }

    fn normalized(self) -> Self {
        let length = (self.scalar * self.scalar + dot(self.vector, self.vector)).sqrt();
        Self {
            scalar: self.scalar / length,
            vector: self.vector.map(|value| value / length),
        }
    }

    pub(crate) fn world_to_view(self, world: [f64; 3]) -> [f64; 3] {
        // Apply the unit quaternion's conjugate (inverse) to the world vector.
        let inverse = self.vector.map(|value| -value);
        let twice = cross(inverse, world).map(|value| 2.0 * value);
        let perpendicular = cross(inverse, twice);
        std::array::from_fn(|i| world[i] + self.scalar * twice[i] + perpendicular[i])
    }
}

impl Camera {
    pub(crate) fn centered_projection(self) -> Result<Rotation, Failure> {
        // Only Orbit needs the legacy default-view arithmetic. The catalog
        // uses the same rotation for every view, including the fixed default.
        Ok(self
            .projection()?
            .unwrap_or_else(|| self.base_rotation().normalized()))
    }

    fn base_rotation(self) -> Rotation {
        Rotation::axis_angle(Z, self.roll_deg)
            .compose(Rotation::axis_angle(X, self.pitch_deg))
            .compose(Rotation::axis_angle(Y, self.yaw_deg))
    }

    /// A missing rotation selects the D1 projection arithmetic exactly.
    pub(crate) fn projection(self) -> Result<Option<Rotation>, Failure> {
        if ![self.yaw_deg, self.pitch_deg, self.roll_deg]
            .iter()
            .all(|angle| (-360.0..=360.0).contains(angle))
        {
            return Err(Failure::InvalidInput);
        }
        let motion = motion_rotation(self.path, self.sample)?;
        if motion == Rotation::IDENTITY
            && [self.yaw_deg, self.pitch_deg, self.roll_deg] == [20.0, 25.0, 0.0]
        {
            return Ok(None);
        }
        Ok(Some(motion.compose(self.base_rotation()).normalized()))
    }
}

/// A command-path camera: an explicit quaternion base pose or segment with the
/// unchanged D2 periodic motion composed on world axes. It never takes the D1
/// default-view shortcut and never derives a base from Euler angles.
#[derive(Clone, Copy, Debug)]
pub struct CommandCamera {
    pub base: BasePose,
    pub path: CameraPath,
    pub sample: CycleSample,
}

impl CommandCamera {
    /// The view rotation unit(qMotion * qBase) and the sampled base pose.
    pub(crate) fn projection(self) -> Result<(Rotation, CameraPose), Failure> {
        let pose = self.base.sample()?;
        let motion = motion_rotation(self.path, self.sample)?;
        let [x, y, z, w] = pose.orientation;
        let base = Rotation {
            scalar: w,
            vector: [x, y, z],
        };
        Ok((motion.compose(base).normalized(), pose))
    }
}

/// The D2 periodic camera rotation for one path sample.
fn motion_rotation(path: CameraPath, sample: CycleSample) -> Result<Rotation, Failure> {
    let phase = sample.traversal()?;
    let full_turn = phase * 360.0;
    let (axis, degrees) = match path {
        CameraPath::Fixed => (Y, 0.0),
        CameraPath::Left => (Y, -full_turn),
        CameraPath::Right => (Y, full_turn),
        CameraPath::Up => (X, full_turn),
        CameraPath::Down => (X, -full_turn),
        CameraPath::DiagonalRight => (
            [
                -std::f64::consts::FRAC_1_SQRT_2,
                std::f64::consts::FRAC_1_SQRT_2,
                0.0,
            ],
            full_turn,
        ),
        CameraPath::DiagonalLeft => (
            [
                -std::f64::consts::FRAC_1_SQRT_2,
                -std::f64::consts::FRAC_1_SQRT_2,
                0.0,
            ],
            full_turn,
        ),
        CameraPath::Swing => {
            if !sample.ping_pong {
                return Err(Failure::InvalidInput);
            }
            (Y, 60.0 * phase - 30.0)
        }
        CameraPath::Orbit { axis, angle_deg } => {
            if !(0.0..=360.0).contains(&angle_deg)
                || (!sample.ping_pong && !matches!(angle_deg, 0.0 | 360.0))
            {
                return Err(Failure::InvalidInput);
            }
            (unit_axis(axis)?, angle_deg * phase)
        }
    };
    Ok(Rotation::axis_angle(axis, degrees))
}
