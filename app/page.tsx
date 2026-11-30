import Link from 'next/link';
import DivisionGrid from '@/components/catalog/division-grid';
import WorkGallery from '@/components/catalog/work-gallery';

export default function Home() {
  return (
    <main>
      <section className="hero wrap">
        <div className="hero-copy">
          <p className="eyebrow"><i /> CUSTOM PRINT, WITHOUT THE BACK-AND-FORTH</p>
          <h1>Make it yours.<br /><em>Make it real.</em></h1>
          <p className="lead">From the first idea to production-ready print. Configure your product, create your artwork and get moving.</p>
          <div className="actions">
            <Link className="button primary" href="/products">Explore all products ↗</Link>
            <a className="button ghost" href="#how">See how it works</a>
          </div>
          <p className="small-note">Thoughtful print. Straightforward ordering.</p>
        </div>
        <div className="hero-visual">
          <div className="visual-meta">DH / PRINT STUDIO — 001</div>
          <div className="sample sample-orange"><b>MAKE<br />SOMETHING<br /><i>MATTER.</i></b><small>FORM · INK · IMPACT</small></div>
          <div className="sample sample-green"><b>GOOD<br />IDEAS<br />STICK.</b><small>STICKER STUDY / 02</small></div>
          <div className="visual-disc" />
          <div className="visual-caption">A little different.<br />Made with purpose.</div>
        </div>
      </section>

      <div className="strip wrap">
        <span>BUILT FOR MAKERS, EVENTS & BRANDS</span>
        <span>01 — 06 PRODUCT DIVISIONS</span>
        <span>DESIGN → PRINT → DONE</span>
      </div>

      <section className="section wrap" id="products">
        <div className="section-title">
          <div><p className="eyebrow">WHAT WE MAKE</p><h2>One studio. <em>Six disciplines.</em></h2></div>
          <p>Every family gets the same clear starting point: configure your specification, see live pricing and make it yours.</p>
        </div>
        <DivisionGrid />
      </section>

      <div className="wrap"><WorkGallery perDivision={1} /></div>

      <section className="process-band" id="how">
        <div className="wrap process-inner">
          <div><p className="eyebrow">THE PROCESS</p><h2>Less friction.<br /><em>More making.</em></h2></div>
          <div className="process-steps">
            {[
              ['01', 'Configure', 'Size, material & quantity'],
              ['02', 'Create', 'Design or upload artwork'],
              ['03', 'Approve', 'Review your proof'],
              ['04', 'Produce', 'We take it from there'],
            ].map(([number, title, description]) => (
              <div key={number}><b>{number}</b><strong>{title}</strong><span>{description}</span></div>
            ))}
          </div>
        </div>
      </section>

      <section className="cta-section wrap">
        <p className="eyebrow">READY WHEN YOU ARE</p>
        <h2>Your idea, in print.<br /><em>Let&apos;s get it started.</em></h2>
        <Link className="button primary" href="/products">Find your product ↗</Link>
      </section>
    </main>
  );
}
