//! Private prototype. One synchronous invocation writes a fixed result buffer.
//! JavaScript copies each success before another invocation or instance use.
use loadometry_core::{Curve, Failure, Pose, phase_pose, timed_pose};
use std::cell::RefCell;

thread_local! {
    static OUTPUT: RefCell<[f64; 40]> = const { RefCell::new([0.0; 40]) };
}

fn curve(value: u32) -> Result<Curve, Failure> {
    match value {
        0 => Ok(Curve::Linear),
        1 => Ok(Curve::EaseInOutSine),
        _ => Err(Failure::InvalidInput),
    }
}

fn result<T>(value: Result<T, Failure>, store: impl FnOnce(T)) -> u32 {
    match value {
        Ok(value) => {
            store(value);
            0
        }
        Err(Failure::InvalidInput) => 1,
        Err(Failure::InternalInvariant) => 2,
        Err(Failure::UnrepresentableResult) => 3,
    }
}

fn store_pose(pose: Pose) {
    OUTPUT.with_borrow_mut(|output| {
        for (cube, fields) in pose.iter().zip(output.chunks_exact_mut(5)) {
            let sign = cube
                .sign()
                .iter()
                .fold(0_u8, |code, &axis| code * 2 + u8::from(axis == 1));
            let [x, y, z] = cube.center();
            fields.copy_from_slice(&[f64::from(sign), cube.half_edge(), x, y, z]);
        }
    });
}

// These attributes name private Wasm exports. All adapter Rust bodies are safe.
#[unsafe(no_mangle)]
pub extern "C" fn output_ptr() -> usize {
    OUTPUT.with_borrow(|output| output.as_ptr() as usize)
}

#[unsafe(no_mangle)]
pub extern "C" fn phase(p: f64, h: f64, g: f64, easing: u32) -> u32 {
    result(
        curve(easing).and_then(|easing| phase_pose(p, h, g, easing)),
        store_pose,
    )
}

#[unsafe(no_mangle)]
pub extern "C" fn timed(t: i64, d: i64, h: f64, g: f64, easing: u32) -> u32 {
    result(
        curve(easing).and_then(|easing| timed_pose(t, d, h, g, easing)),
        store_pose,
    )
}

#[cfg(feature = "orbit-d1")]
mod orbit {
    use super::{Failure, RefCell, result, store_pose};
    use loadometry_core::{
        catalog::{
            Frame as CatalogFrame, Geometry, evaluate as evaluate_catalog,
            evaluate_command as evaluate_catalog_command,
        },
        motion::{CycleSample, Easing, block_pose, track_position as reduce_track},
        orbit::{
            Camera, CameraPath, CommandCamera, Frame, ObjectSample, evaluate, evaluate_command,
            evaluate_composed,
        },
        transition::{BasePose, CameraPose, Segment},
    };

    thread_local! {
        static ORBIT_OUTPUT: RefCell<[f64; 32 * 3]> = const { RefCell::new([0.0; 32 * 3]) };
        // Two header fields followed by at most 64 six-value mark records
        // or 12 seven-value facet records. No references cross the binding.
        static CATALOG_OUTPUT: RefCell<[f64; 2 + 64 * 6]> = const { RefCell::new([0.0; 2 + 64 * 6]) };
        // The sampled base pose of the last successful command-path call:
        // orientation XYZW followed by zoom.
        static POSE_OUTPUT: RefCell<[f64; 5]> = const { RefCell::new([0.0; 5]) };
    }

    fn sample(raw: u64, ping_pong: u32, easing: u32) -> Result<CycleSample, Failure> {
        let ping_pong = match ping_pong {
            0 => false,
            1 => true,
            _ => return Err(Failure::InvalidInput),
        };
        Ok(CycleSample {
            raw,
            ping_pong,
            easing: easing_id(easing)?,
        })
    }

    fn easing_id(easing: u32) -> Result<Easing, Failure> {
        match easing {
            0 => Ok(Easing::Linear),
            1 => Ok(Easing::EaseInOutSine),
            2 => Ok(Easing::EaseInOutCubic),
            _ => Err(Failure::InvalidInput),
        }
    }

    fn path(path_id: u32, axis: [f64; 3], angle_deg: f64) -> Result<CameraPath, Failure> {
        Ok(match path_id {
            0 => CameraPath::Fixed,
            1 => CameraPath::Left,
            2 => CameraPath::Right,
            3 => CameraPath::Up,
            4 => CameraPath::Down,
            5 => CameraPath::DiagonalRight,
            6 => CameraPath::DiagonalLeft,
            7 => CameraPath::Swing,
            8 => CameraPath::Orbit { axis, angle_deg },
            _ => return Err(Failure::InvalidInput),
        })
    }

    /// Tag 0 is a held pose: the target, duration, elapsed and easing fields
    /// must be zero. Tag 1 is a segment. Endpoints are stored admitted values,
    /// validated but never normalized again.
    #[allow(clippy::too_many_arguments)]
    fn base_pose(
        tag: u32,
        start: [f64; 4],
        start_zoom: f64,
        target: [f64; 4],
        target_zoom: f64,
        duration_us: i64,
        elapsed_us: i64,
        easing: u32,
    ) -> Result<BasePose, Failure> {
        let start = CameraPose {
            orientation: start,
            zoom: start_zoom,
        };
        match tag {
            0 if target
                .iter()
                .chain([&target_zoom])
                .all(|v| v.to_bits() == 0)
                && duration_us == 0
                && elapsed_us == 0
                && easing == 0 =>
            {
                Ok(BasePose::Held(start))
            }
            1 => Ok(BasePose::Segment(Segment {
                start,
                target: CameraPose {
                    orientation: target,
                    zoom: target_zoom,
                },
                duration_us,
                elapsed_us,
                easing: easing_id(easing)?,
            })),
            _ => Err(Failure::InvalidInput),
        }
    }

    fn store_pose_sample(pose: CameraPose) {
        POSE_OUTPUT.with_borrow_mut(|output| {
            let [x, y, z, w] = pose.orientation;
            *output = [x, y, z, w, pose.zoom];
        });
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn pose_output_ptr() -> usize {
        POSE_OUTPUT.with_borrow(|output| output.as_ptr() as usize)
    }

    /// Private synchronous pose-only sampler of a finite segment.
    #[unsafe(no_mangle)]
    pub extern "C" fn transition_pose(
        start_x: f64,
        start_y: f64,
        start_z: f64,
        start_w: f64,
        start_zoom: f64,
        target_x: f64,
        target_y: f64,
        target_z: f64,
        target_w: f64,
        target_zoom: f64,
        duration_us: i64,
        elapsed_us: i64,
        easing: u32,
    ) -> u32 {
        let pose = base_pose(
            1,
            [start_x, start_y, start_z, start_w],
            start_zoom,
            [target_x, target_y, target_z, target_w],
            target_zoom,
            duration_us,
            elapsed_us,
            easing,
        )
        .and_then(BasePose::sample);
        result(pose, store_pose_sample)
    }

    fn camera(
        [yaw_deg, pitch_deg, roll_deg]: [f64; 3],
        path_id: u32,
        axis: [f64; 3],
        angle_deg: f64,
        sample: CycleSample,
    ) -> Result<Camera, Failure> {
        let path = match path_id {
            0 => CameraPath::Fixed,
            1 => CameraPath::Left,
            2 => CameraPath::Right,
            3 => CameraPath::Up,
            4 => CameraPath::Down,
            5 => CameraPath::DiagonalRight,
            6 => CameraPath::DiagonalLeft,
            7 => CameraPath::Swing,
            8 => CameraPath::Orbit { axis, angle_deg },
            _ => return Err(Failure::InvalidInput),
        };
        Ok(Camera {
            yaw_deg,
            pitch_deg,
            roll_deg,
            path,
            sample,
        })
    }

    #[allow(clippy::too_many_arguments)]
    fn command_camera(
        tag: u32,
        start: [f64; 4],
        start_zoom: f64,
        target: [f64; 4],
        target_zoom: f64,
        duration_us: i64,
        elapsed_us: i64,
        transition_easing: u32,
        path_id: u32,
        axis: [f64; 3],
        angle_deg: f64,
        sample: CycleSample,
    ) -> Result<CommandCamera, Failure> {
        Ok(CommandCamera {
            base: base_pose(
                tag,
                start,
                start_zoom,
                target,
                target_zoom,
                duration_us,
                elapsed_us,
                transition_easing,
            )?,
            path: path(path_id, axis, angle_deg)?,
            sample,
        })
    }

    fn orbit_object(
        tick_or_raw: i64,
        duration: i64,
        ping_pong: u32,
        easing: u32,
    ) -> Result<ObjectSample, Failure> {
        if duration == 0 {
            Ok(ObjectSample::Extended(sample(
                tick_or_raw as u64,
                ping_pong,
                easing,
            )?))
        } else if ping_pong == 0 && easing == 0 {
            Ok(ObjectSample::Legacy {
                elapsed: tick_or_raw,
                duration,
            })
        } else {
            Err(Failure::InvalidInput)
        }
    }

    fn catalog_geometry(
        kind: u32,
        count: usize,
        first: f64,
        second: f64,
        third: f64,
        seed: u32,
    ) -> Result<Geometry, Failure> {
        Ok(match kind {
            0 => Geometry::Helix {
                count,
                turns: first,
                radius: second,
                height: third,
            },
            1 => Geometry::Crystal {
                size: first,
                pulse: second,
            },
            2 => Geometry::Wave {
                count,
                amplitude: first,
                wavelength: second,
            },
            3 => Geometry::Particle {
                count,
                radius: first,
                seed,
            },
            _ => return Err(Failure::InvalidInput),
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn track_position(raw: u64, elapsed: u64, cycle_us: u64, velocity: i64) -> i64 {
        reduce_track(raw, elapsed, cycle_us, velocity).map_or(-1, |raw| raw as i64)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn block_composed(raw: u64, h: f64, g: f64, easing: u32, ping_pong: u32) -> u32 {
        result(
            sample(raw, ping_pong, easing).and_then(|sample| block_pose(sample, h, g)),
            store_pose,
        )
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn orbit_output_ptr() -> usize {
        ORBIT_OUTPUT.with_borrow(|output| output.as_ptr() as usize)
    }

    fn store_frame(frame: Frame) {
        ORBIT_OUTPUT.with_borrow_mut(|output| {
            for (sphere, fields) in frame.spheres().iter().zip(output.chunks_exact_mut(3)) {
                fields.copy_from_slice(&sphere.center);
            }
        });
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn orbit_timed(t: i64, d: i64, count: usize, radius: f64, size: f64) -> u32 {
        result(evaluate(t, d, count, radius, size), store_frame)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn orbit_composed(
        count: usize,
        radius: f64,
        size: f64,
        object_tick_or_raw: i64,
        object_duration: i64,
        object_ping_pong: u32,
        object_easing: u32,
        yaw_deg: f64,
        pitch_deg: f64,
        roll_deg: f64,
        camera_path: u32,
        axis_x: f64,
        axis_y: f64,
        axis_z: f64,
        angle_deg: f64,
        camera_raw: u64,
        camera_ping_pong: u32,
        camera_easing: u32,
    ) -> u32 {
        let frame = (|| {
            let object = if object_duration == 0 {
                ObjectSample::Extended(sample(
                    object_tick_or_raw as u64,
                    object_ping_pong,
                    object_easing,
                )?)
            } else if object_ping_pong == 0 && object_easing == 0 {
                ObjectSample::Legacy {
                    elapsed: object_tick_or_raw,
                    duration: object_duration,
                }
            } else {
                return Err(Failure::InvalidInput);
            };
            let view = camera(
                [yaw_deg, pitch_deg, roll_deg],
                camera_path,
                [axis_x, axis_y, axis_z],
                angle_deg,
                sample(camera_raw, camera_ping_pong, camera_easing)?,
            )?;
            evaluate_composed(object, view, count, radius, size)
        })();
        result(frame, store_frame)
    }

    /// Command-path Orbit evaluation: one call per frame writes the projected
    /// frame and the sampled base pose. The legacy exports are unchanged.
    #[unsafe(no_mangle)]
    pub extern "C" fn orbit_transition(
        count: usize,
        radius: f64,
        size: f64,
        object_tick_or_raw: i64,
        object_duration: i64,
        object_ping_pong: u32,
        object_easing: u32,
        tag: u32,
        start_x: f64,
        start_y: f64,
        start_z: f64,
        start_w: f64,
        start_zoom: f64,
        target_x: f64,
        target_y: f64,
        target_z: f64,
        target_w: f64,
        target_zoom: f64,
        duration_us: i64,
        elapsed_us: i64,
        transition_easing: u32,
        camera_path: u32,
        axis_x: f64,
        axis_y: f64,
        axis_z: f64,
        angle_deg: f64,
        camera_raw: u64,
        camera_ping_pong: u32,
        camera_easing: u32,
    ) -> u32 {
        let evaluation = (|| {
            let object = orbit_object(
                object_tick_or_raw,
                object_duration,
                object_ping_pong,
                object_easing,
            )?;
            let view = command_camera(
                tag,
                [start_x, start_y, start_z, start_w],
                start_zoom,
                [target_x, target_y, target_z, target_w],
                target_zoom,
                duration_us,
                elapsed_us,
                transition_easing,
                camera_path,
                [axis_x, axis_y, axis_z],
                angle_deg,
                sample(camera_raw, camera_ping_pong, camera_easing)?,
            )?;
            evaluate_command(object, view, count, radius, size)
        })();
        result(evaluation, |(frame, pose)| {
            store_frame(frame);
            store_pose_sample(pose);
        })
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn catalog_output_ptr() -> usize {
        CATALOG_OUTPUT.with_borrow(|output| output.as_ptr() as usize)
    }

    fn store_catalog(frame: CatalogFrame) {
        CATALOG_OUTPUT.with_borrow_mut(|output| {
            output[0] = frame.extent();
            let marks = frame.marks();
            let facets = frame.facets();
            output[1] = (marks.len() + facets.len()) as f64;
            for (mark, fields) in marks.iter().zip(output[2..].chunks_exact_mut(6)) {
                let [x, y, z] = mark.center;
                let [rx, ry] = mark.radii;
                fields.copy_from_slice(&[mark.index as f64, x, y, z, rx, ry]);
            }
            for (facet, fields) in facets.iter().zip(output[2..].chunks_exact_mut(7)) {
                let [[ax, ay], [bx, by], [cx, cy]] = facet.vertices;
                fields.copy_from_slice(&[facet.index as f64, ax, ay, bx, by, cx, cy]);
            }
        });
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn catalog_composed(
        kind: u32,
        count: usize,
        first: f64,
        second: f64,
        third: f64,
        seed: u32,
        object_raw: u64,
        object_ping_pong: u32,
        object_easing: u32,
        yaw_deg: f64,
        pitch_deg: f64,
        roll_deg: f64,
        camera_path: u32,
        axis_x: f64,
        axis_y: f64,
        axis_z: f64,
        angle_deg: f64,
        camera_raw: u64,
        camera_ping_pong: u32,
        camera_easing: u32,
    ) -> u32 {
        let frame = (|| {
            let geometry = match kind {
                0 => Geometry::Helix {
                    count,
                    turns: first,
                    radius: second,
                    height: third,
                },
                1 => Geometry::Crystal {
                    size: first,
                    pulse: second,
                },
                2 => Geometry::Wave {
                    count,
                    amplitude: first,
                    wavelength: second,
                },
                3 => Geometry::Particle {
                    count,
                    radius: first,
                    seed,
                },
                _ => return Err(Failure::InvalidInput),
            };
            let object = sample(object_raw, object_ping_pong, object_easing)?;
            let view = camera(
                [yaw_deg, pitch_deg, roll_deg],
                camera_path,
                [axis_x, axis_y, axis_z],
                angle_deg,
                sample(camera_raw, camera_ping_pong, camera_easing)?,
            )?;
            evaluate_catalog(geometry, object, view)
        })();
        result(frame, store_catalog)
    }

    /// Command-path catalog evaluation: one call per frame writes the
    /// bounded frame records and the sampled base pose.
    #[unsafe(no_mangle)]
    pub extern "C" fn catalog_transition(
        kind: u32,
        count: usize,
        first: f64,
        second: f64,
        third: f64,
        seed: u32,
        object_raw: u64,
        object_ping_pong: u32,
        object_easing: u32,
        tag: u32,
        start_x: f64,
        start_y: f64,
        start_z: f64,
        start_w: f64,
        start_zoom: f64,
        target_x: f64,
        target_y: f64,
        target_z: f64,
        target_w: f64,
        target_zoom: f64,
        duration_us: i64,
        elapsed_us: i64,
        transition_easing: u32,
        camera_path: u32,
        axis_x: f64,
        axis_y: f64,
        axis_z: f64,
        angle_deg: f64,
        camera_raw: u64,
        camera_ping_pong: u32,
        camera_easing: u32,
    ) -> u32 {
        let evaluation = (|| {
            let geometry = catalog_geometry(kind, count, first, second, third, seed)?;
            let object = sample(object_raw, object_ping_pong, object_easing)?;
            let view = command_camera(
                tag,
                [start_x, start_y, start_z, start_w],
                start_zoom,
                [target_x, target_y, target_z, target_w],
                target_zoom,
                duration_us,
                elapsed_us,
                transition_easing,
                camera_path,
                [axis_x, axis_y, axis_z],
                angle_deg,
                sample(camera_raw, camera_ping_pong, camera_easing)?,
            )?;
            evaluate_catalog_command(geometry, object, view)
        })();
        result(evaluation, |(frame, pose)| {
            store_catalog(frame);
            store_pose_sample(pose);
        })
    }
}

#[cfg(feature = "conformance")]
mod conformance {
    use super::*;
    use loadometry_core::conformance::{fault_pose, injected_cube};
    use loadometry_core::{Direction, ease, lerp, play, point, vlerp};

    thread_local! {
        static INPUT: RefCell<[f64; 43]> = const { RefCell::new([0.0; 43]) };
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn test_input_ptr() -> usize {
        INPUT.with_borrow(|input| input.as_ptr() as usize)
    }

    fn store<const N: usize>(value: [f64; N]) {
        OUTPUT.with_borrow_mut(|output| output[..N].copy_from_slice(&value));
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn test_operation(op: u32, t: i64, d: i64, easing: u32, cubes: usize) -> u32 {
        // Copy the fixed input region before using it. Neither exported pointer
        // accepts arbitrary ranges or survives a host invocation as a borrow.
        let input = INPUT.with_borrow(|input| *input);
        let [a, b, c, x, y, z, last, ..] = input;
        match op {
            0 => result(
                curve(easing)
                    .and_then(|easing| ease(a, easing))
                    .map(|u| [u]),
                store,
            ),
            1 => result(lerp(a, b, c).map(|scalar| [scalar]), store),
            2 => result(vlerp([a, b, c], [x, y, z], last), store),
            3 => result(point([a, b, c], x, [y, z, last]), store),
            4 => result(
                play(t, d).map(|p| [f64::from(p.direction == Direction::Return), p.q, p.p]),
                store,
            ),
            5 => {
                let candidate = input[3..]
                    .chunks_exact(5)
                    .take(if cubes <= 8 { cubes } else { 0 })
                    .map(|fields| {
                        let packed = fields[0] as u8;
                        let sign = [4, 2, 1].map(|bit| if packed & bit == 0 { -1 } else { 1 });
                        injected_cube(sign, fields[1], [fields[2], fields[3], fields[4]])
                    })
                    .collect::<Vec<_>>();
                result(
                    curve(easing).and_then(|easing| fault_pose(a, b, c, easing, &candidate)),
                    store_pose,
                )
            }
            _ => 1,
        }
    }
}
