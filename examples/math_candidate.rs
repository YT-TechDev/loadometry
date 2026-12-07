//! Test worker invoked by tests/conformance/candidate.py.
#![forbid(unsafe_code)]

use std::io::{self, BufRead, Write};
use std::str::SplitAsciiWhitespace;

use loadometry_core::conformance::{fault_pose, injected_cube};
use loadometry_core::{
    Curve, Direction, Failure, Playback, Pose, ease, lerp, phase_pose, play, point, timed_pose,
    vlerp,
};

type Tokens<'a> = SplitAsciiWhitespace<'a>;

fn real(tokens: &mut Tokens<'_>) -> Option<f64> {
    Some(f64::from_bits(
        u64::from_str_radix(tokens.next()?, 16).ok()?,
    ))
}

fn xyz(tokens: &mut Tokens<'_>) -> Option<[f64; 3]> {
    Some([real(tokens)?, real(tokens)?, real(tokens)?])
}

fn tick(tokens: &mut Tokens<'_>) -> Option<i64> {
    tokens.next()?.parse().ok()
}

fn curve(tokens: &mut Tokens<'_>) -> Option<Curve> {
    match tokens.next()? {
        "Linear" => Some(Curve::Linear),
        "EaseInOutSine" => Some(Curve::EaseInOutSine),
        _ => None,
    }
}

fn sign_axis(axis: u8) -> Option<i8> {
    match axis {
        b'+' => Some(1),
        b'-' => Some(-1),
        _ => None,
    }
}

fn render_real(value: f64) -> String {
    format!("{:016x}", value.to_bits())
}

fn render_xyz([x, y, z]: [f64; 3]) -> String {
    format!("{} {} {}", render_real(x), render_real(y), render_real(z))
}

fn render_play(state: Playback) -> String {
    let direction = match state.direction {
        Direction::Outward => "outward",
        Direction::Return => "return",
    };
    format!(
        "{direction} {} {}",
        render_real(state.q),
        render_real(state.p)
    )
}

fn render_pose(pose: Pose) -> String {
    pose.map(|cube| {
        let sign = cube.sign().map(|axis| match axis {
            -1 => '-',
            1 => '+',
            _ => '?',
        });
        let [x, y, z] = sign;
        format!(
            "{x}{y}{z} {} {}",
            render_real(cube.half_edge()),
            render_xyz(cube.center())
        )
    })
    .join(" ")
}

fn samples(duration: i64, ticks: &[i64]) -> Result<String, Failure> {
    if ticks.is_empty() {
        return Err(Failure::InvalidInput);
    }
    let states = ticks
        .iter()
        .map(|&elapsed| play(elapsed, duration).map(render_play))
        .collect::<Result<Vec<_>, _>>()?;
    Ok(states.join(" "))
}

fn execute(tokens: &mut Tokens<'_>) -> Option<Result<String, Failure>> {
    let result = match tokens.next()? {
        "ease" => ease(real(tokens)?, curve(tokens)?).map(render_real),
        "lerp" => lerp(real(tokens)?, real(tokens)?, real(tokens)?).map(render_real),
        "vlerp" => vlerp(xyz(tokens)?, xyz(tokens)?, real(tokens)?).map(render_xyz),
        "point" => point(xyz(tokens)?, real(tokens)?, xyz(tokens)?).map(render_xyz),
        "play" => play(tick(tokens)?, tick(tokens)?).map(render_play),
        "phasePose" => {
            phase_pose(real(tokens)?, real(tokens)?, real(tokens)?, curve(tokens)?).map(render_pose)
        }
        "timedPose" => timed_pose(
            tick(tokens)?,
            tick(tokens)?,
            real(tokens)?,
            real(tokens)?,
            curve(tokens)?,
        )
        .map(render_pose),
        "samples" => {
            let duration = tick(tokens)?;
            let ticks = tokens
                .by_ref()
                .map(str::parse)
                .collect::<Result<Vec<_>, _>>()
                .ok()?;
            samples(duration, &ticks)
        }
        "faultPose" => {
            let (p, h, g, curve) = (real(tokens)?, real(tokens)?, real(tokens)?, curve(tokens)?);
            let mut candidate = Vec::new();
            while let Some(sign) = tokens.next() {
                let &[x, y, z] = sign.as_bytes() else {
                    return None;
                };
                let sign = [sign_axis(x)?, sign_axis(y)?, sign_axis(z)?];
                candidate.push(injected_cube(sign, real(tokens)?, xyz(tokens)?));
            }
            fault_pose(p, h, g, curve, &candidate).map(render_pose)
        }
        _ => return None,
    };
    if tokens.next().is_some() {
        return None;
    }
    Some(result)
}

fn main() -> io::Result<()> {
    let mut stdout = io::BufWriter::new(io::stdout().lock());
    for line in io::stdin().lock().lines() {
        let line = line?;
        let result = execute(&mut line.split_ascii_whitespace())
            .ok_or_else(|| io::Error::new(io::ErrorKind::InvalidData, "invalid worker request"))?;
        match result {
            Ok(value) => writeln!(stdout, "success {value}")?,
            Err(failure) => {
                let category = match failure {
                    Failure::InvalidInput => "invalid-input",
                    Failure::InternalInvariant => "internal-invariant",
                    Failure::UnrepresentableResult => "unrepresentable-result",
                };
                writeln!(stdout, "failure {category}")?;
            }
        }
    }
    stdout.flush()
}
