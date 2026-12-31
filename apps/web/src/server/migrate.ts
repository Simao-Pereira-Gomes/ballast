import * as Migrator from "effect/sql/Migrator"
import ownersAndAccounts from "./migrations/0001_owners_and_accounts.ts"
import transactions from "./migrations/0002_transactions.ts"
import accountLifecycle from "./migrations/0003_account_lifecycle.ts"
import holdings from "./migrations/0004_holdings.ts"
import imports from "./migrations/0005_imports.ts"
import balanceCheckpoints from "./migrations/0006_balance_checkpoints.ts"
import importSkippedCount from "./migrations/0007_import_skipped_count.ts"
import matches from "./migrations/0008_matches.ts"
import categories from "./migrations/0009_categories.ts"
import essentialOverride from "./migrations/0010_essential_override.ts"
import categorisationRules from "./migrations/0011_categorisation_rules.ts"
import transfers from "./migrations/0012_transfers.ts"
import transferMemory from "./migrations/0013_transfer_memory.ts"
import financialProfile from "./migrations/0014_financial_profile.ts"
import ruleSets from "./migrations/0015_rule_sets.ts"
import repaidInInstalments from "./migrations/0016_repaid_in_instalments.ts"
import paidInFull from "./migrations/0017_paid_in_full.ts"

const applyMigrations = Migrator.make({})

/** Applies any pending migrations, in order. */
export const migrate = applyMigrations({
  loader: Migrator.fromRecord({
    "0001_owners_and_accounts": ownersAndAccounts,
    "0002_transactions": transactions,
    "0003_account_lifecycle": accountLifecycle,
    "0004_holdings": holdings,
    "0005_imports": imports,
    "0006_balance_checkpoints": balanceCheckpoints,
    "0007_import_skipped_count": importSkippedCount,
    "0008_matches": matches,
    "0009_categories": categories,
    "0010_essential_override": essentialOverride,
    "0011_categorisation_rules": categorisationRules,
    "0012_transfers": transfers,
    "0013_transfer_memory": transferMemory,
    "0014_financial_profile": financialProfile,
    "0015_rule_sets": ruleSets,
    "0016_repaid_in_instalments": repaidInInstalments,
    "0017_paid_in_full": paidInFull,
  }),
  table: "schema_migration",
})
