-- 迁移 v2: 手机号/邮箱注册 + 密码重置
-- 在 D1 Console 中执行此文件

-- 1. 为 users 表添加 email、phone
ALTER TABLE users ADD COLUMN email TEXT;
ALTER TABLE users ADD COLUMN phone TEXT;

-- 2. 唯一索引（允许 NULL）
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_email ON users(email) WHERE email IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_phone ON users(phone) WHERE phone IS NOT NULL;

-- 3. 密码重置令牌表
CREATE TABLE IF NOT EXISTS reset_tokens (
  token_hash_b64 TEXT PRIMARY KEY,
  username_key TEXT NOT NULL,
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (username_key) REFERENCES users(username_key) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS idx_reset_tokens_expires ON reset_tokens(expires_at);
