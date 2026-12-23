import numpy as np, numba as nb, math
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom
from scipy.spatial import cKDTree
S=1024; R=np.random.default_rng(3)
def vn(f,seed):
    g=np.random.default_rng(seed).random((f,f));return zoom(g,S/f,order=3,mode='grid-wrap',grid_mode=True)
def fb(f,o,seed,p=.5):
    a=1;r=0;t=0
    for k in range(o):
        if f*2**k>S:break
        r=r+a*(vn(f*2**k,seed+k)-.5);t+=a;a*=p
    return r/t*2
def g(a,s):return gaussian_filter(a,s,mode='wrap')
yy,xx=np.mgrid[0:S,0:S]
def norm(h,k):
    dx=(np.roll(h,-1,1)-np.roll(h,1,1))*k;dy=(np.roll(h,-1,0)-np.roll(h,1,0))*k
    l=np.sqrt(1+dx*dx+dy*dy);return -dx/l,dy/l
def save(n,al,h,k):
    nx,ny=norm(h,k);im=np.stack([al,nx*.5+.5,ny*.5+.5],-1)
    Image.fromarray((im.clip(0,1)*255).astype(np.uint8)).save(f'assets/{n}.jpg',quality=90,subsampling=0)
    l=(nx*.5+ny*.5+.72).clip(0,1.3)*al;return l
# cast
fine=g(R.random((S,S)),.8);fine=(fine-fine.mean())/fine.std()
al=.60+.10*fb(3,6,1)+.07*fb(12,5,20)+.012*fine
al+= -.05*np.clip(fb(5,4,60),0,1)
h=.25*fb(24,5,40)+.012*fine
pores=np.zeros((S,S))
n=420;p=R.random((n,2))*S;rad=np.exp(R.normal(.75,.55,n)).clip(1.,8)
for (x,y),r in zip(p,rad):
    q=int(r*3+3);X=(np.arange(int(x)-q,int(x)+q));Y=(np.arange(int(y)-q,int(y)+q))
    dx=X[None]-x;dy=(Y[:,None]-y)*R.uniform(.75,1.2);d=np.sqrt(dx*dx+dy*dy)+r*(.14*np.sin(np.arctan2(dy,dx+1e-6)*2+x*7)+.10*np.sin(np.arctan2(dy,dx+1e-6)*3+y*5))
    m=1/(1+np.exp((d-r)*2.2));ix=np.ix_(Y%S,X%S);pores[ix]=np.maximum(pores[ix],m)
h-=pores*1.6;al*=1-.55*pores
al+=.04*np.clip(g(pores,6)*4,0,1)
A=save('cast',al,h,1.6)
# fracture
def pts(n,s):
    p=np.random.default_rng(s).random((n,2));P=np.concatenate([p+[a,b] for a in(-1,0,1) for b in(-1,0,1)]);return P,np.tile(np.arange(n),9)
q=np.stack([xx,yy],-1).reshape(-1,2)/S+np.stack([fb(8,4,90),fb(8,4,95)],-1).reshape(-1,2)*.012
h=.9*fb(6,8,70,.62)+.35*fb(40,5,77,.7);al=.70+.12*fb(5,6,80)+.10*fb(60,4,84,.8);h0=h.copy()
used=np.zeros((S,S))
wob=(np.stack([fb(20,4,190),fb(20,4,195)],-1).reshape(-1,2)*.010)
for n,s,amp in((70,11,1.25),(360,12,.75),(2000,13,.35)):
    P,I=pts(n,s);d,i=cKDTree(P).query(q+wob,k=2,workers=-1);edge=(d[:,1]-d[:,0])*.5*math.sqrt(n);i=I[i[:,0]];rr=np.random.default_rng(s+50)
    lo=rr.uniform(.05,.22,n)[i];on=(rr.random(n)<(.55 if n<400 else .4))[i]
    t=(np.clip((edge-lo)/.20,0,1)*on).reshape(S,S)*(used<.02);used=np.maximum(used,g((t>0).astype(float),2))
    prof=np.sqrt(np.clip(1-(1-t)**2,0,1));m=np.clip(t*4,0,1)
    sgn=np.where(rr.random(n)<.7,1,-.7)[i].reshape(S,S);ton=rr.normal(.56,.12,n)[i].reshape(S,S)
    tx=rr.normal(0,1,n)[i].reshape(S,S);ty=rr.normal(0,1,n)[i].reshape(S,S)
    c=np.stack([(q[:,0]-P[:,0][0]*0),q[:,1]],-1).reshape(S,S,2);cc=P[:n][i].reshape(S,S,2);dl=(c-cc+.5)%1-.5
    h=h*(1-m*.6)+sgn*prof*amp*m+(dl[...,0]*tx+dl[...,1]*ty)*m*math.sqrt(n)*.35*amp
    al=al*(1-m*.6)+ton*m*.6
    rim=np.clip(t*6,0,1)*(1-np.clip(t*2.4,0,1));al*=1-.25*rim
occ=np.clip((g(h,7)-h)*.35,-.1,.35);al*=1-occ
B=save('frac',al,h,2.6)
Image.fromarray((np.concatenate([A,B],1).clip(0,1)*255).astype(np.uint8)).save('shots/mats.png')
# puffs ---------------------------------------------------
P=256
def n3(f,seed):
    a=np.random.default_rng(seed).random((f,)*3);return zoom(a,64/f,order=3,mode='grid-wrap',grid_mode=True)
V=sum(n3(f,f)*w for f,w in((4,.5),(8,.27),(16,.16),(32,.1)));V=(V-V.mean())/V.std()
@nb.njit(parallel=True,fastmath=True)
def puff(V,off,P):
    o=np.zeros((P,P,3));
    def D(x,y,z):
        r=math.sqrt(x*x+y*y+z*z)
        if r>1:return 0.
        i=(x*20+off)*1.;j=y*20+off*1.7;k=z*20+off*.6;a=int(math.floor(i));b=int(math.floor(j));c=int(math.floor(k));u=i-a;v=j-b;w=k-c
        s=0.
        for m in range(8):
            A=m&1;B=(m>>1)&1;C=m>>2;s+=V[(a+A)%64,(b+B)%64,(c+C)%64]*(u if A else 1-u)*(v if B else 1-v)*(w if C else 1-w)
        return max(0.,(1-r)*1.7-.45+s*.34)*min(1.,(1-r)*3.5)
    for y in nb.prange(P):
        for x in range(P):
            X=(x+.5)/P*2-1;Y=1-(y+.5)/P*2;T=1.;a=b=0.
            for s in range(64):
                Z=1-(s+.5)/32;d=D(X,Y,Z)
                if d<=0:continue
                e=math.exp(-d*.3);l1=l2=0.
                for q in range(1,6):l1+=D(X,Y+q*.13,Z);l2+=D(X-q*.13,Y+q*.02,Z)
                a+=T*(1-e)*math.exp(-l1*.42);b+=T*(1-e)*math.exp(-l2*.42);T*=e
            w=max(1-T,1e-4);o[y,x,0]=1-T;o[y,x,1]=a/w;o[y,x,2]=b/w
    return o
at=np.zeros((P*2,P*2,3))
for i in range(4):at[(i//2)*P:(i//2+1)*P,(i%2)*P:(i%2+1)*P]=puff(V,i*13.7+3,P)
edge=np.clip(at[...,0],0,1)
Image.fromarray((at.clip(0,1)*255).astype(np.uint8)).save('assets/puff.png')
Image.fromarray(((edge*(at[...,1]*.6+at[...,2]*.4)).clip(0,1)*255).astype(np.uint8)).save('shots/puff.png')
