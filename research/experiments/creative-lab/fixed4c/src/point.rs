use crate::Failure;
use crate::numeric::{half_edge, input_xyz, output};

/// Scale a reference-cube point locally, then translate by the logical center.
pub fn point(center: [f64; 3], scale: f64, reference: [f64; 3]) -> Result<[f64; 3], Failure> {
    let [cx, cy, cz] = input_xyz(center, -5.0, 5.0)?;
    let scale = half_edge(scale)?;
    let [vx, vy, vz] = input_xyz(reference, -1.0, 1.0)?;
    // A fused multiply-add preserves both the center and unit-scale
    // identities, even for subnormals.
    Ok([
        output(scale.mul_add(vx, cx), -6.0, 6.0)?,
        output(scale.mul_add(vy, cy), -6.0, 6.0)?,
        output(scale.mul_add(vz, cz), -6.0, 6.0)?,
    ])
}
