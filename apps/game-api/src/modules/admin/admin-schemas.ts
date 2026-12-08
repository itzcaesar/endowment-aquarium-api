import { accessoryCodeSchema, colorCodeSchema, nikSchema, tierCodeSchema } from '@telu/contracts';
import { z } from 'zod';

const reason = z.string().trim().max(500).optional();
const pageQuery = {
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(25),
};

export const accessoryCodeAdminSchema = accessoryCodeSchema;
const ownedAccessoryAdminSchema = accessoryCodeSchema.refine(
  (value) => value !== 'NONE',
  'NONE bukan aksesoris yang dapat diberikan',
);

export const fishListQuerySchema = z.object({
  ...pageQuery,
  search: z.string().trim().max(100).optional(),
  tier: tierCodeSchema.optional(),
  species: z.string().trim().max(50).optional(),
  status: z.enum(['active', 'inactive', 'all']).default('active'),
  source: z.enum(['all', 'endowment_sync', 'donation', 'admin']).default('all'),
  mood: z.enum(['all', 'hungry', 'neutral', 'happy']).default('all'),
  donorId: z.uuid().optional(),
});

export const fishCreateSchema = z
  .object({
    donorId: z.uuid(),
    speciesCode: z.string().trim().min(1).max(50),
    tierCode: tierCodeSchema.optional(),
    displayName: z.string().trim().min(1).max(100).nullable().optional(),
    colorCode: colorCodeSchema.default('DEFAULT'),
    accessoryCode: accessoryCodeAdminSchema.default('NONE'),
    reason,
  })
  .strict();

export const fishUpdateSchema = z
  .object({
    /** Blank clears the name (null), so Unity falls back to the species name. */
    displayName: z
      .string()
      .trim()
      .max(100)
      .nullable()
      .optional()
      .transform((value) => (value === '' ? null : value)),
    tierCode: tierCodeSchema.optional(),
    speciesCode: z.string().trim().min(1).max(50).optional(),
    colorCode: colorCodeSchema.optional(),
    accessoryCode: accessoryCodeAdminSchema.optional(),
    /** Sets hunger now; decay (and the donor's 4-hour feed cooldown) restarts from this moment. */
    hunger: z.number().int().min(0).max(100).optional(),
    isActive: z.boolean().optional(),
    reason,
  })
  .strict()
  .refine(
    (value) => Object.keys(value).some((key) => key !== 'reason'),
    'Minimal satu field harus diubah',
  );

export const fishBatchSchema = z
  .object({
    action: z.enum(['feed', 'activate', 'deactivate']),
    fishIds: z.array(z.uuid()).min(1).max(100),
    reason,
  })
  .strict();

export const donorListQuerySchema = z.object({
  ...pageQuery,
  search: z.string().trim().max(100).optional(),
  tier: tierCodeSchema.optional(),
  source: z.enum(['all', 'nik', 'webhook']).default('all'),
  sort: z.enum(['newest', 'donation_desc', 'points_desc', 'synced_desc']).default('newest'),
});

export const donorUpdateSchema = z
  .object({
    displayName: z.string().trim().min(1).max(150).optional(),
    showNamePublicly: z.boolean().optional(),
    reason,
  })
  .strict()
  .refine(
    (value) => value.displayName !== undefined || value.showNamePublicly !== undefined,
    'Minimal satu field harus diubah',
  );

export const inventoryUpdateSchema = z
  .object({
    pointsDelta: z.number().int().min(-1_000_000).max(1_000_000).optional(),
    grantAccessories: z.array(ownedAccessoryAdminSchema).max(20).optional(),
    revokeAccessories: z.array(ownedAccessoryAdminSchema).max(20).optional(),
    reason,
  })
  .strict()
  .refine(
    (value) =>
      (value.pointsDelta ?? 0) !== 0 ||
      (value.grantAccessories?.length ?? 0) > 0 ||
      (value.revokeAccessories?.length ?? 0) > 0,
    'Tidak ada perubahan inventory',
  );

export const donationListQuerySchema = z.object({
  ...pageQuery,
  status: z.enum(['all', 'confirmed', 'refunded']).default('all'),
  source: z.enum(['all', 'nik', 'webhook']).default('all'),
  search: z.string().trim().max(100).optional(),
});

export const auditQuerySchema = z.object({
  ...pageQuery,
  targetType: z.enum(['fish', 'donor', 'inventory', 'webhook', 'export']).optional(),
  targetId: z.string().max(64).optional(),
  search: z.string().trim().max(100).optional(),
});

export const webhookReplaySchema = z.object({ reason }).strict();

export const mockSimulateSchema = z
  .object({
    scenario: z.enum([
      'donation_confirmed',
      'tier_upgrade',
      'donation_refunded',
      'invalid_signature',
      'below_min_tier',
    ]),
    donorName: z.string().trim().min(1).max(150).optional(),
    donorExternalId: z.string().trim().min(1).max(120).optional(),
    donationId: z.string().trim().min(1).max(120).optional(),
    amount: z.number().int().min(1_000).max(1_000_000_000).optional(),
    email: z.email().optional(),
    showName: z.boolean().optional(),
  })
  .strict();

export const resyncSchema = z.object({ reason }).strict();

export const syncNikSchema = z.object({ nik: nikSchema, reason }).strict();

export const webhookListQuerySchema = z.object({
  ...pageQuery,
  status: z.enum(['all', 'processed', 'duplicate', 'failed', 'received']).default('all'),
  search: z.string().trim().max(100).optional(),
});

export { nikSchema };

export type FishListQuery = z.infer<typeof fishListQuerySchema>;
export type FishCreateInput = z.infer<typeof fishCreateSchema>;
export type FishUpdateInput = z.infer<typeof fishUpdateSchema>;
export type FishBatchInput = z.infer<typeof fishBatchSchema>;
export type DonorListQuery = z.infer<typeof donorListQuerySchema>;
export type DonorUpdateInput = z.infer<typeof donorUpdateSchema>;
export type InventoryUpdateInput = z.infer<typeof inventoryUpdateSchema>;
export type DonationListQuery = z.infer<typeof donationListQuerySchema>;
export type AuditQuery = z.infer<typeof auditQuerySchema>;
export type WebhookListQuery = z.infer<typeof webhookListQuerySchema>;
export type WebhookReplayInput = z.infer<typeof webhookReplaySchema>;
export type MockSimulateInput = z.infer<typeof mockSimulateSchema>;
