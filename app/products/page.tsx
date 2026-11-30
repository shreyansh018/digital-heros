import type { Metadata } from 'next';
import DivisionGrid from '@/components/catalog/division-grid';
import WorkGallery from '@/components/catalog/work-gallery';
import styles from '@/components/catalog/catalog.module.css';

export const metadata: Metadata = {
  title: 'Product Catalogue — Digital Heroes',
  description: 'Configure labels, event numbers, MTB boards, stamps, trophies and laser-cut work with instant volume pricing.',
};

export default function ProductsPage() {
  return (
    <main className="wrap page-shell">
      <section className={styles.hubHero}>
        <div>
          <p className="eyebrow"><i /> SIX DIVISIONS · ONE CREATIVE STUDIO</p>
          <h1>What will you<br /><em>make real?</em></h1>
        </div>
        <div>
          <p className={styles.hubIntro}>
            Start with any product family. Set your dimensions, materials and options, see live volume pricing, then create your order when the specification feels right.
          </p>
          <div className={styles.hubMeta}><span>06 PRODUCT DIVISIONS</span><span>LIVE ESTIMATES / INR</span></div>
        </div>
      </section>
      <section className={styles.catalogSection} aria-label="Product divisions">
        <DivisionGrid />
      </section>
      <WorkGallery />
    </main>
  );
}
