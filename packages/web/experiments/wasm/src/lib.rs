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
    use super::{RefCell, result};
    use loadometry_core::orbit::evaluate;

    thread_local! {
        static ORBIT_OUTPUT: RefCell<[f64; 32 * 3]> = const { RefCell::new([0.0; 32 * 3]) };
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn orbit_output_ptr() -> usize {
        ORBIT_OUTPUT.with_borrow(|output| output.as_ptr() as usize)
    }

    #[unsafe(no_mangle)]
    pub extern "C" fn orbit_timed(t: i64, d: i64, count: usize, radius: f64, size: f64) -> u32 {
        result(evaluate(t, d, count, radius, size), |frame| {
            ORBIT_OUTPUT.with_borrow_mut(|output| {
                for (sphere, fields) in frame.spheres().iter().zip(output.chunks_exact_mut(3)) {
                    fields.copy_from_slice(&sphere.center);
                }
            });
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
