import json
from pathlib import Path

import pytest

RESULTS = Path(__file__).parent.parent / "results"


@pytest.fixture(scope="session")
def record():
    def write(name: str, data: object) -> None:
        RESULTS.mkdir(exist_ok=True)
        (RESULTS / f"{name}.json").write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    return write
