import { z } from "zod";

export const createIdentitySchema = z.object({
  name: z.string().min(1).max(120),
});

export const updateIdentitySchema = createIdentitySchema.partial();

export type CreateIdentityInput = z.infer<typeof createIdentitySchema>;
export type UpdateIdentityInput = z.infer<typeof updateIdentitySchema>;
