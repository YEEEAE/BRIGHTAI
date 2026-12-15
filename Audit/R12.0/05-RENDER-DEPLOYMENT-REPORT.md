# تقرير نشر Render

## الخدمات

| الخدمة | النوع | الاستخدام | الحالة المُثبتة |
|---|---|---|---|
| `brightai-r51-audit` (`srv-dc400fk9v7es73df3cc0`) | web / node | المرشح | READY · `1c013843` · portal ENABLED |
| brightai.live origin | static | **الإنتاج الحالي** | 404 لكل مسار SSR |
| `brightai-auth-staging` (`srv-dc95jn8m7kps73fek4ng`) | web | Auth staging | غير مُعاد التحقق هذه الجولة |
| `srv-d7m5bcjbc2fs73826v20` | static | وصف تاريخي | **لم يُثبت وجوده** — Render MCP unauthorized |

## إثبات هوية المنشور

`GET /readyz/` على المرشح:
```
commit      1c0138433f227cf8cf71c76e31a3a4f46e61da9e
artifact    builtAt 2026-12-15T07:29:39.888Z · v22.23.5 · sha256:f6e040aded9045ae5…
dependencies database READY · auth READY · portal ENABLED
service     srv-dc400fk9v7es73df3cc0 · brightai-r51-audit
```

## العائق

`render.list_workspaces` → **`unauthorized`**. لا يمكن قراءة الإعدادات، ولا تغيير ربط النطاق، ولا `trigger_deploy`، ولا `create_web_service`. لذلك:

- لم أُنشئ خدمة فرعية جديدة (**لا صلاحية**).
- لم أُعد نشر HEAD على المرشح (**لا صلاحية**).
- لم أُغيّر ربط `brightai.live` (**صلاحية + تفويض**).

## جاهزية النشر من المستودع (بديل قابل للتحقق)

`npm run deploy:preflight` → **10/10 PASS**، ويشمل: Node 22.23.5، `npm ci` نظيف، وجود `dist/server/entry.mjs`، `start = node scripts/server.mjs`، فحص `/readyz/`، أسماء الأسرار لا قيمها، التخلص من `.env`، `pg` مثبت، ومعالجة `SIGTERM`.
