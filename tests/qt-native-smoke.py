"""Exercise native QT against pinned public assets without bundling those assets.

Run with Python 3.12 + sentencepiece==0.2.3 and protobuf; CMake and a C++ compiler.
Inference links a source-built static runtime, never private Python extension symbols.
"""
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
subprocess.run(["git", "-C", str(headers), "sparse-checkout", "set", "include", "source", "schema/current", "express", "cmake", "3rd_party", "tools/audio", "tools/converter"], check=True)
assert subprocess.check_output(["git", "-C", str(headers), "rev-parse", "HEAD"], text=True).strip() == "7e3c6fb5225d3ccf22807ee641332669df34650d"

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
build = TEMP / "mnn-static"
cmake = os.environ.get("CMAKE_COMMAND", "cmake")
log = TEMP / "mnn-build.log"
print("Build independent static MNN runtime", flush=True)
with log.open("w") as output:
    try:
        subprocess.run([cmake, "-S", str(headers), "-B", str(build), "-DCMAKE_BUILD_TYPE=Release", "-DMNN_BUILD_SHARED_LIBS=OFF", "-DMNN_SEP_BUILD=OFF", "-DMNN_BUILD_TOOLS=OFF", "-DMNN_BUILD_TEST=OFF", "-DMNN_BUILD_DEMO=OFF", "-DMNN_BUILD_PROTOBUFFER=OFF", "-DMNN_ARM82=OFF", "-DMNN_SME2=OFF"], stdout=output, stderr=subprocess.STDOUT, check=True)
        subprocess.run([cmake, "--build", str(build), "--target", "MNN", "-j", "3"], stdout=output, stderr=subprocess.STDOUT, check=True)
    except subprocess.CalledProcessError:
        print(log.read_text()[-12000:])
        raise
exe = TEMP / "pipeline-check"
subprocess.run(["g++", "-std=c++17", "-O2", "-g", "-rdynamic", "-DHBOOK_QT_TRACE", "-I"+str(headers / "include"), str(ROOT / "tests/qt-native-main.cpp"), str(build / "libMNN.a"), "-pthread", "-ldl", "-o", str(exe)], check=True)
result = subprocess.run([str(exe), str(model), str(dictionary)], text=True, capture_output=True)
print(result.stdout, flush=True)
if result.returncode:
    print(result.stderr[-16000:], flush=True)
    raise RuntimeError("Native QT pipeline failed: " + str(result.returncode))
