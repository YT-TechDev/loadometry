//! Platform-independent mathematical motion for Loadometry.
//!
//! The Rust interface is provisional. Coordinates are logical units in a
//! right-handed basis with +X right, +Y up and +Z toward the observer.

#![forbid(unsafe_code)]

mod camera;
#[doc(hidden)]
pub mod catalog;
mod easing;
mod interpolation;
#[doc(hidden)]
pub mod motion;
mod numeric;
pub mod orbit;
mod playback;
mod point;
mod pose;
#[doc(hidden)]
pub mod transition;

pub use easing::{Curve, ease};
pub use interpolation::{lerp, vlerp};
pub use playback::{Direction, Playback, play};
pub use point::point;
pub use pose::{Cube, Pose, phase_pose, timed_pose};

/// Semantic failures defined by LM-MATH-0.1-proposal.2.
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
pub enum Failure {
    InvalidInput,
    InternalInvariant,
    /// Reserved for a result outside finite representation. The current domain
    /// admits no external input that can produce this failure.
    UnrepresentableResult,
}

#[cfg(feature = "conformance")]
#[doc(hidden)]
pub use pose::conformance;
