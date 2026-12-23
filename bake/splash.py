# 물막이 솟았다 찢어지는 16장짜리 그림: 방울 수만 개를 실제 탄도로 날려 겹쳐 그린다
import numpy as np, numba as nb, sys
from PIL import Image
from scipy.ndimage import gaussian_filter
P=512; F=16; T=1.05; G=13.; WD=2.0   # 한 장이 덮는 폭·높이(m)
r=np.random.default_rng(5); N=170000
def smooth(n,s,seed): a=gaussian_filter(np.random.default_rng(seed).random(4096),s,mode='wrap'); a=(a-a.min())/(a.max()-a.min()); return a[(n*4095).astype(int)]
u=r.random(N); x0=(u-.5)*1.15; env=np.clip(1-(abs(x0)/.62)**2.5,0,1)
fing=.42*smooth(u,60,1)+.36*smooth(u,18,2)+.22*smooth(u,6,3)          # 손가락처럼 갈라지는 물줄기
top=7.4*env**.5*(.24+.95*fing**1.7); s=r.random(N)**.62; vy=top*s*(1+r.normal(0,.03,N))
vx=x0*.75*(.4+s)+r.normal(0,.13,N)*(.4+s)+ (smooth(u,25,8)-.5)*1.1*s
q2=gaussian_filter(np.random.default_rng(11).random((512,512)),(9,5),mode='wrap')*1.; q2=(q2-q2.mean())/q2.std(); q3=gaussian_filter(np.random.default_rng(12).random((512,512)),(3.5,2),mode='wrap'); q3=(q3-q3.mean())/q3.std()
i2=(u*511).astype(int); j2=(np.clip(s,0,1)*511).astype(int); cl=np.clip(.55+.62*q2[j2,i2]+.45*q3[j2,i2],0.03,1.6)*(1-.55*s)   # 물줄기가 끊겨 덩어리지고 빈 곳이 생긴다
size=np.where(r.random(N)<.05,.0036+.0075*r.random(N)**3,r.uniform(.0008,.0024,N)); born=r.random(N)**2*.10
mist=r.random(N)<.45; drag=np.where(mist,2.2,.25)/(1+size*120); a0=np.where(mist,.22,1.)*cl
@nb.njit(fastmath=True)
def draw(img,x,y,rad,a,P,WD):
    k=P/WD
    for i in range(len(x)):
        cx=(x[i]/WD+.5)*P; cy=P-(y[i]/WD)*P-4; R=max(rad[i]*k,.55); al=a[i]*min(1.,(rad[i]*k/.55)**2)
        for q in range(int(cy-R-1),int(cy+R+2)):
            if q<0 or q>=P: continue
            for p in range(int(cx-R-1),int(cx+R+2)):
                if p<0 or p>=P: continue
                d=np.sqrt((p-cx)**2+(q-cy)**2); c=min(1.,max(0.,R+.5-d))*al
                if c>0: img[q,p]+=c*(1-min(1.,img[q,p]*.0))
at=np.zeros((P*4,P*4,3),np.float32)
for f in range(F):
    big=np.zeros((P,P),np.float32); fine=np.zeros((P,P),np.float32); S=16
    for b in range(S):
        t=(f+.35+.5*b/S)/F*T-born; ok=t>0; tt=np.maximum(t,0); e=(1-np.exp(-drag*tt))/drag
        x=x0+vx*e; y=vy*e-.5*G*tt*tt*np.where(mist,.55,1.); ok&=y>-.01; thin=1/(1+1.2*tt)
        m=ok&(size>.003); draw(big,x[m],y[m],size[m],a0[m]/S*np.ones(m.sum()),P,WD); m=ok&(size<=.003); draw(fine,x[m],y[m],size[m]*(1+tt[m]*.6),(a0[m]*thin[m]/S),P,WD)
    # 물막: 처음엔 이어져 있다가 얇아지며 구멍이 난다
    dens=gaussian_filter(fine,1.6)+big*.5; t=f/F; sheet=np.clip(dens*(1.5-1.0*t)-.10-.35*t,0,1)
    vapor=gaussian_filter(fine,9+10*t)
    al=np.clip(1-np.exp(-(fine*.75+big*1.5+sheet*.9+vapor*(.22+.35*t))),0,1); al*=1-np.clip((t-.62)/.38,0,1)**1.5*.95
    gy=gaussian_filter(dens,2.2); n=gy/(gy.max()+1e-6); lit=np.clip(.40+1.1*(gy-np.roll(gy,6,0))/(gy+.25)+.35*np.clip(big,0,1)+.35*(fine-gaussian_filter(fine,3))/(gaussian_filter(fine,3)+.3),0,1)
    core=np.clip(gaussian_filter(dens,3)*.9,0,1)
    j,i=divmod(f,4); m=np.clip(np.minimum(np.arange(P),P-1-np.arange(P))/14.,0,1); al=al*m[None]*np.clip(np.arange(P)/14.,0,1)[:,None]
    at[j*P:(j+1)*P,i*P:(i+1)*P]=np.stack([al,lit,core],-1)
Image.fromarray((at*255).clip(0,255).astype(np.uint8)).save('assets/splash.jpg',quality=86,subsampling=0)
v=at[...,0:1]*(.25+.75*at[...,1:2]*np.ones(3))+(1-at[...,0:1])*.22; Image.fromarray((v.clip(0,1)*255).astype(np.uint8)).resize((1400,1400),1).save('shots/spl.png')
