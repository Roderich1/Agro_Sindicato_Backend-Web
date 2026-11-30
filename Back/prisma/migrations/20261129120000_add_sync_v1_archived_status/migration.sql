-- Add ARCHIVED value to SyncV1ContributionStatus in its own migration so it is committed before constraints reference it.
ALTER TYPE "SyncV1ContributionStatus" ADD VALUE IF NOT EXISTS 'ARCHIVED';
