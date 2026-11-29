CREATE UNIQUE INDEX "workspace_invitations_pending_unique" ON "workspace_invitations" USING btree ("workspace_id","email")
WHERE accepted_at IS NULL AND revoked_at IS NULL;
