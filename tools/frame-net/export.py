import torch,sys,numpy as np; from net import Net
n=Net(); n.load_state_dict(torch.load(sys.argv[1])['ema']); n.eval(); x=torch.zeros(1,3,240,384)
torch.onnx.export(n,x,sys.argv[2],input_names=['x'],output_names=['m','k'],opset_version=17,dynamo=False)
import os; print(os.path.getsize(sys.argv[2])/1e6,'MB')
