//! Phase 8F-1 M1 camera transition checks against independent vectors.
//!
//! `tests/conformance/camera_m1.py` generates the vectors without importing
//! the implementation. Exact fields compare binary64 bits; real-valued fields
//! use the accepted M1 budgets. Finite samples are not a full-domain proof.

use loadometry_core::{
    Failure,
    catalog::{self, Geometry},
    motion::{CycleSample, Easing},
    orbit::{self, Camera, CameraPath, CommandCamera, ObjectSample},
    transition::{
        BasePose, CameraPose, MAX_DURATION_US, Quaternion, Segment, admit, canonical, endpoint,
        multiply, normalize, relative, relative_pair,
    },
};

const VECTORS: &str = include_str!("conformance/camera_m1_vectors.txt");
const CYCLE: u64 = 1 << 52;
const NORM_BUDGET: f64 = 1.0 / (1u64 << 46) as f64;
const DISTANCE_BUDGET: f64 = 1.0 / (1u64 << 43) as f64;
const ZOOM_BUDGET: f64 = 1.0 / (1u64 << 48) as f64;
const PROJECTION_BUDGET: f64 = 1.0 / (1u64 << 42) as f64;

struct Fields<'a>(std::str::SplitWhitespace<'a>);

impl Fields<'_> {
    fn text(&mut self) -> &str {
        self.0.next().expect("missing vector field")
    }
    fn float(&mut self) -> f64 {
        f64::from_bits(u64::from_str_radix(self.text(), 16).expect("hex float"))
    }
    fn quaternion(&mut self) -> Quaternion {
        [self.float(), self.float(), self.float(), self.float()]
    }
    fn int(&mut self) -> i64 {
        self.text().parse().expect("integer")
    }
}

fn records(kind: &str) -> impl Iterator<Item = Fields<'_>> {
    VECTORS.lines().filter_map(move |line| {
        let mut fields = line.split_whitespace();
        (fields.next() == Some(kind)).then_some(Fields(fields))
    })
}

fn bits(q: Quaternion) -> [u64; 4] {
    q.map(f64::to_bits)
}

fn norm_error(q: Quaternion) -> f64 {
    let [x, y, z, w] = q;
    ((x * x + y * y + z * z + w * w).sqrt() - 1.0).abs()
}

fn distance(a: Quaternion, b: Quaternion) -> f64 {
    let minus = (0..4).map(|i| (a[i] - b[i]).powi(2)).sum::<f64>().sqrt();
    let plus = (0..4).map(|i| (a[i] + b[i]).powi(2)).sum::<f64>().sqrt();
    minus.min(plus)
}

fn easing(id: i64) -> Easing {
    [
        Easing::Linear,
        Easing::EaseInOutSine,
        Easing::EaseInOutCubic,
    ][id as usize]
}

fn fixed() -> CycleSample {
    CycleSample {
        raw: 0,
        ping_pong: false,
        easing: Easing::Linear,
    }
}

fn held(orientation: Quaternion, zoom: f64) -> BasePose {
    BasePose::Held(CameraPose { orientation, zoom })
}

#[test]
fn admission_matches_exact_independent_bits() {
    let mut count = 0;
    for mut fields in records("admit") {
        let raw = fields.quaternion();
        let expected = fields.quaternion();
        let admitted = admit(raw).unwrap();
        assert_eq!(bits(admitted), bits(expected), "raw {raw:?}");
        // Repeated identical external input and the negated representative
        // yield identical admitted tuples; stored values validate unchanged.
        assert_eq!(bits(admit(raw).unwrap()), bits(admitted));
        assert_eq!(bits(admit(raw.map(|v| -v)).unwrap()), bits(admitted));
        assert_eq!(bits(endpoint(admitted).unwrap()), bits(admitted));
        assert!(norm_error(admitted) <= NORM_BUDGET);
        count += 1;
    }
    assert_eq!(count, 65);
}

#[test]
fn external_readmission_differs_from_internal_reuse() {
    let raw = [
        0.8037537107803467,
        -0.0697708767564984,
        0.45171704242802746,
        0.7569547494789017,
    ];
    let first = admit(raw).unwrap();
    assert_eq!(first[1], -0.05838788333076059);
    assert_eq!(admit(first).unwrap()[1], -0.05838788333076058);
    // Internal reuse of the stored endpoint keeps the first bits.
    let pose = CameraPose {
        orientation: first,
        zoom: 0.5,
    };
    assert_eq!(
        bits(held(first, 0.5).sample().unwrap().orientation),
        bits(first)
    );
    let segment = Segment {
        start: pose,
        target: pose,
        duration_us: 1000,
        elapsed_us: 1000,
        easing: Easing::Linear,
    };
    assert_eq!(bits(segment.sample().unwrap().orientation), bits(first));
}

#[test]
fn relative_pair_matches_represented_scalar_branch_and_bits() {
    let mut count = 0;
    for mut fields in records("pair") {
        let a = fields.quaternion();
        let b = fields.quaternion();
        let d = fields.float();
        let sign = fields.int();
        let expected = fields.quaternion();
        let (represented, signed) = relative_pair(a, b).unwrap();
        assert_eq!(represented.to_bits(), d.to_bits(), "{a:?} {b:?}");
        // The selected pre-normalization scalar is the same represented d.
        assert_eq!(signed[3], if sign < 0 { -d } else { d });
        assert!(signed[3] >= 0.0 && signed[3].to_bits() != (-0.0_f64).to_bits());
        assert_eq!(bits(relative(a, b).unwrap()), bits(expected));
        assert_eq!(bits(normalize(signed)), bits(expected));
        count += 1;
    }
    assert_eq!(count, 42);
}

#[test]
fn both_f01_half_turn_counterexamples_select_the_represented_branch() {
    let a = admit([0.5; 4]).unwrap();
    let b1 = admit([1.0, -(2.0_f64.powi(-56)), -1.0, 0.0]).unwrap();
    let b2 = admit([1.0, 2.0_f64.powi(-56), -1.0, -(2.0_f64.powi(-56))]).unwrap();
    let (d1, pair1) = relative_pair(a, b1).unwrap();
    assert_eq!(d1.to_bits(), 0);
    assert!(pair1[0] > 0.0, "tie keeps the positive local X");
    let (d2, pair2) = relative_pair(a, b2).unwrap();
    assert_eq!(d2, 4.906538933386797e-18);
    assert!(
        pair2[0] < 0.0,
        "positive scalar keeps despite negative local X"
    );

    for (b, rough) in [
        (
            b1,
            [
                0.853553390593274,
                0.353553390593274,
                -0.146446609406726,
                0.353553390593274,
            ],
        ),
        (
            b2,
            [
                -0.146446609406726,
                0.353553390593274,
                0.853553390593274,
                0.353553390593274,
            ],
        ),
    ] {
        let mid = Segment {
            start: CameraPose {
                orientation: a,
                zoom: 1.0,
            },
            target: CameraPose {
                orientation: b,
                zoom: 1.0,
            },
            duration_us: 600_000,
            elapsed_us: 300_000,
            easing: Easing::Linear,
        }
        .sample()
        .unwrap()
        .orientation;
        assert!(distance(mid, rough) < 1e-14);
        // Negative control: the opposite arc's halfway point is about sqrt 2 away.
        let wrong = canonical(normalize(std::array::from_fn(|i| a[i] - b[i])));
        assert!((distance(mid, wrong) - 2.0_f64.sqrt()).abs() < 1e-12);
    }
}

#[test]
fn segment_samples_meet_the_m1_budgets() {
    let mut interior = 0;
    let mut worst = [0.0_f64; 3];
    for mut fields in records("sample") {
        let name = fields.text().to_owned();
        let start = fields.quaternion();
        let z0 = fields.float();
        let target = fields.quaternion();
        let z1 = fields.float();
        let duration_us = fields.int();
        let elapsed_us = fields.int();
        let easing_id = fields.int();
        let exact = fields.int();
        let reference = fields.quaternion();
        let zoom = fields.float();
        let segment = Segment {
            start: CameraPose {
                orientation: start,
                zoom: z0,
            },
            target: CameraPose {
                orientation: target,
                zoom: z1,
            },
            duration_us,
            elapsed_us,
            easing: easing(easing_id),
        };
        let sample = segment.sample().unwrap();
        if exact != 0 {
            assert_eq!(bits(sample.orientation), bits(reference), "{name}");
            assert_eq!(sample.zoom.to_bits(), zoom.to_bits(), "{name}");
            continue;
        }
        interior += 1;
        assert!(norm_error(sample.orientation) <= NORM_BUDGET, "{name}");
        let error = distance(sample.orientation, reference);
        assert!(error <= DISTANCE_BUDGET, "{name}: distance {error:e}");
        assert!((sample.zoom - zoom).abs() <= ZOOM_BUDGET, "{name}");
        let observed = [
            norm_error(sample.orientation),
            error,
            (sample.zoom - zoom).abs(),
        ];
        worst = std::array::from_fn(|i| worst[i].max(observed[i]));
        assert!((0.25..=1.0).contains(&sample.zoom));
        // Interior samples are canonical stored values for later reuse.
        assert_eq!(
            bits(endpoint(sample.orientation).unwrap()),
            bits(sample.orientation)
        );
        // The same represented tick and inputs yield the same sample.
        assert_eq!(
            bits(segment.sample().unwrap().orientation),
            bits(sample.orientation)
        );
    }
    assert_eq!(interior, 74);
    eprintln!("max interior norm/distance/zoom error: {worst:?}");
}

#[test]
fn exact_zoom_clock_controls() {
    let identity = [0.0, 0.0, 0.0, 1.0];
    let zoom = |z0, z1, duration_us, elapsed_us| {
        Segment {
            start: CameraPose {
                orientation: identity,
                zoom: z0,
            },
            target: CameraPose {
                orientation: identity,
                zoom: z1,
            },
            duration_us,
            elapsed_us,
            easing: Easing::Linear,
        }
        .sample()
        .unwrap()
        .zoom
    };
    assert_eq!(zoom(0.25, 1.0, 1_000_000, 250_000), 0.4375);
    assert_eq!(zoom(0.4375, 0.75, 500_000, 250_000), 0.59375);
    assert_eq!(zoom(0.4375, 0.75, 500_000, 500_000), 0.75);
    assert_eq!(zoom(0.25, 1.0, 0, 0), 1.0);
    assert_eq!(
        zoom(1.0, 0.25, MAX_DURATION_US, MAX_DURATION_US - 1).to_bits(),
        {
            let u = (MAX_DURATION_US - 1) as f64 / MAX_DURATION_US as f64;
            (1.0 + (0.25 - 1.0) * u).to_bits()
        }
    );
}

#[test]
fn invalid_segment_input_is_rejected_without_normalizing() {
    let identity = [0.0, 0.0, 0.0, 1.0];
    let pose = CameraPose {
        orientation: identity,
        zoom: 0.5,
    };
    let base = Segment {
        start: pose,
        target: pose,
        duration_us: 1000,
        elapsed_us: 10,
        easing: Easing::Linear,
    };
    let corrupt = [
        Segment {
            duration_us: -1,
            ..base
        },
        Segment {
            duration_us: MAX_DURATION_US + 1,
            ..base
        },
        Segment {
            elapsed_us: -1,
            ..base
        },
        Segment {
            elapsed_us: 1 << 53,
            ..base
        },
        Segment {
            start: CameraPose {
                zoom: 0.25_f64.next_down(),
                ..pose
            },
            ..base
        },
        Segment {
            target: CameraPose {
                zoom: 1.0_f64.next_up(),
                ..pose
            },
            ..base
        },
        Segment {
            target: CameraPose {
                zoom: f64::NAN,
                ..pose
            },
            ..base
        },
        Segment {
            start: CameraPose {
                orientation: [0.0, 0.0, 0.0, -1.0],
                ..pose
            },
            ..base
        },
        Segment {
            start: CameraPose {
                orientation: [-0.0, 0.0, 0.0, 1.0],
                ..pose
            },
            ..base
        },
        Segment {
            target: CameraPose {
                orientation: [0.0, 0.0, 0.0, 0.5],
                ..pose
            },
            ..base
        },
        Segment {
            target: CameraPose {
                orientation: [0.0, 0.0, f64::NAN, 1.0],
                ..pose
            },
            ..base
        },
    ];
    for segment in corrupt {
        assert_eq!(segment.sample(), Err(Failure::InvalidInput), "{segment:?}");
    }
    assert_eq!(
        held([0.6, 0.0, 0.0, 0.8].map(|v| v * 1.5), 0.5).sample(),
        Err(Failure::InvalidInput)
    );
}

fn orbit_command(fields: &mut Fields) -> (usize, f64, f64, ObjectSample, CommandCamera) {
    let count = fields.int() as usize;
    let radius = fields.float();
    let size = fields.float();
    let object = ObjectSample::Extended(CycleSample {
        raw: fields.int() as u64,
        ping_pong: false,
        easing: Easing::Linear,
    });
    let tag = fields.int();
    let start = CameraPose {
        orientation: fields.quaternion(),
        zoom: fields.float(),
    };
    let target = CameraPose {
        orientation: fields.quaternion(),
        zoom: fields.float(),
    };
    let duration_us = fields.int();
    let elapsed_us = fields.int();
    let transition_easing = easing(fields.int());
    let path_id = fields.int();
    let axis = [fields.float(), fields.float(), fields.float()];
    let angle_deg = fields.float();
    let raw = fields.int() as u64;
    let ping_pong = fields.int() == 1;
    let base = if tag == 0 {
        BasePose::Held(start)
    } else {
        BasePose::Segment(Segment {
            start,
            target,
            duration_us,
            elapsed_us,
            easing: transition_easing,
        })
    };
    let path = match path_id {
        0 => CameraPath::Fixed,
        2 => CameraPath::Right,
        3 => CameraPath::Up,
        8 => CameraPath::Orbit { axis, angle_deg },
        _ => unreachable!(),
    };
    let sample = CycleSample {
        raw,
        ping_pong,
        easing: Easing::Linear,
    };
    (
        count,
        radius,
        size,
        object,
        CommandCamera { base, path, sample },
    )
}

#[test]
fn orbit_command_projection_matches_independent_matrices() {
    let mut count_records = 0;
    for mut fields in records("orbit") {
        let name = fields.text().to_owned();
        let (count, radius, size, object, camera) = orbit_command(&mut fields);
        let zoom = fields.float();
        let (frame, pose) = orbit::evaluate_command(object, camera, count, radius, size).unwrap();
        assert!((pose.zoom - zoom).abs() <= ZOOM_BUDGET, "{name}");
        let budget = PROJECTION_BUDGET * radius.max(1.0);
        assert_eq!(frame.spheres().len(), count);
        for sphere in frame.spheres() {
            let expected = [fields.float(), fields.float(), fields.float()];
            for (actual, expected) in sphere.center.iter().zip(expected) {
                let error = (actual - expected).abs();
                assert!(error <= budget, "{name}: {error:e}");
            }
        }
        count_records += 1;
    }
    assert_eq!(count_records, 5);
}

#[test]
fn world_axis_composition_has_a_distinguishing_negative_control() {
    let half = std::f64::consts::FRAC_1_SQRT_2;
    let object = ObjectSample::Extended(fixed());
    let quarter = CycleSample {
        raw: CYCLE / 4,
        ping_pong: false,
        easing: Easing::Linear,
    };
    let center = |base: Quaternion, path| {
        let camera = CommandCamera {
            base: held(admit(base).unwrap(), 1.0),
            path,
            sample: quarter,
        };
        orbit::evaluate_command(object, camera, 1, 1.0, 0.25)
            .unwrap()
            .0
            .spheres()[0]
            .center
    };
    // qBase +90 deg about Y with world-axis motion +90 deg about X: +X -> +Z.
    let expected = center([0.0, half, 0.0, half], CameraPath::Up);
    assert!(expected[0].abs() < 1e-15 && expected[1].abs() < 1e-15);
    assert!((expected[2] - 1.0).abs() < 1e-15);
    // Swapped composition (base X, motion Y) sends +X to +Y instead.
    let swapped = center([half, 0.0, 0.0, half], CameraPath::Right);
    assert!((swapped[1] - 1.0).abs() < 1e-15 && swapped[2].abs() < 1e-15);
}

#[test]
fn identity_to_x_half_turn_halfway_sends_world_y_to_view_negative_z() {
    let identity = [0.0, 0.0, 0.0, 1.0];
    let target = admit([-1.0, 0.0, 0.0, 0.0]).unwrap();
    let mid = Segment {
        start: CameraPose {
            orientation: identity,
            zoom: 1.0,
        },
        target: CameraPose {
            orientation: target,
            zoom: 1.0,
        },
        duration_us: 1000,
        elapsed_us: 500,
        easing: Easing::Linear,
    }
    .sample()
    .unwrap()
    .orientation;
    // Rotate +Y by the inverse view rotation with explicit matrix columns.
    let [x, y, z, w] = mid;
    let view_y = [
        2.0 * (x * y + z * w),
        1.0 - 2.0 * (x * x + z * z),
        2.0 * (y * z - x * w),
    ];
    assert!(view_y[0].abs() < 1e-15 && view_y[1].abs() < 1e-15);
    assert!((view_y[2] + 1.0).abs() < 1e-15);
    // Q2 sign controls: either target representative gives the same result.
    let negated = Segment {
        start: CameraPose {
            orientation: identity,
            zoom: 1.0,
        },
        target: CameraPose {
            orientation: admit([1.0, 0.0, 0.0, -0.0]).unwrap(),
            zoom: 1.0,
        },
        duration_us: 1000,
        elapsed_us: 500,
        easing: Easing::Linear,
    };
    assert_eq!(bits(negated.sample().unwrap().orientation), bits(mid));
    let _ = multiply(mid, identity);
}

fn configs() -> Vec<([f64; 3], Quaternion)> {
    records("config")
        .map(|mut fields| {
            let euler = [fields.float(), fields.float(), fields.float()];
            (euler, fields.quaternion())
        })
        .collect()
}

#[test]
fn configured_adapter_poses_preserve_legacy_orbit_projection() {
    let configs = configs();
    assert_eq!(configs.len(), 24);
    for ([yaw_deg, pitch_deg, roll_deg], q) in configs {
        assert_eq!(bits(endpoint(q).unwrap()), bits(q));
        for (path, sample) in [
            (CameraPath::Fixed, fixed()),
            (
                CameraPath::Right,
                CycleSample {
                    raw: CYCLE / 3,
                    ..fixed()
                },
            ),
            (
                CameraPath::Orbit {
                    axis: [0.3, -0.4, 0.5],
                    angle_deg: 270.0,
                },
                CycleSample {
                    raw: CYCLE / 5,
                    ping_pong: true,
                    easing: Easing::EaseInOutCubic,
                },
            ),
        ] {
            let object = ObjectSample::Extended(CycleSample {
                raw: CYCLE / 7,
                ..fixed()
            });
            let legacy = orbit::evaluate_composed(
                object,
                Camera {
                    yaw_deg,
                    pitch_deg,
                    roll_deg,
                    path,
                    sample,
                },
                12,
                2.0,
                0.3,
            )
            .unwrap();
            let camera = CommandCamera {
                base: held(q, 1.0),
                path,
                sample,
            };
            let (command, pose) = orbit::evaluate_command(object, camera, 12, 2.0, 0.3).unwrap();
            assert_eq!(pose.zoom, 1.0);
            let by_index = |spheres: &[orbit::ProjectedSphere]| {
                let mut centers = [[0.0; 3]; 12];
                for sphere in spheres {
                    centers[sphere.index] = sphere.center;
                }
                centers
            };
            let (a, b) = (by_index(legacy.spheres()), by_index(command.spheres()));
            for i in 0..12 {
                for axis in 0..3 {
                    assert!((a[i][axis] - b[i][axis]).abs() <= PROJECTION_BUDGET * 2.0);
                }
            }
        }
    }
}

#[test]
fn configured_adapter_poses_preserve_legacy_catalog_projection() {
    let geometries = [
        Geometry::Helix {
            count: 32,
            turns: 2.5,
            radius: 1.5,
            height: 3.0,
        },
        Geometry::Crystal {
            size: 1.25,
            pulse: 0.3,
        },
        Geometry::Wave {
            count: 24,
            amplitude: 1.2,
            wavelength: 6.0,
        },
        Geometry::Particle {
            count: 64,
            radius: 2.0,
            seed: 7,
        },
    ];
    let mut facets = 0;
    for ([yaw_deg, pitch_deg, roll_deg], q) in configs() {
        for geometry in geometries {
            let object = CycleSample {
                raw: CYCLE / 6,
                ..fixed()
            };
            let sample = CycleSample {
                raw: CYCLE / 8,
                ..fixed()
            };
            let path = CameraPath::Left;
            let legacy = catalog::evaluate(
                geometry,
                object,
                Camera {
                    yaw_deg,
                    pitch_deg,
                    roll_deg,
                    path,
                    sample,
                },
            )
            .unwrap();
            let camera = CommandCamera {
                base: held(q, 0.25),
                path,
                sample,
            };
            let (command, pose) = catalog::evaluate_command(geometry, object, camera).unwrap();
            assert_eq!(pose.zoom, 0.25);
            assert_eq!(command.extent(), legacy.extent());
            let budget = PROJECTION_BUDGET * legacy.extent().max(1.0);
            let mut a = legacy.marks().to_vec();
            let mut b = command.marks().to_vec();
            a.sort_by_key(|mark| mark.index);
            b.sort_by_key(|mark| mark.index);
            assert_eq!(a.len(), b.len());
            for (a, b) in a.iter().zip(&b) {
                assert_eq!((a.index, a.radii), (b.index, b.radii));
                for axis in 0..3 {
                    assert!((a.center[axis] - b.center[axis]).abs() <= budget);
                }
            }
            let (a, b) = (legacy.facets(), command.facets());
            assert_eq!(
                a.iter().map(|f| f.index).collect::<Vec<_>>(),
                b.iter().map(|f| f.index).collect::<Vec<_>>()
            );
            for (a, b) in a.iter().zip(b) {
                for (p, r) in a.vertices.iter().zip(&b.vertices) {
                    assert!((p[0] - r[0]).abs() <= budget && (p[1] - r[1]).abs() <= budget);
                }
            }
            facets += a.len();
        }
    }
    assert!(facets > 0);
}

#[test]
fn identity_command_pose_matches_legacy_identity_view_exactly() {
    let geometry = Geometry::Wave {
        count: 9,
        amplitude: 1.0,
        wavelength: 4.0,
    };
    let object = CycleSample {
        raw: CYCLE / 3,
        ..fixed()
    };
    let legacy = catalog::evaluate(
        geometry,
        object,
        Camera {
            yaw_deg: 0.0,
            pitch_deg: 0.0,
            roll_deg: 0.0,
            path: CameraPath::Fixed,
            sample: fixed(),
        },
    )
    .unwrap();
    let camera = CommandCamera {
        base: held([0.0, 0.0, 0.0, 1.0], 1.0),
        path: CameraPath::Fixed,
        sample: fixed(),
    };
    assert_eq!(
        catalog::evaluate_command(geometry, object, camera)
            .unwrap()
            .0,
        legacy
    );
}

#[test]
fn command_paths_keep_existing_motion_and_geometry_validation() {
    let camera = |path, sample| CommandCamera {
        base: held([0.0, 0.0, 0.0, 1.0], 1.0),
        path,
        sample,
    };
    let object = ObjectSample::Extended(fixed());
    // Swing requires ping-pong and orbit angles stay in their domain.
    assert!(
        orbit::evaluate_command(object, camera(CameraPath::Swing, fixed()), 6, 1.0, 0.2).is_err()
    );
    let orbit_path = CameraPath::Orbit {
        axis: [0.0, 1.0, 0.0],
        angle_deg: 90.0,
    };
    assert!(orbit::evaluate_command(object, camera(orbit_path, fixed()), 6, 1.0, 0.2).is_err());
    assert!(
        orbit::evaluate_command(object, camera(CameraPath::Fixed, fixed()), 33, 1.0, 0.2).is_err()
    );
    let geometry = Geometry::Particle {
        count: 65,
        radius: 1.0,
        seed: 0,
    };
    assert!(
        catalog::evaluate_command(geometry, fixed(), camera(CameraPath::Fixed, fixed())).is_err()
    );
}
