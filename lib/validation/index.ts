import { z } from 'zod';

export const roleSchema = z.enum(['customer', 'admin', 'designer', 'production']);
export const orderStatusSchema = z.enum(['quote','order_created','artwork_submitted','proof_generated','proof_approval','payment','production','completed','shipped','cancelled']);

export const registerSchema = z.object({ name: z.string().min(1).max(120), email: z.string().email(), password: z.string().min(8).max(128) });
export const sessionSchema = z.object({ idToken: z.string().min(10) });

export const orderCreateSchema = z.object({
  productSlug: z.string().min(1).default('custom-stickers'),
  configuration: z.record(z.any()).default({}),
  customerName: z.string().min(1).max(200).optional(),
  email: z.string().email().optional(),
});

export const orderStatusPatchSchema = z.object({
  status: orderStatusSchema.optional(),
  assignedDesignerId: z.string().uuid().nullable().optional(),
  cancellationReason: z.string().max(1000).optional(),
});

export const proofActionSchema = z.object({
  action: z.enum(['approve', 'request_changes', 'generate']),
  note: z.string().max(2000).optional(),
  proofVersion: z.number().int().positive().optional(),
  designVersionId: z.string().uuid().optional(),
});

export const paymentCreateSchema = z.object({ orderId: z.string().uuid() });
export const paymentVerifySchema = z.object({
  orderId: z.string().uuid(),
  razorpay_order_id: z.string().min(1),
  razorpay_payment_id: z.string().min(1),
  razorpay_signature: z.string().min(1),
});
