use loadometry_core::{Direction, Failure, Playback, play};

const MAX_T: i64 = (1 << 53) - 1;
const MAX_D: i64 = u32::MAX as i64;

#[test]
fn play_validates_closed_integer_domains() {
    for (elapsed, duration) in [(-1, 4), (MAX_T + 1, 4), (0, 0), (0, -1), (0, MAX_D + 1)] {
        assert_eq!(play(elapsed, duration), Err(Failure::InvalidInput));
    }
    assert!(play(MAX_T, MAX_D).is_ok());
}

#[test]
fn play_has_exact_turns_and_reduces_large_time_before_dividing() {
    use Direction::{Outward, Return};
    for (elapsed, duration, direction, q, p) in [
        (0, 4, Outward, 0.0, 0.0),
        (3, 4, Outward, 0.75, 0.75),
        (4, 4, Return, 0.0, 1.0),
        (5, 4, Return, 0.25, 0.75),
        (7, 4, Return, 0.75, 0.25),
        (8, 4, Outward, 0.0, 0.0),
        (MAX_T, 3, Outward, 1.0 / 3.0, 1.0 / 3.0),
        (MAX_T, 1, Return, 0.0, 1.0),
        (MAX_T - 1, 1, Outward, 0.0, 0.0),
        (MAX_D, MAX_D, Return, 0.0, 1.0),
        (2 * MAX_D, MAX_D, Outward, 0.0, 0.0),
        (
            MAX_T,
            MAX_D,
            Outward,
            ((1 << 21) - 1) as f64 / MAX_D as f64,
            ((1 << 21) - 1) as f64 / MAX_D as f64,
        ),
    ] {
        let actual = play(elapsed, duration).unwrap();
        assert_eq!(actual, Playback { direction, q, p });
        assert_eq!(actual.q.to_bits(), q.to_bits());
        assert_eq!(actual.p.to_bits(), p.to_bits());
    }
}

#[test]
fn play_is_independent_of_sample_order_and_backward_seeks() {
    let start = play(0, 7).unwrap();
    let returning = play(13, 7).unwrap();
    assert_eq!(
        returning,
        Playback {
            direction: Direction::Return,
            q: 6.0 / 7.0,
            p: 1.0 / 7.0
        }
    );
    for t in [MAX_T, 1, 14, 12, 6, 1, 13, 0] {
        assert!(play(t, 7).is_ok());
    }
    assert_eq!(play(13, 7), Ok(returning));
    assert_eq!(play(0, 7), Ok(start));
}

#[test]
fn ease_preserves_anchors_and_evaluates_sine() {
    use loadometry_core::{Curve, ease};

    let near_start = 2.0_f64.powi(-30);
    let eased = ease(near_start, Curve::EaseInOutSine).unwrap();
    assert!(eased > 0.0 && eased < near_start * near_start * 3.0);
    for curve in [Curve::Linear, Curve::EaseInOutSine] {
        for (phase, expected) in [(-0.0, 0.0_f64), (0.5, 0.5), (1.0, 1.0)] {
            assert_eq!(ease(phase, curve).unwrap().to_bits(), expected.to_bits());
        }
    }
    let tiny = f64::from_bits(1);
    assert_eq!(ease(tiny, Curve::Linear), Ok(tiny));
    assert_eq!(ease(tiny, Curve::EaseInOutSine).unwrap().to_bits(), 0);

    let quarter = ease(0.25, Curve::EaseInOutSine).unwrap();
    let three_quarters = ease(0.75, Curve::EaseInOutSine).unwrap();
    let expected = (2.0 - 2.0_f64.sqrt()) / 4.0;
    assert!((quarter - expected).abs() <= 8.0 * f64::EPSILON);
    assert!((quarter + three_quarters - 1.0).abs() <= 8.0 * f64::EPSILON);
}

#[test]
fn ease_rejects_adjacent_outside_values_and_nonfinite_inputs() {
    use loadometry_core::{Curve, ease};

    for phase in [
        0.0_f64.next_down(),
        1.0_f64.next_up(),
        f64::NAN,
        f64::NEG_INFINITY,
    ] {
        assert_eq!(ease(phase, Curve::Linear), Err(Failure::InvalidInput));
        assert_eq!(
            ease(phase, Curve::EaseInOutSine),
            Err(Failure::InvalidInput)
        );
    }
    assert!(ease(1.0_f64.next_down(), Curve::EaseInOutSine).is_ok());
}

#[test]
fn lerp_preserves_endpoints_and_handles_cancellation_within_hull() {
    use loadometry_core::lerp;

    let tiny = f64::from_bits(1);
    assert_eq!(lerp(8.0, -tiny, 1.0), Ok(-tiny));
    assert_eq!(lerp(tiny, 8.0, -0.0), Ok(tiny));
    assert_eq!(lerp(-0.0, 8.0, 0.0).unwrap().to_bits(), 0);
    let u = 0.5_f64.next_up();
    let result = lerp(-8.0, 8.0, u).unwrap();
    let expected = 16.0 * (u - 0.5);
    assert!((-8.0..=8.0).contains(&result));
    assert!((result - expected).abs() <= 64.0 * f64::EPSILON);
    let lower = 8.0_f64.next_down();
    assert!((lower..=8.0).contains(&lerp(lower, 8.0, 0.5).unwrap()));
}

#[test]
fn lerp_rejects_invalid_unused_inputs_and_parameter() {
    use loadometry_core::lerp;

    for illegal in [
        8.0_f64.next_up(),
        (-8.0_f64).next_down(),
        f64::NAN,
        f64::INFINITY,
    ] {
        assert_eq!(lerp(0.0, illegal, 0.0), Err(Failure::InvalidInput));
        assert_eq!(lerp(illegal, 0.0, 1.0), Err(Failure::InvalidInput));
    }
    for illegal in [0.0_f64.next_down(), 1.0_f64.next_up(), f64::NAN] {
        assert_eq!(lerp(1.0, 1.0, illegal), Err(Failure::InvalidInput));
    }
}

#[test]
fn vlerp_preserves_equal_components_and_rejects_a_whole_invalid_vector() {
    use loadometry_core::vlerp;

    let tiny = f64::from_bits(1);
    let result = vlerp([tiny, -8.0, -0.0], [tiny, 8.0, 0.0], 0.75).unwrap();
    assert_eq!(result, [tiny, 4.0, 0.0]);
    assert_eq!(result[2].to_bits(), 0);
    assert_eq!(
        vlerp([0.0; 3], [0.0, 0.0, f64::NAN], 0.0),
        Err(Failure::InvalidInput)
    );
}

#[test]
fn point_scales_then_translates_and_preserves_exact_identities() {
    use loadometry_core::point;

    assert_eq!(
        point([0.875, -0.875, 0.875], 0.5, [1.0, 1.0, -1.0]),
        Ok([1.375, -0.375, 0.375])
    );
    assert_eq!(
        point([5.0, -5.0, -0.0], 1.0, [1.0, -1.0, -0.0]),
        Ok([6.0, -6.0, 0.0])
    );
    let tiny = f64::from_bits(1);
    assert_eq!(
        point([tiny, -tiny, -0.0], 1.0 / 1024.0, [-0.0; 3]),
        Ok([tiny, -tiny, 0.0])
    );
    let identity = point([-0.0; 3], 1.0, [tiny, -tiny, -0.0]).unwrap();
    assert_eq!(identity, [tiny, -tiny, 0.0]);
    assert_eq!(identity[2].to_bits(), 0);
}

#[test]
fn point_validates_entire_triples_and_scale() {
    use loadometry_core::point;

    assert_eq!(
        point([0.0, 0.0, 5.0_f64.next_up()], 1.0, [0.0; 3]),
        Err(Failure::InvalidInput)
    );
    assert_eq!(
        point([0.0; 3], 1.0, [0.0, f64::NAN, 0.0]),
        Err(Failure::InvalidInput)
    );
    assert_eq!(
        point([0.0; 3], 1.0, [0.0, 1.0_f64.next_up(), 0.0]),
        Err(Failure::InvalidInput)
    );
    for scale in [
        (1.0_f64 / 1024.0).next_down(),
        1.0_f64.next_up(),
        f64::INFINITY,
    ] {
        assert_eq!(point([0.0; 3], scale, [0.0; 3]), Err(Failure::InvalidInput));
    }
}

#[test]
fn phase_pose_has_all_identities_and_one_exact_center_magnitude() {
    use loadometry_core::{Curve, phase_pose};
    use std::collections::BTreeSet;

    let h = 0.5;
    let pose = phase_pose(0.5, h, 0.75, Curve::EaseInOutSine).unwrap();
    let mut signs = BTreeSet::new();
    for cube in pose {
        assert!(signs.insert(cube.sign()));
        assert_eq!(cube.half_edge().to_bits(), h.to_bits());
        assert_eq!(
            cube.center(),
            cube.sign().map(|sign| f64::from(sign) * 0.875)
        );
    }
    for x in [-1, 1] {
        for y in [-1, 1] {
            for z in [-1, 1] {
                assert!(signs.contains(&[x, y, z]));
            }
        }
    }
}

#[test]
fn phase_pose_has_exact_endpoints_rn_cap_and_permits_rounded_contact() {
    use loadometry_core::{Curve, phase_pose};

    let h = 1.0_f64;
    let tiny_gap = f64::from_bits(1);
    for (p, g, rho) in [
        (-0.0, 4.0, h),
        (0.5, -0.0, h),
        (0.5, tiny_gap, h),
        (1.0, f64::EPSILON / 2.0, h),
        (1.0, 1.5 * f64::EPSILON, h.next_up().next_up()),
        (1.0, 4.0, 5.0),
    ] {
        let pose = phase_pose(p, h, g, Curve::Linear).unwrap();
        for cube in pose {
            assert!(cube.center().iter().all(|axis| axis.abs() == rho));
        }
    }
}

#[test]
fn phase_pose_rejects_invalid_arguments_even_at_rest() {
    use loadometry_core::{Curve, phase_pose};

    let h_min = 1.0_f64 / 1024.0;
    assert!(phase_pose(0.0, h_min, 4.0, Curve::Linear).is_ok());
    for (p, h, g) in [
        (0.0, h_min.next_down(), 0.0),
        (0.0, 1.0_f64.next_up(), 0.0),
        (0.0, 0.5, 0.0_f64.next_down()),
        (0.0, 0.5, 4.0_f64.next_up()),
        (0.0, 0.5, f64::NEG_INFINITY),
        (0.0_f64.next_down(), 0.5, 0.0),
        (1.0_f64.next_up(), 0.5, 0.0),
        (f64::NAN, 0.5, 0.0),
    ] {
        assert_eq!(
            phase_pose(p, h, g, Curve::Linear),
            Err(Failure::InvalidInput)
        );
    }
}

#[test]
fn timed_pose_matches_folded_direct_phase_through_reorders_and_seeks() {
    use loadometry_core::{Curve, phase_pose, timed_pose};

    let curve = Curve::EaseInOutSine;
    let h = 0.5;
    let g = 0.75;
    let duration = 1_500_000;
    let midpoint = phase_pose(0.5, h, g, curve).unwrap();
    let turn = phase_pose(1.0, h, g, curve).unwrap();
    let rest = phase_pose(0.0, h, g, curve).unwrap();
    for (elapsed, expected) in [
        (2_250_000, midpoint),
        (0, rest),
        (1_500_000, turn),
        (750_000, midpoint),
        (3_000_000, rest),
        (2_250_000, midpoint),
    ] {
        assert_eq!(timed_pose(elapsed, duration, h, g, curve), Ok(expected));
    }
    let large = timed_pose(MAX_T, 3, h, g, curve).unwrap();
    assert_eq!(large, phase_pose(1.0 / 3.0, h, g, curve).unwrap());
    // At exact p=1/3, sine easing is 1/4. Check the composite budget once.
    let exact = 0.6875_f64;
    for cube in large {
        for axis in cube.center() {
            let observed = axis.abs();
            assert!((observed - exact).abs() <= f64::EPSILON * (64.0 + 8.0 * observed.max(exact)));
        }
    }
}

#[test]
fn timed_pose_is_atomic_on_error_and_validates_unused_arguments() {
    use loadometry_core::{Curve, timed_pose};

    let curve = Curve::Linear;
    let first = timed_pose(0, 4, 0.5, 1.0, curve).unwrap();
    for (elapsed, duration, h, g) in [
        (0, 0, 0.5, 1.0),
        (0, MAX_D + 1, 0.5, 1.0),
        (MAX_T + 1, 4, 0.5, 1.0),
        (0, 4, 0.0, 1.0),
        (4, 4, 0.5, f64::NAN),
        (0, 4, 0.5, f64::INFINITY),
    ] {
        assert_eq!(
            timed_pose(elapsed, duration, h, g, curve),
            Err(Failure::InvalidInput)
        );
    }
    assert_eq!(timed_pose(0, 4, 0.5, 1.0, curve), Ok(first));
}
