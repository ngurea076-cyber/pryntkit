-- Price integrity: never negative; free templates are always zero; premium templates must have a price.
ALTER TABLE "templates"
  ADD CONSTRAINT "templates_price_non_negative" CHECK ("priceCents" >= 0),
  ADD CONSTRAINT "templates_price_matches_access" CHECK (
    ("access" = 'FREE' AND "priceCents" = 0) OR ("access" = 'PREMIUM' AND "priceCents" > 0)
  ),
  ADD CONSTRAINT "templates_dimensions_positive" CHECK ("width" > 0 AND "height" > 0 AND "pageCount" >= 1),
  ADD CONSTRAINT "templates_published_has_date" CHECK ("status" <> 'PUBLISHED' OR "publishedAt" IS NOT NULL);
