# خريطة البنية التحتية (مُثبتة)

```
                        Cloudflare (NS: brad/celeste)
                                    │
        brightai.live  ─────────────┴────────────► Render STATIC site  ← الإنتاج الحالي (404 لكل SSR)
                                                          ✗ لا SSR، لا APIs، لا مصادقة

        brightai-r51-audit.onrender.com ─────────► Render web (Node 22.23.5)
                                                          │
                                                          ├─ DATABASE_URL ──► Neon raspy-surf / audit branch (76 جدول، RLS مفعّل)
                                                          └─ NEON_AUTH_* ───► Neon Auth (better_auth) على نفس الفرع

        planned:  brightai.live ──► Cloudflare ──► Render web (Node) ──► Neon production (young-frog)
```

## الاعتماديات — من الطلب إلى الدليل

| الطبقة | المكوّن | الحالة المُثبتة |
|---|---|---|
| Edge | Cloudflare DNS + TLS (WE1) | يعمل، لكنه يوجّه للأصل الخطأ |
| Origin | Render web `srv-dc400fk9v7es73df3cc0` | READY (Node) |
| Auth | Neon Auth (better_auth) | READY، origin موثوق = المرشح |
| DB | Neon `raspy-surf-09603889` / `br-noisy-frog-bdwi4d6d` | 76 جدولًا، RLS على جداول التجربة |
| Provider | Ollama/Groq | **مغلق** — `NO_APPROVED_MODEL` |
| Observability | requestId + release identity | يعمل على Node |

## ما يمنع الإنتاج

نقطة واحدة: **Origin**. كل ما بعدها مُثبت على المرشح.
