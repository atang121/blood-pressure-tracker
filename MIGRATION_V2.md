# 迁移 v2：手机号/邮箱注册 + 密码重置

## 1. 执行数据库迁移

在 Cloudflare D1 Console 中执行 `schema_migration_v2.sql` 的全部内容：

1. 打开 Cloudflare Dashboard → D1 → 选择 `bp-tracker`
2. 打开 Console / SQL
3. 复制 `schema_migration_v2.sql` 内容，逐条执行

## 2. 配置邮件服务（用于密码重置）

1. 注册 [Resend](https://resend.com)，获取 API Key
2. 在 Pages 项目：设置 → 变量和机密
3. 添加变量：名称 `RESEND_API_KEY`，值填写你的 API Key
4. 测试发送：需在 Resend 中添加并验证发信域名，或使用默认的 `onboarding@resend.dev`（仅限测试）

## 3. 旧用户说明

使用「用户名」注册的老用户仍可用原用户名+密码登录。新注册需使用手机号或邮箱。
