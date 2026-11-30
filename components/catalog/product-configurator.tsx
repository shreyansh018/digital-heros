'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import type { CatalogProduct, ProductConfigField } from '@/lib/catalog/types';
import {
  calculateConfiguredPrice,
  getDefaultConfiguration,
  getProductConfigFields,
  normalizeProductConfiguration,
} from '@/lib/pricing';
import styles from './catalog.module.css';

const money = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
const unitMoney = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

export default function ProductConfigurator({ product }: { product: CatalogProduct }) {
  const fields = useMemo(() => getProductConfigFields(product.configSchema), [product.configSchema]);
  const [values, setValues] = useState<Record<string, string | number>>(
    () => getDefaultConfiguration(product.configSchema),
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const estimate = useMemo(() => {
    try {
      const configuration = normalizeProductConfiguration(product.configSchema, values);
      return {
        configuration,
        price: calculateConfiguredPrice(configuration, product.pricingRules),
        validationError: '',
      };
    } catch (cause) {
      return {
        configuration: null,
        price: null,
        validationError: cause instanceof Error ? cause.message : 'Check your product options.',
      };
    }
  }, [product.configSchema, product.pricingRules, values]);

  const dimensionFields = fields.filter((field) => field.type === 'number' && field.key !== 'quantity');
  const selectFields = fields.filter((field) => field.type === 'select');
  const quantityField = fields.find((field) => field.key === 'quantity' && field.type === 'number');
  const quantity = Number(values.quantity);
  const activeDiscount = estimate.price?.discountRate ?? 0;

  function updateValue(key: string, value: string | number) {
    setValues((current) => ({ ...current, [key]: value }));
    setError('');
  }

  async function saveOrder() {
    if (!estimate.configuration) return;
    setLoading(true);
    setError('');
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          productSlug: product.slug,
          configuration: estimate.configuration,
        }),
      });
      const data = await response.json() as { error?: string; order?: { id: string } };
      if (response.status === 401) {
        window.location.href = `/login?next=${encodeURIComponent(`/products/${product.slug}`)}`;
        return;
      }
      if (!response.ok || !data.order) throw new Error(data.error || 'Could not create order');
      window.location.href = `/account?created=${encodeURIComponent(data.order.id)}`;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Unable to create order.');
    } finally {
      setLoading(false);
    }
  }

  function designerHref() {
    const configuration = estimate.configuration ?? getDefaultConfiguration(product.configSchema);
    return `/designer?${new URLSearchParams({
      widthCm: String(configuration.widthCm ?? 5),
      heightCm: String(configuration.heightCm ?? 5),
      qty: String(configuration.quantity ?? 100),
      material: String(configuration.material ?? 'vinyl'),
    }).toString()}`;
  }

  return (
    <div className={styles.configPanel}>
      <span className={styles.liveBadge}><i /> Instant rule-based pricing</span>
      <h1 className={styles.productTitle}>{product.name}</h1>
      <p className={styles.productDescription}>{product.description}</p>

      {dimensionFields.length > 0 && (
        <section className={styles.control}>
          <div className={styles.controlLabel}>
            {dimensionFields.length > 1 ? 'Dimensions' : dimensionFields[0].label}
            <span>{dimensionFields.every((field) => field.unit === 'cm') ? 'centimetres' : 'your specification'}</span>
          </div>
          <div className={styles.numberGrid}>
            {dimensionFields.map((field) => <NumberField key={field.key} field={field} values={values} onChange={updateValue} />)}
          </div>
        </section>
      )}

      {selectFields.map((field) => (
        <section className={styles.control} key={field.key}>
          <div className={styles.controlLabel}>{field.label}<span>choose one</span></div>
          <div className={styles.choiceGrid}>
            {field.options?.map((option) => (
              <button
                type="button"
                key={option.value}
                className={values[field.key] === option.value ? `${styles.choice} ${styles.active}` : styles.choice}
                aria-pressed={values[field.key] === option.value}
                onClick={() => updateValue(field.key, option.value)}
              >
                <b>{option.label}</b>
                {option.description && <small>{option.description}</small>}
              </button>
            ))}
          </div>
        </section>
      ))}

      {quantityField && (
        <section className={styles.control}>
          <div className={styles.controlLabel}>Quantity <span>{quantityField.unit ?? 'units'}</span></div>
          <div className={`${styles.numberField} ${styles.quantityField}`}>
            <NumberField field={quantityField} values={values} onChange={updateValue} hideLabel />
          </div>
          {quantityField.presets && (
            <div className={styles.presets}>
              {quantityField.presets.map((preset) => (
                <button
                  type="button"
                  className={quantity === preset ? `${styles.preset} ${styles.active}` : styles.preset}
                  key={preset}
                  onClick={() => updateValue('quantity', preset)}
                >
                  {preset.toLocaleString('en-IN')}
                </button>
              ))}
            </div>
          )}
          <input
            className={styles.range}
            aria-label="Quantity slider"
            type="range"
            min={quantityField.min}
            max={Math.min(quantityField.max ?? 2000, 2000)}
            step={(quantityField.max ?? 0) >= 10000 ? 50 : 1}
            value={Number.isFinite(quantity) ? Math.min(Math.max(quantity, quantityField.min ?? 1), Math.min(quantityField.max ?? 2000, 2000)) : quantityField.min}
            onChange={(event) => updateValue('quantity', Number(event.target.value))}
          />
          {product.pricingRules.volumeDiscounts && product.pricingRules.volumeDiscounts.length > 0 && (
            <div className={styles.discountTiers} aria-label="Volume discounts">
              {product.pricingRules.volumeDiscounts.map((discount) => (
                <span
                  className={Number.isFinite(quantity) && quantity >= discount.minQuantity ? `${styles.tier} ${styles.active}` : styles.tier}
                  key={discount.minQuantity}
                >
                  {Math.round(discount.rate * 100)}% at {discount.minQuantity.toLocaleString('en-IN')}+
                </span>
              ))}
            </div>
          )}
        </section>
      )}

      <div className={styles.priceBox} aria-live="polite">
        <div>
          <span className={styles.priceLabel}>Estimated total</span>
          <small>
            {activeDiscount > 0
              ? `${Math.round(activeDiscount * 100)}% volume discount applied`
              : 'Live estimate · volume savings apply automatically'}
          </small>
        </div>
        <strong className={styles.priceTotal}>{estimate.price ? money.format(estimate.price.total) : '—'}</strong>
        {estimate.price && (
          <div className={styles.priceDetails}>
            {estimate.price.quantity.toLocaleString('en-IN')} {quantityField?.unit ?? 'units'} · {unitMoney.format(estimate.price.unitPrice)} effective unit price · {money.format(estimate.price.setupFee)} setup · GST calculated automatically
          </div>
        )}
        {estimate.validationError && <p className={styles.priceError}>{estimate.validationError}</p>}
      </div>

      {error && <p className={styles.orderError} role="alert">{error}</p>}
      <button
        className="button primary full"
        type="button"
        disabled={loading || !estimate.configuration}
        onClick={saveOrder}
      >
        {loading ? 'Creating order…' : 'Create order →'}
      </button>
      {product.slug === 'custom-stickers' && (
        <Link className="button ghost full" href={designerHref()}>Open artwork designer ↗</Link>
      )}
      <p className={styles.micro}>
        This instant estimate is indicative. On order creation, the server revalidates your options and calculates the authoritative total from the product rules. Client totals are never submitted or trusted.
      </p>
      <p className={styles.familyNote}>Part of <Link href="/products">{product.divisionName}</Link> and the six-division Digital Heroes catalogue.</p>
    </div>
  );
}

function NumberField({
  field,
  values,
  onChange,
  hideLabel = false,
}: {
  field: ProductConfigField;
  values: Record<string, string | number>;
  onChange: (key: string, value: string | number) => void;
  hideLabel?: boolean;
}) {
  const input = (
    <div className={styles.numberInput}>
      <input
        aria-label={field.label}
        type="number"
        min={field.min}
        max={field.max}
        step={field.step}
        value={values[field.key]}
        onChange={(event) => onChange(field.key, event.target.value === '' ? '' : Number(event.target.value))}
      />
      {field.unit && <span>{field.unit}</span>}
    </div>
  );

  if (hideLabel) return input;
  return <div className={styles.numberField}><small>{field.label}</small>{input}</div>;
}
