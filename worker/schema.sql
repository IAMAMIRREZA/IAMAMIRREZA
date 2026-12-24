-- Cloudflare D1 schema for the messenger Worker port.
-- Mirrors the shapes used by server.js (data.json) so the same web client works.

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  username TEXT UNIQUE,
  pass TEXT NOT NULL,
  avatar TEXT,
  about TEXT,
  phrase TEXT,
  isAdmin INTEGER DEFAULT 0,
  lastSeen INTEGER DEFAULT 0,
  hideLastSeen INTEGER DEFAULT 0,
  createdAt INTEGER
);

CREATE TABLE IF NOT EXISTS chats (
  id TEXT PRIMARY KEY,
  type TEXT NOT NULL,
  title TEXT,
  username TEXT,
  isPublic INTEGER DEFAULT 0,
  -- end-to-end encrypted chat (13.4). A secret chat is a separate dialog from
  -- the plain one with the same peer, and can never be public: the server has
  -- no keys, so a stranger joining by username would see only ciphertext.
  secret INTEGER DEFAULT 0,
  avatar TEXT,
  about TEXT,
  ownerId TEXT,
  lastSeq INTEGER DEFAULT 0,
  pinned TEXT,
  createdAt INTEGER
);

CREATE TABLE IF NOT EXISTS members (
  chatId TEXT NOT NULL,
  userId TEXT NOT NULL,
  role TEXT DEFAULT 'member',
  joinedAt INTEGER,
  PRIMARY KEY (chatId, userId)
);
CREATE INDEX IF NOT EXISTS members_user ON members(userId);

CREATE TABLE IF NOT EXISTS messages (
  chatId TEXT NOT NULL,
  seq INTEGER NOT NULL,
  authorId TEXT,
  text TEXT,
  media TEXT,
  poll TEXT,
  reactions TEXT,
  replyTo INTEGER,
  fwdFrom TEXT,
  sentAt INTEGER,
  editedAt INTEGER,
  deleted INTEGER DEFAULT 0,
  PRIMARY KEY (chatId, seq)
);
CREATE INDEX IF NOT EXISTS messages_chat ON messages(chatId, seq DESC);

CREATE TABLE IF NOT EXISTS reads (
  chatId TEXT NOT NULL,
  userId TEXT NOT NULL,
  maxSeq INTEGER DEFAULT 0,
  at INTEGER,
  PRIMARY KEY (chatId, userId)
);

CREATE TABLE IF NOT EXISTS prefs (
  chatId TEXT NOT NULL,
  userId TEXT NOT NULL,
  muted INTEGER DEFAULT 0,
  pinnedChat INTEGER DEFAULT 0,
  archived INTEGER DEFAULT 0,
  PRIMARY KEY (chatId, userId)
);

-- End-to-end key directory (13.4). Public keys only: the identity key, the
-- signed prekey and its signature. Private keys never leave the device.
CREATE TABLE IF NOT EXISTS e2e_keys (
  userId TEXT PRIMARY KEY,
  ik TEXT NOT NULL,
  spk TEXT NOT NULL,
  sig TEXT NOT NULL,
  gen INTEGER DEFAULT 0,
  at INTEGER
);

-- One-time prekeys, one row each so a fetch can pop exactly one in FIFO order.
CREATE TABLE IF NOT EXISTS e2e_otp (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  userId TEXT NOT NULL,
  k TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS e2e_otp_user ON e2e_otp(userId, id);

CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT);
