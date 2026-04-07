/**
 * Migration registry.
 *
 * Each migration is a versioned, named up/down pair. The runner applies
 * migrations in version order and tracks which have been applied.
 */

export interface Migration {
  version: number;
  name: string;
  up: (db: any) => Promise<void>;
  down?: (db: any) => Promise<void>;
}

import { migration011 } from './011_add_sync_columns';
import { migration012 } from './012_postgresql_production';
import { migration013 } from './013_rls_policies';
import { migration014 } from './014_partitioning';
import { migration015 } from './015_sync_triggers';
import { migration016 } from './016_indexes';

export const MIGRATION_REGISTRY: Migration[] = [
  migration011,
  migration012,
  migration013,
  migration014,
  migration015,
  migration016,
];
