#!/bin/bash
set -euo pipefail
QT_ROOT="$PWD/build/qt-runtime"
QT_CONFIG=ios15-arm64-cpu-v2
verify_runtime() {
  xcrun nm -arch arm64 -gU "$QT_ROOT/libMNN.a" > "$QT_ROOT/defined-symbols.txt"
  for symbol in _MNNAddC4WithStride _MNNSoftmax; do
    if ! awk -v wanted="$symbol" '$NF == wanted { found=1 } END { exit !found }' "$QT_ROOT/defined-symbols.txt"; then
      echo "Missing ARM64 implementation: $symbol" >&2
      return 1
    fi
  done
  xcrun --sdk iphoneos clang++ -arch arm64 \
    -isysroot "$(xcrun --sdk iphoneos --show-sdk-path)" \
    -miphoneos-version-min=15.0 -std=c++17 -I"$QT_ROOT/include" \
    ios/qt/runtime-link-check.cpp "$QT_ROOT/libMNN.a" -o build/qt-mnn-link-check
}
if test -s "$QT_ROOT/libMNN.a" && test -s "$QT_ROOT/include/MNN/Interpreter.hpp" && \
   test -s "$QT_ROOT/MNN-LICENSE.txt" && test -f "$QT_ROOT/config.txt" && test "$(cat "$QT_ROOT/config.txt")" = "$QT_CONFIG"; then
  verify_runtime
  exit 0
fi
QT_SOURCE="$PWD/build/qt-mnn-source"
git clone --depth 1 --filter=blob:none --sparse --branch 3.6.2 https://github.com/alibaba/MNN.git "$QT_SOURCE"
test "$(git -C "$QT_SOURCE" rev-parse HEAD)" = "7e3c6fb5225d3ccf22807ee641332669df34650d"
git -C "$QT_SOURCE" sparse-checkout set include source schema/current express cmake 3rd_party tools/audio tools/converter
cmake -S "$QT_SOURCE" -B build/qt-mnn-build \
  -DCMAKE_SYSTEM_NAME=iOS -DCMAKE_SYSTEM_PROCESSOR=aarch64 -DARCHS=arm64 \
  -DCMAKE_OSX_SYSROOT="$(xcrun --sdk iphoneos --show-sdk-path)" \
  -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=15.0 -DCMAKE_BUILD_TYPE=Release \
  -DMNN_BUILD_SHARED_LIBS=OFF -DMNN_SEP_BUILD=OFF -DMNN_BUILD_TOOLS=OFF \
  -DMNN_BUILD_DEMO=OFF -DMNN_BUILD_TEST=OFF -DMNN_BUILD_BENCHMARK=OFF \
  -DMNN_BUILD_PROTOBUFFER=OFF -DMNN_METAL=OFF -DMNN_ARM82=OFF -DMNN_SME2=OFF
cmake --build build/qt-mnn-build --target MNN -j 3
mkdir -p "$QT_ROOT"
cp build/qt-mnn-build/libMNN.a "$QT_ROOT/libMNN.a"
cp -R "$QT_SOURCE/include" "$QT_ROOT/include"
cp "$QT_SOURCE/LICENSE.txt" "$QT_ROOT/MNN-LICENSE.txt"
verify_runtime
echo "$QT_CONFIG" > "$QT_ROOT/config.txt"
