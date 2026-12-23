import numpy as np, numba as nb, sys, math, time
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom
rng=np.random.default_rng(7)
N=128
def tile_noise(freq,seed):
    r=np.random.default_rng(seed); g=r.random((freq,)*3)
    x=np.arange(N)/N*freq; i=x.astype(int); f=x-i; f=f*f*f*(f*(f*6-15)+10); j=(i+1)%freq
    def ax(a,axis):
        s=[1,1,1]; s[axis]=N
        return np.take(a,i,axis)*(1-f.reshape(s))+np.take(a,j,axis)*f.reshape(s)
    return ax(ax(ax(g,0),1),2)
def worley(freq,seed):
    from scipy.spatial import cKDTree
    r=np.random.default_rng(seed); c=np.stack(np.meshgrid(*[np.arange(freq)]*3,indexing='ij'),-1).reshape(-1,3)
    p=((c+r.random(c.shape))/freq)
    P=np.concatenate([p+np.array([a,b,d]) for a in(-1,0,1) for b in(-1,0,1) for d in(-1,0,1)])
    P=P[np.all((P>-.35)&(P<1.35),1)]
    q=np.stack(np.meshgrid(*[np.arange(N)/N]*3,indexing='ij'),-1).reshape(-1,3)
    d,_=cKDTree(P).query(q,workers=-1); return np.clip(1-d.reshape(N,N,N)*freq*1.1,0,1)
t=time.time()
pn=sum(tile_noise(f,10+f)*a for f,a in((4,.5),(8,.26),(16,.14),(32,.1)))
w=.6*worley(4,1)+.27*worley(8,2)+.13*worley(16,3)
base=np.clip((pn-.28)/.44,0,1); base=np.clip(base*.62+w*.55,0,1).astype(np.float32)
det=(.55*worley(6,4)+.3*worley(12,5)+.15*worley(24,6)).astype(np.float32)
print('noise',time.time()-t,base.mean(),base.std(),det.mean())
@nb.njit(fastmath=True,inline='always')
def tex(a,x,y,z):
    x=x*N;y=y*N;z=z*N
    i=math.floor(x);j=math.floor(y);k=math.floor(z);fx=x-i;fy=y-j;fz=z-k
    i=int(i)%N;j=int(j)%N;k=int(k)%N;i1=(i+1)%N;j1=(j+1)%N;k1=(k+1)%N
    return ((a[i,j,k]*(1-fx)+a[i1,j,k]*fx)*(1-fy)+(a[i,j1,k]*(1-fx)+a[i1,j1,k]*fx)*fy)*(1-fz)+((a[i,j,k1]*(1-fx)+a[i1,j,k1]*fx)*(1-fy)+(a[i,j1,k1]*(1-fx)+a[i1,j1,k1]*fx)*fy)*fz
@nb.njit(fastmath=True)
def dens(base,det,x,y,z,bot,top,cov,hi):
    h=(y-bot)/(top-bot)
    if h<=0 or h>=1: return 0.
    big=tex(base,x/46000.+.31,.37,z/46000.+.12)
    b=tex(base,x/8200.,y/6500.,z/8200.)
    lump=tex(det,x/9000.,.2,z/9000.)
    h=(y-bot-(1-lump)*.42*(top-bot))/((top-bot)*(1-(1-lump)*.42))
    if h<=0: return 0.
    prof=min(1.,h*9.)*min(1.,(1-h)*1.9)
    d=(b*.72+big*.46)*(.55+.45*prof)-(1-cov)
    if d<=0: return 0.
    d*=prof
    if hi:
        e=tex(det,x/2100.,y/1700.,z/2100.)*.55+tex(det,x/620.,y/560.,z/620.)*.3+tex(det,x/210.,y/200.,z/210.)*.15
        d-= (1-e)*.27*(1-min(1.,d*1.6))
    return max(0.,d)
# per-preset light
@nb.njit(parallel=True,fastmath=True)
def clouds(base,det,W,H,az0,az1,el0,el1,bot,top,cov,sun,suncol,amb_top,amb_bot,sig,steps,fog):
    out=np.zeros((H,W,4),np.float32)
    for py in nb.prange(H):
        el=el1+(el0-el1)*(py+.5)/H
        for px in range(W):
            if el<.0035: 
                out[py,px,3]=1.;continue
            az=az0+(az1-az0)*(px+.5)/W
            dx=math.sin(az)*math.cos(el);dz=-math.cos(az)*math.cos(el);dy=math.sin(el)
            R=6.0e6  # curved shell
            def_=0
            b=R*dy
            t0=-b+math.sqrt(b*b+2*R*bot+bot*bot); t1=-b+math.sqrt(b*b+2*R*top+top*top)
            t1=min(t1,t0+26000.); n=steps; dt=(t1-t0)/n
            jit=(math.sin(px*12.9898+py*78.233)*43758.5453)%1.0
            T=1.;r=g=bl=0.;mu=dx*sun[0]+dy*sun[1]+dz*sun[2]
            ph=.62*(1-.55**2)/(1+.55**2-2*.55*mu)**1.5*.25+.38*(1-.2**2)/(1+.2**2+2*.2*mu)**1.5*.25+ .5*(1-.86**2)/(1+.86**2-2*.86*mu)**1.5*.08
            tm=0.;ws=0.
            for s in range(n):
                t=t0+(s+jit)*dt
                x=dx*t;z=dz*t;y=math.sqrt((R+dy*t)**2+(t*math.cos(el))**2)-R
                d=dens(base,det,x,y,z,bot,top,cov,True)
                if d>0:
                    od=0.;ls=160.;lt=0.
                    for q in range(6):
                        lt+=ls
                        od+=dens(base,det,x+sun[0]*lt,y+sun[1]*lt,z+sun[2]*lt,bot,top,cov,q<2)*ls; ls*=1.7
                    od*=sig
                    L=math.exp(-od)+.32*math.exp(-od*.24)+.1*math.exp(-od*.07)
                    powd=1-.65*math.exp(-d*sig*900.)
                    h=(y-bot)/(top-bot)
                    ex=math.exp(-d*sig*dt); a=T*(1-ex)
                    ao=.22+.78*math.exp(-d*6.)
                    f=math.exp(-t/fog)
                    r+=a*(suncol[0]*L*ph*powd+(amb_bot[0]*(1-h)+amb_top[0]*h)*ao); g+=a*(suncol[1]*L*ph*powd+(amb_bot[1]*(1-h)+amb_top[1]*h)*ao); bl+=a*(suncol[2]*L*ph*powd+(amb_bot[2]*(1-h)+amb_top[2]*h)*ao)
                    tm+=a*t;ws+=a
                    T*=ex
                    if T<.01: break
            out[py,px,0]=r;out[py,px,1]=g;out[py,px,2]=bl;out[py,px,3]=T
            if ws>0:
                f=math.exp(-(tm/ws)/fog)
                # aerial: blend cloud to bg by raising T, scaling color
                out[py,px,0]*=f;out[py,px,1]*=f;out[py,px,2]*=f;out[py,px,3]=1-(1-T)*f
    return out
def norm(v): v=np.array(v,float);return v/np.linalg.norm(v)
AZ=math.radians(75);EL0=0.0;EL1=math.radians(52)
def lerp(a,b,t): return a+(b-a)*t
def ss(a,b,x): t=np.clip((x-a)/(b-a),0,1);return t*t*(3-2*t)
def sky(kind,W,H):
    el=EL1+(EL0-EL1)*(np.arange(H)+.5)/H; az=-AZ+2*AZ*(np.arange(W)+.5)/W
    A,E=np.meshgrid(az,el)
    d=np.stack([np.sin(A)*np.cos(E),np.sin(E),-np.cos(A)*np.cos(E)],-1)
    C=lambda *c:np.array(c,float)
    if kind=='storm':
        sun=norm([-.42,.13,-1]);  # hidden brightness
        mu=np.clip(d@sun,-1,1)[...,None]; e=E[...,None]
        bg=lerp(C(.50,.56,.58),C(.16,.21,.26),ss(0,.55,e))
        bg=bg+C(.95,.86,.70)*np.exp((mu-1)*22)*.55*np.exp(-e*7)
        c=clouds(base,det,W,H,-AZ,AZ,EL0,EL1,900.,3300.,.80,sun,C(3.0,2.8,2.45),C(.20,.245,.28),C(.085,.108,.128),.0075,110,38000.)
    else:
        sun=norm([-.36,.055,-1]); mu=np.clip(d@sun,-1,1)[...,None]; e=E[...,None]
        bg=lerp(C(1.0,.62,.38),C(.62,.62,.66),ss(0,.13,e)); bg=lerp(bg,C(.20,.36,.60),ss(.08,.62,e))
        bg=bg*lerp(.62,1.12,ss(.2,1,mu))+C(1.5,.78,.34)*np.exp((mu-1)*26)*.8*np.exp(-e*2.2)+C(3.,1.9,1.)*np.exp((mu-1)*420)*.8
        c=clouds(base,det,W,H,-AZ,AZ,EL0,EL1,2000.,3500.,.60,sun,C(10.,5.0,2.5),C(.24,.30,.43),C(.36,.25,.26),.0062,110,60000.)
    return bg*c[...,3:]+c[...,:3],sun
# mountains: 실제 고도 자료(dem.py, mt.py) --------------------------------------
from mt import frame, cast as raycast, CS, XR
from scipy.ndimage import map_coordinates, distance_transform_edt
def fbm(n,octs,seed,f0):
    r=np.random.default_rng(seed);o=np.zeros((n,n),np.float32);amp=.5
    for k in range(octs):
        f=f0*2**k
        if f>n: break
        o+=(amp*(zoom(r.random((f,f)),n/f,order=1 if f>n//4 else 3,mode='grid-wrap',grid_mode=True)[:n,:n]*2-1)).astype(np.float32); amp*=.55
    return o
def terrain():
    h,l=frame(43.86,-110.655,230,exag=1.16); h=gaussian_filter(h,.6)
    n1=fbm(2048,9,5,16); wh=np.random.default_rng(6).random(h.shape).astype(np.float32)
    jj=np.arange(h.shape[0])%2048; ii=np.arange(h.shape[1])%2048; N1=n1[np.ix_(jj,ii)]
    gy,gx=np.gradient(h,CS); sl=1/np.sqrt(1+gx*gx+gy*gy)
    forest=(ss(980,620,h+N1*420)*ss(.70,.84,sl+N1*.10)*ss(2.,7.,h))
    return h,N1,sl,forest.astype(np.float32),wh
def mount(img,kind,sun,ter):
    h,N1,sl,forest,wh=ter; H,W=img.shape[:2]
    hh=(h+forest*(5+17*wh)*(np.arange(h.shape[0])[:,None]*CS>7000)).astype(np.float32)   # 먼 숲은 거칠기만, 가까운 숲은 나무 한 그루씩
    o=raycast(hh,forest,CS,XR,W,H,-AZ,AZ,EL0,EL1,sun,1300.,25800.,1.6)
    hit=o[...,0]>0; t,u,v,y,s=[o[...,k] for k in range(5)]
    S=lambda a,m='nearest',od=1: map_coordinates(a,[v,u],order=od,mode=m)
    hs=gaussian_filter(h,.8); gy,gx=np.gradient(hs,CS); nn=np.stack([-S(gx),np.ones_like(t),S(gy)],-1)
    f1=fbm(2048,11,12,64); f2=fbm(2048,11,13,64)
    T=lambda a,k: map_coordinates(a,[(v*k)%2047,(u*k)%2047],order=1,mode='nearest')
    d1,d2,d3=T(f1,1.7),T(f2,1.7),T(f1,5.3)
    fo=np.clip(S(forest)+.0*d1,0,1); near=np.exp(-t/16000.)
    nn[...,0]+=(d1*.9+d3*.5)*near*(1-.5*fo); nn[...,2]+=(d2*.9)*near*(1-.5*fo); nn/=np.linalg.norm(nn,axis=-1,keepdims=True)
    g5=gaussian_filter(h,4.); conc=S(np.clip((g5-h)/16.,-1,1)); g20=gaussian_filter(h,22.); hol=S(np.clip((g20-h)/110.,-1,1)); slp=S(sl)
    ao=np.clip(1-.38*np.clip(hol,0,1)-.22*np.clip(conc,0,1)+.16*np.clip(-hol,0,1),.3,1.2)
    strata=np.sin((y+d1*60+u*.9)/17.)*.5+.5
    rock=np.array([.112,.108,.106])*(1+.55*d3[...,None]+.35*d1[...,None]+.16*(strata-.5)[...,None])
    wood=np.array([.028,.035,.032])*(1+1.1*(S(wh)-.5)[...,None]+.6*d1[...,None])
    snow=np.array([.62,.66,.72])
    # 눈: 완만한 곳과 골에 쌓이고 가파른 벽과 능선 바위에서는 벗겨진다
    sn=ss(-.09,.13,(slp-.735)*1.25+conc*.34+hol*.10+d1*.14+d3*.10+(y-1100)/6500.)*ss(120,700,y+d1*300)
    alb=lerp(rock,snow,sn[...,None])
    under=ss(.35,.75,S(wh)*.6+d3*.5+.22)*ss(80,900,y)*.55       # 나무 사이로 비치는 눈
    alb=lerp(alb,lerp(wood,snow*.55,under[...,None]),fo[...,None])
    nl=np.clip((nn*sun).sum(-1),0,1)*s
    if kind=='storm':
        side=np.clip(.62+.62*(nn[...,0]*-.55+nn[...,1]*.62-nn[...,2]*.05),0,1.5)
        L=nl[...,None]*np.array([.50,.47,.42])+(ao*side)[...,None]*np.array([.36,.41,.46]); fogc=np.array([.36,.41,.435]);fd=17000.
    else:
        side=np.clip(.55+.6*(nn[...,1]*.8+nn[...,0]*-.25),0,1.4)
        L=nl[...,None]*np.array([5.2,2.9,1.55])+(ao*side)[...,None]*np.array([.36,.43,.62]); fogc=np.array([.86,.63,.52]);fd=15000.
    col=alb*L*1.3
    az=np.linspace(-AZ,AZ,W)[None]; sdir=math.atan2(sun[0],-sun[2]); glow=np.exp(-((az-sdir)/.35)**2)
    if kind=='storm': fc=fogc*(1+.62*glow[...,None])*.92
    else: fc=lerp(np.array([.50,.53,.66]),np.array([1.35,.80,.50]),glow[...,None])
    f=1-np.exp(-np.maximum(t-1200,0)/fd*(.5+.75*np.exp(-np.maximum(y,0)/420)))
    el=EL1+(EL0-EL1)*(np.arange(H)[:,None]+.5)/H
    wis=gaussian_filter(np.random.default_rng(4).random((H,W)),(H*.004,W*.012));wis=(wis-wis.mean())/wis.std()
    col=col*(1-f[...,None])+fc*f[...,None]
    if kind=='storm':  # 낮게 걸린 비구름이 봉우리를 스친다
        w2=gaussian_filter(np.random.default_rng(9).random((H,W)),(H*.010,W*.022)); w2=(w2-w2.mean())/w2.std(); w3=gaussian_filter(np.random.default_rng(10).random((H,W)),(H*.003,W*.006)); w3=(w3-w3.mean())/w3.std()
        c=np.clip((y-900-700*w2-160*w3)/1500.,0,1)*.62*ss(5500,13000,t); col=col*(1-c[...,None])+img*c[...,None]
    a=gaussian_filter(hit.astype(float),.5)[...,None]; idx=distance_transform_edt(~hit,return_distances=False,return_indices=True); res=img*(1-a)+col[idx[0],idx[1]]*a
    m=np.clip(np.exp(-el/.0055)*(.66+.2*wis)+np.exp(-((el-.016)/.006)**2)*np.clip(wis*.24,0,.55),0,.94)[...,None]
    return res*(1-m)+fc*1.02*m
def tonemap_store(x):  # store sqrt-encoded linear /4 → 8bit; decode v*v*4
    return np.clip(np.sqrt(np.clip(x,0,4)/4),0,1)
if __name__=='__main__':
    # python3 sky.py cloud <storm|dawn>  /  python3 sky.py mount <storm|dawn> <lo|hi>
    import cv2
    mode,k=sys.argv[1:3]
    if mode=='cloud':
        c,sun=sky(k,2400,832); np.savez(f'bake/cl_{k}.npz',c=c.astype(np.float32),sun=sun); print('cloud',k,time.time()-t); sys.exit()
    W,H=(2400,832) if sys.argv[3]=='lo' else (4800,1664)
    d=np.load(f'bake/cl_{k}.npz'); c=cv2.resize(d['c'],(W,H),interpolation=cv2.INTER_CUBIC).clip(0)
    t=time.time(); r=mount(c,k,d['sun'],terrain()); print('mount',k,time.time()-t)
    v=tonemap_store(r); dn=np.random.default_rng(1).random(v.shape)-.5
    Image.fromarray((v*255+.5+dn*.8).clip(0,255).astype(np.uint8)).save(f'assets/{k}.jpg',quality=95 if W>4000 else 88,subsampling=0)
    a=r*1.0;a=(a*(2.51*a+.03))/(a*(2.43*a+.59)+.14)
    Image.fromarray((np.clip(a,0,1)**(1/2.2)*255).astype(np.uint8)).save(f'shots/sky_{k}.png')
