CREATE INDEX IF NOT EXISTS "donors_last_synced_at_idx" ON "donors" USING btree ("last_synced_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "fish_aquarium_id_is_active_idx" ON "fish" USING btree ("aquarium_id","is_active");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "access_tokens_donor_id_idx" ON "access_tokens" USING btree ("donor_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "access_tokens_expires_at_idx" ON "access_tokens" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "access_tokens_revoked_at_idx" ON "access_tokens" USING btree ("revoked_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "game_events_created_at_idx" ON "game_events" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "game_events_fish_id_id_idx" ON "game_events" USING btree ("fish_id","id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "webhook_events_received_at_idx" ON "webhook_events" USING btree ("received_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "endowment_lookups_outcome_id_idx" ON "endowment_lookups" USING btree ("outcome","id");
