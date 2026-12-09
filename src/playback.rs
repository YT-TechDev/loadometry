use crate::Failure;

/// Direction of the current ping-pong traversal.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Direction {
    Outward,
    Return,
}

/// A traversal observation at explicitly supplied time.
#[derive(Clone, Copy, Debug, PartialEq)]
pub struct Playback {
    pub direction: Direction,
    /// Progress from the start of the current leg.
    pub q: f64,
    /// Folded position along the outward path.
    pub p: f64,
}

/// Evaluate ping-pong playback at elapsed microseconds and leg duration.
pub fn play(elapsed: i64, duration: i64) -> Result<Playback, Failure> {
    Ok(Time::new(elapsed, duration)?.playback())
}

pub(crate) struct Time {
    elapsed: u64,
    duration: u64,
}

impl Time {
    pub(crate) fn new(elapsed: i64, duration: i64) -> Result<Self, Failure> {
        if !(0..=(1_i64 << 53) - 1).contains(&elapsed)
            || !(1..=i64::from(u32::MAX)).contains(&duration)
        {
            return Err(Failure::InvalidInput);
        }
        Ok(Self {
            elapsed: elapsed as u64,
            duration: duration as u64,
        })
    }

    pub(crate) fn playback(&self) -> Playback {
        let remainder = self.elapsed % (2 * self.duration);
        let (direction, local, folded) = if remainder < self.duration {
            (Direction::Outward, remainder, remainder)
        } else {
            let local = remainder - self.duration;
            (Direction::Return, local, self.duration - local)
        };
        // Both numerators and the denominator convert exactly to binary64.
        let duration = self.duration as f64;
        Playback {
            direction,
            q: local as f64 / duration,
            p: folded as f64 / duration,
        }
    }

    pub(crate) fn repeat_phase(&self) -> f64 {
        (self.elapsed % self.duration) as f64 / self.duration as f64
    }
}
