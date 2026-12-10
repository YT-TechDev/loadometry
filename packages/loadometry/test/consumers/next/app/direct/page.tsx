// Server component rendering the client module of the specification example.
import Link from "next/link";
import { Spinner } from "../client";

export const dynamic = "force-dynamic";

export default function Direct() {
  return (
    <main>
      <div id="slot">
        <Spinner busy={true} config={{ preset: "helix" }} />
      </div>
      <Link id="home" href="/">
        Home
      </Link>
    </main>
  );
}
