# Camera interaction example

A minimal, application-owned camera interaction for a Loadometry camera
loader (`createCameraLoader`, ADR-0011). The library provides camera commands
only; the input mapping lives in [`interaction.js`](interaction.js), which has
no dependencies.

| Input | Command |
| --- | --- |
| Drag start | `holdCamera()` freezes a running transition at its current sample (takeover) |
| Drag move | `transitionCamera({ target, durationMs: 0 })` applies each pose immediately |
| Wheel | an immediate zoom command, clamped to `0.25..1` |
| Double click | one finite transition home (`durationMs: 600`, or `0` under reduced motion) |

There are no gestures, inertia or physics in the library or in this example.
`attachCameraInteraction` returns a `detach` function that removes every
listener synchronously; call it, then `loader.destroy()`, when the
application's work is done. Completion never waits for an animation.

Notes:

- Camera state is transient. `hide()`, a configuration change of the base
  camera (`yawDeg`, `pitchDeg`, `rollDeg`, `zoom`), a preset or count
  replacement, failure, revocation and `destroy()` drop it; the next
  activation starts from the configured camera. An equal-value `configure()`
  keeps it.
- Under a reduced or unknown motion preference the library applies finite
  transitions at their target immediately. The example also opts out
  explicitly for its home transition.
- A hidden or failed loader answers `transitionCamera` with `false` and
  `holdCamera` with `null`; `getCameraPose` returns the configured pose.
- Block does not accept camera commands (`unsupported-config`).
- A destroyed loader throws `destroyed`, and removing the container destroys
  it, so the module checks `getState()` before each command and ends a drag
  when a command is no longer accepted.
- R1-01: a returned pose is valid input, but a new command normalizes its
  orientation again and need not reproduce its exact bits (near a half-turn it
  may take the other branch). The drag therefore holds once at its start and
  derives every move from that exact pose; use `holdCamera()` whenever the
  exact current pose matters.

Serve `index.html` with the package installed next to it (the import map
points at `./node_modules/loadometry/dist/index.js`), or import
`createCameraLoader` through a bundler. The packed-package acceptance test
drives this module with real pointer input in three browser engines.
