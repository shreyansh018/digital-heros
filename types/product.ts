export type ProductDivision =
  | 'labels-stickers'
  | 'race-event-numbers'
  | 'mtb-boards'
  | 'stamps'
  | 'trophies'
  | 'laser-cut-work';

export type ProductOption = {
  id: string;
  label: string;
  type: 'select' | 'number' | 'text';
  required?: boolean;
  values?: string[];
  min?: number;
  max?: number;
  unit?: string;
};

export type Product = {
  id: string;
  slug: string;
  name: string;
  division: ProductDivision;
  description: string;
  startingPricePaise: number;
  options: ProductOption[];
  active: boolean;
};
