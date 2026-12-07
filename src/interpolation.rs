use crate::Failure;
use crate::numeric::{input, input_xyz, output};

/// Interpolate two logical scalars at a parameter in the closed unit interval.
pub fn lerp(a: f64, b: f64, u: f64) -> Result<f64, Failure> {
    let a = input(a, -8.0, 8.0)?;
    let b = input(b, -8.0, 8.0)?;
    let u = input(u, 0.0, 1.0)?;
    interpolate(a, b, u)
}

/// Interpolate two logical XYZ triples with one shared unit parameter.
pub fn vlerp(a: [f64; 3], b: [f64; 3], u: f64) -> Result<[f64; 3], Failure> {
    let [ax, ay, az] = input_xyz(a, -8.0, 8.0)?;
    let [bx, by, bz] = input_xyz(b, -8.0, 8.0)?;
    let u = input(u, 0.0, 1.0)?;
    Ok([
        interpolate(ax, bx, u)?,
        interpolate(ay, by, u)?,
        interpolate(az, bz, u)?,
    ])
}

fn interpolate(a: f64, b: f64, u: f64) -> Result<f64, Failure> {
    if u == 0.0 || a == b {
        return Ok(a);
    }
    if u == 1.0 {
        return Ok(b);
    }

    let value = u.mul_add(b, (1.0 - u) * a);
    if !value.is_finite() {
        return Err(Failure::InternalInvariant);
    }
    let min = a.min(b);
    let max = a.max(b);
    output(value.clamp(min, max), min, max)
}
