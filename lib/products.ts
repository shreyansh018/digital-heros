import type { Product } from '@/types/product';

export const starterProducts: Product[] = [
  {
    id: 'stickers-custom-001',
    slug: 'custom-stickers',
    name: 'Custom Stickers',
    division: 'labels-stickers',
    description: 'Custom-size stickers in paper or durable vinyl. Configure your size and quantity.',
    startingPricePaise: 0,
    active: true,
    options: [
      { id: 'width', label: 'Width', type: 'number', required: true, min: 1, max: 100, unit: 'cm' },
      { id: 'height', label: 'Height', type: 'number', required: true, min: 1, max: 100, unit: 'cm' },
      { id: 'material', label: 'Material', type: 'select', required: true, values: ['Paper', 'Vinyl'] },
      { id: 'quantity', label: 'Quantity', type: 'number', required: true, min: 50, max: 100000 },
    ],
  },
];
