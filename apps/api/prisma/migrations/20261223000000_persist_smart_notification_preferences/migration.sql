ALTER TABLE "UserPreference"
    ADD COLUMN "unusualSpendingAlerts" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "billReminders" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "weeklyDigest" BOOLEAN NOT NULL DEFAULT true,
    ADD COLUMN "monthlyDigest" BOOLEAN NOT NULL DEFAULT true;
