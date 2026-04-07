export * from './tenant-tables';
export * from './sync-tables';
export { type Migration, MIGRATION_REGISTRY } from './migrations/index';
export { migration011 } from './migrations/011_add_sync_columns';
