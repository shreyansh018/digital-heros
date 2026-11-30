import type { Metadata } from 'next';
import CatalogProductPage from '@/components/catalog/product-page';

export const metadata: Metadata = {
  title: 'Custom Stickers — Digital Heroes',
  description: 'Configure custom paper or vinyl stickers by size, material and quantity with instant volume pricing.',
};

// Keep the original URL and ordering flow while sharing the catalogue configurator.
export default function CustomStickersPage() {
  return <CatalogProductPage slug="custom-stickers" />;
}
