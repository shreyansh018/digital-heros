import type {
  CatalogDivision,
  CatalogDivisionSlug,
  CatalogProductDefinition,
} from './types';

export const catalogDivisions: CatalogDivision[] = [
  {
    slug: 'labels-stickers',
    name: 'Labels & Stickers',
    shortName: 'Labels & stickers',
    description: 'Custom sizes, materials and finishes',
    detail: 'Everyday paper labels and durable vinyl stickers, made to your dimensions and run size.',
    sortOrder: 1,
    gallery: [
      { title: 'Good Ideas Sticker Set', description: 'Die-cut vinyl study with bold studio typography.', variant: 'a' },
      { title: 'Small Batch Label System', description: 'A coordinated paper-label concept for makers.', variant: 'b' },
    ],
  },
  {
    slug: 'race-event-numbers',
    name: 'Race & Event Numbers',
    shortName: 'Race & event numbers',
    description: 'Variable names, numbers and bulk runs',
    detail: 'Clear, hard-wearing event numbers with flexible materials and quantity pricing for the whole start line.',
    sortOrder: 2,
    gallery: [
      { title: 'City Start Line', description: 'High-contrast running bib and event identity study.', variant: 'a' },
      { title: 'Trail Series Numbers', description: 'Weather-ready synthetic number concept for outdoor events.', variant: 'b' },
    ],
  },
  {
    slug: 'mtb-boards',
    name: 'MTB Boards',
    shortName: 'MTB boards',
    description: 'Durable custom race plates',
    detail: 'Tough, readable boards for race weekends, with size and material options for every rider pack.',
    sortOrder: 3,
    gallery: [
      { title: 'Ridge Rider Plate', description: 'Angular race-board artwork with an oversized rider number.', variant: 'a' },
      { title: 'Enduro Board Family', description: 'A compact colour system for multi-stage race concepts.', variant: 'b' },
    ],
  },
  {
    slug: 'stamps',
    name: 'Stamps',
    shortName: 'Stamps',
    description: 'Business and personal stamps',
    detail: 'Self-inking essentials in practical sizes, with a choice of ink colour and savings on larger sets.',
    sortOrder: 4,
    gallery: [
      { title: 'Studio Dispatch Stamp', description: 'A crisp identity stamp concept for everyday packaging.', variant: 'a' },
      { title: 'Maker’s Mark', description: 'Compact self-inking stamp artwork for small-batch brands.', variant: 'b' },
    ],
  },
  {
    slug: 'trophies',
    name: 'Trophies',
    shortName: 'Trophies',
    description: 'Awards made for the moment',
    detail: 'Custom awards across acrylic, wood and metal, with optional engraving and volume-friendly event pricing.',
    sortOrder: 5,
    gallery: [
      { title: 'Summit Award', description: 'A modern acrylic trophy study for achievement events.', variant: 'a' },
      { title: 'Club Champions', description: 'A warm, layered award concept for community celebrations.', variant: 'b' },
    ],
  },
  {
    slug: 'laser-cut-work',
    name: 'Laser-cut Work',
    shortName: 'Laser-cut work',
    description: 'Precision-cut custom pieces',
    detail: 'Made-to-measure pieces in wood and acrylic, priced by size, material and production quantity.',
    sortOrder: 6,
    gallery: [
      { title: 'Contour Sign Study', description: 'Layered timber geometry for a precision-cut sign concept.', variant: 'a' },
      { title: 'Acrylic Display Forms', description: 'Clean interlocking shapes for a modular display study.', variant: 'b' },
    ],
  },
];

export const catalogProducts: CatalogProductDefinition[] = [
  {
    slug: 'custom-stickers',
    divisionSlug: 'labels-stickers',
    name: 'Custom Stickers',
    description: 'Custom-size stickers in paper or durable vinyl. Configure your dimensions, material and run size for an instant estimate.',
    basePrice: 0,
    configSchema: {
      fields: [
        { key: 'widthCm', label: 'Width', type: 'number', defaultValue: 5, min: 1, max: 100, step: 0.1, unit: 'cm' },
        { key: 'heightCm', label: 'Height', type: 'number', defaultValue: 5, min: 1, max: 100, step: 0.1, unit: 'cm' },
        {
          key: 'material', label: 'Material', type: 'select', defaultValue: 'vinyl',
          options: [
            { value: 'paper', label: 'Paper', description: 'Matte · everyday' },
            { value: 'vinyl', label: 'Vinyl', description: 'Durable · versatile' },
          ],
        },
        { key: 'quantity', label: 'Quantity', type: 'number', defaultValue: 100, min: 50, max: 100000, step: 1, unit: 'units', presets: [50, 100, 250, 500, 1000] },
      ],
    },
    pricingRules: {
      type: 'sticker_area', setupFee: 100,
      materials: { paper: 0.08, vinyl: 0.12 },
      volumeDiscounts: [
        { minQuantity: 100, rate: 0.05 },
        { minQuantity: 500, rate: 0.1 },
        { minQuantity: 1000, rate: 0.2 },
      ],
    },
  },
  {
    slug: 'race-event-numbers',
    divisionSlug: 'race-event-numbers',
    name: 'Race & Event Numbers',
    description: 'Custom-size event numbers on everyday paper or durable synthetic stock, with instant volume pricing for race packs.',
    basePrice: 0,
    configSchema: {
      fields: [
        { key: 'widthCm', label: 'Width', type: 'number', defaultValue: 21, min: 10, max: 42, step: 0.5, unit: 'cm' },
        { key: 'heightCm', label: 'Height', type: 'number', defaultValue: 15, min: 10, max: 30, step: 0.5, unit: 'cm' },
        {
          key: 'material', label: 'Material', type: 'select', defaultValue: 'synthetic',
          options: [
            { value: 'paper', label: 'Paper', description: 'Lightweight · single-day events' },
            { value: 'synthetic', label: 'Synthetic', description: 'Tear-resistant · weather-ready' },
          ],
        },
        { key: 'quantity', label: 'Quantity', type: 'number', defaultValue: 100, min: 25, max: 100000, step: 1, unit: 'numbers', presets: [25, 100, 250, 500, 1000] },
      ],
    },
    pricingRules: {
      type: 'sticker_area', setupFee: 250,
      materials: { paper: 0.08, synthetic: 0.18 },
      volumeDiscounts: [
        { minQuantity: 100, rate: 0.05 },
        { minQuantity: 250, rate: 0.1 },
        { minQuantity: 1000, rate: 0.18 },
      ],
    },
  },
  {
    slug: 'custom-mtb-boards',
    divisionSlug: 'mtb-boards',
    name: 'Custom MTB Boards',
    description: 'Durable rider boards configured by plate size, material and pack quantity, with savings built into larger team runs.',
    basePrice: 280,
    configSchema: {
      fields: [
        {
          key: 'boardSize', label: 'Board size', type: 'select', defaultValue: 'standard',
          options: [
            { value: 'standard', label: 'Standard', description: 'Compact · everyday race plate' },
            { value: 'large', label: 'Large', description: 'Extra visibility · more artwork space' },
          ],
        },
        {
          key: 'material', label: 'Material', type: 'select', defaultValue: 'pvc',
          options: [
            { value: 'pvc', label: 'PVC', description: 'Rigid · durable finish' },
            { value: 'pp', label: 'Polypropylene', description: 'Lightweight · flexible' },
          ],
        },
        { key: 'quantity', label: 'Quantity', type: 'number', defaultValue: 10, min: 1, max: 5000, step: 1, unit: 'boards', presets: [1, 10, 25, 50, 100] },
      ],
    },
    pricingRules: {
      type: 'unit', setupFee: 350, baseUnitPrice: 280,
      optionMultipliers: {
        boardSize: { standard: 1, large: 1.25 },
        material: { pvc: 1, pp: 0.9 },
      },
      volumeDiscounts: [
        { minQuantity: 10, rate: 0.05 },
        { minQuantity: 25, rate: 0.1 },
        { minQuantity: 100, rate: 0.18 },
      ],
    },
  },
  {
    slug: 'self-inking-stamps',
    divisionSlug: 'stamps',
    name: 'Self-inking Stamps',
    description: 'Business and personal self-inking stamps in three practical sizes, with your choice of ink and quantity discounts.',
    basePrice: 450,
    configSchema: {
      fields: [
        {
          key: 'stampSize', label: 'Stamp size', type: 'select', defaultValue: 'standard',
          options: [
            { value: 'pocket', label: 'Pocket', description: 'Compact · quick marks' },
            { value: 'standard', label: 'Standard', description: 'Versatile · everyday business' },
            { value: 'large', label: 'Large', description: 'Roomy · detailed impressions' },
          ],
        },
        {
          key: 'ink', label: 'Ink colour', type: 'select', defaultValue: 'black',
          options: [
            { value: 'black', label: 'Black', description: 'Crisp · classic' },
            { value: 'blue', label: 'Blue', description: 'Clear · conventional' },
            { value: 'red', label: 'Red', description: 'Bold · high visibility' },
          ],
        },
        { key: 'quantity', label: 'Quantity', type: 'number', defaultValue: 1, min: 1, max: 1000, step: 1, unit: 'stamps', presets: [1, 2, 5, 10, 25] },
      ],
    },
    pricingRules: {
      type: 'unit', setupFee: 0, baseUnitPrice: 450,
      optionMultipliers: {
        stampSize: { pocket: 0.75, standard: 1, large: 1.5 },
        ink: { black: 1, blue: 1, red: 1 },
      },
      volumeDiscounts: [
        { minQuantity: 5, rate: 0.05 },
        { minQuantity: 10, rate: 0.1 },
        { minQuantity: 25, rate: 0.15 },
      ],
    },
  },
  {
    slug: 'custom-trophies',
    divisionSlug: 'trophies',
    name: 'Custom Trophies',
    description: 'Awards made for the moment. Choose a size, material and engraving option, then build the right quantity for your event.',
    basePrice: 650,
    configSchema: {
      fields: [
        {
          key: 'trophySize', label: 'Award size', type: 'select', defaultValue: 'medium',
          options: [
            { value: 'small', label: 'Small', description: 'Desktop · compact recognition' },
            { value: 'medium', label: 'Medium', description: 'Classic · presentation ready' },
            { value: 'large', label: 'Large', description: 'Statement · headline award' },
          ],
        },
        {
          key: 'material', label: 'Material', type: 'select', defaultValue: 'acrylic',
          options: [
            { value: 'acrylic', label: 'Acrylic', description: 'Clean · contemporary' },
            { value: 'wood', label: 'Wood', description: 'Warm · natural character' },
            { value: 'metal', label: 'Metal', description: 'Premium · substantial' },
          ],
        },
        {
          key: 'engraving', label: 'Engraving', type: 'select', defaultValue: 'standard',
          options: [
            { value: 'none', label: 'No engraving', description: 'Artwork only' },
            { value: 'standard', label: 'Standard engraving', description: 'Name and award detail' },
          ],
        },
        { key: 'quantity', label: 'Quantity', type: 'number', defaultValue: 1, min: 1, max: 1000, step: 1, unit: 'awards', presets: [1, 5, 10, 25, 50] },
      ],
    },
    pricingRules: {
      type: 'unit', setupFee: 250, baseUnitPrice: 650,
      optionMultipliers: {
        trophySize: { small: 0.75, medium: 1, large: 1.6 },
        material: { acrylic: 1, wood: 1.15, metal: 1.5 },
      },
      optionFees: { engraving: { none: 0, standard: 85 } },
      volumeDiscounts: [
        { minQuantity: 5, rate: 0.05 },
        { minQuantity: 10, rate: 0.1 },
        { minQuantity: 25, rate: 0.15 },
      ],
    },
  },
  {
    slug: 'laser-cut-work',
    divisionSlug: 'laser-cut-work',
    name: 'Custom Laser-cut Work',
    description: 'Precision-cut custom pieces in MDF, plywood or acrylic. Set the dimensions and quantity for an instant production estimate.',
    basePrice: 0,
    configSchema: {
      fields: [
        { key: 'widthCm', label: 'Width', type: 'number', defaultValue: 20, min: 2, max: 200, step: 0.5, unit: 'cm' },
        { key: 'heightCm', label: 'Height', type: 'number', defaultValue: 20, min: 2, max: 200, step: 0.5, unit: 'cm' },
        {
          key: 'material', label: 'Material', type: 'select', defaultValue: 'mdf',
          options: [
            { value: 'mdf', label: 'MDF', description: 'Smooth · versatile' },
            { value: 'plywood', label: 'Plywood', description: 'Natural · visible grain' },
            { value: 'acrylic', label: 'Acrylic', description: 'Polished · contemporary' },
          ],
        },
        { key: 'quantity', label: 'Quantity', type: 'number', defaultValue: 10, min: 1, max: 5000, step: 1, unit: 'pieces', presets: [1, 5, 10, 25, 50] },
      ],
    },
    pricingRules: {
      type: 'sticker_area', setupFee: 400,
      materials: { mdf: 0.22, plywood: 0.18, acrylic: 0.45 },
      volumeDiscounts: [
        { minQuantity: 5, rate: 0.05 },
        { minQuantity: 10, rate: 0.1 },
        { minQuantity: 25, rate: 0.18 },
      ],
    },
  },
];

export function getCatalogDivision(slug: string) {
  return catalogDivisions.find((division) => division.slug === slug);
}

export function getCatalogProductDefinition(slug: string) {
  return catalogProducts.find((product) => product.slug === slug);
}

export function getDivisionProduct(slug: CatalogDivisionSlug) {
  return catalogProducts.find((product) => product.divisionSlug === slug)!;
}
