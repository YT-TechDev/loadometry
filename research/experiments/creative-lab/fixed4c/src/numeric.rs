use crate::Failure;
const MIN_HALF_EDGE: f64 = 1.0 / 1024.0;

pub(crate) fn half_edge(value: f64) -> Result<f64, Failure> {
    input(value, MIN_HALF_EDGE, 1.0)
}

pub(crate) fn input(value: f64, min: f64, max: f64) -> Result<f64, Failure> {
    if (min..=max).contains(&value) {
        Ok(positive_zero(value))
    } else {
        Err(Failure::InvalidInput)
    }
}

pub(crate) fn input_xyz([x, y, z]: [f64; 3], min: f64, max: f64) -> Result<[f64; 3], Failure> {
    Ok([
        input(x, min, max)?,
        input(y, min, max)?,
        input(z, min, max)?,
    ])
}

pub(crate) fn output(value: f64, min: f64, max: f64) -> Result<f64, Failure> {
    if (min..=max).contains(&value) {
        Ok(positive_zero(value))
    } else {
        Err(Failure::InternalInvariant)
    }
}

fn positive_zero(value: f64) -> f64 {
    if value == 0.0 { 0.0 } else { value }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn input_domains_are_closed_and_finite() {
        let low = -8.0_f64;
        let high = 8.0_f64;
        for admitted in [low, low.next_up(), 0.0, high.next_down(), high] {
            assert_eq!(input(admitted, low, high), Ok(admitted));
        }
        for rejected in [
            low.next_down(),
            high.next_up(),
            f64::NAN,
            f64::INFINITY,
            f64::NEG_INFINITY,
        ] {
            assert_eq!(input(rejected, low, high), Err(Failure::InvalidInput));
        }
    }

    #[test]
    fn invalid_outputs_are_invariant_failures() {
        for rejected in [6.0_f64.next_up(), f64::NAN, f64::INFINITY] {
            assert_eq!(output(rejected, -6.0, 6.0), Err(Failure::InternalInvariant));
        }
    }

    #[test]
    fn zeros_are_canonical_and_subnormals_are_preserved() {
        assert_eq!(input(-0.0, 0.0, 1.0).unwrap().to_bits(), 0);
        assert_eq!(output(-0.0, 0.0, 1.0).unwrap().to_bits(), 0);
        let subnormal = f64::from_bits(1);
        assert_eq!(input(subnormal, 0.0, 1.0), Ok(subnormal));
        assert_eq!(output(subnormal, 0.0, 1.0), Ok(subnormal));
        assert_eq!(input(-subnormal, 0.0, 1.0), Err(Failure::InvalidInput));
    }
}
