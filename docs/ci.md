# GitLab CI

La pipeline viene eseguita su push e merge request. La MR resta bloccata se fallisce uno dei job di build, lint o test.

## Build

```bash
cd app
pnpm install --frozen-lockfile
pnpm run build
```

```bash
cd rag
python -m compileall -q src app main.py
python -c "import main"
```

## Lint

```bash
cd app
pnpm run lint --max-warnings=0
```

```bash
cd rag
python -m prospector --no-autodetect src
python -m prospector --no-autodetect app
python -m prospector --no-autodetect main.py
python -m prospector --no-autodetect tests
python -m bandit -r src app main.py
```

## Test unitari

```bash
cd app
pnpm run test:unit
```

```bash
cd rag
python -m unittest tests.test_chat_retrieval tests.test_chunking tests.test_embedding tests.test_git_provider tests.test_pipeline tests.test_summary_context tests.test_summary_generation -v
```

## Test di integrazione

```bash
cd app
pnpm run test:int
```

```bash
cd rag
python -m unittest tests.test_chat_endpoint tests.test_index_endpoint -v
```

## Test end-to-end

```bash
cd app
pnpm exec playwright install --with-deps chromium
pnpm run test:e2e
pnpm run test:bdd
```

```bash
cd rag
python -m unittest tests.test_live_shellbeats_integration -v
```

Il test live del servizio RAG resta skipped di default. Per abilitarlo servono le variabili `CODEINDEX_RUN_LIVE_INTEGRATION=1`, `GROQ_API_KEY` e, opzionalmente, `CODEINDEX_LIVE_REPO_URL`.
