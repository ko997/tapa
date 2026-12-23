# 실제 지형(미국 티턴 산맥, USGS 3DEP 공개 고도 자료를 AWS Terrain Tiles로 받음)
import math, io, sys, os, subprocess, numpy as np
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
Z=13; LAT0,LAT1,LON0,LON1=43.55,44.12,-111.12,-110.45
def ll2p(lat,lon):
    n=256*2**Z; s=math.sin(math.radians(lat)); return (lon+180)/360*n,(.5-math.log((1+s)/(1-s))/(4*math.pi))*n
x0,y0=ll2p(LAT1,LON0); x1,y1=ll2p(LAT0,LON1); X0,Y0,X1,Y1=int(x0//256),int(y0//256),int(x1//256),int(y1//256)
def get(t):
    x,y=t; f=f'bake/dem/{Z}_{x}_{y}.png'
    if not os.path.exists(f): subprocess.run(['curl','-sf','-m','60','--retry','3','-o',f,f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{Z}/{x}/{y}.png'],check=True)
    a=np.asarray(Image.open(f).convert('RGB')).astype(np.float32); return t,a[...,0]*256+a[...,1]+a[...,2]/256-32768
if __name__=='__main__':
    T=[(x,y) for x in range(X0,X1+1) for y in range(Y0,Y1+1)]; print(len(T))
    H=np.zeros(((Y1-Y0+1)*256,(X1-X0+1)*256),np.float32)
    with ThreadPoolExecutor(12) as ex:
        for (x,y),a in ex.map(get,T): H[(y-Y0)*256:(y-Y0+1)*256,(x-X0)*256:(x-X0+1)*256]=a
    np.save('bake/dem.npy',H); print(H.shape,H.min(),H.max(),(X0*256,Y0*256))
