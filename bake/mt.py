# 실제 고도 자료를 카메라 좌표계로 옮기고 광선으로 훑는다
import math, numpy as np, numba as nb
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from dem import ll2p, Z, X0, Y0
CS=10.; XR=24000.; ZR=26000.
def frame(lat,lon,head,mirror=False,cs=CS,exag=1.):
    D=np.load('bake/dem.npy',mmap_mode='r'); px,py=ll2p(lat,lon); px-=X0*256;py-=Y0*256
    mpp=156543.034*math.cos(math.radians(lat))/2**Z; a=math.radians(head)
    nx=int(2*XR/cs);nz=int(ZR/cs); x=(np.arange(nx)*cs-XR)*(-1 if mirror else 1); z=np.arange(nz)*cs
    X,Zz=np.meshgrid(x,z); E=X*math.cos(a)+Zz*math.sin(a); Nn=-X*math.sin(a)+Zz*math.cos(a)
    from scipy.ndimage import map_coordinates
    lvl=float(D[int(py),int(px)])
    return (map_coordinates(np.asarray(D),[py-Nn/mpp,px+E/mpp],order=1,mode='constant',cval=lvl).astype(np.float32)-lvl)*exag,lvl
@nb.njit(fastmath=True)
def h1(a,b,c):
    v=math.sin(a*127.1+b*311.7+c*74.7)*43758.5453; return v-math.floor(v)
@nb.njit(fastmath=True)
def tree(x,z,d):   # 침엽수 한 그루씩: 원뿔을 흩뿌린 높이
    C=7.; a=math.floor(x/C); b=math.floor(z/C); m=0.
    for i in (-1,0,1):
        for j in (-1,0,1):
            p=a+i;q=b+j
            if h1(p,q,1.)>d: continue
            dx=x-(p+h1(p,q,2.))*C; dz=z-(q+h1(p,q,3.))*C; r=math.sqrt(dx*dx+dz*dz); H=9.+17.*h1(p,q,4.)**1.5; R=H*.19+.8
            if r<R:
                y=H*(1-r/R); m=max(m,y)
    return m
@nb.njit(parallel=True,fastmath=True)
def cast(h,fo,cs,XR,W,H,az0,az1,el0,el1,sun,t0,tmax,eye):
    o=np.zeros((H,W,5),np.float32);nz,nx=h.shape
    for px in nb.prange(W):
        az=az0+(az1-az0)*(px+.5)/W;sx=math.sin(az);cz=math.cos(az);t=t0;row=H-1
        while t<tmax and row>=0:
            x=sx*t;z=cz*t;u=(x+XR)/cs;v=z/cs
            if u<1 or v<1 or u>=nx-2 or v>=nz-2:break
            i=int(u);j=int(v);p=u-i;q=v-j
            y=h[j,i]*(1-p)*(1-q)+h[j,i+1]*p*(1-q)+h[j+1,i]*(1-p)*q+h[j+1,i+1]*p*q
            if t<7000. and fo[j,i]>.05: y+=tree(x,z,fo[j,i]*.75)
            e=math.atan2(y-eye,t)
            while row>=0:
                er=el1+(el0-el1)*(row+.5)/H
                if er>e:break
                o[row,px,0]=t;o[row,px,1]=u;o[row,px,2]=v;o[row,px,3]=y;s=1.;st=cs*2.
                for _ in range(110):
                    st+=cs*1.3+st*.03
                    uu=(x+sun[0]*st+XR)/cs;vv=(z-sun[2]*st)/cs;yy=y+sun[1]*st+3
                    if uu<1 or vv<1 or uu>=nx-2 or vv>=nz-2 or yy>2400:break
                    s=min(s,max(0.,.5+(yy-h[int(vv),int(uu)])/(st*.05+10)))
                    if s<=0:break
                o[row,px,4]=s;row-=1
            t+=2.5 if t<7000. and fo[min(nz-1,j),min(nx-1,i)]>.05 else max(5.,t*.0009)
    return o
if __name__=='__main__':
    from PIL import Image
    C=[(43.86,-110.655,262),(43.835,-110.69,255),(43.90,-110.67,235),(43.88,-110.66,245),(43.755,-110.725,275),(43.92,-110.67,215)]
    out=[]
    for la,lo,hd in C:
        h,l=frame(la,lo,hd,cs=30.);print(la,lo,l,h.max())
        A=math.radians(75);o=cast(h,h*0,30.,XR,1600,260,-A,A,0.,math.radians(24),np.array([-.4,.3,-.8]),600.,25500.,2.)
        g=np.where(o[...,0]>0,1-np.exp(-o[...,0]/12000.),1.);out.append(np.repeat(g[...,None],3,2));out.append(np.zeros((6,1600,3)))
    Image.fromarray((np.concatenate(out)*255).astype(np.uint8)).save('shots/mt.png')
