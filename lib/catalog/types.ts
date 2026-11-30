export type CatalogDivisionSlug =
  | 'labels-stickers'
  | 'race-event-numbers'
  | 'mtb-boards'
  | 'stamps'
  | 'trophies'
  | 'laser-cut-work';

export type SelectConfigOption = {
  value: string;
  label: string;
  description?: string;
};

export type ProductConfigField = {
  key: string;
  label: string;
  type: 'number' | 'select';
  defaultValue: number | string;
  description?: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  presets?: number[];
  options?: SelectConfigOption[];
};

export type ProductConfigSchema = {
  fields: ProductConfigField[];
};

export type VolumeDiscountRule = {
  minQuantity: number;
  rate: number;
};

export type ProductPricingRules = {
  type: 'sticker_area' | 'unit';
  setupFee: number;
  materials?: Record<string, number>;
  baseUnitPrice?: number;
  optionMultipliers?: Record<string, Record<string, number>>;
  optionFees?: Record<string, Record<string, number>>;
  volumeDiscounts?: VolumeDiscountRule[];
};

export type ConceptWork = {
  title: string;
  description: string;
  variant: 'a' | 'b';
};

export type CatalogDivision = {
  slug: CatalogDivisionSlug;
  name: string;
  shortName: string;
  description: string;
  detail: string;
  sortOrder: number;
  gallery: ConceptWork[];
};

export type CatalogProductDefinition = {
  slug: string;
  divisionSlug: CatalogDivisionSlug;
  name: string;
  description: string;
  basePrice: number;
  configSchema: ProductConfigSchema;
  pricingRules: ProductPricingRules;
};

export type CatalogProduct = CatalogProductDefinition & {
  id?: string;
  divisionName: string;
};
