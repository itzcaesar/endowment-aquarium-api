import { z } from 'zod';

import { tierCodeSchema } from './fish.js';

/** NIK is the 16-digit national identity number used as the Endowment donor key. */
export const nikSchema = z
  .string()
  .regex(/^\d{16}$/, 'NIK harus terdiri dari tepat 16 digit angka');

export const authNikInputSchema = z.object({ nik: nikSchema }).strict();

export const donorProfileSchema = z.object({
  nik: nikSchema,
  name: z.string().min(1).max(150),
  tierCode: tierCodeSchema.nullable(),
  totalDonation: z.number().int().nonnegative(),
});

export const authNikDataSchema = z.object({
  accessToken: z.string(),
  tokenType: z.literal('Bearer'),
  expiresAt: z.iso.datetime().nullable(),
  donor: donorProfileSchema,
});

export const inventorySchema = z.object({
  points: z.number().int().min(0),
  ownedAccessories: z.array(z.string().min(1).max(50)),
});

const ownedAccessoryCodeSchema = z
  .string()
  .trim()
  .min(1)
  .max(50)
  .regex(/^[\x20-\x7E]+$/, 'Kode aksesoris hanya boleh berisi karakter ASCII standar')
  .refine((value) => value !== 'NONE', 'NONE tidak bisa disimpan sebagai aksesoris yang dimiliki');

export const inventoryUpdateInputSchema = z
  .object({
    points: z.number().int().min(0).max(1_000_000_000).optional(),
    pointsDelta: z.number().int().min(-1_000_000).max(1_000_000).optional(),
    ownedAccessories: z.array(ownedAccessoryCodeSchema).max(100).optional(),
    addAccessories: z.array(ownedAccessoryCodeSchema).max(50).optional(),
  })
  .strict()
  .refine(
    (value) => !(value.points !== undefined && value.pointsDelta !== undefined),
    'Gunakan points atau pointsDelta, bukan keduanya sekaligus',
  )
  .refine(
    (value) => !(value.ownedAccessories !== undefined && value.addAccessories !== undefined),
    'Gunakan ownedAccessories atau addAccessories, bukan keduanya sekaligus',
  )
  .refine(
    (value) =>
      value.points !== undefined ||
      value.pointsDelta !== undefined ||
      value.ownedAccessories !== undefined ||
      value.addAccessories !== undefined,
    'Minimal satu field inventory harus dikirim',
  );

export const inventoryPurchaseInputSchema = z
  .object({
    accessoryCode: ownedAccessoryCodeSchema,
    cost: z.number().int().min(0).max(1_000_000_000),
  })
  .strict();

export type Nik = z.infer<typeof nikSchema>;
export type AuthNikInput = z.infer<typeof authNikInputSchema>;
export type DonorProfile = z.infer<typeof donorProfileSchema>;
export type AuthNikData = z.infer<typeof authNikDataSchema>;
export type Inventory = z.infer<typeof inventorySchema>;
export type InventoryUpdateInput = z.infer<typeof inventoryUpdateInputSchema>;
export type InventoryPurchaseInput = z.infer<typeof inventoryPurchaseInputSchema>;
