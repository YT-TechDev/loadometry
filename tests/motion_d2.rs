use loadometry_core::{
    Failure,
    motion::{CYCLE_UNITS, CycleSample, Easing},
    orbit::{Camera, CameraPath, Frame, ObjectSample, evaluate, evaluate_composed},
};

const TOL: f64 = 1.0 / (1_u64 << 44) as f64;

fn linear(raw: u64, ping_pong: bool) -> CycleSample {
    CycleSample {
        raw,
        ping_pong,
        easing: Easing::Linear,
    }
}

fn camera(path: CameraPath, sample: CycleSample) -> Camera {
    Camera {
        yaw_deg: 0.0,
        pitch_deg: 0.0,
        roll_deg: 0.0,
        path,
        sample,
    }
}

fn object_zero() -> ObjectSample {
    ObjectSample::Extended(linear(0, false))
}

fn project(camera: Camera) -> [f64; 3] {
    evaluate_composed(object_zero(), camera, 1, 1.0, 0.25)
        .unwrap()
        .spheres()[0]
        .center
}

fn near(actual: [f64; 3], expected: [f64; 3]) {
    for (actual, expected) in actual.into_iter().zip(expected) {
        assert!(
            (actual - expected).abs() <= TOL,
            "actual {actual}, expected {expected}"
        );
    }
}

#[test]
fn named_paths_follow_active_world_axis_signs() {
    let q = linear(CYCLE_UNITS / 4, false);
    let s = 1.0 / 2.0_f64.sqrt();
    for (path, expected) in [
        (CameraPath::Fixed, [1.0, 0.0, 0.0]),
        (CameraPath::Left, [0.0, 0.0, -1.0]),
        (CameraPath::Right, [0.0, 0.0, 1.0]),
        (CameraPath::Up, [1.0, 0.0, 0.0]),
        (CameraPath::Down, [1.0, 0.0, 0.0]),
        (CameraPath::DiagonalRight, [0.5, -0.5, s]),
        (CameraPath::DiagonalLeft, [0.5, 0.5, -s]),
    ] {
        near(project(camera(path, q)), expected);
    }
    // A center along +Z independently distinguishes up from down.
    for (path, expected) in [(CameraPath::Up, 1.0), (CameraPath::Down, -1.0)] {
        let frame =
            evaluate_composed(ObjectSample::Extended(q), camera(path, q), 1, 1.0, 0.25).unwrap();
        near(frame.spheres()[0].center, [0.0, expected, 0.0]);
    }

    let start = camera(CameraPath::Swing, linear(0, true));
    let turn = camera(CameraPath::Swing, linear(CYCLE_UNITS / 2, true));
    let mid = camera(CameraPath::Swing, linear(CYCLE_UNITS / 4, true));
    near(project(start), [3.0_f64.sqrt() / 2.0, 0.0, -0.5]);
    near(project(turn), [3.0_f64.sqrt() / 2.0, 0.0, 0.5]);
    assert_eq!(project(mid), [1.0, 0.0, 0.0]);
}

#[test]
fn motion_premultiplies_base_and_projection_inverts_both() {
    let view = Camera {
        yaw_deg: 90.0,
        pitch_deg: 90.0,
        roll_deg: 90.0,
        path: CameraPath::Right,
        sample: linear(CYCLE_UNITS / 4, false),
    };
    // +X -> +Z under inverse world motion -> +Z under inverse roll
    // -> +Y under inverse pitch -> +Y under inverse yaw.
    near(project(view), [0.0, 1.0, 0.0]);
    // Postmultiplication or reversing the base order maps this case elsewhere.
    let wrong_order_value = [0.0, 0.0, 1.0];
    assert!((project(view)[2] - wrong_order_value[2]).abs() > 0.9);
}

#[test]
fn robust_axis_normalization_and_camera_admission() {
    let smallest = f64::from_bits(1);
    let sample = linear(CYCLE_UNITS / 4, false);
    let axis = |axis| {
        camera(
            CameraPath::Orbit {
                axis,
                angle_deg: 360.0,
            },
            sample,
        )
    };
    near(
        project(axis([-smallest, smallest, 0.0])),
        [0.5, -0.5, 2.0_f64.sqrt() / 2.0],
    );
    near(
        project(axis([-0.25, 0.25, 0.0])),
        project(axis([-1.0, 1.0, 0.0])),
    );
    assert!(project(axis([0.0, -1.0, 0.0]))[2] < -0.9);
    let reject = |view| {
        matches!(
            evaluate_composed(object_zero(), view, 1, 1.0, 0.25),
            Err(Failure::InvalidInput)
        )
    };
    assert!(reject(axis([0.0; 3])));
    assert!(reject(axis([1.1, 0.0, 0.0])));
    assert!(reject(axis([f64::NAN, 0.0, 0.0])));
    assert!(reject(axis([0.0, 0.0, f64::INFINITY])));
    assert!(reject(Camera {
        pitch_deg: 360.01,
        ..axis([1.0, 0.0, 0.0])
    }));
    assert!(reject(camera(CameraPath::Swing, sample)));
    assert!(reject(camera(
        CameraPath::Orbit {
            axis: [0.0, 1.0, 0.0],
            angle_deg: 90.0
        },
        sample
    )));
    let partial = camera(
        CameraPath::Orbit {
            axis: [0.0, 1.0, 0.0],
            angle_deg: 90.0,
        },
        linear(CYCLE_UNITS / 2, true),
    );
    near(project(partial), [0.0, 0.0, 1.0]);
    let zero = camera(
        CameraPath::Orbit {
            axis: [0.0, 1.0, 0.0],
            angle_deg: 0.0,
        },
        sample,
    );
    assert_eq!(project(zero), [1.0, 0.0, 0.0]);
}

fn assert_depth_and_fit(frame: &Frame, radius: f64, size: f64) -> usize {
    let mut overlapping_rays = 0;
    for (i, near) in frame.spheres().iter().enumerate() {
        let [nx, ny, nz] = near.center;
        assert!((nx.hypot(ny).hypot(nz) - radius).abs() <= TOL);
        assert!(nx.abs() + size <= radius + size + TOL);
        assert!(ny.abs() + size <= radius + size + TOL);
        for far in &frame.spheres()[..i] {
            let [fx, fy, fz] = far.center;
            assert!(fz <= nz);
            if fz == nz {
                assert!(far.index < near.index);
            }
            let half_distance = (nx - fx).hypot(ny - fy) / 2.0;
            if half_distance < size {
                // The midpoint of the two projected centers hits both interiors.
                let half_depth = (size * size - half_distance * half_distance).sqrt();
                assert!(fz + half_depth < nz - half_depth + TOL);
                overlapping_rays += 1;
            }
        }
    }
    overlapping_rays
}

#[test]
fn rotated_spheres_stay_within_the_fit_and_preserve_ray_visibility() {
    let mut overlaps = 0;
    let radius = 1.5;
    let size = 0.4;
    for index in 0..32 {
        let sample = linear(index * CYCLE_UNITS / 32, false);
        let view = Camera {
            yaw_deg: 113.0,
            pitch_deg: -74.0,
            roll_deg: 21.0,
            path: CameraPath::Orbit {
                axis: [0.76, -0.2, 0.43],
                angle_deg: 360.0,
            },
            sample,
        };
        let object = ObjectSample::Extended(linear(index * CYCLE_UNITS / 64, true));
        let frame = evaluate_composed(object, view, 8, radius, size).unwrap();
        overlaps += assert_depth_and_fit(&frame, radius, size);
    }
    assert!(
        overlaps > 0,
        "a mistaken view without occlusion could make this test vacuous"
    );

    let face_on = Camera {
        pitch_deg: 90.0,
        ..camera(CameraPath::Fixed, linear(0, false))
    };
    let frame = evaluate_composed(object_zero(), face_on, 8, radius, size).unwrap();
    assert_eq!(assert_depth_and_fit(&frame, radius, size), 0);

    let tied = Camera {
        roll_deg: 25.0,
        ..camera(CameraPath::Fixed, linear(0, false))
    };
    let frame = evaluate_composed(object_zero(), tied, 2, radius, size).unwrap();
    assert_eq!(frame.spheres()[0].center[2], 0.0);
    // Changing the camera cannot admit D1 intersecting geometry.
    assert!(matches!(
        evaluate_composed(object_zero(), tied, 32, radius, size),
        Err(Failure::InvalidInput)
    ));
}

#[test]
fn default_projection_with_timed_object_reuses_the_exact_legacy_samples() {
    let view = Camera {
        yaw_deg: 20.0,
        pitch_deg: 25.0,
        ..camera(CameraPath::Fixed, linear(0, false))
    };
    for duration in [1, 1_500_000, 4_294_967_000] {
        for elapsed in [0, 1, duration, duration + 1, (1_i64 << 53) - 1] {
            let sample = ObjectSample::Legacy { elapsed, duration };
            let expected = evaluate(elapsed, duration, 8, 1.5, 0.25).unwrap();
            let actual = evaluate_composed(sample, view, 8, 1.5, 0.25).unwrap();
            for (actual, expected) in actual.spheres().iter().zip(expected.spheres()) {
                assert_eq!(actual.index, expected.index);
                assert_eq!(
                    actual.center.map(f64::to_bits),
                    expected.center.map(f64::to_bits)
                );
            }
        }
    }
    // A closed orbit must also agree exactly across the ping-pong turn.
    let start = Camera {
        path: CameraPath::DiagonalLeft,
        sample: linear(0, true),
        ..view
    };
    let turn = Camera {
        sample: linear(CYCLE_UNITS / 2, true),
        ..start
    };
    assert_eq!(
        project(start).map(f64::to_bits),
        project(turn).map(f64::to_bits)
    );
}
