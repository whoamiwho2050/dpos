#!/usr/bin/env bash
# =============================================================================
# migrate-sqlite-to-pg.sh — Migrate TKawa SQLite database to PostgreSQL
# =============================================================================
#
# Usage:
#   ./migrate-sqlite-to-pg.sh <sqlite_file> <pg_connection_string>
#
# Example:
#   ./migrate-sqlite-to-pg.sh ./tkawa.db "postgres://tkawa:pass@localhost:5432/tkawa"
#
# Prerequisites:
#   - sqlite3 CLI
#   - psql CLI
#   - The PostgreSQL database must already have the schema created
#     (run pg-schema.sql or migrations 012-016 first)
# =============================================================================

set -euo pipefail

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

if [ $# -lt 2 ]; then
  echo -e "${RED}Usage: $0 <sqlite_file> <pg_connection_string>${NC}"
  echo "  Example: $0 ./tkawa.db 'postgres://tkawa:pass@localhost:5432/tkawa'"
  exit 1
fi

SQLITE_FILE="$1"
PG_CONN="$2"
TMPDIR=$(mktemp -d)

if [ ! -f "$SQLITE_FILE" ]; then
  echo -e "${RED}Error: SQLite file not found: $SQLITE_FILE${NC}"
  exit 1
fi

echo -e "${GREEN}=== TKawa SQLite -> PostgreSQL Migration ===${NC}"
echo "SQLite: $SQLITE_FILE"
echo "PostgreSQL: ${PG_CONN%%@*}@****"
echo "Temp dir: $TMPDIR"
echo

# Get list of tables from SQLite
TABLES=$(sqlite3 "$SQLITE_FILE" ".tables" | tr -s ' ' '\n' | grep -v '^$' | sort)

# Boolean columns that need 0/1 -> false/true conversion
# Map: table.column
declare -A BOOL_COLUMNS=(
  ["menu_items.is_available"]=1
  ["menu_items.is_featured"]=1
  ["menu_items.is_seasonal"]=1
  ["menu_items.is_86d"]=1
  ["menu_items.tax_inclusive"]=1
  ["modifiers.is_available"]=1
  ["menu_bundles.is_active"]=1
  ["daily_specials.is_active"]=1
  ["stock.track_expiry"]=1
  ["users.is_active"]=1
  ["suppliers.is_active"]=1
  ["suppliers.auto_send"]=1
  ["menu_categories.is_active"]=1
  ["modifier_groups.is_required"]=1
  ["combo_meals.is_active"]=1
  ["combo_meal_items.is_required"]=1
  ["courses.is_active"]=1
  ["print_stations.is_active"]=1
  ["restaurant_areas.is_active"]=1
  ["restaurant_tables.is_active"]=1
  ["customer_saved_addresses.is_default"]=1
  ["delivery_zones.is_active"]=1
  ["discounts.is_active"]=1
  ["roles.is_system"]=1
  ["gift_cards.is_active"]=1
  ["invoices.is_duplicate"]=1
  ["super_admins.is_active"]=1
  ["super_admins.totp_enabled"]=1
  ["tenant_feature_overrides.enabled"]=1
  ["tenant_notes.is_pinned"]=1
  ["terminals.is_active"]=1
  ["orders.tax_inclusive"]=1
  ["locations.is_active"]=1
  ["customer_segments.auto_update"]=1
  ["availability.is_available"]=1
  ["kitchen_items.track_inventory"]=1
  ["kitchen_items.is_active"]=1
  ["kitchen_items.track_expiry"]=1
  ["kitchen_item_bom.is_optional"]=1
  ["recipes.is_active"]=1
  ["special_occasions.is_recurring"]=1
  ["special_occasions.is_active"]=1
  ["checklist_templates.is_active"]=1
  ["checklist_template_items.is_critical"]=1
  ["checklist_instances.critical_acknowledged"]=1
  ["checklist_instances.auto_generated"]=1
  ["checklist_instance_items.is_critical"]=1
  ["checklist_instance_items.completed"]=1
  ["purchase_orders.auto_generated"]=1
  ["api_keys.is_active"]=1
  ["webhooks.is_active"]=1
  ["consumer_users.is_active"]=1
  ["vendor_listings.is_available"]=1
  ["system_alerts.resolved"]=1
)

# Track success/failure
SUCCESS_COUNT=0
FAIL_COUNT=0
SKIP_COUNT=0

for TABLE in $TABLES; do
  # Skip SQLite internal tables
  if [[ "$TABLE" == "sqlite_"* ]]; then
    continue
  fi

  echo -n "Migrating $TABLE... "

  # Check if table exists in PostgreSQL
  TABLE_EXISTS=$(psql "$PG_CONN" -tAc "SELECT EXISTS (SELECT FROM information_schema.tables WHERE table_schema = 'public' AND table_name = '$TABLE')" 2>/dev/null || echo "f")
  if [ "$TABLE_EXISTS" != "t" ]; then
    echo -e "${YELLOW}SKIP (table not in PG schema)${NC}"
    SKIP_COUNT=$((SKIP_COUNT + 1))
    continue
  fi

  # Get row count from SQLite
  SQLITE_COUNT=$(sqlite3 "$SQLITE_FILE" "SELECT COUNT(*) FROM \"$TABLE\"" 2>/dev/null || echo "0")
  if [ "$SQLITE_COUNT" = "0" ]; then
    echo -e "${YELLOW}SKIP (empty)${NC}"
    SKIP_COUNT=$((SKIP_COUNT + 1))
    continue
  fi

  # Get column names from SQLite
  COLUMNS=$(sqlite3 "$SQLITE_FILE" "PRAGMA table_info(\"$TABLE\")" | cut -d'|' -f2 | tr '\n' ',' | sed 's/,$//')

  # Get column names that exist in PostgreSQL too
  PG_COLUMNS=$(psql "$PG_CONN" -tAc "
    SELECT string_agg(column_name, ',')
    FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = '$TABLE'
  " 2>/dev/null)

  # Find common columns
  COMMON_COLUMNS=""
  IFS=',' read -ra SQLITE_COLS <<< "$COLUMNS"
  IFS=',' read -ra PG_COLS <<< "$PG_COLUMNS"

  for scol in "${SQLITE_COLS[@]}"; do
    scol_trimmed=$(echo "$scol" | xargs)
    for pcol in "${PG_COLS[@]}"; do
      pcol_trimmed=$(echo "$pcol" | xargs)
      if [ "$scol_trimmed" = "$pcol_trimmed" ]; then
        if [ -n "$COMMON_COLUMNS" ]; then
          COMMON_COLUMNS="$COMMON_COLUMNS,$scol_trimmed"
        else
          COMMON_COLUMNS="$scol_trimmed"
        fi
        break
      fi
    done
  done

  if [ -z "$COMMON_COLUMNS" ]; then
    echo -e "${YELLOW}SKIP (no common columns)${NC}"
    SKIP_COUNT=$((SKIP_COUNT + 1))
    continue
  fi

  # Quote column names for the SELECT (handle special names like "86d_at")
  QUOTED_SELECT=""
  IFS=',' read -ra COLS_ARR <<< "$COMMON_COLUMNS"
  for col in "${COLS_ARR[@]}"; do
    col_trimmed=$(echo "$col" | xargs)
    if [ -n "$QUOTED_SELECT" ]; then
      QUOTED_SELECT="$QUOTED_SELECT,\"$col_trimmed\""
    else
      QUOTED_SELECT="\"$col_trimmed\""
    fi
  done

  # Export from SQLite as CSV
  CSV_FILE="$TMPDIR/${TABLE}.csv"
  sqlite3 -header -csv "$SQLITE_FILE" "SELECT $QUOTED_SELECT FROM \"$TABLE\"" > "$CSV_FILE" 2>/dev/null

  if [ ! -s "$CSV_FILE" ]; then
    echo -e "${YELLOW}SKIP (export failed)${NC}"
    SKIP_COUNT=$((SKIP_COUNT + 1))
    continue
  fi

  # Convert boolean 0/1 to false/true for known boolean columns
  IFS=',' read -ra COLS_ARR <<< "$COMMON_COLUMNS"
  COL_IDX=0
  for col in "${COLS_ARR[@]}"; do
    col_trimmed=$(echo "$col" | xargs)
    COL_IDX=$((COL_IDX + 1))
    KEY="${TABLE}.${col_trimmed}"
    if [[ -n "${BOOL_COLUMNS[$KEY]+x}" ]]; then
      # Use awk to convert column values: skip header, convert 0->false, 1->true
      # This is a simplified approach; for production use a proper CSV parser
      TMP_CSV="$TMPDIR/${TABLE}_bool.csv"
      python3 -c "
import csv, sys
with open('$CSV_FILE', 'r') as f:
    reader = csv.DictReader(f)
    fieldnames = reader.fieldnames
    rows = list(reader)

with open('$TMP_CSV', 'w', newline='') as f:
    writer = csv.DictWriter(f, fieldnames=fieldnames)
    writer.writeheader()
    for row in rows:
        col = '$col_trimmed'
        if col in row:
            v = row[col].strip()
            if v == '0': row[col] = 'f'
            elif v == '1': row[col] = 't'
        writer.writerow(row)
" 2>/dev/null && mv "$TMP_CSV" "$CSV_FILE"
    fi
  done

  # Build quoted column list for PostgreSQL COPY
  PG_COL_LIST=""
  IFS=',' read -ra COLS_ARR <<< "$COMMON_COLUMNS"
  for col in "${COLS_ARR[@]}"; do
    col_trimmed=$(echo "$col" | xargs)
    if [ -n "$PG_COL_LIST" ]; then
      PG_COL_LIST="$PG_COL_LIST,\"$col_trimmed\""
    else
      PG_COL_LIST="\"$col_trimmed\""
    fi
  done

  # Disable RLS and triggers for import, then import
  if psql "$PG_CONN" -c "
    SET session_replication_role = replica;
    DELETE FROM \"$TABLE\";
    \\COPY \"$TABLE\"($PG_COL_LIST) FROM '$CSV_FILE' WITH (FORMAT csv, HEADER true, NULL '');
    SET session_replication_role = DEFAULT;
  " 2>/dev/null; then
    # Verify row counts
    PG_COUNT=$(psql "$PG_CONN" -tAc "SET app.is_super_admin = 'true'; SELECT COUNT(*) FROM \"$TABLE\"" 2>/dev/null || echo "?")

    if [ "$SQLITE_COUNT" = "$PG_COUNT" ]; then
      echo -e "${GREEN}OK ($SQLITE_COUNT rows)${NC}"
    else
      echo -e "${YELLOW}WARN ($SQLITE_COUNT SQLite -> $PG_COUNT PG)${NC}"
    fi
    SUCCESS_COUNT=$((SUCCESS_COUNT + 1))
  else
    echo -e "${RED}FAIL${NC}"
    FAIL_COUNT=$((FAIL_COUNT + 1))
  fi
done

# Reset sequences for all tables with SERIAL columns
echo
echo -e "${GREEN}Resetting sequences...${NC}"
psql "$PG_CONN" -c "
  DO \$\$
  DECLARE
    r RECORD;
  BEGIN
    FOR r IN
      SELECT c.table_name, c.column_name, pg_get_serial_sequence(c.table_name, c.column_name) AS seq
      FROM information_schema.columns c
      WHERE c.table_schema = 'public'
        AND c.column_default LIKE 'nextval%'
    LOOP
      IF r.seq IS NOT NULL THEN
        EXECUTE format(
          'SELECT setval(%L, COALESCE((SELECT MAX(%I) FROM %I), 0) + 1, false)',
          r.seq, r.column_name, r.table_name
        );
      END IF;
    END LOOP;
  END \$\$;
" 2>/dev/null && echo -e "${GREEN}Sequences reset successfully${NC}" || echo -e "${RED}Failed to reset sequences${NC}"

# Cleanup
rm -rf "$TMPDIR"

echo
echo -e "${GREEN}=== Migration Complete ===${NC}"
echo "  Migrated: $SUCCESS_COUNT tables"
echo "  Skipped:  $SKIP_COUNT tables"
echo "  Failed:   $FAIL_COUNT tables"

if [ "$FAIL_COUNT" -gt 0 ]; then
  exit 1
fi
