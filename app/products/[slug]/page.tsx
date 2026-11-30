import type { Metadata } from 'next';
import CatalogProductPage from '@/components/catalog/product-page';
import { getCatalogProduct } from '@/lib/catalog/service';

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params;
  const product = await getCatalogProduct(slug);
  if (!product) return { title: 'Product not found — Digital Heroes' };
  return {
    title: `${product.name} — Digital Heroes`,
    description: product.description,
  };
}

export default async function ProductPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return <CatalogProductPage slug={slug} />;
}
