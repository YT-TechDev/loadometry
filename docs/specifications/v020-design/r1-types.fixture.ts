// Design-only declaration compatibility fixture.
import * as old from "../../../packages/web/src/public/declarations.js";
import * as next from "./public-shape.js";
declare const mock: old.Loader;
declare const replacement: typeof old.createLoader;
const structural: next.Loader = mock;
const oldFactory: typeof next.createLoader = replacement;
const nextFactory: typeof old.createLoader = next.createLoader;
const aliasPrior: (o: old.LoaderOptions) => old.Loader = next.createLoader;
const aliasRevised: (o: next.LoaderOptions) => next.Loader = aliasPrior;
const sameReturn: ReturnType<typeof next.createLoader> = mock satisfies ReturnType<typeof old.createLoader>;
const priorReturn: ReturnType<typeof old.createLoader> = sameReturn;
declare const container: HTMLElement;
const handle = aliasRevised({container, config: {preset: "block", appearance: undefined}});
handle.configure({preset: "wave", appearance: {baseColor: "#002233"}});
const optIn = next.createCameraLoader({container, config: {preset: "orbit"}});
const held = optIn.holdCamera();
if (held) optIn.transitionCamera({target: held, durationMs: 0, easing: undefined});
void [structural, oldFactory, nextFactory, priorReturn];
// @ts-expect-error legacy handle keeps its method set
handle.holdCamera();
// @ts-expect-error opt-in mock must implement camera methods
const unsupportedMock: typeof next.createCameraLoader = replacement;
// @ts-expect-error Block camera input remains unsupported
handle.configure({preset: "block", camera: {zoom: 1}});
// @ts-expect-error no opacity in this design
handle.configure({preset: "wave", appearance: {opacity: 0.5}});
// @ts-expect-error require full four-element orientation
optIn.transitionCamera({target: {orientation: [0, 0, 1], zoom: 1}, durationMs: 0});
