-- Finyway D1 schema. Apply with: npx wrangler d1 execute finyway --remote --file=schema.sql
CREATE TABLE IF NOT EXISTS items (            -- banks, exchanges, converters, regulators, articles, authors, bank details
  kind TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (kind, id));
CREATE TABLE IF NOT EXISTS sections (         -- top3, seo, dictionaries, badges, pages, companies, profile blocks
  name TEXT PRIMARY KEY, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT, target TEXT NOT NULL, data TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS comments (
  id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT NOT NULL, data TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published', created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS subscribers (email TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS clicks (           -- every "Go to website" click
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, item_id TEXT NOT NULL, partner INTEGER NOT NULL DEFAULT 0,
  country TEXT, referrer TEXT, place TEXT, click_id TEXT, lang TEXT, channel TEXT, network TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));  -- click_id = the sub-ID sent to the affiliate network (functions/_subid.js); older databases get these columns automatically
CREATE TABLE IF NOT EXISTS audit_log (
  id INTEGER PRIMARY KEY AUTOINCREMENT, who TEXT, what TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_reviews_target ON reviews(target);
CREATE INDEX IF NOT EXISTS idx_comments_slug ON comments(slug);
CREATE INDEX IF NOT EXISTS idx_clicks_item ON clicks(kind, item_id, created_at);
CREATE TABLE IF NOT EXISTS users (email TEXT PRIMARY KEY, name TEXT, role TEXT NOT NULL DEFAULT 'Editor', companies TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS proposals (        -- important changes found by Claude, waiting for approval
  id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, item_id TEXT NOT NULL, field TEXT NOT NULL,
  old_value TEXT, new_value TEXT NOT NULL, sources TEXT NOT NULL, evidence TEXT,
  status TEXT NOT NULL DEFAULT 'pending', decided_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), decided_at TEXT);
CREATE TABLE IF NOT EXISTS link_checks (
  url TEXT PRIMARY KEY, kind TEXT, item_id TEXT, field TEXT, status INTEGER, ok INTEGER NOT NULL DEFAULT 0,
  final_url TEXT, checked_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS agent_meta (key TEXT PRIMARY KEY, value TEXT);
CREATE INDEX IF NOT EXISTS idx_proposals_status ON proposals(status);
CREATE TABLE IF NOT EXISTS leads (id INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS site_users (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'user', company TEXT, newsletter INTEGER NOT NULL DEFAULT 0, banned INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS login_codes (email TEXT NOT NULL, code_hash TEXT NOT NULL, expires_at INTEGER NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_codes_email ON login_codes(email);
CREATE TABLE IF NOT EXISTS oauth_links (provider TEXT NOT NULL, sub TEXT NOT NULL, user_id INTEGER NOT NULL, email TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (provider, sub));  -- "Continue with Google / Apple"
CREATE TABLE IF NOT EXISTS social_posts (id INTEGER PRIMARY KEY AUTOINCREMENT, url TEXT NOT NULL, title TEXT NOT NULL, text TEXT NOT NULL, image TEXT,
  status TEXT NOT NULL DEFAULT 'queued', results TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), posted_at TEXT);
CREATE TABLE IF NOT EXISTS finder_results (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, kind TEXT NOT NULL, answers TEXT, ids TEXT, newsletter INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE TABLE IF NOT EXISTS follows (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT NOT NULL, kind TEXT NOT NULL, item_id TEXT NOT NULL, token TEXT NOT NULL UNIQUE, last_sent TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), email_on INTEGER NOT NULL DEFAULT 1, push_on INTEGER NOT NULL DEFAULT 1, mode TEXT NOT NULL DEFAULT 'important', last_change INTEGER NOT NULL DEFAULT 0, last_alert INTEGER NOT NULL DEFAULT 0, last_digest TEXT, UNIQUE(email, kind, item_id));  -- mode: all | important | alerts
-- a database created before 7 Dec 2026 needs once: ALTER TABLE follows ADD COLUMN email_on INTEGER NOT NULL DEFAULT 1; ALTER TABLE follows ADD COLUMN push_on INTEGER NOT NULL DEFAULT 1;
-- follow modes (7 Dec 2026): an older database gets these columns automatically on first use (functions/_changes.js ensureTables), or once by hand:
-- ALTER TABLE follows ADD COLUMN mode TEXT NOT NULL DEFAULT 'important'; ALTER TABLE follows ADD COLUMN last_change INTEGER NOT NULL DEFAULT 0; ALTER TABLE follows ADD COLUMN last_alert INTEGER NOT NULL DEFAULT 0; ALTER TABLE follows ADD COLUMN last_digest TEXT;
-- what changed in followed companies (snapshot per company + the list of changes)
CREATE TABLE IF NOT EXISTS item_snapshots (kind TEXT NOT NULL, item_id TEXT NOT NULL, data TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (kind, item_id));
CREATE TABLE IF NOT EXISTS item_changes (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, item_id TEXT NOT NULL, level TEXT NOT NULL, field TEXT, text TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_changes_item ON item_changes(kind, item_id, id);
-- after updating an existing database: ALTER TABLE clicks ADD COLUMN place TEXT;
CREATE TABLE IF NOT EXISTS outreach (id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, item_id TEXT NOT NULL, email TEXT NOT NULL, subject TEXT, sent_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));

-- mobile app (/api/v1, docs/APP-API.md)
CREATE TABLE IF NOT EXISTS devices (token TEXT PRIMARY KEY, user_id INTEGER, platform TEXT NOT NULL, provider TEXT NOT NULL DEFAULT 'expo', lang TEXT, app_version TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), last_seen TEXT);  -- push tokens
CREATE INDEX IF NOT EXISTS idx_devices_user ON devices(user_id);
CREATE TABLE IF NOT EXISTS favorites (user_id INTEGER NOT NULL, kind TEXT NOT NULL, item_id TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (user_id, kind, item_id));
CREATE TABLE IF NOT EXISTS comparisons (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL, ids TEXT NOT NULL, name TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
CREATE INDEX IF NOT EXISTS idx_comparisons_user ON comparisons(user_id);
CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

-- images uploaded from the admin when no R2 bucket (IMAGES) is bound; up to 1 MB each (functions/api/admin/upload.js)
CREATE TABLE IF NOT EXISTS media (key TEXT PRIMARY KEY, type TEXT NOT NULL, data BLOB NOT NULL, size INTEGER, uploaded_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')));
-- follow an author: articles already announced to each follower (functions/api/follow.js)
CREATE TABLE IF NOT EXISTS author_sent (follow_id INTEGER NOT NULL, slug TEXT NOT NULL, PRIMARY KEY (follow_id, slug));
CREATE TABLE IF NOT EXISTS article_views (slug TEXT PRIMARY KEY, views INTEGER NOT NULL DEFAULT 0);  -- blog article views, one per visitor per day (functions/api/views.js)
CREATE TABLE IF NOT EXISTS view_hits (slug TEXT NOT NULL, vid TEXT NOT NULL, day TEXT NOT NULL, PRIMARY KEY (slug, vid, day));  -- vid = hash of the visitor, kept two days
