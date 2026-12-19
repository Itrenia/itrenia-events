CREATE TABLE members (
  uid        INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  photo      TEXT,
  since      INTEGER,            -- events before this time do not count against the member
  updated_at INTEGER NOT NULL
);

CREATE TABLE events (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  title         TEXT NOT NULL,
  place         TEXT,
  starts_at     INTEGER NOT NULL,
  organiser_uid INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'scheduled',   -- scheduled | open | closed
  opened_at     INTEGER,
  closed_at     INTEGER,
  poll_id       INTEGER,
  created_at    INTEGER NOT NULL
);
CREATE INDEX events_starts_at ON events (starts_at);

CREATE TABLE checkins (
  event_id   INTEGER NOT NULL,
  uid        INTEGER NOT NULL,
  position   INTEGER,            -- 1 = first to enter the code; NULL = added by hand
  checked_at INTEGER NOT NULL,
  manual     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, uid)
);

CREATE TABLE excused (
  event_id INTEGER NOT NULL,
  uid      INTEGER NOT NULL,
  PRIMARY KEY (event_id, uid)
);

CREATE TABLE attempts (
  event_id INTEGER NOT NULL,
  uid      INTEGER NOT NULL,
  wrong    INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (event_id, uid)
);

CREATE TABLE roster (
  month TEXT PRIMARY KEY,        -- 2027-01
  uid   INTEGER NOT NULL
);

CREATE TABLE polls (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  month      TEXT NOT NULL UNIQUE,
  chat_id    INTEGER NOT NULL,
  message_id INTEGER NOT NULL,
  poll_id    TEXT NOT NULL,       -- Telegram's own poll id
  thread_id  INTEGER,
  host_uid   INTEGER NOT NULL,
  options    TEXT NOT NULL,       -- JSON: [{ "label": "...", "date": "YYYY-MM-DD" }]
  status     TEXT NOT NULL DEFAULT 'open',   -- open | closed | confirmed
  closes_at  INTEGER NOT NULL,
  winner     INTEGER,             -- option index
  created_at INTEGER NOT NULL
);

CREATE TABLE poll_votes (
  poll_id TEXT NOT NULL,
  uid     INTEGER NOT NULL,
  options TEXT NOT NULL,          -- JSON array of option indexes
  PRIMARY KEY (poll_id, uid)
);
