-- Drop IntegrationConfig — Dikidi booking was REMOVED from the public
-- site in the cleanup phase earlier. The /api/integrations endpoint
-- returns {dikidi:{enabled:false}} and no surface (admin form, public
-- page, web component) actually reads it. The booking button is now
-- driven entirely by SiteSettings.cta.

DROP TABLE IF EXISTS "IntegrationConfig" CASCADE;