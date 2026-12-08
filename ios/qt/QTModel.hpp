#pragma once
#include "QTText.hpp"
#include <MNN/Interpreter.hpp>
#include <MNN/Tensor.hpp>
#include <atomic>
#include <cstring>
#include <memory>

namespace hbookqt {
struct Array {std::vector<int> shape;std::vector<float> floats;std::vector<int32_t> ints;};
class Network {
    std::unique_ptr<MNN::Interpreter> net;MNN::Session *session=nullptr;
public:
    explicit Network(const std::string &path):net(MNN::Interpreter::createFromFile(path.c_str())){
        if(!net)throw std::runtime_error("Cannot load QT model.");MNN::ScheduleConfig config;config.numThread=2;config.type=MNN_FORWARD_CPU;
        session=net->createSession(config);if(!session)throw std::runtime_error("Cannot create QT session.");
    }
    std::map<std::string,Array> run(std::map<std::string,Array> &inputs){
        for(auto &item:inputs){auto t=net->getSessionInput(session,item.first.c_str());if(!t)throw std::runtime_error("Missing model input.");net->resizeTensor(t,item.second.shape);}
        net->resizeSession(session);
        for(auto &item:inputs){auto &a=item.second;auto t=net->getSessionInput(session,item.first.c_str());
            bool integer=!a.ints.empty();auto type=integer?halide_type_of<int32_t>():halide_type_of<float>();
            if(t->getType().code!=type.code||t->getType().bits!=type.bits)throw std::runtime_error("QT tensor type mismatch.");
            size_t count=1;for(auto dim:a.shape){if(dim<0)throw std::runtime_error("Invalid QT input shape.");count*=size_t(dim);}
            if(count!=(integer?a.ints.size():a.floats.size()))throw std::runtime_error("QT input shape mismatch.");
            // Empty KV caches describe a new sentence. There is no host payload
            // to copy; MNN's packed-layout copy can otherwise dereference null.
            if(!count)continue;
            // Use MNN-owned, aligned storage for nonempty host inputs.
            std::unique_ptr<MNN::Tensor> host(MNN::Tensor::create(a.shape,type,nullptr,MNN::Tensor::CAFFE));
            std::memcpy(host->host<void>(),integer?(void*)a.ints.data():(void*)a.floats.data(),count*4);
            t->copyFromHostTensor(host.get());}
        if(net->runSession(session)!=MNN::NO_ERROR)throw std::runtime_error("QT inference failed.");
        std::map<std::string,Array> out;
        for(auto &item:net->getSessionOutputAll(session)){auto t=item.second;std::unique_ptr<MNN::Tensor> host(new MNN::Tensor(t,MNN::Tensor::CAFFE));
            t->copyToHostTensor(host.get());Array a;a.shape=host->shape();auto n=host->elementSize();if(n<0||n>8*1024*1024)throw std::runtime_error("Invalid QT tensor size.");
            a.floats.assign(host->host<float>(),host->host<float>()+n);out[item.first]=std::move(a);}
        return out;
    }
};
inline float half(uint16_t x){int sign=(x&0x8000)?-1:1;int exp=(x>>10)&31;int mant=x&1023;
    if(exp==31)return std::numeric_limits<float>::quiet_NaN();return sign*std::ldexp(exp?1.f+mant/1024.f:mant/1024.f,exp?exp-15:-14);}
class Model {
    Tokenizer tokenizer;Network encoder,decoder;std::vector<float> embeddings;std::vector<int> shortlist;
    Array embed(const std::vector<int> &ids){Array a;a.shape={1,int(ids.size()),576};a.floats.reserve(ids.size()*576);for(int id:ids){if(id<0||id>=24009)throw std::runtime_error("Invalid model ID.");a.floats.insert(a.floats.end(),embeddings.begin()+id*576,embeddings.begin()+(id+1)*576);}return a;}
public:
    explicit Model(const std::string &folder):tokenizer(folder),encoder(folder+"/enc.mnn"),decoder(folder+"/dec.mnn"){
        auto weights=file(folder+"/emb.bin"),scales=file(folder+"/emb_scale.bin"),shorts=file(folder+"/short.bin");
        if(weights.size()!=24009*576||scales.size()!=24009*2||shorts.size()%4)throw std::runtime_error("Invalid embedding files.");
        embeddings.resize(weights.size());for(int i=0;i<24009;i++){float scale=half(uint8_t(scales[2*i])|(uint16_t(uint8_t(scales[2*i+1]))<<8));if(!std::isfinite(scale))throw std::runtime_error("Invalid embedding scale.");
            for(int j=0;j<576;j++)embeddings[i*576+j]=int8_t(weights[i*576+j])*scale;}
        for(size_t i=0;i<shorts.size();i+=4){uint32_t id=uint8_t(shorts[i])|(uint32_t(uint8_t(shorts[i+1]))<<8)|(uint32_t(uint8_t(shorts[i+2]))<<16)|(uint32_t(uint8_t(shorts[i+3]))<<24);
            if(id>=24009)throw std::runtime_error("Invalid vocabulary projection.");shortlist.push_back(int(id));}
    }
    size_t tokenCount(const std::string &s)const{return tokenizer.encode(s).size()+2;}
    std::string translate(const std::string &s,const std::string &style,const std::atomic<bool> &cancel){
        auto ids=tokenizer.encode(s);ids.insert(ids.begin(),tokenizer.styleID(style));ids.push_back(2);if(ids.size()>256)throw std::runtime_error("QT sentence exceeds token limit.");
        std::map<std::string,Array> encInput;encInput["emb"]=embed(ids);encInput["mask"]={{1,int(ids.size())},{},std::vector<int32_t>(ids.size(),1)};
        auto enc=encoder.run(encInput);std::map<std::string,Array> input;
        input["enc_mask"]=encInput["mask"];
        for(int i=0;i<2;i++)for(auto prefix:{"xk","xv"})input[std::string(prefix)+std::to_string(i)]=std::move(enc.at(std::string(prefix)+std::to_string(i)));
        for(int i=0;i<2;i++)for(auto prefix:{"ck","cv"})input[std::string(prefix)+std::to_string(i)]={{1,8,0,72},{},{}};
        int token=0;std::vector<int> generated;
        // Bound sentence work and cache growth; never return a LENGTH result as complete.
        int maxNew=std::min(256,std::max(32,int(ids.size()*4+24)));
        for(int pos=0;pos<maxNew;pos++){
#if defined(HBOOK_QT_TRACE)
            fprintf(stderr,"QT decode step %d, source tokens %zu\n",pos,ids.size());
#endif
            if(cancel.load())throw std::runtime_error("QT cancelled.");input["tok"]=embed({token});input["pos"]={{1},{},{pos}};
            auto result=decoder.run(input);auto &logits=result.at("logits").floats;if(logits.size()!=shortlist.size())throw std::runtime_error("Model projection mismatch.");
            float best=-std::numeric_limits<float>::infinity();int chosen=-1;
            for(size_t i=0;i<logits.size();i++){float score=logits[i];if(std::find(generated.begin(),generated.end(),shortlist[i])!=generated.end())score=score>0?score/1.05f:score*1.05f;
                if(std::isfinite(score)&&score>best){best=score;chosen=int(i);}}
            if(chosen<0)throw std::runtime_error("Invalid model output.");token=shortlist[chosen];
            if(token==2){auto out=tokenizer.decode(generated);size_t at=0;while(at<out.size())codepoint(out,at);return out;}
            generated.push_back(token);
            for(int i=0;i<2;i++){auto id=std::to_string(i);input["ck"+id]=std::move(result.at("nk"+id));input["cv"+id]=std::move(result.at("nv"+id));}
        }
        throw std::runtime_error("QT output did not finish.");
    }
};
}
