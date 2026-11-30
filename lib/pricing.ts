import type {
  ProductConfigField,
  ProductConfigSchema,
  ProductPricingRules,
  VolumeDiscountRule,
} from '@/lib/catalog/types';

export type StickerConfiguration = {
  widthCm: number;
  heightCm: number;
  material: 'paper' | 'vinyl';
  quantity: number;
};

export type ProductConfiguration = Record<string, string | number>;

const LEGACY_STICKER_RULES: ProductPricingRules = {
  type: 'sticker_area',
  setupFee: 100,
  materials: { paper: 0.08, vinyl: 0.12 },
  volumeDiscounts: [
    { minQuantity: 100, rate: 0.05 },
    { minQuantity: 500, rate: 0.1 },
    { minQuantity: 1000, rate: 0.2 },
  ],
};

function configurationError(message: string) {
  return Object.assign(new Error(message), { status: 400 });
}

function titleFromKey(key: string) {
  return key
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^./, (letter) => letter.toUpperCase());
}

/** Supports the original custom-stickers schema as well as the field-list schema. */
export function getProductConfigFields(schema: unknown): ProductConfigField[] {
  if (schema && typeof schema === 'object' && Array.isArray((schema as ProductConfigSchema).fields)) {
    return (schema as ProductConfigSchema).fields;
  }

  if (!schema || typeof schema !== 'object') return [];
  const legacy = schema as Record<string, any>;
  const fields: ProductConfigField[] = [];

  for (const key of ['widthCm', 'heightCm', 'quantity']) {
    const value = legacy[key];
    if (!value || typeof value !== 'object') continue;
    fields.push({
      key,
      label: titleFromKey(key).replace(' Cm', ' (cm)'),
      type: 'number',
      defaultValue: key === 'quantity' ? 100 : 5,
      min: Number(value.min ?? 1),
      max: Number(value.max ?? 100000),
      step: key === 'quantity' ? 1 : 0.1,
      unit: key === 'quantity' ? 'units' : value.unit,
      presets: key === 'quantity' ? [50, 100, 250, 500, 1000] : undefined,
    });
  }

  if (Array.isArray(legacy.materials)) {
    fields.splice(Math.min(2, fields.length), 0, {
      key: 'material',
      label: 'Material',
      type: 'select',
      defaultValue: legacy.materials.includes('vinyl') ? 'vinyl' : legacy.materials[0],
      options: legacy.materials.map((value: string) => ({ value, label: titleFromKey(value) })),
    });
  }

  return fields;
}

export function getDefaultConfiguration(schema: unknown): ProductConfiguration {
  return Object.fromEntries(getProductConfigFields(schema).map((field) => [field.key, field.defaultValue]));
}

/** Canonicalises and validates user input before it is priced or persisted. */
export function normalizeProductConfiguration(
  schema: unknown,
  input: Record<string, unknown> | null | undefined,
): ProductConfiguration {
  const fields = getProductConfigFields(schema);
  if (!fields.length) throw configurationError('Product configuration is not available.');
  const source = input && typeof input === 'object' ? input : {};
  const normalized: ProductConfiguration = {};

  for (const field of fields) {
    const raw = source[field.key] ?? field.defaultValue;
    if (field.type === 'number') {
      if ((typeof raw !== 'number' && typeof raw !== 'string') || raw === '') {
        throw configurationError(`${field.label} must be a number.`);
      }
      const value = Number(raw);
      if (!Number.isFinite(value)) throw configurationError(`${field.label} must be a valid number.`);
      if (field.key === 'quantity' && !Number.isInteger(value)) {
        throw configurationError(`${field.label} must be a whole number.`);
      }
      if (field.min !== undefined && value < field.min) {
        throw configurationError(`${field.label} must be at least ${field.min}.`);
      }
      if (field.max !== undefined && value > field.max) {
        throw configurationError(`${field.label} must be no more than ${field.max}.`);
      }
      normalized[field.key] = value;
    } else {
      if (typeof raw !== 'string') throw configurationError(`${field.label} is required.`);
      const allowed = field.options?.some((option) => option.value === raw);
      if (!allowed) throw configurationError(`Choose a valid ${field.label.toLowerCase()}.`);
      normalized[field.key] = raw;
    }
  }

  return normalized;
}

function getDiscount(quantity: number, discounts: VolumeDiscountRule[] = []) {
  return discounts.reduce(
    (selected, rule) => quantity >= rule.minQuantity && rule.minQuantity >= selected.minQuantity ? rule : selected,
    { minQuantity: -1, rate: 0 },
  ).rate;
}

function finishPrice(rawUnitPrice: number, quantity: number, setupFee: number, discountRate: number) {
  const configuredDpi = Number(process.env.PRINT_DEFAULT_DPI ?? 300);
  const unitPrice = rawUnitPrice * (1 - discountRate);
  const subtotal = unitPrice * quantity + (quantity > 0 ? setupFee : 0);
  const configuredGstRate = Number(process.env.GST_RATE ?? 0.18);
  const gstRate = Number.isFinite(configuredGstRate) ? configuredGstRate : 0.18;
  const gstIncluded = (process.env.GST_INCLUDED ?? 'true') === 'true';
  const tax = gstIncluded ? subtotal * gstRate / (1 + gstRate) : subtotal * gstRate;
  const total = gstIncluded ? subtotal : subtotal + tax;

  return {
    quantity,
    baseUnitPrice: rawUnitPrice,
    discountRate,
    discountAmount: (rawUnitPrice - unitPrice) * quantity,
    unitPrice,
    setupFee: quantity > 0 ? setupFee : 0,
    subtotal,
    tax,
    total,
    currency: 'INR' as const,
    print: {
      dpi: Number.isFinite(configuredDpi) && configuredDpi > 0 ? configuredDpi : 300,
      bleedMm: 3,
      colorMode: 'RGB' as const,
    },
  };
}

/** Kept for the original sticker API and consumers. */
export function calculateStickerPrice(config: StickerConfiguration) {
  const area = Math.max(0, config.widthCm) * Math.max(0, config.heightCm);
  const quantity = Math.max(0, Math.floor(config.quantity));
  const rawUnitPrice = area * LEGACY_STICKER_RULES.materials![config.material];
  const discountRate = getDiscount(quantity, LEGACY_STICKER_RULES.volumeDiscounts);
  return {
    areaCm2: area,
    ...finishPrice(rawUnitPrice, quantity, LEGACY_STICKER_RULES.setupFee, discountRate),
  };
}

/** Pure rule evaluation shared by the live estimate and authoritative server total. */
export function calculateConfiguredPrice(
  configuration: Record<string, unknown>,
  rules: ProductPricingRules,
) {
  const quantity = Number(configuration.quantity);
  if (!Number.isFinite(quantity) || !Number.isInteger(quantity) || quantity < 1) {
    throw configurationError('Quantity must be a positive whole number.');
  }

  let areaCm2 = 0;
  let rawUnitPrice: number;
  if (rules.type === 'sticker_area') {
    const width = Number(configuration.widthCm);
    const height = Number(configuration.heightCm);
    const material = String(configuration.material ?? '');
    const materialRate = rules.materials?.[material];
    if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
      throw configurationError('Width and height must be positive numbers.');
    }
    if (materialRate === undefined || !Number.isFinite(materialRate)) {
      throw configurationError('The selected material is not available.');
    }
    areaCm2 = width * height;
    rawUnitPrice = areaCm2 * materialRate;
  } else if (rules.type === 'unit') {
    rawUnitPrice = Number(rules.baseUnitPrice ?? 0);
    if (!Number.isFinite(rawUnitPrice) || rawUnitPrice < 0) {
      throw configurationError('Product pricing is not configured correctly.');
    }

    for (const [field, values] of Object.entries(rules.optionMultipliers ?? {})) {
      const selected = String(configuration[field] ?? '');
      const multiplier = values[selected];
      if (multiplier === undefined || !Number.isFinite(multiplier)) {
        throw configurationError(`The selected ${titleFromKey(field).toLowerCase()} is not available.`);
      }
      rawUnitPrice *= multiplier;
    }

    for (const [field, values] of Object.entries(rules.optionFees ?? {})) {
      const selected = String(configuration[field] ?? '');
      const fee = values[selected];
      if (fee === undefined || !Number.isFinite(fee)) {
        throw configurationError(`The selected ${titleFromKey(field).toLowerCase()} is not available.`);
      }
      rawUnitPrice += fee;
    }
  } else {
    throw configurationError('Product pricing is not configured correctly.');
  }

  const discountRate = getDiscount(quantity, rules.volumeDiscounts);
  return {
    areaCm2,
    ...finishPrice(rawUnitPrice, quantity, Math.max(0, Number(rules.setupFee) || 0), discountRate),
  };
}
