import { catalogDivisions } from '@/lib/catalog/data';
import type { CatalogDivisionSlug } from '@/lib/catalog/types';
import ConceptArtwork from './concept-artwork';
import styles from './catalog.module.css';

export default function WorkGallery({
  divisionSlug,
  perDivision = 2,
}: {
  divisionSlug?: CatalogDivisionSlug;
  perDivision?: number;
}) {
  const divisions = divisionSlug
    ? catalogDivisions.filter((division) => division.slug === divisionSlug)
    : catalogDivisions;

  return (
    <section className={styles.gallerySection} aria-labelledby="concept-gallery-title">
      <div className={styles.galleryHeading}>
        <div>
          <p className="eyebrow">PRODUCT-FAMILY WORK GALLERY</p>
          <h2 id="concept-gallery-title">Ideas, <em>made visible.</em></h2>
        </div>
        <p className={styles.conceptNote}>
          Illustrative concept work only. These CSS compositions show creative directions for each product family; they are not photographs or real customer projects.
        </p>
      </div>
      <div className={styles.galleryGrid}>
        {divisions.flatMap((division) => division.gallery.slice(0, perDivision).map((work, index) => (
          <article className={styles.galleryCard} key={`${division.slug}-${work.title}`}>
            <ConceptArtwork division={division.slug} variant={work.variant} />
            <div className={styles.galleryCaption}>
              <span>{String(division.sortOrder).padStart(2, '0')} · {division.shortName} / {String(index + 1).padStart(2, '0')}</span>
              <h3>{work.title}</h3>
              <p>{work.description}</p>
              <small className={styles.galleryDisclaimer}>Concept study · not customer work</small>
            </div>
          </article>
        )))}
      </div>
    </section>
  );
}
