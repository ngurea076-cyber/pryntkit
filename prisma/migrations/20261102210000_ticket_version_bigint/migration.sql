-- Ticket versions may be Unix-millisecond timestamps, which exceed a 32-bit integer.
ALTER TABLE "external_tickets" ALTER COLUMN "sourceVersion" SET DATA TYPE BIGINT;
