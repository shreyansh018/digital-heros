import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCatalogProduct } from '@/lib/catalog/service';
import ConceptArtwork from './concept-artwork';
import ProductConfigurator from './product-configurator';
import WorkGallery from './work-gallery';
import styles from './catalog.module.css';

export default async function CatalogProductPage({ slug }: { slug: string }) {
  const product = await getCatalogProduct(slug);
  if (!product) notFound();

  return (
    <main className="wrap page-shell">
      <div className="breadcrumbs">
        <Link href="/">Home</Link> / <Link href="/products">Products</Link> / {product.divisionName} / {product.name}
      </div>
      <div className={styles.productLayout}>
        <div className={styles.productVisual}>
          <ConceptArtwork division={product.divisionSlug} />
          <div className={styles.previewFoot}>
            <span>PREVIEW / CONCEPT ART · NOT CUSTOMER WORK</span>
            <span>{product.slug.toUpperCase().replaceAll('-', ' ')}</span>
          </div>
        </div>
        <ProductConfigurator product={product} />
      </div>
      <WorkGallery divisionSlug={product.divisionSlug} />
    </main>
  );
}
