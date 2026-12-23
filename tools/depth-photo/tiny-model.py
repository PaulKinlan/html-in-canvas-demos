#!/usr/bin/env python3
# python3 tools/depth-photo/tiny-model.py   (needs the onnx package: pip install onnx)
#
# Writes public/depth-photo/tiny.onnx, a tiny model for the live checks on /depth-photo/:
# y = x * 2 + 1 on a float32 tensor of 1 by 64 by 64. The checks use it to ask whether ONNX
# Runtime Web runs on the page's own WebGPU device, without downloading the 27 MB depth model.
import os
import onnx
from onnx import helper, TensorProto

two = helper.make_tensor('two', TensorProto.FLOAT, [1], [2.0])
one = helper.make_tensor('one', TensorProto.FLOAT, [1], [1.0])
graph = helper.make_graph(
    [helper.make_node('Mul', ['x', 'two'], ['t']), helper.make_node('Add', ['t', 'one'], ['y'])],
    'tiny',
    [helper.make_tensor_value_info('x', TensorProto.FLOAT, [1, 64, 64])],
    [helper.make_tensor_value_info('y', TensorProto.FLOAT, [1, 64, 64])],
    initializer=[two, one],
)
model = helper.make_model(graph, opset_imports=[helper.make_opsetid('', 13)])
model.ir_version = 8
out = os.path.join(os.path.dirname(__file__), '../../public/depth-photo/tiny.onnx')
onnx.save(model, out)
print('wrote', os.path.normpath(out), os.path.getsize(out), 'bytes')
