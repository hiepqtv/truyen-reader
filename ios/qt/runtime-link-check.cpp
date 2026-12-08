#include <MNN/Interpreter.hpp>
#include <memory>

// Cross-link only: catch missing iPhone kernels before caching the runtime.
int main(int argc, char **argv) {
    if (argc != 2) return 0;
    std::unique_ptr<MNN::Interpreter> model(MNN::Interpreter::createFromFile(argv[1]));
    if (!model) return 1;
    MNN::ScheduleConfig config;
    config.type = MNN_FORWARD_CPU;
    config.numThread = 2;
    return model->createSession(config) ? 0 : 1;
}
