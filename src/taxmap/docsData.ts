export const POSTGIS_SCHEMA_SQL = `-- KarSetu · Lucknow Municipal Tax Mapping & Collection
-- PostgreSQL 16 + PostGIS 3.4 Production Schema & Migration v001

CREATE EXTENSION IF NOT EXISTS postgis;
CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TYPE user_role AS ENUM (
  'super_admin', 'dept_officer', 'ward_officer', 'field_surveyor', 'auditor'
);
CREATE TYPE tax_type AS ENUM (
  'property', 'water', 'electricity', 'road', 'land', 'other'
);
CREATE TYPE property_type AS ENUM (
  'residential', 'commercial', 'industrial', 'institutional', 'sensitive'
);
CREATE TYPE confidence_level AS ENUM (
  'estimated', 'partially_verified', 'verified'
);

CREATE TABLE departments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  tax_type tax_type,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code user_role UNIQUE NOT NULL,
  permissions JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL,
  role_code user_role NOT NULL REFERENCES roles(code),
  department_id UUID REFERENCES departments(id),
  mfa_enabled BOOLEAN NOT NULL DEFAULT true,
  is_active BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE wards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ward_number INT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  name_hi TEXT,
  zone TEXT NOT NULL,
  population INT NOT NULL DEFAULT 0,
  households INT NOT NULL DEFAULT 0,
  is_dense_old_city BOOLEAN NOT NULL DEFAULT false,
  assigned_officer_id UUID REFERENCES users(id),
  geom GEOMETRY(MultiPolygon, 4326) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_wards_geom ON wards USING GIST (geom);

CREATE TABLE blocks (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  ward_id UUID NOT NULL REFERENCES wards(id) ON DELETE CASCADE,
  code TEXT UNIQUE NOT NULL,
  name TEXT NOT NULL,
  width_meters NUMERIC(10,2) NOT NULL,
  height_meters NUMERIC(10,2) NOT NULL,
  rotation_deg NUMERIC(6,2) NOT NULL DEFAULT 0,
  grid_rows INT NOT NULL CHECK (grid_rows BETWEEN 1 AND 24),
  grid_cols INT NOT NULL CHECK (grid_cols BETWEEN 1 AND 24),
  auto_rate_sqm NUMERIC(12,2) NOT NULL,
  applied_rate_sqm NUMERIC(12,2) NOT NULL,
  rate_override_reason TEXT,
  confidence confidence_level NOT NULL DEFAULT 'estimated',
  is_unmapped_dense_area BOOLEAN NOT NULL DEFAULT true,
  last_survey_date DATE,
  geom GEOMETRY(Polygon, 4326) NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_blocks_geom ON blocks USING GIST (geom);
CREATE INDEX idx_blocks_ward ON blocks (ward_id);

CREATE TABLE properties (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  block_id UUID NOT NULL REFERENCES blocks(id) ON DELETE CASCADE,
  ward_id UUID NOT NULL REFERENCES wards(id) ON DELETE CASCADE,
  grid_row INT NOT NULL,
  grid_col INT NOT NULL,
  row_span INT NOT NULL DEFAULT 1,
  col_span INT NOT NULL DEFAULT 1,
  property_code TEXT UNIQUE, -- nullable while unverified/estimated
  owner_name_enc BYTEA NOT NULL, -- AES-256-GCM encrypted (DPDP Act 2023)
  owner_name_masked TEXT NOT NULL,
  address TEXT NOT NULL,
  landmark TEXT,
  property_type property_type NOT NULL DEFAULT 'residential',
  sensitive_category TEXT,
  exempt_reason TEXT,
  confidence confidence_level NOT NULL DEFAULT 'estimated',
  area_sqm NUMERIC(10,2) NOT NULL,
  households INT NOT NULL DEFAULT 1,
  water_consumer_no TEXT,
  electricity_consumer_no TEXT,
  bhulekh_khata_no TEXT,
  geom GEOMETRY(Polygon, 4326) NOT NULL,
  centroid GEOMETRY(Point, 4326) GENERATED ALWAYS AS (ST_Centroid(geom)) STORED,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_properties_geom ON properties USING GIST (geom);
CREATE INDEX idx_properties_centroid ON properties USING GIST (centroid);
CREATE INDEX idx_properties_block ON properties (block_id);
CREATE INDEX idx_properties_type_conf ON properties (property_type, confidence);

CREATE TABLE tax_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  tax_type tax_type NOT NULL,
  consumer_number TEXT NOT NULL,
  UNIQUE (property_id, tax_type)
);

CREATE TABLE demands (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  tax_account_id UUID NOT NULL REFERENCES tax_accounts(id) ON DELETE CASCADE,
  financial_year TEXT NOT NULL,
  amount_due NUMERIC(14,2) NOT NULL DEFAULT 0,
  arrears NUMERIC(14,2) NOT NULL DEFAULT 0,
  penalty NUMERIC(14,2) NOT NULL DEFAULT 0,
  due_date DATE NOT NULL,
  is_estimated BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_demands_account_fy ON demands (tax_account_id, financial_year);

CREATE TABLE payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  demand_id UUID NOT NULL REFERENCES demands(id) ON DELETE CASCADE,
  amount_paid NUMERIC(14,2) NOT NULL CHECK (amount_paid > 0),
  paid_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  mode TEXT NOT NULL,
  receipt_no TEXT UNIQUE NOT NULL,
  gateway_ref TEXT
);
CREATE INDEX idx_payments_demand ON payments (demand_id);

CREATE TABLE survey_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  property_id UUID NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  surveyor_id UUID NOT NULL REFERENCES users(id),
  note TEXT NOT NULL,
  photo_urls TEXT[] DEFAULT '{}',
  confidence_after confidence_level NOT NULL,
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  gps_point GEOMETRY(Point, 4326)
);

-- Immutable append-only audit trail
CREATE TABLE audit_logs (
  id BIGSERIAL PRIMARY KEY,
  actor_id UUID REFERENCES users(id),
  actor_role user_role NOT NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id TEXT NOT NULL,
  detail JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_inet INET,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_created ON audit_logs (created_at DESC);
REVOKE UPDATE, DELETE ON audit_logs FROM PUBLIC;
`;

export const OPENAPI_YAML = `openapi: 3.1.0
info:
  title: KarSetu Lucknow Municipal Tax Mapping API
  version: 1.0.0
  description: >
    Multi-department spatial tax mapping, dense-block subdivision, collection
    ledger, RBAC, and immutable audit API for Lucknow Municipal Corporation.
servers:
  - url: https://api.karsetu.lucknow.gov.in/v1
security:
  - bearerAuth: []
paths:
  /auth/login:
    post:
      summary: MFA-enforced officer sign-in
      responses:
        '200': { description: JWT + refresh token + scoped role permissions }
  /wards:
    get:
      summary: List municipal wards with GeoJSON boundaries and efficiency rollup
      parameters:
        - { name: financial_year, in: query, schema: { type: string } }
        - { name: tax_type, in: query, schema: { type: string } }
      responses:
        '200': { description: GeoJSON FeatureCollection of wards }
  /wards/import:
    post:
      summary: Bulk import official LMC GeoJSON/Shapefile ward polygons
      responses:
        '202': { description: Validation report and async ingestion job }
  /blocks:
    get:
      summary: Viewport-queried blocks using PostGIS BBOX & vector tiles (MVT)
      parameters:
        - { name: bbox, in: query, required: true, schema: { type: string } }
        - { name: zoom, in: query, required: true, schema: { type: integer } }
      responses:
        '200': { description: Blocks with proportional payment breakdown }
    post:
      summary: Create rotated rectangular block over dense/unmapped area
      responses:
        '201': { description: Created block with auto-calculated rate }
  /blocks/{blockId}/subdivide:
    post:
      summary: Subdivide block into rows x cols estimated property cells
      responses:
        '200': { description: Updated block with generated home cells }
  /blocks/{blockId}/merge-cells:
    post:
      summary: Merge adjacent property cells and aggregate demands
      responses:
        '200': { description: Updated block geometry }
  /blocks/{blockId}/split-cell:
    post:
      summary: Split a cell along row or column axis
      responses:
        '200': { description: Updated block geometry }
  /properties/{id}:
    get:
      summary: Property detail (masked for sensitive properties by role)
      responses:
        '200': { description: Tax accounts, payment history, survey logs }
    patch:
      summary: Verify parcel, link real Property ID / Jal Sansthan / LESA IDs
      responses:
        '200': { description: Updated property + appended audit log entry }
  /payments:
    post:
      summary: Record payment (UPI/BHIM/Card webhook or officer counter)
      responses:
        '201': { description: Receipt generated and demand balance updated }
  /notifications/remind:
    post:
      summary: Queue bilingual (EN/HI) SMS/WhatsApp/Email reminders
      responses:
        '202': { description: Batch dispatched }
  /reports/export:
    get:
      summary: Stream CSV/Excel/PDF report per ward, block, or department
      responses:
        '200': { description: File stream }
  /audit-logs:
    get:
      summary: Query immutable audit trail (Super Admin & Auditor only)
      responses:
        '200': { description: Paginated audit entries }
`;

export const ARCHITECTURE_STACK = [
  {
    layer: 'Web Frontend',
    choice: 'React 19 + Vite + TypeScript + Tailwind CSS',
    justification: 'Fast vector rendering, shared TS domain engine (taxEngine.ts), low memory overhead for 1M+ tiled parcels.',
  },
  {
    layer: 'Mobile (iOS & Android)',
    choice: 'React Native + Expo + SQLite Offline Queue',
    justification: 'Shares types, validation, i18n, and tax formulas; supports offline field surveys with GPS snapping and sync conflict resolution.',
  },
  {
    layer: 'Desktop (Windows & macOS)',
    choice: 'Tauri 2.0 (preferred) / Electron fallback',
    justification: 'Packages the exact Vite web app into ~12 MB native binaries with OS keychain storage and offline print/export support.',
  },
  {
    layer: 'Backend API',
    choice: 'Node.js (NestJS) + OpenAPI 3.1',
    justification: 'Strict RBAC guards, shared DTO types with web/mobile, modular department adapters (Jal Sansthan, LESA/UPPCL, Bhulekh).',
  },
  {
    layer: 'Spatial Database & Cache',
    choice: 'PostgreSQL 16 + PostGIS 3.4 + Redis 7',
    justification: 'GIST spatial indexes, ST_AsMVT vector tiles for 1M+ properties, AES-256-GCM DPDP encryption, Redis tile/summary caching.',
  },
  {
    layer: 'Map Abstraction Layer',
    choice: 'Google Maps JS API (@vis.gl/react-google-maps) + Adapter Interface',
    justification: 'Zero-legacy AdvancedMarker & custom polygon/SVG overlay layer wrapped behind MapProviderId so Mapbox or OSM can swap in cleanly.',
  },
];

export const ROADMAP_PHASES = [
  {
    phase: 'Phase 1 · MVP Foundation (Weeks 1–8)',
    items: [
      'Google Maps ward polygons for Lucknow + official GeoJSON importer',
      'Hierarchical dense-area block tool (draw, rotate, resize, subdivide, merge, split)',
      'Proportional mixed-status colour fills + colour-blind patterns + bilingual EN/HI UI',
      'RBAC for 5 municipal roles + immutable append-only audit log',
      'Seeded 5-ward Lucknow workspace (incl. Aminabad) + CSV exports & reminders',
    ],
  },
  {
    phase: 'Phase 2 · Live Department Integrations (Weeks 9–18)',
    items: [
      'PostGIS MVT vector tile pipeline serving 1M+ building footprints smoothly',
      'Live adapters for LMC Property DB, Jal Sansthan, LESA/UPPCL & UP Bhulekh',
      'React Native / Expo offline mobile field surveyor app with conflict resolution',
      'NPCI Bharat BillPay / UPI / BHIM real-time payment reconciliation & auto-receipts',
      'Scheduled email PDF/Excel reports & SMS/WhatsApp BSP delivery webhooks',
    ],
  },
  {
    phase: 'Phase 3 · Citizen Portal & Predictive Intelligence (Weeks 19–28)',
    items: [
      'Read-only citizen portal for dues lookup, dispute/correction requests & online pay',
      'Automated satellite footprint drift detection feeding PrahariX alerts',
      'ML-assisted arrears risk & ward cash-flow forecasting',
      'Zero-trust DPDP Act 2023 audit certification & GIS disaster-recovery drill',
    ],
  },
];

export const GMAPS_SETUP_GUIDE = `1. Enable required APIs in Google Cloud Console:
   - Maps JavaScript API
   - Places API (New) — optional for landmark autocomplete
   - Geocoding API — run server-side via proxy to avoid CORS & protect quota

2. Create & restrict the API key:
   - Application restriction: HTTP referrers (e.g. https://karsetu.lucknow.gov.in/*, http://localhost:3000/*)
   - API restriction: Select only Maps JavaScript API (and any explicitly enabled services)
   - Never hardcode the key in source files; store it in .env as VITE_GOOGLE_MAPS_API_KEY

3. Cloud Map Styling & mapId:
   - Create a vector Map ID in Google Cloud Console → Map Management
   - Set mapId="<YOUR_MAP_ID>" (using "DEMO_MAP_ID" in local preview)

4. Cost & Billing Governance:
   - Enable budget alerts at 50%, 80%, and 100% of monthly spend
   - Serve ward/block tiles via PostGIS MVT + Redis so pan/zoom never triggers redundant REST calls`;
