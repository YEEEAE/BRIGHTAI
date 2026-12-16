# Deployment constraints

The verified fixture needs Node SSR, PostgreSQL 18 with runtime roles, an identity endpoint and browser trust. Production Google and Neon Auth introduce network dependencies. Ollama code remains present. A disconnected package needs local identity, model approval, licence verification, offline update signing, secret custody and a tested restore procedure. Verify telemetry suppression and egress per installation. BYOK, KMS, HSM, offline and hybrid operation have not been accepted.
