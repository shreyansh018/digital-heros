import type { CatalogDivisionSlug } from '@/lib/catalog/types';
import styles from './catalog.module.css';

const divisionClass: Record<CatalogDivisionSlug, string> = {
  'labels-stickers': styles.labels,
  'race-event-numbers': styles.race,
  'mtb-boards': styles.mtb,
  stamps: styles.stamps,
  trophies: styles.trophies,
  'laser-cut-work': styles.laser,
};

export default function ConceptArtwork({
  division,
  variant = 'a',
  className = '',
}: {
  division: CatalogDivisionSlug;
  variant?: 'a' | 'b';
  className?: string;
}) {
  const classes = [
    styles.artwork,
    divisionClass[division],
    variant === 'b' ? styles.variantB : styles.variantA,
    className,
  ].filter(Boolean).join(' ');

  return (
    <div className={classes} role="img" aria-label="Digital Heroes concept artwork">
      <span className={styles.artCode}>DH / CONCEPT</span>
      <div className={styles.artStage}>
        {division === 'labels-stickers' && (
          <div className={styles.stickerSheet}>
            <span>DH STUDIO</span>
            <strong>GOOD<br />IDEAS<br /><em>STICK.</em></strong>
            <small>FORM · INK · IMPACT</small>
            <i className={styles.stickerDot} />
          </div>
        )}
        {division === 'race-event-numbers' && (
          <div className={styles.raceBib}>
            <div><span>DH / CITY RUN</span><span>2026</span></div>
            <strong>{variant === 'a' ? '0217' : '1084'}</strong>
            <b>YOUR NAME</b>
            <small>START LINE · FINISH STRONG</small>
          </div>
        )}
        {division === 'mtb-boards' && (
          <div className={styles.mtbBoard}>
            <span>DH / RIDGE SERIES</span>
            <strong>{variant === 'a' ? '48' : '27'}</strong>
            <b>RIDE<br />BEYOND.</b>
            <small>MTB / RACE PLATE</small>
          </div>
        )}
        {division === 'stamps' && (
          <div className={styles.stampObject}>
            <div className={styles.stampHandle}><i /></div>
            <div className={styles.stampBase} />
            <div className={styles.stampMark}><span>MADE BY</span><strong>dh.</strong><small>SMALL BATCH STUDIO</small></div>
          </div>
        )}
        {division === 'trophies' && (
          <div className={styles.trophyObject}>
            <div className={styles.trophyCup}><i /><span>dh.</span></div>
            <div className={styles.trophyStem} />
            <div className={styles.trophyBase}>MAKE IT COUNT</div>
          </div>
        )}
        {division === 'laser-cut-work' && (
          <div className={styles.laserObject}>
            <div className={styles.laserLayer}><span>DH</span><i /><b>PRECISION / FORM</b></div>
          </div>
        )}
      </div>
      <span className={styles.artVariant}>STUDY / {variant.toUpperCase()}</span>
    </div>
  );
}
