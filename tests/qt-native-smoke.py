"""Exercise native QT against pinned public assets without bundling those assets.

Run with Python 3.12 + MNN==3.6.2, sentencepiece==0.2.3, protobuf and numpy.
The Linux wheel uses the old libstdc++ ABI; this does not affect the iOS build.
"""
import ctypes
import hashlib
import os
from pathlib import Path
import random
import struct
import subprocess
import sys
import tempfile
import urllib.request
import zipfile

ROOT = Path(__file__).resolve().parents[1]
TEMP = Path(os.environ.get("QT_TEST_ROOT", tempfile.gettempdir() + "/hbook-qt-native-check"))
TEMP.mkdir(parents=True, exist_ok=True)
MODEL_HASH = "d16ecc049b5d6d480fd748cdc1cf5065a2c8377b3f86097629b9a958c9712cc3"
DICT_HASH = "be864ceefd07e0379bd1d26af9f4808fc9a01cfe7a3ac795eaa9a8e4b5219adc"


def asset(url, digest, name):
    path = TEMP / (name + ".zip")
    if not path.exists():
        urllib.request.urlretrieve(url, path)
    assert hashlib.sha256(path.read_bytes()).hexdigest() == digest, "Upstream QT asset changed"
    folder = TEMP / name
    folder.mkdir(exist_ok=True)
    with zipfile.ZipFile(path) as archive:
        for entry in archive.infolist():
            assert Path(entry.filename).name == entry.filename and not entry.is_dir()
            (folder / entry.filename).write_bytes(archive.read(entry))
    return folder


model = asset("https://github.com/Darkrai9x/vbook-settings/releases/download/qt-ai/qtai_model.zip", MODEL_HASH, "model")
dictionary = asset("https://raw.githubusercontent.com/Darkrai9x/vbook-settings/6d3626051f7fb67c7d51b34bbe8611eaa62bd00e/translate2.zip", DICT_HASH, "dictionary")
headers = Path(os.environ.get("QT_MNN_HEADERS", str(TEMP / "MNN")))
if not (headers / "include/MNN/Interpreter.hpp").exists():
    subprocess.run(["git", "clone", "--depth", "1", "--filter=blob:none", "--sparse", "--branch", "3.6.2", "https://github.com/alibaba/MNN.git", str(headers)], check=True)
    subprocess.run(["git", "-C", str(headers), "sparse-checkout", "set", "include"], check=True)
assert subprocess.check_output(["git", "-C", str(headers), "rev-parse", "HEAD"], text=True).strip() == "7e3c6fb5225d3ccf22807ee641332669df34650d"

# Remove the wheel's accidental executable-stack requirement, not OS protection.
wheel_root = Path(__import__("importlib.util", fromlist=["find_spec"]).find_spec("_mnncengine").origin)
binary = bytearray(wheel_root.read_bytes())
assert binary[:6] == b"\x7fELF\x02\x01"
offset = struct.unpack_from("<Q", binary, 32)[0]
size, count = struct.unpack_from("<HH", binary, 54)
for i in range(count):
    position = offset + i * size
    kind, flags = struct.unpack_from("<II", binary, position)
    if kind == 0x6474E551:
        struct.pack_into("<I", binary, position + 4, flags & ~1)
wheel_root.write_bytes(binary)
import MNN  # noqa: E402
import sentencepiece as sp  # noqa: E402
from sentencepiece import sentencepiece_model_pb2 as pb  # noqa: E402

tokenizer = pb.ModelProto()
for line in (model / "src_pieces.txt").read_text().splitlines():
    text, score, kind = line.split("\t")
    piece = tokenizer.pieces.add()
    piece.piece, piece.score, piece.type = text, float(score), int(kind)
for text in (model / "vocab.txt").read_text().splitlines()[24000:24006]:
    piece = tokenizer.pieces.add()
    piece.piece, piece.score, piece.type = text, 0, 4
tokenizer.trainer_spec.model_type = pb.TrainerSpec.UNIGRAM
tokenizer.trainer_spec.vocab_size = len(tokenizer.pieces)
tokenizer.trainer_spec.byte_fallback = True
tokenizer.trainer_spec.unk_id = 3
tokenizer.trainer_spec.bos_id = 1
tokenizer.trainer_spec.eos_id = 2
tokenizer.trainer_spec.pad_id = 0
normalizer = sp.SentencePieceNormalizer(rule_tsv=str(model / "norm.tsv"))
tokenizer.normalizer_spec.ParseFromString(normalizer.serialized_normalizer_spec())
tokenizer.normalizer_spec.add_dummy_prefix = True
tokenizer.normalizer_spec.remove_extra_whitespaces = True
tokenizer.normalizer_spec.escape_whitespaces = True
reference = sp.SentencePieceProcessor(model_proto=tokenizer.SerializeToString())

exe = TEMP / "tokenizer-check"
subprocess.run(["g++", "-std=c++17", "-O2", str(ROOT / "tests/qt-native-tokenizer.cpp"), "-o", str(exe)], check=True)
hv = (dictionary / "HV.dic").read_bytes()
n = struct.unpack_from(">I", hv)[0]
cases = ["今天天气很好。", "秦铮看着曦辉LY2-01机甲。", "ＡＢＣ１２３　测试", "😀𧔜铮", "a\tb", "<NL>", "[N1]看着[N2]机甲。", "[N1][N2][N3][N4][N5][N6]"]
cases += random.Random(41).sample(hv[4:].decode().split("\n")[n:], 1000)
result = subprocess.run([str(exe), str(model)], input="\n".join(cases)+"\n", text=True, capture_output=True, check=True)
rows = result.stdout.splitlines()
assert len(rows) == len(cases)
for source, row in zip(cases, rows):
    got = [int(x) for x in row.split(",") if x]
    assert got == reference.encode(source), (source, got, reference.encode(source))
print("Native tokenizer matches SentencePiece:", len(cases), "cases", flush=True)

exe = TEMP / "dictionary-check"
subprocess.run(["g++", "-std=c++17", "-O2", str(ROOT / "tests/qt-native-dictionary.cpp"), "-o", str(exe)], check=True)
subprocess.run([str(exe), str(dictionary)], check=True)
shared = TEMP / "pipeline-check.so"
subprocess.run(["g++", "-std=c++17", "-O2", "-shared", "-fPIC", "-D_GLIBCXX_USE_CXX11_ABI=0", "-I"+str(headers / "include"), str(ROOT / "tests/qt-native-pipeline.cpp"), str(wheel_root), "-Wl,-rpath,"+str(wheel_root.parent), "-o", str(shared)], check=True)
library = ctypes.CDLL(str(shared))
library.qtPipelineSmoke.argtypes = [ctypes.c_char_p, ctypes.c_char_p]
assert library.qtPipelineSmoke(os.fsencode(model), os.fsencode(dictionary)) == 0
