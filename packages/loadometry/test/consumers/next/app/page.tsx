// Server component: imports only normalizeConfig and types from the package.
import { type MotionConfig, normalizeConfig } from "loadometry";
import { Demo } from "./demo";

export const dynamic = "force-dynamic"; // render on every request in `next start`

export default function Page() {
  const config: MotionConfig = { preset: "orbit" };
  const normalized = normalizeConfig(config); // pure validation; no browser work
  const count = normalized.preset === "orbit" ? normalized.object.count : null;
  return (
    <>
      <h1>Loadometry Next.js fixture</h1>
      <p id="server-normalized">{`${normalized.preset} v${normalized.version} count=${count}`}</p>
      <Demo initial={config} />
    </>
  );
}
