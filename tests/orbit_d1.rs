use loadometry_core::{Failure, orbit::evaluate};
use std::f64::consts::{FRAC_PI_2, TAU};

const TOLERANCE: f64 = 1.0 / (1_u64 << 44) as f64;

fn near(actual: f64, expected: f64) {
    assert!(
        (actual - expected).abs() <= TOLERANCE,
        "{actual} differs from {expected}"
    );
}

#[test]
fn validates_time_geometry_and_strict_disjointness() {
    for (t, d, count, radius, size) in [
        (-1, 1, 8, 1.5, 0.25),
        (1_i64 << 53, 1, 8, 1.5, 0.25),
        (0, 0, 8, 1.5, 0.25),
        (0, 1_i64 << 32, 8, 1.5, 0.25),
        (0, 1, 0, 1.5, 0.25),
        (0, 1, 33, 1.5, 0.25),
        (0, 1, 1, f64::NAN, 0.25),
        (0, 1, 1, 0.25_f64.next_down(), 0.05),
        (0, 1, 1, 3.0_f64.next_up(), 0.05),
        (0, 1, 1, 1.5, f64::INFINITY),
        (0, 1, 1, 1.5, 0.05_f64.next_down()),
        (0, 1, 1, 1.5, 0.5_f64.next_up()),
        (0, 1, 1, 0.8, 0.4_f64.next_up()),
        (0, 1, 6, 1.0, 0.5),
        (0, 1, 32, 3.0, 0.3),
    ] {
        assert_eq!(
            evaluate(t, d, count, radius, size).unwrap_err(),
            Failure::InvalidInput
        );
    }
    for (count, radius, size) in [
        (1, 0.25, 0.05),
        (1, 0.8, 0.4),
        (5, 1.0, 0.5),
        (6, 1.0, 0.5_f64.next_down()),
        (32, 3.0, 0.29),
    ] {
        assert_eq!(
            evaluate(0, 1, count, radius, size).unwrap().spheres().len(),
            count
        );
    }
}

#[test]
fn repeats_exactly_before_converting_to_phase() {
    let t = (1_i64 << 53) - 1;
    let d = i64::from(u32::MAX);
    let frame = |t, d| evaluate(t, d, 8, 1.5, 0.25).unwrap();
    assert_eq!(frame(t, d).spheres(), frame(t % d, d).spheres());
    assert_eq!(frame(t, 1).spheres(), frame(0, 1).spheres());
    assert_eq!(frame(d * 5, d).spheres(), frame(0, d).spheres());
    assert_ne!(frame(d - 1, d).spheres(), frame(0, d).spheres());
}

// Rotate from view to world, using the documented forward orientation rather
// than copying the flattened world-to-view arithmetic in Core.
fn to_world([x, y, z]: [f64; 3]) -> [f64; 3] {
    let (sin_yaw, cos_yaw) = 20_f64.to_radians().sin_cos();
    let (sin_pitch, cos_pitch) = 25_f64.to_radians().sin_cos();
    let rotated_x = x * cos_yaw + z * sin_yaw;
    let rotated_z = z * cos_yaw - x * sin_yaw;
    [
        rotated_x,
        y * cos_pitch - rotated_z * sin_pitch,
        y * sin_pitch + rotated_z * cos_pitch,
    ]
}

fn dot(a: [f64; 3], b: [f64; 3]) -> f64 {
    a.into_iter().zip(b).map(|(a, b)| a * b).sum()
}

#[test]
fn projects_ring_in_documented_view_with_stable_envelope() {
    for (count, radius, size) in [(1, 0.25, 0.05), (4, 1.0, 0.5), (32, 3.0, 0.29)] {
        for elapsed in [0, 250, 500, 750, 999] {
            let frame = evaluate(elapsed, 1000, count, radius, size).unwrap();
            for sphere in frame.spheres() {
                let mut angle = TAU * sphere.index as f64 / count as f64;
                angle += if elapsed == 999 {
                    TAU - TAU / 1000.0
                } else {
                    FRAC_PI_2 * (elapsed / 250) as f64
                };
                let [x, y, z] = to_world(sphere.center);
                near(x, radius * angle.cos());
                near(y, 0.0);
                near(z, radius * angle.sin());
                near(dot(sphere.center, sphere.center), radius * radius);
                assert!(sphere.center[0].abs() + size <= radius + size + TOLERANCE);
                assert!(sphere.center[1].abs() + size <= radius + size + TOLERANCE);
            }
            assert!(
                frame
                    .spheres()
                    .windows(2)
                    .all(|s| s[0].center[2] <= s[1].center[2])
            );
        }
    }
}

#[test]
fn painter_order_matches_independent_world_ray_hits() {
    let (count, radius, size) = (8, 1.5, 0.48);
    let world_direction = to_world([0.0, 0.0, 1.0]);
    let mut overlapping_rays = 0;
    for elapsed in [0, 137, 713] {
        let frame = evaluate(elapsed, 1000, count, radius, size).unwrap();
        let world_centers: Vec<_> = (0..count)
            .map(|i| {
                let angle = TAU * (i as f64 / count as f64 + elapsed as f64 / 1000.0);
                [radius * angle.cos(), 0.0, radius * angle.sin()]
            })
            .collect();
        for horizontal in -18..=18 {
            for vertical in -10..=10 {
                let x = f64::from(horizontal) / 10.0;
                let y = f64::from(vertical) / 10.0;
                let world_origin = to_world([x, y, 0.0]);
                let mut hits = Vec::new();
                for (index, world_center) in world_centers.iter().enumerate() {
                    let offset =
                        std::array::from_fn(|axis| world_origin[axis] - world_center[axis]);
                    let half_b = dot(world_direction, offset);
                    let discriminant = half_b * half_b - dot(offset, offset) + size * size;
                    if discriminant > TOLERANCE {
                        hits.push((index, -half_b + discriminant.sqrt()));
                    }
                }
                if hits.len() > 1 {
                    overlapping_rays += 1;
                    let nearest = hits.iter().max_by(|a, b| a.1.total_cmp(&b.1)).unwrap();
                    let drawn_top = frame
                        .spheres()
                        .iter()
                        .rev()
                        .find(|sphere| {
                            let [cx, cy, _] = sphere.center;
                            (x - cx).powi(2) + (y - cy).powi(2) < size * size - TOLERANCE
                        })
                        .unwrap();
                    assert_eq!(drawn_top.index, nearest.0, "ray through ({x}, {y})");
                }
            }
        }
    }
    assert!(overlapping_rays > 100);
}
