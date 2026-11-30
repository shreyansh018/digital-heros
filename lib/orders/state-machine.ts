export const ORDER_STATUSES = ['quote','order_created','artwork_submitted','proof_generated','proof_approval','payment','production','completed','shipped','cancelled'] as const;
export type OrderStatus = typeof ORDER_STATUSES[number];

const transitions: Record<OrderStatus, OrderStatus[]> = {
  quote: ['order_created', 'cancelled'],
  order_created: ['artwork_submitted', 'cancelled'],
  artwork_submitted: ['proof_generated', 'cancelled'],
  proof_generated: ['proof_approval', 'artwork_submitted', 'cancelled'],
  proof_approval: ['payment', 'artwork_submitted', 'cancelled'], // rework invalidates approval
  payment: ['production', 'cancelled'],
  production: ['completed', 'cancelled'],
  completed: ['shipped'],
  shipped: [],
  cancelled: [],
};

export function canTransition(from: OrderStatus, to: OrderStatus) {
  return transitions[from]?.includes(to) ?? false;
}

export function assertTransition(from: OrderStatus, to: OrderStatus) {
  if (!canTransition(from, to)) {
    const err = new Error(`Invalid order transition: ${from} -> ${to}`);
    (err as any).status = 409;
    throw err;
  }
}

export function statusLabel(s: string) {
  return s.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
}
