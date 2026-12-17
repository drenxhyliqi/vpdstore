-- Runs only when the Postgres volume is created for the first time.
-- Dedicated pytest database; extensions are created by the Alembic migrations.
CREATE DATABASE vpd_test OWNER vpd;
