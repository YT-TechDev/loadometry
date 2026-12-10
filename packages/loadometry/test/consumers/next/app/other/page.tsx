import Link from "next/link";

export default function Other() {
  return (
    <main>
      <h1 id="other-page">Other page</h1>
      <Link id="direct" href="/direct">
        Direct spinner
      </Link>
    </main>
  );
}
