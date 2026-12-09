use loadometry_core::{
    Failure,
    catalog::{Frame, Geometry, evaluate},
    motion::{CYCLE_UNITS, CycleSample, Easing},
    orbit::{Camera, CameraPath},
};
use std::f64::consts::{FRAC_PI_3, FRAC_PI_4, TAU};

const Q: u64 = CYCLE_UNITS;
const TOLERANCE: f64 = 1.0 / (1_u64 << 44) as f64;
const HELIX: Geometry = Geometry::Helix {
    count: 12,
    turns: 2.0,
    radius: 1.0,
    height: 2.0,
};
const CRYSTAL: Geometry = Geometry::Crystal {
    size: 1.0,
    pulse: 0.15,
};
const WAVE: Geometry = Geometry::Wave {
    count: 9,
    amplitude: 0.5,
    wavelength: 4.0,
};
const PARTICLE: Geometry = Geometry::Particle {
    count: 32,
    radius: 1.5,
    seed: 0,
};
const DEFAULTS: [Geometry; 4] = [HELIX, CRYSTAL, WAVE, PARTICLE];

fn sample(raw: u64) -> CycleSample {
    CycleSample {
        raw,
        ping_pong: false,
        easing: Easing::Linear,
    }
}

fn camera() -> Camera {
    Camera {
        yaw_deg: 0.0,
        pitch_deg: 0.0,
        roll_deg: 0.0,
        path: CameraPath::Fixed,
        sample: sample(0),
    }
}

fn assert_near<const N: usize>(actual: [f64; N], expected: [f64; N]) {
    for (a, b) in actual.into_iter().zip(expected) {
        assert!((a - b).abs() <= TOLERANCE, "{actual:?} vs {expected:?}");
    }
}

#[test]
fn defaults_bounds_and_invalid_values_are_checked_in_core() {
    let boundaries = [
        Geometry::Helix {
            count: 2,
            turns: 1.0,
            radius: 0.25,
            height: 0.25,
        },
        Geometry::Helix {
            count: 32,
            turns: 4.0,
            radius: 3.0,
            height: 4.0,
        },
        Geometry::Crystal {
            size: 0.25,
            pulse: 0.0,
        },
        Geometry::Crystal {
            size: 2.0,
            pulse: 0.5,
        },
        Geometry::Wave {
            count: 2,
            amplitude: 0.0,
            wavelength: 2.0,
        },
        Geometry::Wave {
            count: 32,
            amplitude: 2.0,
            wavelength: 16.0,
        },
        Geometry::Particle {
            count: 1,
            radius: 0.25,
            seed: 0,
        },
        Geometry::Particle {
            count: 64,
            radius: 3.0,
            seed: u32::MAX,
        },
    ];
    for geometry in DEFAULTS.into_iter().chain(boundaries) {
        let frame = evaluate(geometry, sample(0), camera()).unwrap();
        assert!(frame.extent() > 0.0);
        match geometry {
            Geometry::Helix { count, .. }
            | Geometry::Wave { count, .. }
            | Geometry::Particle { count, .. } => {
                assert_eq!(frame.marks().len(), count);
                assert!(frame.facets().is_empty());
            }
            Geometry::Crystal { .. } => {
                assert!(frame.marks().is_empty());
                assert!(!frame.facets().is_empty());
            }
        }
    }

    let invalid = [
        Geometry::Helix {
            count: 1,
            turns: 2.0,
            radius: 1.0,
            height: 2.0,
        },
        Geometry::Helix {
            count: 12,
            turns: 0.99,
            radius: 1.0,
            height: 2.0,
        },
        Geometry::Helix {
            count: 12,
            turns: 2.0,
            radius: f64::NAN,
            height: 2.0,
        },
        Geometry::Helix {
            count: 12,
            turns: 2.0,
            radius: 1.0,
            height: 4.01,
        },
        Geometry::Crystal {
            size: 0.0,
            pulse: 0.15,
        },
        Geometry::Crystal {
            size: 1.0,
            pulse: f64::INFINITY,
        },
        Geometry::Wave {
            count: 33,
            amplitude: 0.5,
            wavelength: 4.0,
        },
        Geometry::Wave {
            count: 9,
            amplitude: -0.01,
            wavelength: 4.0,
        },
        Geometry::Wave {
            count: 9,
            amplitude: 0.5,
            wavelength: 16.1,
        },
        Geometry::Particle {
            count: 0,
            radius: 1.5,
            seed: 0,
        },
        Geometry::Particle {
            count: 32,
            radius: 3.01,
            seed: 0,
        },
    ];
    for geometry in invalid {
        assert_eq!(
            evaluate(geometry, sample(0), camera()),
            Err(Failure::InvalidInput)
        );
    }
    assert_eq!(
        evaluate(HELIX, sample(Q), camera()),
        Err(Failure::InvalidInput)
    );
    assert_eq!(
        evaluate(
            WAVE,
            sample(0),
            Camera {
                path: CameraPath::Swing,
                ..camera()
            }
        ),
        Err(Failure::InvalidInput)
    );
}

fn rx([x, y, z]: [f64; 3], angle: f64) -> [f64; 3] {
    [
        x,
        angle.cos() * y - angle.sin() * z,
        angle.sin() * y + angle.cos() * z,
    ]
}

fn ry([x, y, z]: [f64; 3], angle: f64) -> [f64; 3] {
    [
        angle.cos() * x + angle.sin() * z,
        y,
        -angle.sin() * x + angle.cos() * z,
    ]
}

fn rz([x, y, z]: [f64; 3], angle: f64) -> [f64; 3] {
    [
        angle.cos() * x - angle.sin() * y,
        angle.sin() * x + angle.cos() * y,
        z,
    ]
}

#[test]
fn helix_endpoints_and_independent_camera_samples_match_matrix_reference() {
    let yaw = 20.0_f64.to_radians();
    let pitch = 25.0_f64.to_radians();
    let roll = 35.0_f64.to_radians();
    let view = Camera {
        yaw_deg: 20.0,
        pitch_deg: 25.0,
        roll_deg: 35.0,
        path: CameraPath::Up,
        sample: sample(Q / 8),
    };
    let frame = evaluate(HELIX, sample(Q / 4), view).unwrap();
    for mark in frame.marks() {
        let u = mark.index as f64 / 11.0;
        let angle = (2.0 * u + 0.375) * TAU;
        let world = [angle.cos(), 2.0 * u - 1.0, angle.sin()];
        // The camera motion premultiplies its base. A view applies the inverse
        // world motion first, then the inverse roll, pitch and yaw.
        let expected = ry(rx(rz(rx(world, -TAU / 8.0), -roll), -pitch), -yaw);
        assert_near(mark.center, expected);
        assert_near(
            mark.radii,
            [(0.132 + 0.038 * (TAU * (u - 0.25)).cos()) * 2.0_f64.sqrt(); 2],
        );
    }
    let first = evaluate(HELIX, sample(0), camera()).unwrap();
    let end = |index| {
        first
            .marks()
            .iter()
            .find(|m| m.index == index)
            .unwrap()
            .center
    };
    let phi = FRAC_PI_4.sin();
    assert_near(end(0), [phi, -1.0, phi]);
    assert_near(end(11), [phi, 1.0, phi]);
    // In the default-angle camera, catalog projection still uses the same matrix.
    let fixed = Camera {
        yaw_deg: 20.0,
        pitch_deg: 25.0,
        ..camera()
    };
    let fixed_frame = evaluate(HELIX, sample(0), fixed).unwrap();
    for mark in fixed_frame.marks() {
        assert_near(mark.center, ry(rx(end(mark.index), -pitch), -yaw));
    }
}

#[test]
fn wave_moves_one_interval_per_quarter_and_zero_amplitude_is_static() {
    let initial = evaluate(WAVE, sample(0), camera()).unwrap();
    let advanced = evaluate(WAVE, sample(Q / 4), camera()).unwrap();
    for mark in initial.marks() {
        let a = TAU * (mark.index as f64 / 4.0 + 0.125);
        assert_near(
            mark.center,
            [
                0.4 * (mark.index as f64 - 4.0),
                0.5 * a.sin(),
                0.21 * a.cos(),
            ],
        );
        if let Some(next) = advanced
            .marks()
            .iter()
            .find(|next| next.index == mark.index + 1)
        {
            assert_near(
                next.center,
                [mark.center[0] + 0.4, mark.center[1], mark.center[2]],
            );
            assert_near(next.radii, mark.radii);
        }
    }
    let stationary = Geometry::Wave {
        count: 9,
        amplitude: 0.0,
        wavelength: 4.0,
    };
    let a = evaluate(stationary, sample(0), camera()).unwrap();
    let b = evaluate(stationary, sample(Q / 4), camera()).unwrap();
    assert_eq!(a, b);
    for (i, mark) in a.marks().iter().enumerate() {
        assert_eq!(mark.index, i);
        assert_eq!(mark.center[2].to_bits(), 0.0_f64.to_bits());
    }
    let camera_motion = Camera {
        path: CameraPath::Right,
        sample: sample(Q / 4),
        ..camera()
    };
    assert_ne!(a, evaluate(stationary, sample(0), camera_motion).unwrap());
}

#[test]
fn particle_reproduces_known_seed_words_and_stable_identities() {
    for (seed, words) in [
        (
            0,
            [
                2462723854_u32,
                1020716019,
                454327756,
                1275600319,
                1215922603,
            ],
        ),
        (
            u32::MAX,
            [920564995_u32, 4230986166, 697614773, 1778835764, 280495159],
        ),
    ] {
        let geometry = |count| Geometry::Particle {
            count,
            radius: 1.5,
            seed,
        };
        let phase = sample(3 * Q / 8);
        let frame_a = evaluate(geometry(1), phase, camera()).unwrap();
        let frame_b = evaluate(geometry(64), phase, camera()).unwrap();
        let _unrelated = evaluate(geometry(32), sample(Q / 8), camera()).unwrap();
        assert_eq!(frame_a, evaluate(geometry(1), phase, camera()).unwrap());
        let actual = frame_a.marks()[0];
        assert_eq!(
            actual,
            *frame_b.marks().iter().find(|m| m.index == 0).unwrap()
        );

        // Hash words come from an independent integer reference. Compare that
        // result's cylindrical world coordinates with the evaluator's frame.
        let draws = words.map(|word| f64::from(word) * 2.0_f64.powi(-32));
        let [a, b, c, d, e] = draws;
        let y = a + a - 1.0;
        let azimuth = TAU * b + 0.54 * (TAU * (0.375 + d)).sin();
        let length = 1.5
            * (0.46 + 0.54 * c.powf(1.0 / 3.0))
            * (0.84 + 0.16 * (TAU * (0.375 - c) + FRAC_PI_3).cos());
        let yz = length * (1.0 - y * y).sqrt();
        assert_near(
            actual.center,
            [yz * azimuth.cos(), length * y, yz * azimuth.sin()],
        );
        assert_near(actual.radii, [0.072 + 0.093 * e; 2]);
    }
    let initial = evaluate(PARTICLE, sample(0), camera()).unwrap();
    let other_seed = Geometry::Particle {
        count: 32,
        radius: 1.5,
        seed: 1,
    };
    assert_ne!(initial, evaluate(other_seed, sample(0), camera()).unwrap());
    assert_ne!(
        initial,
        evaluate(PARTICLE, sample(Q / 4), camera()).unwrap()
    );
}

fn fit(frame: &Frame, extent: f64) -> bool {
    frame.marks().iter().all(|mark| {
        (0..2).all(|axis| mark.center[axis].abs() + mark.radii[axis] <= extent + TOLERANCE)
    }) && frame.facets().iter().all(|facet| {
        facet
            .vertices
            .iter()
            .flatten()
            .all(|value| value.abs() <= extent + TOLERANCE)
    })
}

#[test]
fn all_camera_paths_preserve_fit_over_boundary_motifs() {
    let variants = [
        Geometry::Helix {
            count: 32,
            turns: 4.0,
            radius: 3.0,
            height: 0.25,
        },
        Geometry::Helix {
            count: 2,
            turns: 1.0,
            radius: 0.25,
            height: 4.0,
        },
        Geometry::Crystal {
            size: 2.0,
            pulse: 0.5,
        },
        Geometry::Wave {
            count: 32,
            amplitude: 2.0,
            wavelength: 2.0,
        },
        Geometry::Wave {
            count: 2,
            amplitude: 0.0,
            wavelength: 16.0,
        },
        Geometry::Particle {
            count: 64,
            radius: 3.0,
            seed: u32::MAX,
        },
    ];
    let paths = [
        CameraPath::Fixed,
        CameraPath::Left,
        CameraPath::Right,
        CameraPath::Up,
        CameraPath::Down,
        CameraPath::DiagonalRight,
        CameraPath::DiagonalLeft,
        CameraPath::Swing,
        CameraPath::Orbit {
            axis: [0.125, -0.83, 1.0],
            angle_deg: 229.0,
        },
    ];
    let mut clipped_negative_control = 0;
    for geometry in DEFAULTS.into_iter().chain(variants) {
        let extent = evaluate(geometry, sample(0), camera()).unwrap().extent();
        for path in paths {
            for object in 0..16 {
                let view = Camera {
                    yaw_deg: 47.0,
                    pitch_deg: -13.0,
                    roll_deg: -27.0,
                    path,
                    sample: CycleSample {
                        ping_pong: true,
                        ..sample((11 * object % 16) * Q / 16)
                    },
                };
                let frame = evaluate(geometry, sample(object * Q / 16), view).unwrap();
                assert_eq!(frame.extent(), extent);
                assert!(fit(&frame, extent));
                clipped_negative_control += usize::from(!fit(&frame, extent / 2.0));
                for pair in frame.marks().windows(2) {
                    assert!(
                        pair[0].center[2] < pair[1].center[2]
                            || (pair[0].center[2] == pair[1].center[2]
                                && pair[0].index < pair[1].index)
                    );
                }
            }
        }
    }
    assert!(clipped_negative_control > 0);
}

#[test]
fn crystal_and_particle_size_edits_change_relative_scale() {
    let max_y = |geometry| {
        let frame = evaluate(geometry, sample(0), camera()).unwrap();
        let facets = frame
            .facets()
            .iter()
            .flat_map(|facet| facet.vertices.map(|[_, y]| y));
        let marks = frame
            .marks()
            .iter()
            .map(|mark| mark.center[1] + mark.radii[1]);
        facets.chain(marks).fold(0.0, f64::max) / frame.extent()
    };
    let crystal = |size| Geometry::Crystal { size, pulse: 0.15 };
    let particle = |radius| Geometry::Particle {
        count: 32,
        radius,
        seed: 0,
    };
    assert!(max_y(crystal(0.25)) < max_y(crystal(1.0)));
    assert!(max_y(crystal(1.0)) < max_y(crystal(2.0)));
    assert!(max_y(particle(0.25)) < max_y(particle(1.5)));
    assert!(max_y(particle(1.5)) < max_y(particle(3.0)));
}

#[test]
fn every_path_closes_at_exact_object_and_camera_easing_endpoints() {
    for geometry in DEFAULTS {
        for easing in [
            Easing::Linear,
            Easing::EaseInOutSine,
            Easing::EaseInOutCubic,
        ] {
            let at_zero = CycleSample {
                raw: 0,
                ping_pong: true,
                easing,
            };
            let at_end = CycleSample {
                raw: Q / 2,
                ..at_zero
            };
            let view = Camera {
                yaw_deg: 20.0,
                pitch_deg: 25.0,
                path: CameraPath::Right,
                sample: at_zero,
                ..camera()
            };
            let first = evaluate(geometry, at_zero, view).unwrap();
            assert_eq!(
                first,
                evaluate(
                    geometry,
                    at_end,
                    Camera {
                        sample: at_end,
                        ..view
                    }
                )
                .unwrap()
            );
            assert_eq!(
                first,
                evaluate(
                    geometry,
                    sample(0),
                    Camera {
                        sample: sample(0),
                        ..view
                    }
                )
                .unwrap()
            );
        }
    }
}

fn crystal_faces() -> [[[f64; 3]; 3]; 12] {
    let diagonal = 3.0_f64.sqrt() * 0.385;
    let belt = [
        [0.77, -0.12, 0.0],
        [0.385, -0.12, diagonal],
        [-0.385, -0.12, diagonal],
        [-0.77, -0.12, 0.0],
        [-0.385, -0.12, -diagonal],
        [0.385, -0.12, -diagonal],
    ];
    std::array::from_fn(|i| {
        let a = belt[i / 2];
        let b = belt[(i / 2 + 1) % 6];
        if i % 2 == 0 {
            [[0.0, 1.29, 0.0], b, a]
        } else {
            [[0.0, -1.02, 0.0], a, b]
        }
    })
}

// Solve a ray's face intersection in view space without using winding.
fn ray_depth(triangle: [[f64; 3]; 3], [x, y]: [f64; 2]) -> Option<f64> {
    let [[ax, ay, az], [bx, by, bz], [cx, cy, cz]] = triangle;
    let area = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
    if area.abs() < 1e-8 {
        return None;
    }
    let u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / area;
    let v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / area;
    let w = 1.0 - u - v;
    (u.min(v).min(w) > 1e-8).then_some(u * az + v * bz + w * cz)
}

#[test]
fn convex_crystal_projection_and_visible_facets_match_independent_ray_hits() {
    let yaw = 17.0_f64.to_radians();
    let pitch = -11.0_f64.to_radians();
    let roll = 21.0_f64.to_radians();
    let mut wrong_reverse_cull_hits = 0;
    for object in [1, 4, 7, 11, 14] {
        for camera_tick in [1, 5, 9, 13] {
            let camera_angle = TAU * camera_tick as f64 / 16.0;
            let object_angle = TAU * object as f64 / 16.0;
            let frame = evaluate(
                CRYSTAL,
                sample(object * Q / 16),
                Camera {
                    yaw_deg: 17.0,
                    pitch_deg: -11.0,
                    roll_deg: 21.0,
                    path: CameraPath::Left,
                    sample: sample(camera_tick * Q / 16),
                },
            )
            .unwrap();
            let scale = 1.0 + 0.15 * object_angle.sin();
            let world = |point: [f64; 3]| ry(rx(point, 0.21), object_angle).map(|n| n * scale);
            let view = |point| ry(rx(rz(ry(world(point), camera_angle), -roll), -pitch), -yaw);
            let expected = crystal_faces().map(|face| face.map(view));

            for facet in frame.facets() {
                for (actual, [x, y, _]) in facet.vertices.iter().zip(expected[facet.index]) {
                    assert_near(*actual, [x, y]);
                }
            }
            for face in expected {
                let ray = std::array::from_fn(|i| (face[0][i] + face[1][i] + face[2][i]) / 3.0);
                let mut hits: Vec<_> = expected
                    .iter()
                    .enumerate()
                    .filter_map(|(index, triangle)| {
                        ray_depth(*triangle, ray).map(|depth| (index, depth))
                    })
                    .collect();
                // Exclude rays close to the silhouette or a shared boundary.
                if hits.len() != 2 {
                    continue;
                }
                hits.sort_by(|a, b| a.1.total_cmp(&b.1));
                let visible_hits: Vec<_> = frame
                    .facets()
                    .iter()
                    .filter_map(|facet| ray_depth(expected[facet.index], ray).map(|_| facet.index))
                    .collect();
                assert_eq!(visible_hits, [hits[1].0]);
                // A far-face selector has the wrong identity on this ray.
                wrong_reverse_cull_hits += usize::from(hits[0].0 != visible_hits[0]);
            }
        }
    }
    assert!(wrong_reverse_cull_hits >= 100);
}
