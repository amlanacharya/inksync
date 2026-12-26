"""Word error rate and speed of faster-whisper on CPU.

Usage: python measure_speech.py MODEL [MODEL ...]
Downloads two public datasets. Audio and transcripts are never written to the repository, only the scores.
"""
import io
import json
import re
import statistics
import sys
import time
from pathlib import Path

import pyarrow.parquet as pq
import soundfile
from faster_whisper import WhisperModel
from huggingface_hub import hf_hub_download

COUNT = 60
SETS = {
    "read English (LibriSpeech sample)": ("hf-internal-testing/librispeech_asr_dummy", "clean/validation-00000-of-00001.parquet", "text", "speaker_id"),
    "Indian English lectures (NPTEL sample)": ("skbose/indian-english-nptel-test", "data/test-00000-of-00054.parquet", "transcription", "speaker_name"),
}
ONES = "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split()
TENS = "_ _ twenty thirty forty fifty sixty seventy eighty ninety".split()
SYMBOLS = {"+": " plus ", "-": " minus ", "=": " equals ", "%": " percent "}


def spoken(number: int) -> str:
    if number < 20:
        return ONES[number]
    if number < 100:
        return TENS[number // 10] + (f" {ONES[number % 10]}" if number % 10 else "")
    if number < 1000:
        return f"{ONES[number // 100]} hundred" + (f" {spoken(number % 100)}" if number % 100 else "")
    return " ".join(ONES[int(d)] for d in str(number))


def words(text: str) -> list[str]:
    text = re.sub(r"(?<=[a-z])-(?=[a-z])", " ", text.lower()).replace("mr.", "mister").replace("mrs.", "missus")
    text = re.sub(r"[+=%]|(?<=\s)-(?=\s|\d)", lambda m: SYMBOLS[m[0]], text)
    text = re.sub(r"\d+", lambda m: f" {spoken(int(m[0]))} ", text)
    return re.sub(r"[^a-z' ]", " ", text).replace("'", "").split()


def errors(expected: list[str], heard: list[str]) -> int:
    row = list(range(len(heard) + 1))
    for i, a in enumerate(expected, 1):
        previous, row[0] = row[0], i
        for j, b in enumerate(heard, 1):
            previous, row[j] = row[j], min(row[j] + 1, row[j - 1] + 1, previous + (a != b))
    return row[-1]


def samples(repo: str, file: str, text: str, speaker: str) -> list[dict]:
    """Takes speakers in turn, so that one voice does not decide the result."""
    table = pq.read_table(hf_hub_download(repo, file, repo_type="dataset"), columns=["audio", text, speaker]).slice(0, 1000).to_pylist()
    queues: dict = {}
    for item in table:
        queues.setdefault(item[speaker], []).append(item)
    order = [q[i] for i in range(max(map(len, queues.values()))) for q in queues.values() if i < len(q)]
    return [{"audio": soundfile.read(io.BytesIO(x["audio"]["bytes"]), dtype="float32"), "text": x[text], "speaker": x[speaker]} for x in order[:COUNT]]


def measure(name: str) -> dict:
    start = time.perf_counter()
    model = WhisperModel(name, device="cpu", compute_type="int8", cpu_threads=4)
    report = {"loadSeconds": round(time.perf_counter() - start, 1)}
    for title, source in SETS.items():
        wrong = total = 0
        length = 0.0
        times = []
        data = samples(*source)
        for item in data:
            audio, rate = item["audio"]
            assert rate == 16_000
            start = time.perf_counter()
            segments, _ = model.transcribe(audio, language="en", beam_size=5, condition_on_previous_text=False)
            heard = words(" ".join(s.text for s in segments))
            times.append(time.perf_counter() - start)
            expected = words(item["text"])
            wrong += errors(expected, heard)
            total += len(expected)
            length += len(audio) / rate
        report[title] = {"clips": len(data), "speakers": len({d["speaker"] for d in data}), "words": total, "wordErrorRate": round(wrong / total, 3),
                         "audioSeconds": round(length), "secondsPerAudioSecond": round(sum(times) / length, 3), "medianClipSeconds": round(statistics.median(times), 2)}
    return report


if __name__ == "__main__":
    path = Path(__file__).parent.parent / "results/e11-speech.json"
    results = json.loads(path.read_text()) if path.exists() else {"hardware": "4 CPU cores, int8, beam 5"}
    for name in sys.argv[1:]:
        results[name] = measure(name)
        path.write_text(json.dumps(results, indent=2) + "\n")
        print(name, results[name])
