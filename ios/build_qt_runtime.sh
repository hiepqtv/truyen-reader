#!/bin/bash
set -euo pipefail
QT_ROOT="$PWD/build/qt-runtime"
if test -s "$QT_ROOT/libMNN.a" && test -s "$QT_ROOT/include/MNN/Interpreter.hpp"; then
  exit 0
fi
QT_SOURCE="$PWD/build/qt-mnn-source"
git clone --depth 1 --filter=blob:none --sparse --branch 3.6.2 https://github.com/alibaba/MNN.git "$QT_SOURCE"
test "$(git -C "$QT_SOURCE" rev-parse HEAD)" = "7e3c6fb5225d3ccf22807ee641332669df34650d"
git -C "$QT_SOURCE" sparse-checkout set include source schema/current express cmake 3rd_party tools/audio tools/converter
cmake -S "$QT_SOURCE" -B build/qt-mnn-build \
  -DCMAKE_SYSTEM_NAME=iOS -DCMAKE_OSX_SYSROOT="$(xcrun --sdk iphoneos --show-sdk-path)" \
  -DCMAKE_OSX_ARCHITECTURES=arm64 -DCMAKE_OSX_DEPLOYMENT_TARGET=15.0 -DCMAKE_BUILD_TYPE=Release \
  -DMNN_BUILD_SHARED_LIBS=OFF -DMNN_SEP_BUILD=OFF -DMNN_BUILD_TOOLS=OFF \
  -DMNN_BUILD_DEMO=OFF -DMNN_BUILD_TEST=OFF -DMNN_BUILD_BENCHMARK=OFF \
  -DMNN_BUILD_PROTOBUFFER=OFF -DMNN_METAL=OFF -DMNN_ARM82=OFF -DMNN_SME2=OFF
cmake --build build/qt-mnn-build --target MNN -j 3
mkdir -p "$QT_ROOT"
cp build/qt-mnn-build/libMNN.a "$QT_ROOT/libMNN.a"
cp -R "$QT_SOURCE/include" "$QT_ROOT/include"
cp "$QT_SOURCE/LICENSE.txt" "$QT_ROOT/MNN-LICENSE.txt"
