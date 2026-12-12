use loadometry_core::lerp;

#[test]
fn equal_scalar_subnormal_endpoints_preserve_the_exact_bits() {
    let endpoint = f64::from_bits(1);
    for parameter in [0.0_f64.next_up(), 0.25, 0.5, 0.75, 1.0_f64.next_down()] {
        assert_eq!(lerp(endpoint, endpoint, parameter).unwrap().to_bits(), 1);
    }
}

#[cfg(feature = "conformance")]
#[test]
fn one_cube_with_a_consistent_one_ulp_shift_fails_common_magnitude_admission() {
    use loadometry_core::conformance::{fault_pose, injected_cube};
    use loadometry_core::{Curve, Failure, phase_pose};

    let (p, h, g, curve) = (0.5, 0.5, 0.75, Curve::Linear);
    let mut pose = phase_pose(p, h, g, curve).unwrap();
    assert_eq!(fault_pose(p, h, g, curve, &pose), Ok(pose));
    let original = pose[7];
    let rho = original.center()[0].abs();
    let shifted = rho.next_up();
    assert!(h < rho && shifted < h + g);
    pose[7] = injected_cube(
        original.sign(),
        original.half_edge(),
        original.sign().map(|axis| f64::from(axis) * shifted),
    );
    assert_eq!(
        fault_pose(p, h, g, curve, &pose),
        Err(Failure::InternalInvariant)
    );
}
