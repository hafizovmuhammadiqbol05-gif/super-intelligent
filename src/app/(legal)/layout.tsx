import Link from "next/link";

/** Shared layout for Terms, Privacy and Refund pages. */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="legal">
      <header className="legal-head">
        <Link href="/" className="brand"><img src="/logo.svg" alt="" width={28} height={28} /><span>SI</span></Link>
        <nav>
          <Link href="/developers">Developers</Link>
          <Link href="/terms">Terms</Link>
          <Link href="/privacy">Privacy</Link>
          <Link href="/refunds">Refunds</Link>
        </nav>
      </header>
      <article className="legal-body">{children}</article>
      <footer className="legal-foot muted">© {new Date().getFullYear()} SI · <Link href="/">Back to SI</Link></footer>
    </div>
  );
}
