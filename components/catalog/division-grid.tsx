import Link from 'next/link';
import { catalogDivisions, getDivisionProduct } from '@/lib/catalog/data';
import ConceptArtwork from './concept-artwork';
import styles from './catalog.module.css';

export default function DivisionGrid() {
  return (
    <div className={styles.divisionGrid}>
      {catalogDivisions.map((division) => {
        const product = getDivisionProduct(division.slug);
        return (
          <Link
            className={styles.divisionCard}
            href={`/products/${product.slug}`}
            key={division.slug}
          >
            <ConceptArtwork division={division.slug} className={styles.cardArt} />
            <div className={styles.cardBody}>
              <span className={styles.cardNumber}>{String(division.sortOrder).padStart(2, '0')} / 06</span>
              <h3>{division.shortName}</h3>
              <p>{division.description}</p>
              <span className={styles.cardLink}>Configure {product.name} <span>↗</span></span>
            </div>
          </Link>
        );
      })}
    </div>
  );
}
