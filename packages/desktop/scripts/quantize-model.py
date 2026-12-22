"""Make the embedding model Aleph ships, from the full-precision ONNX file.

The int8 file published beside the model (`onnx/model_quantized.onnx`)
quantizes activations to 8 bits as well as weights. On x64 CPUs without
VNNI (AMD Zen 3 and older, many Intel chips) ONNX Runtime's int8 kernels
overflow on it, and every text comes out as nearly the same vector: every
cosine 0.999, so a search by meaning returns noise (macedotavares/aleph#3).

This file quantizes the weights only, and activations stay float, so no
CPU's int8 kernels touch them: the matrix multiplications' weights in 8-bit
blocks of 32 (MatMulNBits), then the token embedding table in 4-bit blocks
of 32 (GatherBlockQuantized). It ranks as the float model does and is
smaller than the int8 file: 75 MB against 98.

The output is the same bytes on every run, so the SHA-256 in
scripts/fetch-model.mjs checks a file anyone can make again:

    uvx --with onnxruntime==1.32.0 --with onnx==1.24.0 --with onnx_ir==1.2.0 \\
        python scripts/quantize-model.py <model.onnx> <out.onnx>

where <model.onnx> is `onnx/model.onnx` of the revision fetch-model.mjs pins.
"""

import sys

import onnx
from onnxruntime.quantization.matmul_nbits_quantizer import (
    DefaultWeightOnlyQuantConfig,
    MatMulNBitsQuantizer,
)


def weight_only(model, bits, op, axis):
    config = DefaultWeightOnlyQuantConfig(
        block_size=32,
        is_symmetric=True,
        bits=bits,
        op_types_to_quantize=(op,),
        quant_axes=((op, axis),),
    )
    quantizer = MatMulNBitsQuantizer(model, algo_config=config)
    quantizer.process()
    return quantizer.model.model


def main(source, target):
    model = weight_only(onnx.load(source), 8, "MatMul", 0)
    model = weight_only(model, 4, "Gather", 1)
    onnx.save(model, target)


if __name__ == "__main__":
    if len(sys.argv) != 3:
        sys.exit("usage: quantize-model.py <model.onnx> <out.onnx>")
    main(sys.argv[1], sys.argv[2])
