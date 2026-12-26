# P0 experiments

Evidence for the decisions in `docs/architecture`. This is not production code.

Needs Node 22, Python 3.12, Git 2.38 or newer, PostgreSQL 16 and Chromium.

```sh
npm ci
npx playwright install chromium      # or set CHROMIUM_PATH
createdb inksync_spike
DATABASE_URL=postgres://postgres@localhost:5432/inksync_spike npm test
npm run typecheck

cd python
python -m venv .venv && .venv/bin/pip install torch torchvision --index-url https://download.pytorch.org/whl/cpu
.venv/bin/pip install -r requirements.txt
.venv/bin/python -m pytest
```

Use an empty database: the tests create tables, and one of them renames a table for a moment to imitate an outage. Results are written to `results/`. The PDF layout test is skipped when its models cannot be downloaded.

`python/measure_speech.py` measures faster-whisper on public speech samples. It downloads models and samples, and is not part of the test run.
